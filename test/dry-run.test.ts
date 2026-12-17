import assert from 'node:assert/strict';
import test from 'node:test';
import { ScriptedLlm } from '../src/llm/scripted';
import { runDryRun } from '../src/eval/dry-run';
import { formatReportJson, formatReportText } from '../src/eval/report';
import { iface, makeSkill } from './helpers';

const okReply = JSON.stringify({ api: 'addTodo', args: { title: '买牛奶' } });
const badApiReply = JSON.stringify({ api: 'listTodos', args: {} });
const badArgsReply = JSON.stringify({ api: 'addTodo', args: {} });

test('dry-run: pass case with mocked model', async () => {
  const { project } = makeSkill({
    interfaces: [iface('addTodo', { title: { type: 'string' } }, ['title'])],
    indexJs: `module.exports = { addTodo: async ({ title }) => ({ content: title }) };`,
  });
  const llm = new ScriptedLlm([okReply]);
  const report = await runDryRun(project, [
    { id: 't1', prompt: '添加待办：买牛奶', expect: { api: 'addTodo', args: { title: '买牛奶' } } },
  ], { llm });
  assert.equal(report.passed, 1);
  assert.equal(report.total, 1);
  assert.equal(llm.requests.length, 1);
});

test('dry-run: wrong interface mis-pick', async () => {
  const { project } = makeSkill({
    interfaces: [
      iface('addTodo', { title: { type: 'string' } }, ['title']),
      iface('listTodos'),
    ],
    indexJs: `module.exports = { addTodo: async () => ({}), listTodos: async () => ({}) };`,
  });
  const report = await runDryRun(
    project,
    [{ id: 't2', prompt: '添加', expect: { api: 'addTodo' } }],
    { llm: new ScriptedLlm([badApiReply]) },
  );
  assert.equal(report.passed, 0);
  assert.match(report.cases[0]!.assertionFailures.join(' '), /期望接口 addTodo/);
  assert.equal(report.cases[0]!.chosenApi, 'listTodos');
});

test('dry-run: invalid inputSchema arguments', async () => {
  const { project } = makeSkill({
    interfaces: [iface('addTodo', { title: { type: 'string' } }, ['title'])],
    indexJs: `module.exports = { addTodo: async () => ({}) };`,
  });
  const report = await runDryRun(
    project,
    [{ id: 't3', prompt: '添加', expect: { api: 'addTodo' } }],
    { llm: new ScriptedLlm([badArgsReply]) },
  );
  assert.equal(report.passed, 0);
  assert.ok(report.cases[0]!.argumentErrors.some((m) => /缺少必填参数 title/.test(m)));
});

test('dry-run: deterministic report bytes', async () => {
  const { project } = makeSkill({
    interfaces: [iface('addTodo', { title: { type: 'string' } }, ['title'])],
    indexJs: `module.exports = { addTodo: async () => ({}) };`,
  });
  const case_ = { id: 't4', prompt: '添加待办：买牛奶', expect: { api: 'addTodo', args: { title: '买牛奶' } } };
  const llm1 = new ScriptedLlm([okReply]);
  const llm2 = new ScriptedLlm([okReply]);
  const a = formatReportText(await runDryRun(project, [case_], { llm: llm1 }));
  const b = formatReportText(await runDryRun(project, [case_], { llm: llm2 }));
  assert.equal(a, b);
  const j1 = formatReportJson(await runDryRun(project, [case_], { llm: new ScriptedLlm([okReply]) }));
  const j2 = formatReportJson(await runDryRun(project, [case_], { llm: new ScriptedLlm([okReply]) }));
  assert.equal(j1, j2);
  assert.doesNotMatch(j1, /\d{4}-\d{2}-\d{2}/);
});