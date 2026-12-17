import { MockBackend } from '../runtime/backend';
import type { CaseMocks, CloudFunctionMockSpec } from './types';

function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizeCfSpec(spec: unknown): CloudFunctionMockSpec {
  if (isPlain(spec) && ('result' in spec || 'when' in spec)) {
    return spec as CloudFunctionMockSpec;
  }
  return { result: spec };
}

function shallowMatch(data: Record<string, unknown>, match: Record<string, unknown>): boolean {
  return Object.entries(match).every(([k, v]) => data[k] === v);
}

function resolveCfResult(spec: CloudFunctionMockSpec, data: unknown): unknown {
  const d = (data ?? {}) as Record<string, unknown>;
  if (spec.when?.length) {
    for (const rule of spec.when) {
      if (!rule.match || shallowMatch(d, rule.match)) return rule.result;
    }
  }
  return spec.result ?? {};
}

/** Build a `MockBackend` from declarative case mocks. */
export function buildMockBackend(mocks?: CaseMocks): MockBackend {
  const backend = new MockBackend();
  if (!mocks) return backend;

  for (const [name, raw] of Object.entries(mocks.cloudFunctions ?? {})) {
    const spec = normalizeCfSpec(raw);
    backend.onCloudFunction(name, (data) => resolveCfResult(spec, data));
  }

  for (const route of mocks.requests ?? []) {
    const match =
      route.match.startsWith('/') && route.match.endsWith('/')
        ? new RegExp(route.match.slice(1, -1))
        : route.match;
    backend.onRequest(
      match,
      () => ({
        statusCode: route.statusCode ?? 200,
        data: route.result ?? {},
      }),
      route.method,
    );
  }

  for (const [api, value] of Object.entries(mocks.wx ?? {})) {
    backend.mockWx(api, () => value);
  }

  return backend;
}