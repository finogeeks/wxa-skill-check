import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadProject } from '../src/core/load';
import { MockBackend, SkillSandbox } from '../src/runtime';
import { createTodoBackend } from '../samples/legacy-todo/backend.mock';
import { iface, makeSkill } from './helpers';

const sampleRoot = join(fileURLToPath(new URL('.', import.meta.url)), '../samples/legacy-todo');
const sampleSkill = () => loadProject(sampleRoot).skills[0];

test('示例 Skill：列表 → 新增 → 删除，全流程通过，并带回 OPENID', async () => {
  const backend = createTodoBackend([{ id: 't0', title: '买牛奶', done: false }]);
  const sb = SkillSandbox.create(sampleSkill(), { backend, openid: 'user-1' });

  const list = await sb.call('listTodos');
  assert.equal(list.ok, true);
  assert.match(String(list.result!.content), /买牛奶（id: t0）/);
  assert.equal(list.wxCalls[0].api, 'cloud.callFunction');
  assert.equal(list.wxCalls[0].outcome, 'ok');

  const add = await sb.call('addTodo', { title: '交电费' });
  assert.equal(add.ok, true);
  assert.equal((add.result!.data as any).title, '交电费');

  const del = await sb.call('deleteTodo', { todoId: 't0' });
  assert.equal(del.ok, true);
  assert.equal(backend.calls.length, 3);
});

test('不同 OPENID 的数据互相隔离', async () => {
  const backend = createTodoBackend();
  await SkillSandbox.create(sampleSkill(), { backend, openid: 'a' }).call('addTodo', { title: 'A 的待办' });
  const b = await SkillSandbox.create(sampleSkill(), { backend, openid: 'b' }).call('listTodos');
  assert.equal(b.result!.content, '当前没有待办');
});

test('编造的 id：接口实现抛错 → 记为失败，不会让沙箱崩溃', async () => {
  const sb = SkillSandbox.create(sampleSkill(), { backend: createTodoBackend() });
  const r = await sb.call('deleteTodo', { todoId: 'made-up' });
  assert.equal(r.ok, false);
  assert.equal(r.error!.kind, 'exception');
  assert.match(r.error!.message, /todo not found/);
  assert.equal(r.wxCalls[0].outcome, 'fail');
});

test('缺少必填参数：严格模式下不执行接口', async () => {
  const sb = SkillSandbox.create(sampleSkill(), { backend: createTodoBackend() });
  const r = await sb.call('addTodo', {});
  assert.equal(r.error!.kind, 'invalid_params');
  assert.match(r.error!.message, /title/);
  assert.equal(r.wxCalls.length, 0);
  assert.equal(sb.backend.calls.length, 0);
});

test('参数类型不对 / 多余参数', async () => {
  const sb = SkillSandbox.create(sampleSkill(), { backend: createTodoBackend() });
  const bad = await sb.call('addTodo', { title: 123 });
  assert.equal(bad.error!.kind, 'invalid_params');
  const extra = await sb.call('addTodo', { title: 'x', foo: 1 });
  assert.equal(extra.ok, true);
  assert.ok(extra.warnings.some((w) => w.includes('foo')));
});

test('strictParams=false：非法参数只记警告，仍执行', async () => {
  const sb = SkillSandbox.create(sampleSkill(), { backend: createTodoBackend(), strictParams: false });
  const r = await sb.call('addTodo', {});
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.includes('title')));
});

test('未声明的接口', async () => {
  const sb = SkillSandbox.create(sampleSkill());
  assert.equal((await sb.call('nope')).error!.kind, 'unknown_interface');
});

test('接口已声明但 index.js 没实现', async () => {
  const { skill } = makeSkill({ interfaces: [iface('a')], indexJs: 'module.exports = {}' });
  assert.equal((await SkillSandbox.create(skill).call('a')).error!.kind, 'no_handler');
});

test('同步死循环 → timeout', async () => {
  const { skill } = makeSkill({ interfaces: [iface('spin')], indexJs: 'module.exports = { spin() { while (true) {} } }' });
  const r = await SkillSandbox.create(skill, { timeoutMs: 100 }).call('spin');
  assert.equal(r.error!.kind, 'timeout');
});

test('Promise 永远不 resolve → timeout', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('hang')],
    indexJs: 'module.exports = { hang: () => new Promise(() => {}) }',
  });
  const r = await SkillSandbox.create(skill, { timeoutMs: 100 }).call('hang');
  assert.equal(r.error!.kind, 'timeout');
});

test('权限集之外的 wx API → permission；有权限但没 mock → no_mock', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('sys'), iface('store')],
    indexJs: `module.exports = {
      sys: async () => ({ content: JSON.stringify(wx.getSystemInfoSync()) }),
      store: async () => ({ content: JSON.stringify(wx.getStorage({ key: 'k' })) }),
    }`,
  });
  const r1 = await SkillSandbox.create(skill).call('sys');
  assert.equal(r1.error!.kind, 'permission');
  assert.match(r1.error!.message, /getSystemInfoSync/);

  const r2 = await SkillSandbox.create(skill, { permissions: ['getStorage'] }).call('store');
  assert.equal(r2.error!.kind, 'no_mock');
});

test('backend.mockWx 可以给任意 wx API 加 mock 并自动放行', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('sys')],
    indexJs: `module.exports = { sys: async () => ({ content: wx.getSystemInfoSync().platform }) }`,
  });
  const backend = new MockBackend().mockWx('getSystemInfoSync', () => ({ platform: 'ios' }));
  const r = await SkillSandbox.create(skill, { backend }).call('sys');
  assert.equal(r.result!.content, 'ios');
});

test('isolation=call：模块级状态不跨调用；isolation=session：保留', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('bump')],
    indexJs: `let n = 0; module.exports = { bump: async () => ({ content: String(++n) }) }`,
  });
  const fresh = SkillSandbox.create(skill, { isolation: 'call' });
  assert.equal((await fresh.call('bump')).result!.content, '1');
  assert.equal((await fresh.call('bump')).result!.content, '1');

  const kept = SkillSandbox.create(skill, { isolation: 'session' });
  assert.equal((await kept.call('bump')).result!.content, '1');
  assert.equal((await kept.call('bump')).result!.content, '2');
  kept.close();
});

test('默认禁用 eval / new Function', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('ev')],
    indexJs: `module.exports = { ev: async () => ({ content: String(eval('1+1')) }) }`,
  });
  const r = await SkillSandbox.create(skill).call('ev');
  assert.equal(r.error!.kind, 'exception');
  assert.match(r.error!.message, /code generation|eval/i);
  assert.equal((await SkillSandbox.create(skill, { allowEval: true }).call('ev')).result!.content, '2');
});

test('require：允许目录内相对路径，拒绝 npm 包和目录外路径', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('ok'), iface('npm'), iface('out')],
    files: { 'util.js': 'module.exports = { hi: () => "hi" }' },
    indexJs: `module.exports = {
      ok: async () => ({ content: require('./util').hi() }),
      npm: async () => ({ content: require('lodash').name }),
      out: async () => ({ content: require('../../app.json').pages.length + '' }),
    }`,
  });
  const sb = SkillSandbox.create(skill);
  assert.equal((await sb.call('ok')).result!.content, 'hi');
  assert.equal((await sb.call('npm')).error!.kind, 'permission');
  assert.equal((await sb.call('out')).error!.kind, 'permission');
});

test('返回值规范化与警告', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('str'), iface('nocontent'), iface('undef'), iface('circ')],
    indexJs: `module.exports = {
      str: async () => 'plain text',
      nocontent: async () => ({ data: { a: 1 } }),
      undef: async () => {},
      circ: async () => { const o = {}; o.self = o; return o; },
    }`,
  });
  const sb = SkillSandbox.create(skill);
  assert.deepEqual((await sb.call('str')).result, { content: 'plain text' });
  assert.ok((await sb.call('nocontent')).warnings.some((w) => w.includes('content')));
  assert.ok((await sb.call('undef')).warnings.length > 0);
  assert.equal((await sb.call('circ')).error!.kind, 'unserializable');
});

test('callback 风格的 wx.request，以及 console 日志捕获', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('ping')],
    indexJs: `module.exports = {
      ping: () => new Promise((resolve, reject) => {
        console.log('请求开始', { a: 1 });
        wx.request({
          url: 'https://api.test/ping', method: 'POST', data: { x: 1 },
          success: (res) => resolve({ content: 'pong:' + res.data.echo }),
          fail: (err) => reject(err),
        });
      }),
    }`,
  });
  const backend = new MockBackend().onRequest('https://api.test/ping', (req) => ({ echo: req.data.x }), 'POST');
  const r = await SkillSandbox.create(skill, { backend }).call('ping');
  assert.equal(r.result!.content, 'pong:1');
  assert.equal(r.wxCalls[0].api, 'request');
  assert.equal(r.logs[0].message, '请求开始 {"a":1}');
});

test('未 mock 的云函数 / 请求路由：以 fail 形式返回给接口代码', async () => {
  const { skill } = makeSkill({
    interfaces: [iface('cf')],
    indexJs: `module.exports = { cf: async () => { await wx.cloud.callFunction({ name: 'ghost' }); return { content: 'x' }; } }`,
  });
  const r = await SkillSandbox.create(skill).call('cf');
  assert.equal(r.error!.kind, 'exception');
  assert.match(r.error!.message, /function not found: ghost/);
});
