#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadProject } from './core/load';
import { parseHostId, resolveHostAdapter } from './core/host';
import { runLint } from './lint/run';
import { AnthropicClient } from './llm/anthropic';
import { CachedLlm } from './llm/cache';
import type { Diagnostic } from './core/types';
import type { LlmClient } from './llm/types';

export const CACHE_DIR_NAME = '.wxa-skill-check-cache';

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function getPackageVersion(): string {
  const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

export function printUsage(): void {
  const v = getPackageVersion();
  console.log(`wxa-skill-check ${v} — WeChat Mini Program AI Skill 静态检查

用法:
  wxa-skill-check [<项目根目录>] [选项]

选项:
  -h, --help      显示帮助并退出
  -v, --version   显示版本并退出
  --json          以 JSON 输出诊断结果
  --llm           启用 AI 描述评审（需 ANTHROPIC_API_KEY）
  --model <id>    AI 模型 id（默认 claude-sonnet-5-5；也可用环境变量 WXA_SKILL_CHECK_MODEL）
  --no-cache      禁用 AI 评审磁盘缓存
  --host <id>     宿主方言：wechat（默认）或 finclip（ft.modelContext）

退出码:
  0  未发现 error 级诊断
  1  存在 error 级诊断
  2  用法或输入错误（缺失目录、缺失 app.json、JSON 无效、未知选项等）
`);
}

export type ParsedCli = {
  help: boolean;
  version: boolean;
  json: boolean;
  llm: boolean;
  noCache: boolean;
  model?: string;
  host: string;
  root: string;
};

export function parseCliArgs(argv: string[]): ParsedCli | { error: string } {
  let help = false;
  let version = false;
  let json = false;
  let llm = false;
  let noCache = false;
  let model: string | undefined;
  let host = 'wechat';
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--help' || a === '-h') {
      help = true;
      continue;
    }
    if (a === '--version' || a === '-v') {
      version = true;
      continue;
    }
    if (a === '--json') {
      json = true;
      continue;
    }
    if (a === '--llm') {
      llm = true;
      continue;
    }
    if (a === '--no-cache') {
      noCache = true;
      continue;
    }
    if (a === '--model') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--model 需要指定模型 id' };
      }
      model = next;
      continue;
    }
    if (a === '--host') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--host 需要指定 wechat 或 finclip' };
      }
      if (!resolveHostAdapter(next)) {
        return { error: `未知宿主: ${next}（仅支持 wechat、finclip）` };
      }
      host = next;
      continue;
    }
    if (a.startsWith('-')) {
      return { error: `未知选项: ${a}（使用 --help 查看用法）` };
    }
    positional.push(a);
  }

  if (positional.length > 1) {
    return { error: '多余的参数（仅支持一个项目根目录）' };
  }

  return {
    help,
    version,
    json,
    llm,
    noCache,
    model,
    host,
    root: positional[0] ?? '.',
  };
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

function readAppJson(root: string): void {
  const appFile = join(root, 'app.json');
  if (!existsSync(appFile)) {
    fail(`找不到 ${appFile}`);
  }
  try {
    JSON.parse(readFileSync(appFile, 'utf8'));
  } catch (e) {
    fail(`app.json 不是合法 JSON：${(e as Error).message}`);
  }
}

export async function runCli(argv: string[]): Promise<number> {
  const parsed = parseCliArgs(argv);
  if ('error' in parsed) {
    console.error(parsed.error);
    return 2;
  }

  if (parsed.help) {
    printUsage();
    return 0;
  }
  if (parsed.version) {
    console.log(getPackageVersion());
    return 0;
  }

  const root = parsed.root;
  if (!existsSync(root)) {
    console.error(`目录不存在: ${root}`);
    return 2;
  }

  readAppJson(root);

  const hostAdapter = resolveHostAdapter(parsed.host)!;

  let project;
  try {
    project = loadProject(root, hostAdapter);
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }

  const agentSkills = project.appJson.agent?.skills;
  const noSkillsConfigured = !agentSkills || agentSkills.length === 0;

  let llm: LlmClient | undefined;
  if (parsed.llm) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.error('--llm 需要环境变量 ANTHROPIC_API_KEY');
      return 2;
    }
    const base = new AnthropicClient({
      apiKey,
      model: parsed.model ?? process.env.WXA_SKILL_CHECK_MODEL,
    });
    llm = parsed.noCache ? base : new CachedLlm(base, join(root, CACHE_DIR_NAME));
  }

  const jsonLoadError = project.loadErrors.find((d) => d.rule === 'load/invalid-json');
  if (jsonLoadError) {
    console.error(jsonLoadError.message);
    return 2;
  }

  const diags = await runLint(project, { llm });

  if (parsed.json) {
    console.log(JSON.stringify(diags, null, 2));
  } else {
    if (noSkillsConfigured) {
      console.error('未在 app.json 的 agent.skills 中发现任何 Skill 配置。');
    }
    const icon = { error: '✖ error', warn: '▲ warn ', info: '● info ' } as const;
    const byFile = new Map<string, Diagnostic[]>();
    for (const d of diags) {
      const f = d.file.startsWith('/') || d.file.includes(root) ? relative(root, d.file) || d.file : d.file;
      byFile.set(f, [...(byFile.get(f) ?? []), d]);
    }
    for (const [file, list] of byFile) {
      console.log(`\n${file}`);
      for (const d of list) {
        console.log(`  ${icon[d.severity]}  ${d.rule}\n           ${d.message}`);
        if (d.hint) console.log(`           ↳ ${d.hint}`);
      }
    }
    const n = (s: Diagnostic['severity']) => diags.filter((d) => d.severity === s).length;
    console.log(`\n${n('error')} errors, ${n('warn')} warnings, ${n('info')} infos`);
    if (!llm) console.log('（加 --llm 可启用 AI 描述评审，需要 ANTHROPIC_API_KEY）');
  }

  return diags.some((d) => d.severity === 'error') ? 1 : 0;
}

const isMain =
  process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(e.message);
      process.exit(2);
    });
}