import type { SkillIR } from '../core/types';
import { validateParams } from '../runtime/params';
import type { CallRecord } from '../runtime/types';
import { checkArgsSubset } from './args-match';
import type { EvalCase, ExpectedCall } from './types';

function valueInText(value: unknown, haystack: string): boolean {
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  if (!s || s === '""') return true;
  return haystack.includes(s);
}

function provenanceSources(
  prompt: string,
  trace: CallRecord[],
): Array<{ label: string; text: string }> {
  const sources = [{ label: 'prompt', text: prompt }];
  trace.forEach((r, i) => {
    const parts = [JSON.stringify(r.params), JSON.stringify(r.result ?? {}), String(r.result?.content ?? '')];
    sources.push({ label: String(i), text: parts.join('\n') });
  });
  return sources;
}

function checkProvenance(case_: EvalCase, trace: CallRecord[]): string[] {
  const spec = case_.expect.provenance;
  if (!spec) return [];
  const errors: string[] = [];
  const sources = provenanceSources(case_.prompt, trace);

  for (const callIdx of trace.keys()) {
    const rec = trace[callIdx]!;
    const params = (rec.params ?? {}) as Record<string, unknown>;
    for (const [param, rule] of Object.entries(spec)) {
      if (!(param in params)) continue;
      const value = params[param];
      let allowed: string | undefined;
      if (rule === 'prompt') allowed = 'prompt';
      else if (typeof rule === 'number') allowed = String(rule);
      else {
        errors.push(`provenance.${param}：无效规则 ${String(rule)}`);
        continue;
      }
      const src = sources.find((s) => s.label === allowed);
      if (!src || !valueInText(value, src.text)) {
        errors.push(
          `provenance：参数 ${param}=${JSON.stringify(value)} 未出现在 ${allowed === 'prompt' ? '用户 prompt' : `第 ${allowed} 次工具返回`} 中`,
        );
      }
    }
  }
  return errors;
}

function expectedCalls(case_: EvalCase): ExpectedCall[] {
  const exp = case_.expect;
  if (exp.calls?.length) return exp.calls;
  if (exp.api) return [{ api: exp.api, args: exp.args, argsMatch: exp.argsMatch }];
  return [];
}

export function argumentErrorsForPick(skill: SkillIR, api: string, args: Record<string, unknown>): string[] {
  const iface = skill.interfaces.find((i) => i.name === api);
  if (!iface) return [`接口 ${api} 未在 mcp.json 中声明`];
  return validateParams(iface, args).filter((i) => i.level === 'error').map((i) => i.message);
}

export function runTraceAssertions(skill: SkillIR, case_: EvalCase, trace: CallRecord[]): string[] {
  const failures: string[] = [];
  const expected = expectedCalls(case_);

  if (trace.length !== expected.length) {
    failures.push(`调用次数期望 ${expected.length}，实际 ${trace.length}`);
  }

  const n = Math.min(trace.length, expected.length);
  for (let i = 0; i < n; i++) {
    const exp = expected[i]!;
    const rec = trace[i]!;
    if (rec.interface !== exp.api) {
      failures.push(`第 ${i + 1} 次调用期望接口 ${exp.api}，实际 ${rec.interface}`);
    }
    if (exp.args) {
      failures.push(
        ...checkArgsSubset(exp.args, (rec.params ?? {}) as Record<string, unknown>, false, `第 ${i + 1} 次调用`),
      );
    }
    if (exp.argsMatch) {
      failures.push(
        ...checkArgsSubset(
          exp.argsMatch,
          (rec.params ?? {}) as Record<string, unknown>,
          true,
          `第 ${i + 1} 次 argsMatch`,
        ),
      );
    }
    failures.push(
      ...argumentErrorsForPick(skill, rec.interface, (rec.params ?? {}) as Record<string, unknown>).map(
        (m) => `第 ${i + 1} 次：${m}`,
      ),
    );
    if (case_.expect.mustSucceed !== false && !rec.ok) {
      failures.push(`第 ${i + 1} 次沙箱执行失败：${rec.error?.message ?? 'unknown'}`);
    }
    if (rec.error?.kind === 'permission') {
      failures.push(`第 ${i + 1} 次触发了未允许的 JSAPI：${rec.error.message}`);
    }
  }

  if (case_.expect.maxCalls !== undefined && trace.length > case_.expect.maxCalls) {
    failures.push(`调用次数 ${trace.length} 超过 maxCalls=${case_.expect.maxCalls}`);
  }

  failures.push(...checkProvenance(case_, trace));
  return failures;
}