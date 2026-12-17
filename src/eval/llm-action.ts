export interface ModelAction {
  done?: boolean;
  api?: string;
  args?: Record<string, unknown>;
}

export class LlmActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmActionError';
  }
}

function extractJsonBlock(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1]!.trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text.trim();
}

/** Parse a model reply into a single interface call or done signal. */
export function parseModelAction(text: string): ModelAction {
  let raw: unknown;
  try {
    raw = JSON.parse(extractJsonBlock(text));
  } catch {
    throw new LlmActionError('模型响应不是合法 JSON');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new LlmActionError('模型响应须为 JSON 对象');
  }
  const o = raw as Record<string, unknown>;
  if (o.done === true) return { done: true };
  if (typeof o.api !== 'string' || !o.api.trim()) {
    throw new LlmActionError('模型响应缺少 api 字段');
  }
  const args = o.args;
  if (args !== undefined && (typeof args !== 'object' || args === null || Array.isArray(args))) {
    throw new LlmActionError('args 须为对象');
  }
  return { api: o.api, args: (args ?? {}) as Record<string, unknown> };
}