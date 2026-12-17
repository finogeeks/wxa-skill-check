import type { Interface } from '../core/types';

export interface ParamIssue {
  level: 'error' | 'warn';
  message: string;
}

const isPlain = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);

function typeOk(t: string | undefined, v: unknown): boolean {
  switch (t) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'array': return Array.isArray(v);
    case 'object': return isPlain(v);
    default: return true;
  }
}

/** 按 mcp.json 声明做基础校验：必填、类型是 error；多余参数是 warn */
export function validateParams(iface: Interface, params: unknown): ParamIssue[] {
  if (params !== undefined && !isPlain(params)) {
    return [{ level: 'error', message: '参数必须是一个对象' }];
  }
  const p = (params ?? {}) as Record<string, unknown>;
  const issues: ParamIssue[] = [];
  const declared = new Set(iface.params.map((x) => x.name));

  for (const d of iface.params) {
    const v = p[d.name];
    if (v === undefined || v === null) {
      if (d.required) issues.push({ level: 'error', message: `缺少必填参数 ${d.name}` });
    } else if (!typeOk(d.type, v)) {
      issues.push({ level: 'error', message: `参数 ${d.name} 应为 ${d.type}，实际是 ${Array.isArray(v) ? 'array' : typeof v}` });
    }
  }
  for (const k of Object.keys(p)) {
    if (!declared.has(k)) issues.push({ level: 'warn', message: `传入了未声明的参数 ${k}` });
  }
  return issues;
}
