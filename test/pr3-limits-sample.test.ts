import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadProject } from '../src/core/load';
import { wechatHostAdapter } from '../src/core/host';
import { mcpJsonCountedUtf8Bytes } from '../src/lint/mcp-byte-size';
import { runLint } from '../src/lint/run';

function writeMinimalOfficial(root: string, overrides: {
  skillMdBody?: string;
  mcp?: Record<string, unknown>;
  indexJs?: string;
  appJson?: Record<string, unknown>;
  agentsMd?: { path: string; body: string };
  omitIndex?: boolean;
} = {}) {
  const skillDir = join(root, 'pkg/weatherSkill');
  mkdirSync(skillDir, { recursive: true });
  const app: Record<string, unknown> = {
    pages: ['pages/index/index'],
    subPackages: [{ root: 'pkg', independent: true, pages: ['pages/w/index'] }],
    agent: {
      skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气 skill 描述' }],
    },
    ...overrides.appJson,
  };
  writeFileSync(join(root, 'app.json'), JSON.stringify(app));
  writeFileSync(
    join(skillDir, 'mcp.json'),
    JSON.stringify(
      overrides.mcp ?? {
        apis: [{
          name: 'getWeather',
          description: '查询指定城市实时天气的接口描述足够长',
          inputSchema: { type: 'object', properties: { city: { type: 'string', description: '城市' } } },
        }],
      },
    ),
  );
  writeFileSync(join(skillDir, 'SKILL.md'), overrides.skillMdBody ?? '# 天气\n\n问天气 --> getWeather');
  if (!overrides.omitIndex) {
    writeFileSync(join(skillDir, 'index.js'), overrides.indexJs ?? "module.exports = {};");
  }
  if (overrides.agentsMd) {
    writeFileSync(join(root, overrides.agentsMd.path), overrides.agentsMd.body);
  }
}

test('Issue #7: SKILL.md 恰好在 16000 UTF-8 字节通过，+1 失败', async () => {
  const max = wechatHostAdapter.sizeLimits.skillMdMaxBytes;
  const root = mkdtempSync(join(tmpdir(), 'wxa-skillmd-'));
  const pad = 'x'.repeat(max - Buffer.byteLength('# s\n\n', 'utf8'));
  writeMinimalOfficial(root, { skillMdBody: `# s\n\n${pad}` });
  let diags = await runLint(loadProject(root));
  assert.ok(!diags.some((d) => d.rule === 'project/skillmd-size'));

  const root2 = mkdtempSync(join(tmpdir(), 'wxa-skillmd2-'));
  writeMinimalOfficial(root2, { skillMdBody: `# s\n\n${pad}x` });
  diags = await runLint(loadProject(root2));
  assert.ok(diags.some((d) => d.rule === 'project/skillmd-size' && d.severity === 'error'));
});

test('Issue #7: mcp.json 计费字节边界（排除 outputSchema）', async () => {
  const max = wechatHostAdapter.sizeLimits.mcpJsonMaxBytes;
  const base = { apis: [{ name: 'a', description: 'd', inputSchema: { type: 'object', properties: {} } }] };
  let body = 'x';
  while (mcpJsonCountedUtf8Bytes({ apis: [{ ...base.apis[0], description: body }] }) <= max) {
    body += 'x';
  }
  const atLimit = body.slice(0, -1);
  const over = body;

  const rootOk = mkdtempSync(join(tmpdir(), 'wxa-mcp-ok-'));
  writeMinimalOfficial(rootOk, { mcp: { apis: [{ ...base.apis[0], description: atLimit }] } });
  assert.ok(!(await runLint(loadProject(rootOk))).some((d) => d.rule === 'project/mcp-json-size'));

  const rootBad = mkdtempSync(join(tmpdir(), 'wxa-mcp-bad-'));
  writeMinimalOfficial(rootBad, { mcp: { apis: [{ ...base.apis[0], description: over }] } });
  assert.ok((await runLint(loadProject(rootBad))).some((d) => d.rule === 'project/mcp-json-size'));
});

test('Issue #7: 缺少 index.js / skill.md 错误大小写 / agent description / AGENTS.md', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-req-'));
  writeMinimalOfficial(root, { omitIndex: true });
  assert.ok((await runLint(loadProject(root))).some((d) => d.rule === 'project/missing-index-js'));

  const rootCase = mkdtempSync(join(tmpdir(), 'wxa-case-'));
  const skillDir = join(rootCase, 'pkg/weatherSkill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(rootCase, 'app.json'), JSON.stringify({
    pages: [],
    subPackages: [{ root: 'pkg', independent: true, pages: [] }],
    agent: { skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气' }] },
  }));
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify({
    apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }],
  }));
  writeFileSync(join(skillDir, 'skill.md'), '# s');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');
  const project = loadProject(rootCase);
  assert.equal(project.skills.length, 0);
  assert.ok(project.loadErrors.some((d) => d.rule === 'project/skillmd-filename'));

  const rootDesc = mkdtempSync(join(tmpdir(), 'wxa-desc-'));
  writeMinimalOfficial(rootDesc, {
    appJson: {
      agent: { skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '' }] },
    },
  });
  assert.ok((await runLint(loadProject(rootDesc))).some((d) => d.rule === 'project/agent-skill-description'));

  const maxAgents = wechatHostAdapter.sizeLimits.agentsMdMaxBytes;
  const agentsPath = 'AGENTS.md';
  const agentsPad = 'a'.repeat(maxAgents);
  const rootAgents = mkdtempSync(join(tmpdir(), 'wxa-agents-'));
  writeMinimalOfficial(rootAgents, {
    appJson: { agent: { instruction: agentsPath, skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气 skill' }] } },
    agentsMd: { path: agentsPath, body: agentsPad },
  });
  assert.ok(!(await runLint(loadProject(rootAgents))).some((d) => d.rule === 'project/agents-md-size'));

  const rootAgentsOver = mkdtempSync(join(tmpdir(), 'wxa-agents2-'));
  writeMinimalOfficial(rootAgentsOver, {
    appJson: { agent: { instruction: agentsPath, skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气 skill' }] } },
    agentsMd: { path: agentsPath, body: agentsPad + 'b' },
  });
  assert.ok((await runLint(loadProject(rootAgentsOver))).some((d) => d.rule === 'project/agents-md-size'));

  const rootAgentsMiss = mkdtempSync(join(tmpdir(), 'wxa-agents3-'));
  writeMinimalOfficial(rootAgentsMiss, {
    appJson: { agent: { instruction: 'missing/AGENTS.md', skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气 skill' }] } },
  });
  assert.ok((await runLint(loadProject(rootAgentsMiss))).some((d) => d.rule === 'project/agents-md-missing'));
});

test('Issue #8: official-weather 样例 lint 无 error', async () => {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '../samples/official-weather');
  const diags = await runLint(loadProject(root));
  const errors = diags.filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0, errors.map((e) => `${e.rule}: ${e.message}`).join('\n'));
});