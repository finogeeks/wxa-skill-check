import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { getPackageVersion, parseCliArgs } from '../src/cli';

const REPO = join(fileURLToPath(import.meta.url), '..', '..');
const TSX = join(REPO, 'node_modules/.bin/tsx');
const CLI = join(REPO, 'src/cli.ts');
const SAMPLE = join(REPO, 'samples/official-weather');

function runCli(args: string[], cwd = REPO) {
  return spawnSync(TSX, [CLI, ...args], { cwd, encoding: 'utf8', env: process.env });
}

test('parseCliArgs rejects unknown flags', () => {
  const r = parseCliArgs(['--jsonn']);
  assert.equal('error' in r, true);
  if ('error' in r) assert.match(r.error, /--jsonn/);
});

test('parseCliArgs --host finclip', () => {
  const r = parseCliArgs(['--host', 'finclip']);
  assert.equal('error' in r, false);
  if (!('error' in r)) assert.equal(r.host, 'finclip');
});

test('parseCliArgs unknown --host exits via error message', () => {
  const r = parseCliArgs(['--host', 'foo']);
  assert.equal('error' in r, true);
  if ('error' in r) assert.match(r.error, /未知宿主/);
});

test('CLI --help exits 0 with usage', () => {
  const r = runCli(['--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /wxa-skill-check/);
  assert.match(r.stdout, /退出码/);
  assert.match(r.stdout, /--json/);
  assert.match(r.stdout, /--host/);
  assert.match(r.stderr, /^$/);
});

test('CLI --host foo exits 2', () => {
  const r = runCli([SAMPLE, '--host', 'foo']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /未知宿主/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI -h exits 0', () => {
  const r = runCli(['-h']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /用法/);
});

test('CLI --version and -v print package version', () => {
  const v = getPackageVersion();
  for (const flag of ['--version', '-v'] as const) {
    const r = runCli([flag]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), v);
  }
});

test('CLI --version via symlink path (npx / node_modules/.bin regression)', () => {
  const distCli = join(REPO, 'dist/cli.js');
  const binDir = mkdtempSync(join(tmpdir(), 'wxa-cli-symlink-bin-'));
  const symlinkEntry = join(binDir, 'wxa-skill-check');
  symlinkSync(distCli, symlinkEntry);
  const v = getPackageVersion();
  const r = spawnSync(process.execPath, [symlinkEntry, '--version'], {
    cwd: REPO,
    encoding: 'utf8',
    env: process.env,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.stdout.trim(), v);
});

test('CLI unknown flag exits 2 without stack trace', () => {
  const r = runCli(['-x']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /未知选项/);
  assert.match(r.stderr, /--help/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI --jsonn exits 2', () => {
  const r = runCli([SAMPLE, '--jsonn']);
  assert.equal(r.status, 2);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI missing directory exits 2', () => {
  const r = runCli(['/nonexistent/wxa-skill-check-path-xyzzy']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /目录不存在/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI missing app.json exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wxa-cli-no-app-'));
  const r = runCli([dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /找不到.*app\.json/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI invalid app.json exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wxa-cli-bad-app-'));
  writeFileSync(join(dir, 'app.json'), '{not json');
  const r = runCli([dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /app\.json 不是合法 JSON/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI invalid skill mcp.json exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wxa-cli-bad-mcp-'));
  const skillDir = join(dir, 'skills/s');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(dir, 'app.json'),
    JSON.stringify({
      pages: [],
      subPackages: [{ root: 'skills/s', independent: true, pages: [] }],
      agent: { skills: [{ name: 's', path: 'skills/s' }] },
    }),
  );
  writeFileSync(join(skillDir, 'mcp.json'), '{bad');
  writeFileSync(join(skillDir, 'SKILL.md'), '# s');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');
  const r = runCli([dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mcp\.json 不是合法 JSON/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test('CLI project without agent.skills reports explicitly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wxa-cli-no-skills-'));
  writeFileSync(join(dir, 'app.json'), JSON.stringify({ pages: ['pages/index/index'] }));
  mkdirSync(join(dir, 'pages/index'), { recursive: true });
  const r = runCli([dir]);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /agent\.skills.*Skill 配置/);
  assert.match(r.stdout, /0 errors/);
});

test('CLI official-weather sample runs', () => {
  const r = runCli([SAMPLE]);
  assert.equal(r.status, 0);
});

test('parseCliArgs accepts --dry-run, --eval, and --host', () => {
  const r = parseCliArgs([
    SAMPLE,
    '--host',
    'finclip',
    '--dry-run',
    'cases.yaml',
    '--eval',
    'cases.json',
    '--max-turns',
    '3',
  ]);
  assert.equal('error' in r, false);
  if (!('error' in r)) {
    assert.equal(r.host, 'finclip');
    assert.equal(r.dryRunFile, 'cases.yaml');
    assert.equal(r.evalFile, 'cases.json');
    assert.equal(r.maxTurns, 3);
  }
});

test('CLI --dry-run without API key skips with exit 0', () => {
  const casesFile = join(REPO, 'test/fixtures/cases/valid.yaml');
  const env = { ...process.env };
  for (const k of ['LLM_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'ANTHROPIC_API_KEY']) delete env[k];
  const r = spawnSync(TSX, [CLI, SAMPLE, '--dry-run', casesFile], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(r.status, 0);
  assert.match(r.stdout + r.stderr, /跳过 --dry-run/);
  assert.match(r.stdout + r.stderr, /LLM API key/);
});

test('CLI --eval without API key skips with exit 0', () => {
  const casesFile = join(REPO, 'test/fixtures/cases/valid.yaml');
  const env = { ...process.env };
  for (const k of ['LLM_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'ANTHROPIC_API_KEY']) delete env[k];
  const r = spawnSync(TSX, [CLI, SAMPLE, '--eval', casesFile], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(r.status, 0);
  assert.match(r.stdout + r.stderr, /跳过 --eval/);
  assert.match(r.stdout + r.stderr, /OPENAI_API_KEY/);
});

test('CLI lint without --llm never requires API key', () => {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  const r = spawnSync(TSX, [CLI, SAMPLE], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stderr, /--llm 需要/);
});

test('parseCliArgs accepts llm provider flags', () => {
  const r = parseCliArgs([
    '--llm-provider',
    'anthropic',
    '--llm-model',
    'm',
    '--llm-base-url',
    'https://x/v1',
  ]);
  assert.equal('error' in r, false);
  if (!('error' in r)) {
    assert.equal(r.llmProvider, 'anthropic');
    assert.equal(r.llmModel, 'm');
    assert.equal(r.llmBaseUrl, 'https://x/v1');
  }
});