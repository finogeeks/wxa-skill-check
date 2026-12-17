import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadProject } from '../src/core/load';
import { runLint } from '../src/lint/run';
import { iface, makeSkill } from './helpers';

function officialProject(root: string, body: {
  mcp: Record<string, unknown>;
  skillMd?: string;
  appJson?: Record<string, unknown>;
  indexJs?: string;
}) {
  const skillDir = join(root, 'pkg/weatherSkill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: body.appJson?.pages ?? ['pages/home/index'],
    subPackages: body.appJson?.subPackages ?? [{ root: 'pkg', independent: true, pages: ['pkg/pages/w/index'] }],
    agent: body.appJson?.agent ?? {
      skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气查询 skill' }],
    },
  }));
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify(body.mcp));
  writeFileSync(join(skillDir, 'SKILL.md'), body.skillMd ?? '# 天气\n\n用户问天气 --> getWeather');
  writeFileSync(join(skillDir, 'index.js'), body.indexJs ?? 'module.exports = {};');
}

const hasRule = (diags: Awaited<ReturnType<typeof runLint>>, id: string) =>
  diags.some((d) => d.rule === id);
const noRule = (diags: Awaited<ReturnType<typeof runLint>>, id: string) =>
  !diags.some((d) => d.rule === id);

test('静态规则 mcp/missing-description 正反例', async () => {
  const bad = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(bad, {
    mcp: { apis: [{ name: 'getWeather', inputSchema: { type: 'object', properties: {} } }] },
  });
  assert.ok(hasRule(await runLint(loadProject(bad)), 'mcp/missing-description'));

  const good = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(good, {
    mcp: { apis: [{ name: 'getWeather', description: '足够长的天气接口描述文字', inputSchema: { type: 'object', properties: {} } }] },
  });
  assert.ok(noRule(await runLint(loadProject(good)), 'mcp/missing-description'));
});

test('静态规则 mcp/vague-description 正反例', async () => {
  const bad = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(bad, {
    mcp: { apis: [{ name: 'getWeather', description: '短描述', inputSchema: { type: 'object', properties: {} } }] },
  });
  assert.ok(hasRule(await runLint(loadProject(bad)), 'mcp/vague-description'));

  const good = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(good, {
    mcp: { apis: [{ name: 'getWeather', description: '查询指定城市天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }] },
  });
  assert.ok(noRule(await runLint(loadProject(good)), 'mcp/vague-description'));
});

test('静态规则 mcp/param-missing-description 正反例', async () => {
  const bad = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(bad, {
    mcp: {
      apis: [{
        name: 'getWeather',
        description: '查询指定城市天气的接口描述足够长',
        inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
      }],
    },
  });
  assert.ok(hasRule(await runLint(loadProject(bad)), 'mcp/param-missing-description'));

  const good = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(good, {
    mcp: {
      apis: [{
        name: 'getWeather',
        description: '查询指定城市天气的接口描述足够长',
        inputSchema: {
          type: 'object',
          properties: { city: { type: 'string', description: '城市名' } },
          required: ['city'],
        },
      }],
    },
  });
  assert.ok(noRule(await runLint(loadProject(good)), 'mcp/param-missing-description'));
});

test('静态规则 mcp/unknown-component 与 relatedPage 系列正反例', async () => {
  const compPath = 'components/weather-card/index';
  const badUnknown = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(badUnknown, {
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: compPath } },
      }],
    },
  });
  assert.ok(hasRule(await runLint(loadProject(badUnknown)), 'mcp/unknown-component'));

  const badRel = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(badRel, {
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: compPath } },
      }],
      components: [{ path: compPath }],
    },
  });
  assert.ok(hasRule(await runLint(loadProject(badRel)), 'mcp/related-page-required'));

  const badAbs = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(badAbs, {
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: compPath } },
      }],
      components: [{ path: compPath, relatedPage: 'pages/home/index' }],
    },
  });
  assert.ok(hasRule(await runLint(loadProject(badAbs)), 'mcp/related-page-not-absolute'));

  const badMiss = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(badMiss, {
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: compPath } },
      }],
      components: [{ path: compPath, relatedPage: '/pages/ghost/index' }],
    },
  });
  assert.ok(hasRule(await runLint(loadProject(badMiss)), 'mcp/related-page-missing'));

  const good = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(good, {
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: compPath, pagePath: '/pages/home/index' } },
      }],
      components: [{ path: compPath, relatedPage: '/pages/home/index' }],
    },
  });
  const goodDiags = await runLint(loadProject(good));
  for (const id of ['mcp/unknown-component', 'mcp/related-page-required', 'mcp/related-page-not-absolute', 'mcp/related-page-missing', 'mcp/page-path-not-absolute', 'mcp/page-path-missing']) {
    assert.ok(noRule(goodDiags, id), id);
  }
});

test('静态规则 mcp/page-path 正反例', async () => {
  const bad = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(bad, {
    mcp: {
      apis: [
        {
          name: 'a',
          description: '接口 a 的描述足够长',
          inputSchema: { type: 'object', properties: {} },
          _meta: { ui: { pagePath: 'pages/home/index' } },
        },
        {
          name: 'b',
          description: '接口 b 的描述足够长',
          inputSchema: { type: 'object', properties: {} },
          _meta: { ui: { pagePath: '/pages/nope/index' } },
        },
      ],
    },
  });
  const diags = await runLint(loadProject(bad));
  assert.ok(hasRule(diags, 'mcp/page-path-not-absolute'));
  assert.ok(hasRule(diags, 'mcp/page-path-missing'));
});

test('静态规则 skillmd 与 safety 正反例', async () => {
  const unref = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(unref, {
    mcp: { apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }] },
    skillMd: '# 天气\n\n只聊天不提接口',
  });
  assert.ok(hasRule(await runLint(loadProject(unref)), 'skillmd/unreferenced-interface'));

  const unrefOk = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(unrefOk, {
    mcp: { apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }] },
    skillMd: '# 天气\n\n问天气 --> getWeather',
  });
  assert.ok(noRule(await runLint(loadProject(unrefOk)), 'skillmd/unreferenced-interface'));

  const unknown = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(unknown, {
    mcp: { apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }] },
    skillMd: '# 天气\n\n--> fakeApiName',
  });
  assert.ok(hasRule(await runLint(loadProject(unknown)), 'skillmd/unknown-interface'));

  const dup = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(dup, {
    mcp: {
      apis: [{
        name: 'getWeather',
        description: '查询天气的接口描述足够长',
        inputSchema: { type: 'object', properties: { city: { type: 'string', description: '城市' } } },
      }],
    },
    skillMd: '# 天气\n\n调用 getWeather 时参数 city：说明',
  });
  assert.ok(hasRule(await runLint(loadProject(dup)), 'skillmd/duplicate-param-docs'));

  const { project: safeBad } = makeSkill({
    interfaces: [iface('deleteTodo', {}, [], '删除待办事项')],
    skillMd: '# s\n\n直接删 --> deleteTodo',
    indexJs: 'module.exports = { deleteTodo: async () => ({}) };',
  });
  assert.ok(hasRule(await runLint(safeBad), 'safety/destructive-without-confirm'));

  const { project: safeGood } = makeSkill({
    interfaces: [iface('deleteTodo', {}, [], '删除待办事项')],
    skillMd: '# s\n\n需用户确认\n--> deleteTodo',
    indexJs: 'module.exports = { deleteTodo: async () => ({}) };',
  });
  assert.ok(noRule(await runLint(safeGood), 'safety/destructive-without-confirm'));
});

test('静态规则 project/skill-not-independent 正反例', async () => {
  const bad = mkdtempSync(join(tmpdir(), 'lint-'));
  officialProject(bad, {
    appJson: {
      subPackages: [{ root: 'pkg', independent: false, pages: [] }],
      agent: { skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气' }] },
    },
    mcp: { apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }] },
  });
  assert.ok(hasRule(await runLint(loadProject(bad)), 'project/skill-not-independent'));

  const { project } = makeSkill({ interfaces: [iface('a')], indexJs: 'module.exports = {}' });
  assert.ok(noRule(await runLint(project), 'project/skill-not-independent'));
});