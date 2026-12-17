import type { Interface, SkillIR } from '../core/types';

export function interfacesForPrompt(interfaces: Interface[]): string {
  const summary = interfaces.map((i) => ({
    name: i.name,
    description: i.description ?? '',
    parameters: i.params.map((p) => ({
      name: p.name,
      type: p.type ?? 'any',
      required: p.required,
      description: p.description ?? '',
    })),
  }));
  return JSON.stringify(summary, null, 2);
}

export function buildSkillSystem(skill: SkillIR): string {
  return [
    '你是一个微信小程序 AI Skill 的接口调度模拟器。',
    '根据 SKILL.md 与接口列表，为用户意图选择合适的接口和参数。',
    '只输出一个 JSON 对象，不要 Markdown，不要解释。',
    '调用接口：{"api":"<接口名>","args":{...}}',
    '结束多轮任务：{"done":true}',
    '参数必须符合 mcp.json 中声明的类型与必填项。',
  ].join('\n');
}

export function buildDryRunUser(skill: SkillIR, prompt: string): string {
  return [
    '=== SKILL.md ===',
    skill.skillMd,
    '',
    '=== interfaces (JSON) ===',
    interfacesForPrompt(skill.interfaces),
    '',
    '=== user prompt ===',
    prompt,
  ].join('\n');
}

export function buildEvalUser(
  skill: SkillIR,
  prompt: string,
  priorTrace: { interface: string; params: unknown; ok: boolean; result?: unknown; error?: { message: string } }[],
): string {
  const history =
    priorTrace.length === 0
      ? '(none)'
      : priorTrace
          .map((r, i) => {
            const outcome = r.ok
              ? JSON.stringify(r.result ?? {})
              : `ERROR: ${r.error?.message ?? 'failed'}`;
            return `${i + 1}. ${r.interface}(${JSON.stringify(r.params ?? {})}) → ${outcome}`;
          })
          .join('\n');

  return [
    '=== SKILL.md ===',
    skill.skillMd,
    '',
    '=== interfaces (JSON) ===',
    interfacesForPrompt(skill.interfaces),
    '',
    '=== user prompt ===',
    prompt,
    '',
    '=== prior tool calls ===',
    history,
    '',
    '若任务已完成，返回 {"done":true}；否则返回下一次接口调用 JSON。',
  ].join('\n');
}