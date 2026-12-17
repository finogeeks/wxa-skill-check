# 待办清单 SKILL

帮助用户用自然语言管理个人待办。

## 业务流程

用户意图
  ├─ 新增 ──> addTodo
  ├─ 查看 ──> listTodos
  └─ 归档 ──> archiveTodo

addTodo 的参数 title 为待办标题。

## 业务约束

- todoId 必须来自 listTodos 返回的原值，禁止编造。
