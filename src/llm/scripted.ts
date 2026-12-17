import type { LlmClient, LlmRequest } from './types';

/** 测试/干跑用的假模型：按顺序返回预设回复，并记录收到的请求 */
export class ScriptedLlm implements LlmClient {
  readonly id = 'scripted';
  readonly requests: LlmRequest[] = [];
  private i = 0;

  constructor(private replies: (string | ((req: LlmRequest) => string))[]) {}

  async complete(req: LlmRequest): Promise<string> {
    this.requests.push(req);
    const r = this.replies[Math.min(this.i++, this.replies.length - 1)];
    return typeof r === 'function' ? r(req) : r;
  }
}
