// 示例原子接口实现。
// ⚠️ 导出形态为假设：module.exports = { 接口名: async (params) => ({ content, data }) }
async function call(action, data) {
  const res = await wx.cloud.callFunction({ name: 'todo', data: { action, ...data } });
  return res.result;
}

module.exports = {
  async addTodo({ title }) {
    const todo = await call('add', { title });
    return { content: `已添加待办「${title}」（id: ${todo.id}）`, data: todo };
  },

  async listTodos() {
    const { items } = await call('list', {});
    const lines = items.map((t) => `${t.done ? '✓' : '○'} ${t.title}（id: ${t.id}）`);
    return { content: items.length ? lines.join('\n') : '当前没有待办', data: { items } };
  },

  async deleteTodo({ todoId }) {
    await call('delete', { todoId });
    return { content: `已删除待办 ${todoId}` };
  },
};
