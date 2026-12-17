import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadProject } from '../src/core/load';
import { finclipHostAdapter, wechatHostAdapter } from '../src/core/host';
import { runLint } from '../src/lint/run';

function writeOfficialProject(opts: {
  mcp: Record<string, unknown>;
  pages?: string[];
  subPackages?: { root: string; pages: string[] }[];
  skillMd?: string;
}) {
  const root = mkdtempSync(join(tmpdir(), 'wxa-host-'));
  const skillDir = join(root, 'pkg/weatherSkill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(root, 'app.json'),
    JSON.stringify({
      pages: opts.pages ?? ['pages/index/index'],
      subPackages: opts.subPackages ?? [{ root: 'pkg', independent: true, pages: ['pages/weather/index'] }],
      agent: { skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气' }] },
    }),
  );
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify(opts.mcp));
  writeFileSync(
    join(skillDir, 'SKILL.md'),
    opts.skillMd ??
      '# 天气\n\n用户问天气时 --> getWeather\n\n`getWeather` 返回当前城市气温。',
  );
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');
  return { root, skillDir };
}

test('Issue #2: apis[] 加载 getWeather，描述/参数规则生效且 skillmd 不报 unknown-interface', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [
        {
          name: 'getWeather',
          description: '查询指定城市的实时天气，返回温度与天气状况摘要。',
          inputSchema: {
            type: 'object',
            properties: {
              city: { type: 'string', description: '城市名，例如 上海' },
            },
            required: ['city'],
          },
        },
      ],
    },
  });
  const project = loadProject(root);
  const skill = project.skills[0];
  assert.equal(skill.interfaces.length, 1);
  assert.equal(skill.interfaces[0].name, 'getWeather');
  assert.equal(skill.interfaces[0].params[0].name, 'city');

  const diags = await runLint(project);
  assert.ok(!diags.some((d) => d.rule === 'skillmd/unknown-interface' && d.message.includes('getWeather')));
  assert.ok(!diags.some((d) => d.rule === 'load/no-interfaces'));
});

test('Issue #2: legacy interfaces 回退产生 warn 且仍能加载', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-legacy-'));
  const dir = join(root, 'skills/s');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: ['pages/index/index'],
    subPackages: [{ root: 'skills/s', independent: true, pages: [] }],
    agent: { skills: [{ name: 's', path: 'skills/s', description: 'x' }] },
  }));
  writeFileSync(join(dir, 'mcp.json'), JSON.stringify({
    interfaces: [{ name: 'foo', description: '足够长的接口描述文字', inputSchema: { type: 'object', properties: {} } }],
  }));
  writeFileSync(join(dir, 'SKILL.md'), '# s');
  writeFileSync(join(dir, 'index.js'), 'module.exports = {};');

  const project = loadProject(root);
  assert.equal(project.skills[0].interfaces[0].name, 'foo');
  const diags = await runLint(project);
  assert.ok(diags.some((d) => d.rule === 'load/legacy-mcp-apis-key' && d.severity === 'warn'));
});

test('Issue #2: 非空 mcp.json 但 0 个接口 → load/no-interfaces error', async () => {
  const { root } = writeOfficialProject({
    mcp: { apis: [{ description: '缺少 name 字段' }] },
  });
  const project = loadProject(root);
  assert.equal(project.skills[0].interfaces.length, 0);
  const diags = await runLint(project);
  assert.ok(diags.some((d) => d.rule === 'load/no-interfaces' && d.severity === 'error'));
});

test('Issue #2: 接口挂在未知顶层 key → load/unknown-mcp-key error', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      functions: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }],
    },
  });
  const project = loadProject(root);
  const diags = await runLint(project);
  assert.ok(diags.some((d) => d.rule === 'load/unknown-mcp-key'));
  assert.ok(diags.some((d) => d.rule === 'load/no-interfaces'));
});

test('WeChatHostAdapter 暴露 registrationNamespace 与 allowlist / sizeLimits 钩子', () => {
  assert.equal(wechatHostAdapter.registrationNamespace, 'wx.modelContext');
  assert.equal(wechatHostAdapter.componentDriftWarning, true);
  assert.ok(wechatHostAdapter.interfaceJsapiAllowlist.length > 0);
  assert.equal(wechatHostAdapter.sizeLimits.skillMdMaxBytes, 16_000);
});

test('FinClipHostAdapter 使用 ft.modelContext 且不触发 componentDriftWarning', () => {
  assert.equal(finclipHostAdapter.registrationNamespace, 'ft.modelContext');
  assert.equal(finclipHostAdapter.componentDriftWarning, false);
  assert.equal(finclipHostAdapter.sizeLimits.skillMdMaxBytes, 16_000);
});

test('Issue #5: componentPath 无 components[] 匹配 → mcp/unknown-component', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index' } },
      }],
      components: [],
    },
  });
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'mcp/unknown-component'));
});

test('Issue #5: 缺少 relatedPage → mcp/related-page-required', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index' } },
      }],
      components: [{ path: 'components/weather-card/index' }],
    },
  });
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'mcp/related-page-required'));
});

test('Issue #5: relatedPage 不以 / 开头 → mcp/related-page-not-absolute', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index' } },
      }],
      components: [{ path: 'components/weather-card/index', relatedPage: 'pages/index/index' }],
    },
  });
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'mcp/related-page-not-absolute'));
});

test('Issue #5: relatedPage 指向不存在页面 → mcp/related-page-missing', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index' } },
      }],
      components: [{ path: 'components/weather-card/index', relatedPage: '/pages/ghost/index' }],
    },
  });
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'mcp/related-page-missing'));
});

test('Issue #5: 合法 relatedPage（主包与分包）与 pagePath 通过校验', async () => {
  const { root: mainRoot } = writeOfficialProject({
    pages: ['pages/home/index'],
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index', pagePath: '/pages/home/index' } },
      }],
      components: [{ path: 'components/weather-card/index', relatedPage: '/pages/home/index' }],
    },
  });
  let diags = await runLint(loadProject(mainRoot));
  assert.ok(!diags.some((d) =>
    ['mcp/unknown-component', 'mcp/related-page-required', 'mcp/related-page-not-absolute',
      'mcp/related-page-missing', 'mcp/page-path-missing', 'mcp/page-path-not-absolute'].includes(d.rule),
  ));

  const { root: subRoot } = writeOfficialProject({
    mcp: {
      apis: [{
        name: 'showCard',
        description: '展示天气卡片的接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/weather-card/index', pagePath: '/pkg/pages/weather/index' } },
      }],
      components: [{ path: 'components/weather-card/index', relatedPage: '/pkg/pages/weather/index' }],
    },
  });
  diags = await runLint(loadProject(subRoot));
  assert.ok(!diags.some((d) => d.rule === 'mcp/related-page-missing' || d.rule === 'mcp/page-path-missing'));
});

test('Issue #5: pagePath 不以 / 开头或不存在 → 对应 error', async () => {
  const { root } = writeOfficialProject({
    mcp: {
      apis: [
        {
          name: 'a',
          description: '接口 a 的描述足够长',
          inputSchema: { type: 'object', properties: {} },
          _meta: { ui: { pagePath: 'pages/index/index' } },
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
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'mcp/page-path-not-absolute' && d.message.includes('a')));
  assert.ok(diags.some((d) => d.rule === 'mcp/page-path-missing' && d.message.includes('b')));
});