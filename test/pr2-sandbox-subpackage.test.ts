import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadProject } from '../src/core/load';
import { wechatHostAdapter } from '../src/core/host';
import { runLint } from '../src/lint/run';
import { MockBackend, SkillSandbox } from '../src/runtime';
import { iface, makeSkill } from './helpers';

test('Issue #4: skill path 在独立分包内（非 root）通过 project/skill-not-independent', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-sub-'));
  const skillDir = join(root, 'pkg/weatherSkill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: ['pages/index/index'],
    subPackages: [{ root: 'pkg', independent: true, pages: ['pages/w/index'] }],
    agent: { skills: [{ name: 'weatherSkill', path: 'pkg/weatherSkill', description: '天气' }] },
  }));
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify({
    apis: [{ name: 'getWeather', description: '查询天气的接口描述足够长', inputSchema: { type: 'object', properties: {} } }],
  }));
  writeFileSync(join(skillDir, 'SKILL.md'), '# 天气');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');

  const diags = await runLint(loadProject(root));
  assert.ok(!diags.some((d) => d.rule === 'project/skill-not-independent'));
});

test('Issue #4: skill path 等于分包 root 仍通过', async () => {
  const { project } = makeSkill({ interfaces: [iface('a')], indexJs: 'module.exports = {}' });
  const diags = await runLint(project);
  assert.ok(!diags.some((d) => d.rule === 'project/skill-not-independent'));
});

test('Issue #4: 不属于任何分包 → project/skill-not-independent', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-sub-miss-'));
  const skillDir = join(root, 'standalone/skill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: [],
    subPackages: [{ root: 'pkg', independent: true, pages: [] }],
    agent: { skills: [{ name: 'skill', path: 'standalone/skill', description: '独立 skill 描述' }] },
  }));
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify({
    apis: [{ name: 'a', description: '接口 a 描述足够长', inputSchema: { type: 'object', properties: {} } }],
  }));
  writeFileSync(join(skillDir, 'SKILL.md'), '# s');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'project/skill-not-independent'));
});

test('Issue #4: 非 independent 分包 → project/skill-not-independent', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-sub-bad-'));
  const skillDir = join(root, 'pkg/skill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: [],
    subPackages: [{ root: 'pkg', independent: false, pages: [] }],
    agent: { skills: [{ name: 'skill', path: 'pkg/skill', description: '分包 skill 描述' }] },
  }));
  writeFileSync(join(skillDir, 'mcp.json'), JSON.stringify({
    apis: [{ name: 'a', description: '接口 a 描述足够长', inputSchema: { type: 'object', properties: {} } }],
  }));
  writeFileSync(join(skillDir, 'SKILL.md'), '# s');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');
  const diags = await runLint(loadProject(root));
  assert.ok(diags.some((d) => d.rule === 'project/skill-not-independent' && d.message.includes('independent')));
});

test('Issue #4: require 分包内 _shared、拒绝同级 Skill 私有目录与分包外', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-req-'));
  const skillA = join(root, 'pkg/skillA');
  const skillB = join(root, 'pkg/skillB');
  const shared = join(root, 'pkg/_shared');
  mkdirSync(join(shared), { recursive: true });
  mkdirSync(skillA, { recursive: true });
  mkdirSync(skillB, { recursive: true });
  writeFileSync(join(shared, 'util.js'), 'module.exports = { tag: "shared" };');
  writeFileSync(join(skillB, 'secret.js'), 'module.exports = { tag: "secret" };');
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: [],
    subPackages: [{ root: 'pkg', independent: true, pages: [] }],
    agent: {
      skills: [
        { name: 'skillA', path: 'pkg/skillA', description: 'skill A 描述' },
        { name: 'skillB', path: 'pkg/skillB', description: 'skill B 描述' },
      ],
    },
  }));
  const mcp = JSON.stringify({
    apis: [
      { name: 'shared', description: 'shared 测试描述足够长', inputSchema: { type: 'object', properties: {} } },
      { name: 'sibling', description: 'sibling 测试描述足够长', inputSchema: { type: 'object', properties: {} } },
      { name: 'outside', description: 'outside 测试描述足够长', inputSchema: { type: 'object', properties: {} } },
    ],
  });
  for (const dir of [skillA, skillB]) {
    writeFileSync(join(dir, 'mcp.json'), mcp);
    writeFileSync(join(dir, 'SKILL.md'), '# s');
  }
  writeFileSync(join(skillA, 'index.js'), `module.exports = {
    shared: async () => ({ content: require('../_shared/util').tag }),
    sibling: async () => ({ content: require('../skillB/secret').tag }),
    outside: async () => ({ content: require('../../app.json').pages.length + '' }),
  };`);
  writeFileSync(join(skillB, 'index.js'), 'module.exports = {};');

  const skill = loadProject(root).skills.find((s) => s.name === 'skillA')!;
  const sb = SkillSandbox.create(skill);
  assert.equal((await sb.call('shared')).result!.content, 'shared');
  assert.equal((await sb.call('sibling')).error!.kind, 'permission');
  assert.equal((await sb.call('outside')).error!.kind, 'permission');
});

test('Issue #3: wx.modelContext.registerAPI 与 createSkill.registerAPI、apis/*.js', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('viaGlobal'), iface('viaSkill'), iface('viaFile')],
    files: {
      'apis/fileApi.js': `module.exports = function register(skill) {
        skill.registerAPI('viaFile', async () => ({
          content: [{ type: 'text', text: 'file' }],
        }));
      };`,
    },
    indexJs: `
      const skill = wx.modelContext.createSkill('./');
      require('./apis/fileApi')(skill);
      skill.registerAPI('viaSkill', async () => ({ content: [{ type: 'text', text: 'skill' }] }));
      wx.modelContext.registerAPI('viaGlobal', async () => ({ content: [{ type: 'text', text: 'global' }] }));
    `,
  });
  const sb = SkillSandbox.create(skill);
  assert.deepEqual((await sb.call('viaGlobal')).result!.content, [{ type: 'text', text: 'global' }]);
  assert.deepEqual((await sb.call('viaSkill')).result!.content, [{ type: 'text', text: 'skill' }]);
  assert.deepEqual((await sb.call('viaFile')).result!.content, [{ type: 'text', text: 'file' }]);
});

test('Issue #3: skill.use 中间件按注册顺序执行', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('ping')],
    indexJs: `
      const order = [];
      const skill = wx.modelContext.createSkill('./');
      skill.use(async (ctx, next) => { order.push('a'); return next(); });
      skill.use(async (ctx, next) => { order.push('b'); return next(); });
      skill.registerAPI('ping', async () => {
        order.push('handler');
        return { content: [{ type: 'text', text: order.join(',') }] };
      });
    `,
  });
  const r = await SkillSandbox.create(skill).call('ping');
  assert.equal(r.ok, true);
  assert.deepEqual(r.result!.content, [{ type: 'text', text: 'a,b,handler' }]);
});

test('Issue #3: 官方返回字段写入 trace；非法 content 产生警告', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('full'), iface('badContent')],
    indexJs: `
      wx.modelContext.registerAPI('full', async () => ({
        isError: false,
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: { x: 1 },
        apiCalls: [{ api: 'wx.request' }],
      }));
      wx.modelContext.registerAPI('badContent', async () => ({
        content: [{ type: 'image', url: 'x' }],
      }));
    `,
  });
  const sb = SkillSandbox.create(skill);
  const good = await sb.call('full');
  assert.equal(good.result!.isError, false);
  assert.deepEqual(good.result!.structuredContent, { x: 1 });
  assert.deepEqual(good.result!.apiCalls, [{ api: 'wx.request' }]);
  const bad = await sb.call('badContent');
  assert.ok(bad.warnings.some((w) => w.includes('content')));
});

test('Issue #3: legacy module.exports 回退并警告', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('legacy')],
    indexJs: `module.exports = { legacy: async () => ({ content: 'old' }) };`,
  });
  const r = await SkillSandbox.create(skill).call('legacy');
  assert.equal(r.ok, true);
  assert.equal(r.result!.content, 'old');
  assert.ok(r.warnings.some((w) => w.includes('module.exports')));
});

test('Issue #6: 白名单内无 mock → no_mock；不在白名单 → permission', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('login'), iface('modal')],
    indexJs: `module.exports = {
      login: async () => { await wx.login({}); return { content: 'x' }; },
      modal: async () => { wx.showModal({}); return { content: 'x' }; },
    };`,
  });
  const r1 = await SkillSandbox.create(skill).call('login');
  assert.equal(r1.error!.kind, 'no_mock');
  assert.match(r1.error!.message, /mockWx/);

  const r2 = await SkillSandbox.create(skill).call('modal');
  assert.equal(r2.error!.kind, 'permission');
  assert.match(r2.error!.message, /白名单/);
});

test('Issue #6: 默认权限来自 HostAdapter 白名单', () => {
  assert.ok(wechatHostAdapter.interfaceJsapiAllowlist.includes('login'));
  assert.ok(wechatHostAdapter.interfaceJsapiAllowlist.includes('getDeviceInfo'));
  assert.ok(wechatHostAdapter.interfaceJsapiAllowlist.length > 20);
});