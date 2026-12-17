import type { ProjectIR } from '../core/types';
import { checkArgsSubset } from './args-match';
import { argumentErrorsForPick } from './assertions';
import { LlmActionError, parseModelAction } from './llm-action';
import { resolveSkillForCase } from './resolve-skill';
import { summarizeReport } from './report';
import { buildDryRunUser, buildSkillSystem } from './skill-context';
import type { CaseResult, DryRunOptions, EvalCase, EvalRunReport } from './types';

async function runDryRunCase(
  project: ProjectIR,
  case_: EvalCase,
  opts: DryRunOptions,
): Promise<CaseResult> {
  const skill = resolveSkillForCase(project, case_);
  const expectedApi = case_.expect.api ?? case_.expect.calls?.[0]?.api;
  let chosenApi: string | undefined;
  const argumentErrors: string[] = [];
  const assertionFailures: string[] = [];

  try {
    const raw = await opts.llm.complete({
      system: buildSkillSystem(skill),
      user: buildDryRunUser(skill, case_.prompt),
    });
    const action = parseModelAction(raw);
    if (action.done) {
      assertionFailures.push('dry-run 期望接口调用，模型返回 done');
    } else {
      chosenApi = action.api;
      if (expectedApi && chosenApi !== expectedApi) {
        assertionFailures.push(`期望接口 ${expectedApi}，模型选择 ${chosenApi}`);
      }
      const args = action.args ?? {};
      argumentErrors.push(...argumentErrorsForPick(skill, chosenApi!, args));
      if (case_.expect.args) {
        assertionFailures.push(...checkArgsSubset(case_.expect.args, args, false, 'args'));
      }
      if (case_.expect.argsMatch) {
        assertionFailures.push(...checkArgsSubset(case_.expect.argsMatch, args, true, 'argsMatch'));
      }
    }
  } catch (e) {
    if (e instanceof LlmActionError) assertionFailures.push(e.message);
    else assertionFailures.push(e instanceof Error ? e.message : String(e));
  }

  const passed = argumentErrors.length === 0 && assertionFailures.length === 0;
  return {
    id: case_.id,
    prompt: case_.prompt,
    passed,
    expectedApi,
    chosenApi,
    argumentErrors,
    assertionFailures,
  };
}

/** Opt-in AI dry-run: one model pick per case, schema + expect.api validation. */
export async function runDryRun(
  project: ProjectIR,
  cases: EvalCase[],
  opts: DryRunOptions,
): Promise<EvalRunReport> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    results.push(await runDryRunCase(project, c, opts));
  }
  return summarizeReport(results, 'dry-run');
}