import assert from 'node:assert/strict';
import test from 'node:test';
import { ScriptedLlm } from '../src/llm/scripted';
import { runEval } from '../src/eval/eval';
import { formatReportText } from '../src/eval/report';
import { iface, makeSkill } from './helpers';

const indexJs = `
async function call(action, data) {
  const res = await wx.cloud.callFunction({ name: 'todo', data: { action, ...data } });
  return res.result;
}
module.exports = {
  async addTodo({ title }) {
    const todo = await call('add', { title });
    return { content: \`added \${title}\`, data: todo };
  },
  async listTodos() {
    const { items } = await call('list', {});
    return { content: JSON.stringify(items), data: { items } };
  },
  async deleteTodo({ todoId }) {
    await call('delete', { todoId });
    return { content: \`deleted \${todoId}\` };
  },
};
`;

test('eval: multi-turn sandbox loop passes trace assertions', async () => {
  const { project } = makeSkill({
    interfaces: [
      iface('addTodo', { title: { type: 'string' } }, ['title']),
      iface('listTodos'),
    ],
    indexJs,
  });
  const llm = new ScriptedLlm([
    JSON.stringify({ api: 'addTodo', args: { title: '买牛奶' } }),
    JSON.stringify({ done: true }),
  ]);
  const report = await runEval(
    project,
    [
      {
        id: 'multi',
        prompt: '加一条待办买牛奶',
        expect: {
          calls: [{ api: 'addTodo', args: { title: '买牛奶' } }],
          mustSucceed: true,
        },
        mocks: {
          cloudFunctions: {
            todo: {
              when: [
                { match: { action: 'add' }, result: { id: 't-new', title: '买牛奶' } },
                { match: { action: 'list' }, result: { items: [] } },
              ],
            },
          },
        },
      },
    ],
    { llm },
  );
  assert.equal(report.passed, 1);
  assert.equal(llm.requests.length, 2);
});

test('eval: parameter provenance failure', async () => {
  const { project } = makeSkill({
    interfaces: [iface('listTodos'), iface('deleteTodo', { todoId: { type: 'string' } }, ['todoId'])],
    indexJs,
  });
  const llm = new ScriptedLlm([
    JSON.stringify({ api: 'listTodos', args: {} }),
    JSON.stringify({ api: 'deleteTodo', args: { todoId: 'hallucinated-id' } }),
    JSON.stringify({ done: true }),
  ]);
  const report = await runEval(
    project,
    [
      {
        id: 'prov',
        prompt: '删除那条待办',
        expect: {
          calls: [{ api: 'listTodos' }, { api: 'deleteTodo' }],
          provenance: { todoId: 0 },
        },
        mocks: {
          cloudFunctions: {
            todo: {
              when: [
                { match: { action: 'list' }, result: { items: [{ id: 'real-id', title: 'x' }] } },
                { match: { action: 'delete' }, result: {} },
              ],
            },
          },
        },
      },
    ],
    { llm },
  );
  assert.equal(report.passed, 0);
  assert.ok(report.cases[0]!.assertionFailures.some((m) => /provenance/.test(m)));
});

test('eval: deterministic per-case report', async () => {
  const { project } = makeSkill({
    interfaces: [iface('listTodos')],
    indexJs: `module.exports = { listTodos: async () => ({ content: '[]' }) };`,
  });
  const case_ = {
    id: 'det',
    prompt: '列出',
    expect: { api: 'listTodos', mustSucceed: true },
    mocks: { cloudFunctions: { todo: { result: { items: [] } } } },
  };
  const mk = () =>
    runEval(project, [case_], {
      llm: new ScriptedLlm([JSON.stringify({ api: 'listTodos', args: {} }), JSON.stringify({ done: true })]),
    });
  const a = formatReportText(await mk());
  const b = formatReportText(await mk());
  assert.equal(a, b);
});