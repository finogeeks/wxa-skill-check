import type { CallError, ErrorKind } from './types';

export class SandboxError extends Error {
  constructor(readonly kind: ErrorKind, message: string) {
    super(message);
  }
}

const safeStringify = (v: unknown) => {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};

/** 沙箱里抛出的错误来自另一个 realm，instanceof Error 不成立，所以用"鸭子类型"判断 */
export function toCallError(e: any, timeoutMs: number): CallError {
  if (e instanceof SandboxError) return { kind: e.kind, message: e.message };
  if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
    return { kind: 'timeout', message: `接口同步执行超过 ${timeoutMs}ms（疑似死循环）` };
  }
  const message = typeof e === 'string' ? e : (e?.message ?? e?.errMsg ?? safeStringify(e));
  const stack = typeof e?.stack === 'string' ? e.stack.split('\n').slice(0, 6).join('\n') : undefined;
  return { kind: 'exception', message: String(message), stack };
}
