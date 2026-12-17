import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CaseFileError, loadCases } from '../src/eval/cases';

const FIX = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures/cases');

test('loadCases: YAML and JSON valid files', () => {
  const yaml = loadCases(join(FIX, 'valid.yaml'));
  assert.equal(yaml.length, 1);
  assert.equal(yaml[0]!.id, 'add-todo-yaml');

  const json = loadCases(join(FIX, 'valid.json'));
  assert.equal(json[0]!.id, 'add-todo-json');
});

test('loadCases: invalid file errors', () => {
  assert.throws(() => loadCases(join(FIX, 'missing.yaml')), CaseFileError);
  assert.throws(
    () => loadCases(join(FIX, 'invalid.yaml')),
    (e: Error) => e instanceof CaseFileError && /缺少 prompt/.test(e.message),
  );
});