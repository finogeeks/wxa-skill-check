/**
 * Official mcp.json size (V013): strip every `outputSchema` key recursively, then compact JSON (no whitespace).
 */
export function mcpJsonCountedUtf8Bytes(raw: unknown): number {
  const stripped = stripOutputSchemaKeys(raw);
  const compact = JSON.stringify(stripped);
  return Buffer.byteLength(compact, 'utf8');
}

function stripOutputSchemaKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripOutputSchemaKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'outputSchema') continue;
      out[key] = stripOutputSchemaKeys(child);
    }
    return out;
  }
  return value;
}