import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import * as vm from 'node:vm';
import { wechatHostAdapter } from '../core/host';
import type { HostAdapter } from '../core/host';
import type { SkillIR } from '../core/types';
import { MockBackend } from './backend';
import { SandboxError, toCallError } from './errors';
import { createModelContext } from './model-context';
import { validateParams } from './params';
import type { CallRecord, CallResult, LogEntry } from './types';
import { createWx } from './wx-mock';

export interface SandboxOptions {
  backend?: MockBackend;
  /** 注入 wx.cloud.callFunction 的 OPENID，模拟云开发的免鉴权身份 */
  openid?: string;
  /** 单次调用超时（同步死循环 + 异步悬挂都覆盖），默认 5000ms */
  timeoutMs?: number;
  /**
   * call：每次调用都是全新的 JS 上下文（默认，更严格，能抓到"依赖全局状态"的写法）
   * session：同一个沙箱内复用上下文。官方没说明接口上下文是否跨调用保留状态，所以两种都给。
   */
  isolation?: 'call' | 'session';
  /** true：参数不合法直接记为失败，不执行接口；false：只记录警告 */
  strictParams?: boolean;
  /** 覆盖 interface 上下文的 wx 权限集 */
  permissions?: string[];
  /** Host adapter for registration namespace and default JSAPI allowlist. */
  host?: HostAdapter;
  /** 是否允许 eval / new Function（小程序运行时通常不允许，默认关闭） */
  allowEval?: boolean;
}

type Resolved = Required<Omit<SandboxOptions, 'backend' | 'host'>> & {
  backend: MockBackend;
  host: HostAdapter;
};

const fmt = (a: unknown) => {
  if (typeof a === 'string') return a;
  try { return JSON.stringify(a); } catch { return String(a); }
};

class ContextRuntime {
  private context: vm.Context;
  private current?: CallRecord;
  private timers = new Set<NodeJS.Timeout>();
  private modules = new Map<string, { exports: any }>();
  private entry?: any;
  private readonly handlers = new Map<string, (...a: unknown[]) => unknown>();
  private entryLoaded = false;
  private useLegacyExport = false;
  private legacyWarned = false;

  constructor(private skill: SkillIR, private o: Resolved) {
    const log = (level: LogEntry['level']) => (...args: unknown[]) => {
      this.current?.logs.push({ level, message: args.map(fmt).join(' ') });
    };
    const modelContext = createModelContext(this.handlers);
    const nsParts = o.host.registrationNamespace.split('.');
    const regRoot = nsParts[0] ?? 'wx';
    const regProp = nsParts.slice(1).join('.') || 'modelContext';
    const wxDirect = regRoot === 'wx' ? { [regProp]: modelContext } : {};
    const wx = createWx({
      backend: o.backend,
      openid: o.openid,
      permissions: new Set([...o.permissions, ...o.backend.extraPermissions]),
      record: (c) => this.current?.wxCalls.push(c),
      direct: wxDirect,
    });
    const globals: Record<string, unknown> = {
      wx,
      console: { log: log('log'), info: log('info'), warn: log('warn'), error: log('error'), debug: log('debug') },
      setTimeout: (fn: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
        const t = setTimeout(() => {
          this.timers.delete(t);
          try { fn(...a); } catch (e: any) { log('error')(`定时器回调抛出异常：${e?.message ?? e}`); }
        }, ms);
        this.timers.add(t);
        return t;
      },
      clearTimeout: (t: NodeJS.Timeout) => { clearTimeout(t); this.timers.delete(t); },
    };
    if (regRoot !== 'wx') {
      globals[regRoot] = { [regProp]: modelContext };
    }
    this.context = vm.createContext(globals, {
      codeGeneration: { strings: o.allowEval, wasm: false },
    });
  }

  bind(rec: CallRecord) { this.current = rec; }
  unbind() { this.current = undefined; }
  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.current = undefined;
  }

  /** 在沙箱里执行函数，让 vm 的 timeout 也覆盖到同步死循环 */
  private exec(fn: unknown, ...args: unknown[]): any {
    const g = this.context as any;
    g.__fn = fn;
    g.__args = args;
    return vm.runInContext('__fn(...__args)', this.context, { timeout: this.o.timeoutMs });
  }

  private loadModule(file: string): any {
    const cached = this.modules.get(file);
    if (cached) return cached.exports;

    if (file.endsWith('.json')) {
      const m = { exports: JSON.parse(readFileSync(file, 'utf8')) };
      this.modules.set(file, m);
      return m.exports;
    }

    const module = { exports: {} as any };
    this.modules.set(file, module);
    const wrapper = vm.runInContext(
      `(function (module, exports, require, __filename, __dirname) {${readFileSync(file, 'utf8')}\n})`,
      this.context,
      { filename: file, timeout: this.o.timeoutMs },
    );
    const req = (spec: string) => {
      if (!spec.startsWith('.')) {
        throw new SandboxError('permission',
          `require("${spec}") 不被支持：沙箱只允许 require Skill 目录内的相对路径`);
      }
      const base = resolve(dirname(file), spec);
      const found = [base, `${base}.js`, `${base}.json`, join(base, 'index.js')].find(
        (c) => existsSync(c) && /\.(js|json)$/.test(c),
      );
      if (!found) throw new SandboxError('exception', `找不到模块 ${spec}`);
      this.assertRequireAllowed(found, spec);
      return this.loadModule(found);
    };
    this.exec(wrapper, module, module.exports, req, file, dirname(file));
    return module.exports;
  }

  private requireBoundaryRoot(): string {
    if (this.skill.subpackageRoot) {
      return resolve(join(this.skill.projectRoot, this.skill.subpackageRoot));
    }
    return resolve(this.skill.dir);
  }

  private assertRequireAllowed(found: string, spec: string) {
    const root = this.requireBoundaryRoot();
    const rel = relative(root, resolve(found));
    if (rel.startsWith('..')) {
      throw new SandboxError('permission',
        `require("${spec}") 指向独立分包 root（${this.skill.subpackageRoot ?? this.skill.path}）之外`);
    }
    for (const sib of this.skill.siblingSkillPaths) {
      const sibDir = resolve(join(this.skill.projectRoot, sib));
      const relSib = relative(sibDir, resolve(found));
      if (relSib && !relSib.startsWith('..')) {
        throw new SandboxError('permission',
          `require("${spec}") 指向同级 Skill（${sib}）的私有目录`);
      }
    }
  }

  private ensureEntryLoaded() {
    if (this.entryLoaded) return;
    this.entryLoaded = true;
    if (!existsSync(this.skill.indexFile)) return;
    this.entry = this.loadModule(this.skill.indexFile);
    if (this.handlers.size === 0) {
      const e = this.entry;
      const hasLegacy = e && typeof e === 'object' && (
        Object.values(e).some((v) => typeof v === 'function') ||
        Object.values(e?.interfaces ?? {}).some((v) => typeof v === 'function') ||
        Object.values(e?.default ?? {}).some((v) => typeof v === 'function')
      );
      if (hasLegacy) this.useLegacyExport = true;
    }
  }

  private warnLegacyExport() {
    if (!this.useLegacyExport || this.legacyWarned || !this.current) return;
    this.current.warnings.push(
      'index.js 使用旧版 module.exports 导出接口；官方格式应通过 wx.modelContext.createSkill/registerAPI 注册',
    );
    this.legacyWarned = true;
  }

  private handler(name: string): unknown {
    if (!existsSync(this.skill.indexFile)) {
      throw new SandboxError('no_handler', `缺少 ${this.skill.indexFile}`);
    }
    this.ensureEntryLoaded();
    const registered = this.handlers.get(name);
    if (registered) return registered;
    this.warnLegacyExport();
    const e = this.entry;
    const fn = [e?.[name], e?.interfaces?.[name], e?.default?.[name]].find((c) => typeof c === 'function');
    if (!fn) throw new SandboxError('no_handler', `index.js 没有注册或导出接口 ${name} 的实现`);
    return fn;
  }

  async invoke(name: string, params: unknown): Promise<unknown> {
    const fn = this.handler(name);
    // 参数经 JSON 重建成"沙箱内"的对象，避免跨 realm 的 instanceof / 原型问题
    (this.context as any).__pj = JSON.stringify(params ?? {});
    const inCtxParams = vm.runInContext('JSON.parse(__pj)', this.context);
    const ret = this.exec(fn, inCtxParams);

    let timer!: NodeJS.Timeout;
    const timeout = new Promise<never>((_, rej) => {
      timer = setTimeout(
        () => rej(new SandboxError('timeout', `接口执行超过 ${this.o.timeoutMs}ms 仍未返回（Promise 一直没有 resolve？）`)),
        this.o.timeoutMs,
      );
    });
    try {
      return await Promise.race([Promise.resolve(ret), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}

function isTextBlock(b: unknown): b is { type: 'text'; text: string } {
  return !!b && typeof b === 'object' && (b as { type?: string }).type === 'text'
    && typeof (b as { text?: unknown }).text === 'string';
}

function normalizeResult(raw: unknown, warnings: string[]): CallResult {
  if (raw === undefined) {
    warnings.push('接口没有返回值：AI 拿不到任何信息，应至少返回 content');
    return {};
  }
  let v: unknown;
  try {
    v = JSON.parse(JSON.stringify(raw));
  } catch (e: any) {
    throw new SandboxError('unserializable', `返回值无法序列化：${e?.message ?? e}`);
  }
  if (typeof v === 'string') {
    warnings.push('content 应为官方格式的 { type: "text", text }[] 数组');
    return { content: v };
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const obj = v as Record<string, unknown>;
    const result: CallResult = {};
    if ('isError' in obj) result.isError = Boolean(obj.isError);
    if ('structuredContent' in obj) result.structuredContent = obj.structuredContent;
    if ('handoff' in obj) result.handoff = obj.handoff;
    if ('apiCalls' in obj) result.apiCalls = obj.apiCalls;
    if ('data' in obj) result.data = obj.data;

    if (!('content' in obj)) {
      warnings.push('返回值没有 content 字段：content 是 AI 决策时权重最高的信息');
    } else {
      const c = obj.content;
      if (Array.isArray(c)) {
        if (!c.length || !c.every(isTextBlock)) {
          warnings.push('content 必须为仅含 { type: "text", text } 的数组');
        }
        result.content = c;
      } else if (typeof c === 'string') {
        warnings.push('content 应为 { type: "text", text }[] 官方数组格式');
        result.content = c;
      } else {
        warnings.push('content 格式无效');
        result.content = c;
      }
    }
    return result;
  }
  warnings.push('返回值不是对象，已包装为 { content, data }');
  return { content: JSON.stringify(v), data: v };
}

export class SkillSandbox {
  readonly trace: CallRecord[] = [];
  readonly backend: MockBackend;
  private session?: ContextRuntime;
  private o: Resolved;

  private constructor(private skill: SkillIR, opts: SandboxOptions) {
    this.backend = opts.backend ?? new MockBackend();
    const host = opts.host ?? wechatHostAdapter;
    this.o = {
      backend: this.backend,
      host,
      openid: opts.openid ?? 'mock-openid',
      timeoutMs: opts.timeoutMs ?? 5000,
      isolation: opts.isolation ?? 'call',
      strictParams: opts.strictParams ?? true,
      permissions: opts.permissions ?? [...host.interfaceJsapiAllowlist],
      allowEval: opts.allowEval ?? false,
    };
  }

  static create(skill: SkillIR, opts: SandboxOptions = {}) {
    return new SkillSandbox(skill, opts);
  }

  async call(name: string, params: unknown = {}): Promise<CallRecord> {
    const t0 = performance.now();
    const rec: CallRecord = {
      interface: name, params, ok: false, wxCalls: [], logs: [], warnings: [], durationMs: 0,
    };
    let rt: ContextRuntime | undefined;
    try {
      const iface = this.skill.interfaces.find((i) => i.name === name);
      if (!iface) throw new SandboxError('unknown_interface', `mcp.json 里没有声明接口 ${name}`);

      const issues = validateParams(iface, params);
      const errs = issues.filter((i) => i.level === 'error').map((i) => i.message);
      rec.warnings.push(...issues.filter((i) => i.level === 'warn').map((i) => i.message));
      if (errs.length && this.o.strictParams) throw new SandboxError('invalid_params', errs.join('；'));
      rec.warnings.push(...errs);

      rt = this.o.isolation === 'session'
        ? (this.session ??= new ContextRuntime(this.skill, this.o))
        : new ContextRuntime(this.skill, this.o);
      rt.bind(rec);
      rec.result = normalizeResult(await rt.invoke(name, params), rec.warnings);
      rec.ok = true;
    } catch (e: any) {
      rec.error = toCallError(e, this.o.timeoutMs);
    } finally {
      rt?.unbind();
      if (this.o.isolation !== 'session') rt?.dispose();
      rec.durationMs = Math.round(performance.now() - t0);
      this.trace.push(rec);
    }
    return rec;
  }

  close() {
    this.session?.dispose();
    this.session = undefined;
  }
}
