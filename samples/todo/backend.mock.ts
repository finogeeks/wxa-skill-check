import { MockBackend } from '../../src/runtime';

export interface Todo { id: string; title: string; done: boolean }

/** 内存版的 "todo" 云函数：每个 OPENID 一份独立数据 */
export function createTodoBackend(seed: Todo[] = []) {
  const byUser = new Map<string, Todo[]>();
  let n = 0;
  return new MockBackend().onCloudFunction('todo', (data, { OPENID }) => {
    if (!byUser.has(OPENID)) byUser.set(OPENID, seed.map((t) => ({ ...t })));
    const list = byUser.get(OPENID)!;
    switch (data.action) {
      case 'add': {
        const t = { id: `t${++n}`, title: data.title, done: false };
        list.push(t);
        return t;
      }
      case 'list':
        return { items: list };
      case 'delete': {
        const i = list.findIndex((t) => t.id === data.todoId);
        if (i < 0) throw new Error(`todo not found: ${data.todoId}`);
        list.splice(i, 1);
        return { ok: true };
      }
      default:
        throw new Error(`unknown action ${data.action}`);
    }
  });
}
