import type { ProjectIR } from '../core/types';
import { SkillSandbox } from '../runtime/sandbox';
import { LlmActionError, parseModelAction } from './llm-action';
import { buildMockBackend } from './mocks';
import { resolveSkillForCase } from './resolve-skill';
import { runTraceAssertions } from './assertions';
import { summarizeReport } from './report';
import { buildEvalUser, buildSkillSystem } from './skill-context';
import type { CaseResult, EvalCase, EvalOptions, EvalRunReport } from './types';

const DEFAULT_MAX_TURNS = 10;

async function runEvalCase(
  project: ProjectIR,
  case_: EvalCase,
  opts: EvalOptions,
): Promise<CaseResult> {
  const skill = resolveSkillForCase(project, case_);
  const expectedApi = case_.expect.api ?? case_.expect.calls?.[0]?.api;
  const backend = buildMockBackend(case_.mocks);
  const sb = SkillSandbox.create(skill, { backend, host: project.host });
  const assertionFailures: string[] = [];
  let chosenApi: string | undefined;

  const maxTurns = opts.maxTurns ?? DEFAULT_MAX_TURNS;
  try {
    for (let turn = 0; turn < maxTurns; turn++) {
      const raw = await opts.llm.complete({
        system: buildSkillSystem(skill),
        user: buildEvalUser(skill, case_.prompt, sb.trace),
      });
      const action = parseModelAction(raw);
      if (action.done) break;
      chosenApi = action.api;
      await sb.call(action.api!, action.args ?? {});
    }
    if (sb.trace.length === 0) {
      assertionFailures.push('eval 未记录任何沙箱调用');
    }
    assertionFailures.push(...runTraceAssertions(skill, case_, sb.trace));
  } catch (e) {
    if (e instanceof LlmActionError) assertionFailures.push(e.message);
    else assertionFailures.push(e instanceof Error ? e.message : String(e));
  } finally {
    sb.close();
  }

  const firstIface = sb.trace[0]?.interface;
  const argumentErrors: string[] = [];
  const passed = assertionFailures.length === 0;
  return {
    id: case_.id,
    prompt: case_.prompt,
    passed,
    expectedApi,
    chosenApi: chosenApi ?? firstIface,
    argumentErrors,
    assertionFailures,
  };
}

/** Multi-turn eval against `SkillSandbox` with shared case format and trace assertions. */
export async function runEval(
  project: ProjectIR,
  cases: EvalCase[],
  opts: EvalOptions,
): Promise<EvalRunReport> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    results.push(await runEvalCase(project, c, opts));
  }
  return summarizeReport(results, 'eval');
}