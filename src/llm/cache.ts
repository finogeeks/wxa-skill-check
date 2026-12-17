import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LlmClient, LlmRequest } from './types';

/** 磁盘缓存：同样的输入不重复花钱，也让 LLM 规则在 CI 里的结果更稳定 */
export class CachedLlm implements LlmClient {
  readonly id: string;
  hits = 0;

  constructor(private inner: LlmClient, private dir: string) {
    this.id = inner.id;
  }

  async complete(req: LlmRequest): Promise<string> {
    const key = createHash('sha256')
      .update(JSON.stringify([this.inner.id, req.system, req.user, req.maxTokens ?? null]))
      .digest('hex');
    const file = join(this.dir, `${key}.json`);
    if (existsSync(file)) {
      this.hits++;
      return JSON.parse(readFileSync(file, 'utf8')).response as string;
    }
    const response = await this.inner.complete(req);
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(file, JSON.stringify({ response }));
    return response;
  }
}
