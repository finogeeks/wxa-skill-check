import assert from 'node:assert/strict';
import test from 'node:test';
import { createLlmClient, resolveLlmConfig } from '../src/llm/factory';
import { OpenAICompatibleClient } from '../src/llm/openai-compatible';
import { AnthropicClient } from '../src/llm/anthropic';

const env = (overrides: Record<string, string>) =>
  ({ ...overrides }) as Record<string, string | undefined>;

test('resolveLlmConfig: OPENAI_API_KEY defaults base and model', () => {
  const r = resolveLlmConfig({ env: env({ OPENAI_API_KEY: 'ok' }), provider: 'openai-compatible' });
  assert.ok('kind' in r && r.kind === 'openai-compatible');
  if ('kind' in r) {
    assert.equal(r.baseUrl, 'https://api.openai.com/v1');
    assert.equal(r.model, 'gpt-4o-mini');
    assert.equal(r.label, 'openai');
  }
});

test('resolveLlmConfig: DEEPSEEK defaults', () => {
  const r = resolveLlmConfig({ env: env({ DEEPSEEK_API_KEY: 'd' }) });
  assert.ok('kind' in r && r.kind === 'openai-compatible');
  if ('kind' in r) {
    assert.equal(r.baseUrl, 'https://api.deepseek.com/v1');
    assert.equal(r.model, 'deepseek-chat');
  }
});

test('resolveLlmConfig: LLM_* generic requires base and model', () => {
  const bad = resolveLlmConfig({ env: env({ LLM_API_KEY: 'x' }) });
  assert.ok('error' in bad);
  if ('error' in bad) {
    assert.match(bad.error, /LLM_BASE_URL/);
  }
  const ok = resolveLlmConfig({
    env: env({ LLM_API_KEY: 'x', LLM_BASE_URL: 'https://llm.example/v1', LLM_MODEL: 'm1' }),
  });
  assert.ok('kind' in ok && ok.label === 'llm');
});

test('resolveLlmConfig: auto prefers openai-compatible over anthropic', () => {
  const r = resolveLlmConfig({
    env: env({ OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' }),
  });
  assert.ok('kind' in r && r.label === 'openai');
});

test('resolveLlmConfig: explicit anthropic', () => {
  const r = resolveLlmConfig({
    env: env({ OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' }),
    provider: 'anthropic',
  });
  assert.ok('kind' in r && r.kind === 'anthropic');
});

test('resolveLlmConfig: CLI overrides model and baseUrl', () => {
  const r = resolveLlmConfig({
    env: env({ OPENAI_API_KEY: 'o' }),
    model: 'custom',
    baseUrl: 'https://proxy/v1',
  });
  assert.ok('kind' in r);
  if ('kind' in r) {
    assert.equal(r.model, 'custom');
    assert.equal(r.baseUrl, 'https://proxy/v1');
  }
});

test('createLlmClient builds OpenAICompatibleClient and AnthropicClient', () => {
  assert.ok(
    createLlmClient({ env: env({ OPENAI_API_KEY: 'k' }) }) instanceof OpenAICompatibleClient,
  );
  assert.ok(
    createLlmClient({ env: env({ ANTHROPIC_API_KEY: 'k' }), provider: 'anthropic' }) instanceof
      AnthropicClient,
  );
  assert.equal(createLlmClient({ env: env({}) }), null);
});

test('OpenAICompatibleClient: request format and response parsing (stub fetch)', async () => {
  const realFetch = globalThis.fetch;
  let seen: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(
      JSON.stringify({ choices: [{ message: { content: 'hello' } }] }),
      { status: 200 },
    );
  }) as typeof fetch;
  try {
    const out = await new OpenAICompatibleClient({
      apiKey: 'k',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    }).complete({ system: 'S', user: 'U', maxTokens: 10 });
    assert.equal(out, 'hello');
    assert.equal(seen!.url, 'https://api.openai.com/v1/chat/completions');
    const headers = seen!.init.headers as Record<string, string>;
    assert.equal(headers.authorization, 'Bearer k');
    const body = JSON.parse(String(seen!.init.body));
    assert.equal(body.model, 'gpt-4o-mini');
    assert.equal(body.max_tokens, 10);
    assert.deepEqual(body.messages, [
      { role: 'system', content: 'S' },
      { role: 'user', content: 'U' },
    ]);
  } finally {
    globalThis.fetch = realFetch;
  }
});