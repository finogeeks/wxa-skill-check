import type { CallRecord } from '../runtime/types';

export interface ExpectedCall {
  api: string;
  args?: Record<string, unknown>;
  argsMatch?: Record<string, unknown>;
}

/** Parameter name → `prompt` or prior sandbox call index (0-based). */
export type ProvenanceSpec = Record<string, 'prompt' | number>;

export interface CaseExpect {
  api?: string;
  calls?: ExpectedCall[];
  args?: Record<string, unknown>;
  argsMatch?: Record<string, unknown>;
  provenance?: ProvenanceSpec;
  maxCalls?: number;
  mustSucceed?: boolean;
}

export interface CloudFunctionMockSpec {
  /** Static JSON result for every invocation. */
  result?: unknown;
  /** Match `data` fields (shallow); first match wins. */
  when?: Array<{ match?: Record<string, unknown>; result: unknown }>;
}

export interface RequestMockSpec {
  /** URL string or `/regex/` form. */
  match: string;
  method?: string;
  result?: unknown;
  statusCode?: number;
}

export interface CaseMocks {
  cloudFunctions?: Record<string, CloudFunctionMockSpec | unknown>;
  requests?: RequestMockSpec[];
  wx?: Record<string, unknown>;
}

export interface EvalCase {
  id: string;
  skill?: string;
  prompt: string;
  expect: CaseExpect;
  mocks?: CaseMocks;
}

export interface CaseResult {
  id: string;
  prompt: string;
  passed: boolean;
  expectedApi?: string;
  chosenApi?: string;
  argumentErrors: string[];
  assertionFailures: string[];
}

export interface EvalRunReport {
  kind: 'dry-run' | 'eval';
  passed: number;
  total: number;
  skipped?: boolean;
  skipReason?: string;
  cases: CaseResult[];
}

export interface DryRunOptions {
  llm: import('../llm/types').LlmClient;
}

export interface EvalOptions {
  llm: import('../llm/types').LlmClient;
  maxTurns?: number;
}

export interface EvalCaseContext {
  trace: CallRecord[];
}