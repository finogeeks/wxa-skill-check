import type { Component, Interface, Param } from './types';

/**
 * ⚠️ 字段名是按"接口 + JSON Schema 参数"的常见写法假设的，
 * 我没有看到 mcp.json 的官方完整定义。拿到真实文件后，只需要改这个文件。
 */
export function adaptMcp(raw: any): { interfaces: Interface[]; components: Component[] } {
  const list: any[] = raw?.interfaces ?? raw?.tools ?? [];

  const interfaces = list.map((it): Interface => {
    const schema = it.inputSchema ?? it.parameters ?? {};
    const required: string[] = schema.required ?? [];
    const params: Param[] = Object.entries<any>(schema.properties ?? {}).map(([name, p]) => ({
      name,
      description: p?.description,
      type: p?.type,
      required: required.includes(name),
    }));
    return { name: it.name, description: it.description, params, component: it.component };
  });

  const components: Component[] = (raw?.components ?? []).map((c: any) => ({
    name: c.name,
    relatedPage: c.relatedPage,
  }));

  return { interfaces, components };
}
