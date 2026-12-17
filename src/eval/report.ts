import type { CaseResult, EvalRunReport } from './types';

export function formatReportJson(report: EvalRunReport): string {
  const body = {
    kind: report.kind,
    passed: report.passed,
    total: report.total,
    ...(report.skipped ? { skipped: true, skipReason: report.skipReason } : {}),
    cases: report.cases.map(stableCase),
  };
  return JSON.stringify(body, null, 2);
}

function stableCase(c: CaseResult): CaseResult {
  return {
    id: c.id,
    prompt: c.prompt,
    passed: c.passed,
    expectedApi: c.expectedApi,
    chosenApi: c.chosenApi,
    argumentErrors: [...c.argumentErrors],
    assertionFailures: [...c.assertionFailures],
  };
}

export function formatReportText(report: EvalRunReport): string {
  if (report.skipped) {
    return `${report.skipReason ?? 'skipped'}`;
  }
  const lines: string[] = [];
  lines.push(`${report.kind}: ${report.passed}/${report.total} passed`);
  for (const c of report.cases) {
    lines.push('');
    lines.push(`${c.passed ? '✔' : '✖'}  ${c.id}`);
    lines.push(`    prompt: ${c.prompt}`);
    if (c.expectedApi !== undefined) lines.push(`    expectedApi: ${c.expectedApi}`);
    if (c.chosenApi !== undefined) lines.push(`    chosenApi: ${c.chosenApi}`);
    for (const e of c.argumentErrors) lines.push(`    argumentError: ${e}`);
    for (const e of c.assertionFailures) lines.push(`    assertion: ${e}`);
  }
  lines.push('');
  return lines.join('\n');
}

export function summarizeReport(cases: CaseResult[], kind: EvalRunReport['kind']): EvalRunReport {
  const passed = cases.filter((c) => c.passed).length;
  return { kind, passed, total: cases.length, cases };
}