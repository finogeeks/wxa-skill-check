import assert from 'node:assert/strict';
import test from 'node:test';
import { mcpJsonCountedUtf8Bytes } from '../src/lint/mcp-byte-size';

test('mcpJsonCountedUtf8Bytes strips outputSchema and whitespace', () => {
  const withSchema = {
    apis: [
      {
        name: 'a',
        description: 'x',
        outputSchema: { type: 'object', properties: { huge: { type: 'string', description: 'y'.repeat(50_000) } } },
      },
    ],
  };
  const without = { apis: [{ name: 'a', description: 'x' }] };
  assert.equal(mcpJsonCountedUtf8Bytes(withSchema), mcpJsonCountedUtf8Bytes(without));
});