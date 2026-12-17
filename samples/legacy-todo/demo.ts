import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { loadProject } from '../../src/core/load';
import { SkillSandbox } from '../../src/runtime';
import { createTodoBackend } from './backend.mock';

const root = dirname(fileURLToPath(import.meta.url));
const skill = loadProject(root).skills[0];
const sb = SkillSandbox.create(skill, { backend: createTodoBackend([{ id: 't0', title: '买牛奶', done: false }]) });

await sb.call('listTodos');
await sb.call('addTodo', { title: '交电费' });
await sb.call('addTodo', {});                       // 缺必填参数
await sb.call('deleteTodo', { todoId: 'not-exist' }); // 编造的 id
await sb.call('deleteTodo', { todoId: 't0' });
await sb.call('listTodos');

for (const r of sb.trace) {
  const status = r.ok ? '✔' : `✖ ${r.error!.kind}`;
  console.log(`\n${status}  ${r.interface}(${JSON.stringify(r.params)})  ${r.durationMs}ms`);
  if (r.result) console.log('   content:', String(r.result.content).replace(/\n/g, ' | '));
  if (r.error) console.log('   error  :', r.error.message);
  for (const c of r.wxCalls) console.log(`   wx.${c.api} → ${c.outcome}`);
  for (const w of r.warnings) console.log('   warn   :', w);
}
console.log(`\n后端共收到 ${sb.backend.calls.length} 次调用`);
