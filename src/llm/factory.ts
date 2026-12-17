import { AnthropicClient } from './anthropic';
import { OpenAICompatibleClient } from './openai-compatible';
import type { LlmClient } from './types';

export type LlmProviderKind = 'openai-compatible' | 'anthropic';

export interface CreateLlmClientOptions {
  provider?: LlmProviderKind;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  /** @default process.env */
  env?: Record<string, string | undefined>;
}

export type ResolvedLlm =
  | { kind: 'openai-compatible' | 'anthropic'; apiKey: string; baseUrl?: string; model: string; label: string }
  | { missing: true }
  | { error: string };

const eget = (env: Record<string, string | undefined>, k: string) => {
  const v = env[k];
  return v && v.length > 0 ? v : undefined;
};

function pickOpenAiCompatible(
  env: Record<string, string | undefined>,
  overrides: { apiKey?: string; baseUrl?: string; model?: string },
): ResolvedLlm {
  const llmKey = overrides.apiKey ?? eget(env, 'LLM_API_KEY');
  const llmBase = overrides.baseUrl ?? eget(env, 'LLM_BASE_URL');
  const llmModel = overrides.model ?? eget(env, 'LLM_MODEL');
  if (llmKey) {
    if (!llmBase) {
      return { error: '已设置 LLM_API_KEY，但未设置 LLM_BASE_URL（OpenAI 兼容端点基址）' };
    }
    if (!llmModel) {
      return { error: '已设置 LLM_API_KEY，但未设置 LLM_MODEL（可用 --llm-model 指定）' };
    }
    return { kind: 'openai-compatible', apiKey: llmKey, baseUrl: llmBase, model: llmModel, label: 'llm' };
  }

  const openaiKey = overrides.apiKey ?? eget(env, 'OPENAI_API_KEY');
  if (openaiKey) {
    return {
      kind: 'openai-compatible',
      apiKey: openaiKey,
      baseUrl: overrides.baseUrl ?? eget(env, 'OPENAI_BASE_URL') ?? 'https://api.openai.com/v1',
      model: overrides.model ?? eget(env, 'OPENAI_MODEL') ?? 'gpt-4o-mini',
      label: 'openai',
    };
  }

  const dsKey = overrides.apiKey ?? eget(env, 'DEEPSEEK_API_KEY');
  if (dsKey) {
    return {
      kind: 'openai-compatible',
      apiKey: dsKey,
      baseUrl: overrides.baseUrl ?? eget(env, 'DEEPSEEK_BASE_URL') ?? 'https://api.deepseek.com/v1',
      model: overrides.model ?? eget(env, 'DEEPSEEK_MODEL') ?? 'deepseek-chat',
      label: 'deepseek',
    };
  }

  return { missing: true };
}

function pickAnthropic(
  env: Record<string, string | undefined>,
  overrides: { apiKey?: string; model?: string },
): ResolvedLlm {
  const key = overrides.apiKey ?? eget(env, 'ANTHROPIC_API_KEY');
  if (!key) return { missing: true };
  return {
    kind: 'anthropic',
    apiKey: key,
    model:
      overrides.model ??
      eget(env, 'LLM_MODEL') ??
      eget(env, 'WXA_SKILL_CHECK_MODEL') ??
      'claude-sonnet-5-5',
    label: 'anthropic',
  };
}

/** Resolve provider credentials from env and optional CLI overrides (exported for tests). */
export function resolveLlmConfig(options: CreateLlmClientOptions = {}): ResolvedLlm {
  const env = options.env ?? process.env;
  const overrides = {
    apiKey: options.apiKey,
    baseUrl: options.baseUrl,
    model: options.model,
  };

  if (options.provider === 'anthropic') {
    const a = pickAnthropic(env, overrides);
    if ('missing' in a && a.missing) {
      return { error: '已选择 anthropic 提供商，但未设置 ANTHROPIC_API_KEY' };
    }
    return a;
  }

  if (options.provider === 'openai-compatible') {
    const o = pickOpenAiCompatible(env, overrides);
    if ('missing' in o && o.missing) {
      return {
        error:
          '已选择 openai-compatible 提供商，但未找到 LLM_API_KEY、OPENAI_API_KEY 或 DEEPSEEK_API_KEY',
      };
    }
    return o;
  }

  const openai = pickOpenAiCompatible(env, overrides);
  if (!('missing' in openai && openai.missing)) return openai;

  return pickAnthropic(env, overrides);
}

export function hasAnyLlmApiKey(env: Record<string, string | undefined> = process.env): boolean {
  const keys = [
    'LLM_API_KEY',
    'OPENAI_API_KEY',
    'DEEPSEEK_API_KEY',
    'ANTHROPIC_API_KEY',
  ] as const;
  return keys.some((k) => eget(env, k));
}

export const LLM_KEY_HINT =
  'LLM_API_KEY、OPENAI_API_KEY、DEEPSEEK_API_KEY 或 ANTHROPIC_API_KEY';

function isResolvedConfig(
  r: ResolvedLlm,
): r is { kind: 'openai-compatible' | 'anthropic'; apiKey: string; baseUrl?: string; model: string; label: string } {
  return 'kind' in r;
}

export function createLlmClient(options: CreateLlmClientOptions = {}): LlmClient | null {
  const resolved = resolveLlmConfig(options);
  if ('missing' in resolved && resolved.missing) return null;
  if ('error' in resolved && resolved.error) {
    throw new Error(resolved.error);
  }
  if (!isResolvedConfig(resolved)) return null;

  if (resolved.kind === 'anthropic') {
    return new AnthropicClient({ apiKey: resolved.apiKey, model: resolved.model });
  }
  return new OpenAICompatibleClient({
    apiKey: resolved.apiKey,
    baseUrl: resolved.baseUrl!,
    model: resolved.model,
    label: resolved.label,
  });
}