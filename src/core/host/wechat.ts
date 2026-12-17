import type { Component, Diagnostic, Interface, Param } from '../types';
import type { HostAdapter, McpAdaptResult } from './types';
import { WECHAT_INTERFACE_JSAPI_ALLOWLIST } from './wechat-interface-jsapi';

const LEGACY_KEYS = ['interfaces', 'tools'] as const;
const RESERVED_TOP_KEYS = new Set([
  'apis',
  'interfaces',
  'tools',
  'components',
  '_meta',
  '$schema',
  'outputSchema',
]);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const parseParams = (schema: any): Param[] => {
  const required: string[] = schema?.required ?? [];
  return Object.entries<any>(schema?.properties ?? {}).map(([name, p]) => ({
    name,
    description: p?.description,
    type: p?.type,
    required: required.includes(name),
  }));
};

const mapInterface = (it: any): Interface => {
  const schema = it.inputSchema ?? it.parameters ?? {};
  const componentPath =
    it._meta?.ui?.componentPath ??
    it._meta?.ui?.component?.path ??
    (typeof it.component === 'string' ? it.component : undefined);
  const pagePath = it._meta?.ui?.pagePath ?? it.pagePath;
  return {
    name: it.name,
    description: it.description,
    params: parseParams(schema),
    componentPath: componentPath || undefined,
    pagePath: typeof pagePath === 'string' ? pagePath : undefined,
  };
};

const mapComponent = (c: any): Component => ({
  path: typeof c.path === 'string' ? c.path : (typeof c.name === 'string' ? c.name : ''),
  relatedPage: typeof c.relatedPage === 'string' ? c.relatedPage : undefined,
});

const looksLikeApiList = (val: unknown): boolean =>
  Array.isArray(val) &&
  val.length > 0 &&
  val.every((x) => isRecord(x) && typeof x.name === 'string');

export class WeChatHostAdapter implements HostAdapter {
  readonly id = 'wechat';
  readonly registrationNamespace = 'wx.modelContext';
  readonly componentDriftWarning = true;
  readonly interfaceJsapiAllowlist = WECHAT_INTERFACE_JSAPI_ALLOWLIST;
  readonly sizeLimits = {
    skillMdMaxBytes: 16_000,
    mcpJsonMaxBytes: 24_000,
    agentsMdMaxBytes: 10_000,
  };

  adaptMcp(raw: unknown): McpAdaptResult {
    const diagnostics: Diagnostic[] = [];
    if (!isRecord(raw)) {
      return { interfaces: [], components: [], diagnostics };
    }

    const rawComponents = Array.isArray(raw.components) ? raw.components : [];
    const components: Component[] = rawComponents.map(mapComponent).filter((c) => c.path);

    let sourceKey: string | undefined;
    let list: any[] = [];

    if (Array.isArray(raw.apis)) {
      sourceKey = 'apis';
      list = raw.apis;
    } else {
      for (const key of LEGACY_KEYS) {
        if (Array.isArray((raw as any)[key]) && (raw as any)[key].length > 0) {
          sourceKey = key;
          list = (raw as any)[key];
          diagnostics.push({
            rule: 'load/legacy-mcp-apis-key',
            severity: 'warn',
            message: `mcp.json 使用了旧字段 "${key}"，官方格式应使用 "apis"`,
            file: '',
            hint: '将 interfaces/tools 重命名为 apis，字段结构保持不变即可',
          });
          break;
        }
      }
      if (!sourceKey) {
        for (const key of LEGACY_KEYS) {
          if (Array.isArray((raw as any)[key])) {
            sourceKey = key;
            list = (raw as any)[key];
            break;
          }
        }
      }
    }

    let unknownKeyApiList = false;
    for (const [key, val] of Object.entries(raw)) {
      if (RESERVED_TOP_KEYS.has(key)) continue;
      if (looksLikeApiList(val)) {
        unknownKeyApiList = true;
        diagnostics.push({
          rule: 'load/unknown-mcp-key',
          severity: 'error',
          message: `mcp.json 在未知字段 "${key}" 下声明了接口列表，应使用顶层 "apis"`,
          file: '',
        });
      }
    }

    const interfaces = list
      .filter((it) => it && typeof it.name === 'string')
      .map(mapInterface);

    const hasContent = Object.keys(raw).length > 0;
    const declaredApiArray =
      (Array.isArray(raw.apis) && raw.apis.length > 0) ||
      LEGACY_KEYS.some((k) => Array.isArray((raw as any)[k]) && (raw as any)[k].length > 0);
    if (hasContent && interfaces.length === 0 && (declaredApiArray || components.length > 0 || unknownKeyApiList)) {
      diagnostics.push({
        rule: 'load/no-interfaces',
        severity: 'error',
        message: declaredApiArray
          ? 'mcp.json 的接口列表未加载任何有效接口（每项需要 name 字段）'
          : 'mcp.json 已声明 components 等结构但未加载任何接口（检查顶层 apis 数组）',
        file: '',
      });
    }

    return { interfaces, components, diagnostics };
  }
}

export const wechatHostAdapter = new WeChatHostAdapter();