import type { Diagnostic, LintContext, ProjectIR } from '../core/types';
import { projectRules, rules } from './rules';
import { llmRules } from './llm-rules';

export async function runLint(project: ProjectIR, ctx: LintContext = {}): Promise<Diagnostic[]> {
  const out: Diagnostic[] = [...project.loadErrors];

  for (const rule of projectRules) out.push(...rule.check(project));

  for (const skill of project.skills) {
    for (const rule of rules) out.push(...rule.check(skill, project));
  }

  if (ctx.llm) {
    for (const skill of project.skills) {
      const results = await Promise.all(llmRules.map((r) => r.check(skill, project, ctx)));
      out.push(...results.flat());
    }
  }
  return out;
}
