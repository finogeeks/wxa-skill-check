import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseCliArgs } from '../src/cli';
import { loadProject } from '../src/core/load';
import { finclipHostAdapter, wechatHostAdapter } from '../src/core/host';
import { runLint } from '../src/lint/run';
import { SkillSandbox } from '../src/runtime';

function writeFinClipSkill(root: string) {
  const skillDir = join(root, 'pkg/demoSkill');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(root, 'app.json'),
    JSON.stringify({
      pages: ['pages/index/index'],
      subPackages: [{ root: 'pkg', independent: true, pages: ['pages/w/index'] }],
      agent: { skills: [{ name: 'demoSkill', path: 'pkg/demoSkill', description: 'FinClip ft 示例' }] },
    }),
  );
  writeFileSync(
    join(skillDir, 'mcp.json'),
    JSON.stringify({
      apis: [{
        name: 'ping',
        description: 'FinClip 宿主 ping 接口，返回 pong 文本。',
        inputSchema: { type: 'object', properties: {} },
      }],
    }),
  );
  writeFileSync(join(skillDir, 'SKILL.md'), '# ping\n\n用户测试连接时 --> ping');
  writeFileSync(
    join(skillDir, 'index.js'),
    `const skill = ft.modelContext.createSkill('pkg/demoSkill');
skill.registerAPI('ping', async () => ({
  content: [{ type: 'text', text: 'pong' }],
}));`,
  );
  return skillDir;
}

test('FinClipHostAdapter 使用 ft.modelContext 命名空间', () => {
  assert.equal(finclipHostAdapter.registrationNamespace, 'ft.modelContext');
  assert.equal(finclipHostAdapter.componentDriftWarning, false);
});

test('--host finclip：ft 原生 fixture lint 无 error', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-ft-'));
  writeFinClipSkill(root);
  const project = loadProject(root, finclipHostAdapter);
  assert.equal(project.host.id, 'finclip');
  const errors = (await runLint(project)).filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0, errors.map((e) => e.message).join('\n'));
});

test('--host finclip：SkillSandbox 执行 ft.modelContext 注册的 ping', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-ft-sb-'));
  writeFinClipSkill(root);
  const skill = loadProject(root, finclipHostAdapter).skills[0];
  const sb = SkillSandbox.create(skill, { host: finclipHostAdapter });
  const rec = await sb.call('ping', {});
  assert.equal(rec.ok, true, rec.error?.message);
  assert.match(JSON.stringify(rec.result?.content), /pong/);
  sb.close();
});

test('默认 WeChat：ft fixture 在沙箱中无法解析 handler（仍用 wx 宿主）', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-ft-wx-'));
  writeFinClipSkill(root);
  const skill = loadProject(root, wechatHostAdapter).skills[0];
  const sb = SkillSandbox.create(skill, { host: wechatHostAdapter });
  const rec = await sb.call('ping', {});
  assert.equal(rec.ok, false);
  sb.close();
});

test('compat/component-drift：WeChat 宿主下原子组件字段产生 warn', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wxa-drift-'));
  const skillDir = join(root, 'pkg/s');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(root, 'app.json'),
    JSON.stringify({
      pages: ['pages/index/index'],
      subPackages: [{ root: 'pkg', independent: true, pages: [] }],
      agent: { skills: [{ name: 's', path: 'pkg/s', description: '漂移测试' }] },
    }),
  );
  writeFileSync(
    join(skillDir, 'mcp.json'),
    JSON.stringify({
      apis: [{
        name: 'show',
        description: '展示卡片接口描述足够长',
        inputSchema: { type: 'object', properties: {} },
        _meta: { ui: { componentPath: 'components/card/index' } },
      }],
      components: [{ path: 'components/card/index', relatedPage: '/pages/index/index' }],
    }),
  );
  writeFileSync(join(skillDir, 'SKILL.md'), '# s');
  writeFileSync(join(skillDir, 'index.js'), 'module.exports = {};');

  const wechatDiags = await runLint(loadProject(root, wechatHostAdapter));
  assert.ok(wechatDiags.some((d) => d.rule === 'compat/component-drift' && d.severity === 'warn'));

  const finclipDiags = await runLint(loadProject(root, finclipHostAdapter));
  assert.ok(!finclipDiags.some((d) => d.rule === 'compat/component-drift'));
});

test('parseCliArgs --host finclip 与未知宿主', () => {
  const ok = parseCliArgs(['--host', 'finclip', '.']);
  assert.equal('error' in ok, false);
  if (!('error' in ok)) assert.equal(ok.host, 'finclip');

  const bad = parseCliArgs(['--host', 'foo']);
  assert.equal('error' in bad, true);
  if ('error' in bad) assert.match(bad.error, /未知宿主/);
});