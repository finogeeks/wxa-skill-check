import type { LlmClient, LlmRequest } from './types';

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export class OpenAICompatibleClient implements LlmClient {
  readonly id: string;

  constructor(private opts: { apiKey: string; baseUrl: string; model: string; label?: string }) {
    const label = opts.label ?? 'openai-compatible';
    this.id = `${label}:${opts.model}`;
  }

  async complete(req: LlmRequest): Promise<string> {
    const url = `${trimSlash(this.opts.baseUrl)}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.opts.apiKey}`,
      },
      body: JSON.stringify({
        model: this.opts.model,
        max_tokens: req.maxTokens ?? 2000,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`Chat completions API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const body = (await res.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const content = body.choices?.[0]?.message?.content;
    return content ?? '';
  }
}