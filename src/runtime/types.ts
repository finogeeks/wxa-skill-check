export type ErrorKind =
  | 'unknown_interface' // mcp.json 里没有这个接口
  | 'invalid_params' // 参数不符合 mcp.json 声明
  | 'no_handler' // index.js 没导出实现
  | 'timeout'
  | 'permission' // 调了不在权限集里的 wx API / require 了目录外的模块
  | 'no_mock' // 权限允许，但测试里没给 mock
  | 'unserializable' // 返回值无法序列化
  | 'exception'; // 接口实现自己抛了异常

export interface CallError {
  kind: ErrorKind;
  message: string;
  stack?: string;
}

export interface WxCall {
  api: string;
  args: unknown;
  outcome: 'ok' | 'fail';
  response?: unknown;
}

export interface LogEntry {
  level: 'log' | 'info' | 'warn' | 'error' | 'debug';
  message: string;
}

export interface CallResult {
  /** Normalized interface return: official shape uses `{ type: 'text', text }[]`. */
  content?: unknown;
  isError?: boolean;
  structuredContent?: unknown;
  handoff?: unknown;
  apiCalls?: unknown;
  /** Legacy guessed-field alias; preserved when handlers still return `data`. */
  data?: unknown;
  [k: string]: unknown;
}

/** 一次接口调用的完整记录：后面评测框架的断言（调用序列、参数来源）都基于它 */
export interface CallRecord {
  interface: string;
  params: unknown;
  ok: boolean;
  result?: CallResult;
  error?: CallError;
  wxCalls: WxCall[];
  logs: LogEntry[];
  warnings: string[];
  durationMs: number;
}
