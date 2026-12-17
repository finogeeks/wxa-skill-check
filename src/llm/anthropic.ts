import type { LlmClient, LlmRequest } from './types';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

export class AnthropicClient implements LlmClient {
  readonly id: string;

  constructor(private opts: { apiKey: string; model?: string; baseUrl?: string }) {
    this.id = `anthropic:${opts.model ?? DEFAULT_MODEL}`;
  }

  async complete(req: LlmRequest): Promise<string> {
    const res = await fetch(`${this.opts.baseUrl ?? 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.opts.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.opts.model ?? DEFAULT_MODEL,
        max_tokens: req.maxTokens ?? 2000,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { content?: { type: string; text?: string }[] };
    return (body.content ?? [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text ?? '')
      .join('');
  }
}
