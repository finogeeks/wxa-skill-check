function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseRegex(s: string): RegExp | undefined {
  const m = /^\/(.+)\/([dgimsuvy]*)$/.exec(s.trim());
  return m ? new RegExp(m[1]!, m[2]) : undefined;
}

function valueMatches(expected: unknown, actual: unknown, loose: boolean): boolean {
  if (expected === actual) return true;
  if (loose && typeof expected === 'string') {
    const re = parseRegex(expected);
    if (re) return typeof actual === 'string' && re.test(actual);
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) return false;
    return expected.every((v, i) => valueMatches(v, actual[i], loose));
  }
  if (isPlain(expected) && isPlain(actual)) {
    return Object.entries(expected).every(([k, v]) => k in actual && valueMatches(v, actual[k], loose));
  }
  return false;
}

/** Expected args subset (exact / nested). Returns mismatch messages. */
export function checkArgsSubset(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  loose: boolean,
  label: string,
): string[] {
  const errors: string[] = [];
  for (const [k, v] of Object.entries(expected)) {
    if (!(k in actual)) {
      errors.push(`${label}：缺少参数 ${k}`);
      continue;
    }
    if (!valueMatches(v, actual[k], loose)) {
      errors.push(`${label}：参数 ${k} 期望 ${JSON.stringify(v)}，实际 ${JSON.stringify(actual[k])}`);
    }
  }
  return errors;
}