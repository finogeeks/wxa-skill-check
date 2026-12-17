[English](README.md) | 中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](package.json)

# wxa-skill-check

面向微信小程序 AI 模式 Skill（`mcp.json` + `SKILL.md` + `index.js`）的**无界面、CI 优先**静态检查与本地接口沙箱；**无需**登录微信开发者工具。

将下面整段作为提示交给你的编程助手执行即可：

> Run `curl -fsSL https://raw.githubusercontent.com/finogeeks/wxa-skill-check/main/docs/agent-setup.md`, read all of it, and set it up for me.

用 `wxa-skill-check` 在 CI 中检查，再在 [FinClip](https://www.finclip.com/) 中真实运行。为微信编写的 Skill（`wx.modelContext`）可在 FinClip 上**原样**运行。FinClip Studio **当前没有**应用内 AI 对话面板；在 FinClip 上跑 AI 模式仍需使用 **FinClip App** 作为宿主运行时（不是在 Studio 里聊天或预览 AI）。

## 演示输出（`samples/official-weather`）

静态 lint：

```text
$ npm run demo

> wxa-skill-check@0.1.0 demo
> tsx src/cli.ts samples/official-weather


0 errors, 0 warnings, 0 infos
（加 --llm 可启用 AI 描述评审，需配置 LLM API key — 见下文）
```

接口沙箱：

```text
$ npm run sandbox-demo

> wxa-skill-check@0.1.0 sandbox-demo
> tsx samples/official-weather/demo.ts


✔  getWeather({"city":"上海"})  3ms
   content: [{"type":"text","text":"上海 当前 26°C，晴。"}]
   structured: {"city":"上海","temperatureC":26,"condition":"晴"}
```

## 安装与 CLI

**环境：** Node.js ≥ 18（见 `package.json` 的 `engines.node`）。

| 方式 | 命令 |
|------|------|
| npm，免安装直接运行 | `npx wxa-skill-check <项目根目录>` |
| npm，项目开发依赖 | `npm install -D wxa-skill-check`，再 `npx wxa-skill-check <项目根目录>` |
| npm，全局安装 | `npm install -g wxa-skill-check`，再 `wxa-skill-check <项目根目录>` |
| 备选：业务仓库 git 依赖（跟随未发布的 `main`） | `npm install github:finogeeks/wxa-skill-check#main`，再 `npx wxa-skill-check <项目根目录>` |
| 备选：克隆本仓库（开发） | `git clone https://github.com/finogeeks/wxa-skill-check.git && cd wxa-skill-check && npm ci && npm run build` |
| 备选：不构建直接运行源码 | `npx tsx path/to/wxa-skill-check/src/cli.ts <项目根目录>` |
| 备选：本地 tarball | 在本仓库 `npm pack`，再 `npm install -g ./wxa-skill-check-0.1.0.tgz` |

`wxa-skill-check` 已发布到 [npm](https://www.npmjs.com/package/wxa-skill-check)（`wxa-skill-check@0.1.0`）。在克隆的仓库中执行 `npm run build` 后，可通过 `./dist/cli.js` 调用。

```text
wxa-skill-check [<项目根目录>] [选项]

  -h, --help       用法与退出码
  -v, --version    包版本
  --json           JSON 输出诊断
  --llm            AI 描述评审（需 LLM API key，见下文）
  --model <id>     同 --llm-model
  --llm-model <id> 覆盖模型 id
  --llm-base-url <url>  OpenAI 兼容 API 基址
  --llm-provider <openai-compatible|anthropic>  强制提供商（默认自动）
  --no-cache       不使用 LLM 磁盘缓存
  --host <id>      宿主方言：wechat（默认）或 finclip（`ft.modelContext`）
  --dry-run <文件>  AI 干跑（YAML/JSON 用例；需 LLM API key）
  --eval <文件>     多轮评测（沙箱 + 轨迹断言；需 LLM API key）
  --max-turns <n>  --eval 每用例最大轮数（默认 10）

退出码：
  0 — 无 error 级诊断
  1 — 存在 error 级诊断
  2 — 用法/输入错误（目录不存在、缺少 app.json、JSON 无效、未知选项等）
```

若 `app.json` 未配置 `agent.skills`，CLI 会明确提示（在没有 error 级诊断时仍可能退出 `0`）。

## 静态 lint 规则

规则注册在 `src/lint/rules/`（按 Skill 规则对每个已加载 Skill 执行；项目级规则每个项目执行一次）。官方参考：[接入文档](https://developers.weixin.qq.com/miniprogram/dev/ai/integration.md)、[VALIDATE_RULES V001–V021](https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-validate/references/VALIDATE_RULES.md)。

| 规则 ID | 级别 | 检查内容 | 官方文档 / VALIDATE_RULES |
|---------|------|----------|---------------------------|
| `mcp/missing-description` | error | 接口缺少 `description` | 接入 §3.1 — AI 选接口 |
| `mcp/vague-description` | warn | 接口 `description` 少于 8 个字符 | 工具链最佳实践 |
| `mcp/param-missing-description` | warn | `inputSchema` 参数缺少 `description` | 接入 §3.1 |
| `mcp/unknown-component` | error | `_meta.ui.componentPath` 未在 `components[].path` 中 | V012 |
| `mcp/related-page-required` | error | 绑定组件的接口缺少 `relatedPage` | V015 |
| `mcp/related-page-not-absolute` | error | `components[].relatedPage` 未以 `/` 开头 | V015 |
| `mcp/related-page-missing` | error | `relatedPage` 不是 `app.json` 可路由页面 | V015 / 页面 |
| `mcp/page-path-not-absolute` | error | `_meta.ui.pagePath` 未以 `/` 开头 | V017 |
| `mcp/page-path-missing` | error | `pagePath` 不是 `app.json` 可路由页面 | V017 |
| `compat/component-drift` | warn | Skill 仍使用 FinClip 文档中的原子组件字段（`componentPath`、`components[]`），与微信当前推荐的页面接力（`pagePath`）存在规格漂移 | FinClip / 微信 UI 文档差异 |
| `skillmd/unreferenced-interface` | warn | `SKILL.md` 未提及某已声明接口名 | 接入 — 流程叙述 |
| `skillmd/unknown-interface` | error | `SKILL.md` 引用了 `mcp.json` 中不存在的名称 | 接入 |
| `skillmd/duplicate-param-docs` | info | `SKILL.md` 疑似重复参数说明 | 参数应写在 `mcp.json` |
| `safety/destructive-without-confirm` | warn | 疑似破坏性接口但 `SKILL.md` 未要求确认 | 安全最佳实践 |
| `project/skill-not-independent` | error | Skill 路径不在 `independent: true` 的分包内 | 接入 §2；V001（分包边界） |
| `project/skillmd-filename` | error | 缺少或大小写错误的 `SKILL.md` | V014；接入 §3 |
| `project/missing-index-js` | error | 缺少 `index.js` | 接入 §3 |
| `project/skillmd-size` | error | `SKILL.md` UTF-8 超过 16 000 字节 | V020（体积表） |
| `project/mcp-json-size` | error | `mcp.json` 计费体积超过 24 000（剔除 `outputSchema` 与空白） | V013 |
| `project/agent-skill-description` | error | `agent.skills[]` 缺少非空 `description` | V016 |
| `project/agents-md-size` | error | `agent.instruction` 指向文件超过 10 000 UTF-8 字节 | V020（`AGENTS.md`） |
| `project/agents-md-missing` | error | `agent.instruction` 指向的文件不存在 | 接入 §1 |

**加载阶段诊断**（读入 Skill 时产生；同样出现在 `--json` 中）：

| 规则 ID | 级别 | 检查内容 |
|---------|------|----------|
| `load/missing-file` | error | Skill 目录缺少 `mcp.json` |
| `load/invalid-json` | error | `mcp.json` JSON 无效 |
| `load/legacy-mcp-apis-key` | warn | 使用 `interfaces` / `tools` 而非 `apis` |
| `load/unknown-mcp-key` | error | 未知顶层字段下的接口列表 |
| `load/no-interfaces` | error | 有 `apis`（或旧字段）但未加载到有效 `name` |

## 接口沙箱

在 Node `vm` 中执行**用户自己的** `index.js`，对齐官方注册方式：

- `wx.modelContext.createSkill(skillPath)` → `skill.registerAPI(name, fn)`，可选 `skill.use(middleware)`（按注册顺序包裹每次调用）。
- `wx.modelContext.registerAPI(name, fn)` 注册项目级接口。
- FinClip 原生写法为 `ft.modelContext`；向 `loadProject` / `SkillSandbox.create` 传入 `host: finclipHostAdapter`，或 CLI 使用 `--host finclip`。
- 实现可放在 `apis/*.js`，用 `require` 加载（见 `samples/official-weather/pkg/weatherSkill/index.js`）。

返回值按官方结构规范化：`content` 为 `{ type: 'text', text }[]`，调用轨迹还可记录 `isError`、`structuredContent`、`handoff`、`apiCalls`。旧版 `module.exports = { 接口名: fn }` 仍可用但会警告。

**`require` 边界：** 仅支持相对路径；解析范围限于该 Skill 所在**独立分包 root**（含 `_shared/` 等共享目录），不得进入同级 Skill 私有目录。

**JSAPI 白名单：** 接口上下文中的 `wx.*` 对照官方 [JSAPI_WHITELIST §1（接口侧）](https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-generate/references/JSAPI_WHITELIST.md)。白名单内但未内置 mock 的 API 报 `no_mock`；不在白名单的报 `permission`。

```ts
import { loadProject } from './src/core/load';
import { MockBackend, SkillSandbox } from './src/runtime';

const skill = loadProject('./my-miniprogram').skills[0];
const sb = SkillSandbox.create(skill, {
  backend: new MockBackend().mockWx('request', () => ({ statusCode: 200, data: {} })),
  openid: 'mock-openid',
});
const rec = await sb.call('getWeather', { city: '上海' });
// rec.ok、rec.result.{content,isError,structuredContent,apiCalls}、rec.wxCalls、rec.warnings、rec.durationMs
```

> **注意：** Node `vm` **不是**安全边界。仅用于测试你信任的代码。

Skill 源码直接使用 **`ft.modelContext`** 注册时，请加上 **`--host finclip`**。默认 **`--host wechat`** 检查微信方言，对既有项目行为不变。在微信宿主下，若 Skill 仍依赖 FinClip 文档中的**原子组件**卡片字段，会给出 **`compat/component-drift`** 警告。**`--host`** 同样作用于 **`--dry-run`** / **`--eval`**（项目 IR 与评测沙箱使用所选宿主适配器）。

## 干跑与评测（可选，需自备 API Key）

两种命令读取相同用例文件（`.yaml` / `.yml` / `.json`），基于归一化 Skill IR（`SKILL.md` + `mcp.json` 接口列表）与统一 `LlmClient`。**默认静态 lint 不会调用模型。**

```bash
export OPENAI_API_KEY=...   # 或 LLM_API_KEY / DEEPSEEK_API_KEY / ANTHROPIC_API_KEY
npx wxa-skill-check <项目根> --dry-run cases.yaml
npx wxa-skill-check <项目根> --eval cases.yaml [--max-turns 10]
```

**离线友好：** 未配置任何 LLM API key 时，`--dry-run` / `--eval` 会明确提示已跳过，并以 **`0` 退出**。断言失败仍会退出 `1`。

**`--json`：** 与干跑/评测同时使用时，stdout 为 `{ "lint": [...], "reports": [...] }`；仅 lint 时仍为诊断数组。

用例示例：

```yaml
cases:
  - id: add-todo
    prompt: "添加待办：买牛奶"
    expect:
      api: addTodo
      args:
        title: 买牛奶
  - id: delete-flow
    prompt: "删掉那条待办"
    expect:
      calls:
        - api: listTodos
        - api: deleteTodo
      provenance:
        todoId: 0
      mustSucceed: true
    mocks:
      cloudFunctions:
        todo:
          when:
            - match: { action: list }
              result: { items: [{ id: "t1", title: "x" }] }
```

| 模式 | 行为 |
|------|------|
| **`--dry-run`** | 每用例一轮：模型选择 `api` 与 `args`；校验 `expect.api` 与 `inputSchema`；输出确定性通过/误判报告。 |
| **`--eval`** | 多轮：模型 → `SkillSandbox`（可用例 `mocks`）→ 工具结果回灌，直至 `{"done":true}` 或达到 `--max-turns`。断言调用顺序、参数模式、参数溯源与沙箱成败。 |

编程接口：`src/eval` 导出 `runDryRun` / `runEval`，测试中可注入 `ScriptedLlm`。

## LLM 配置（`--llm`、`--dry-run`、`--eval`）

**wxa-skill-check 与厂商无关。** `createLlmClient()` 同时服务 `--llm`、`--dry-run` 与 `--eval`。默认走 **OpenAI 兼容** `POST /chat/completions`（`OpenAICompatibleClient`）；设置 `ANTHROPIC_API_KEY` 或 `--llm-provider anthropic` 时可选用 Anthropic。

| 环境变量（自动检测时按序） | 默认值 |
|---------------------------|--------|
| `LLM_API_KEY` + `LLM_BASE_URL` + `LLM_MODEL` | 自定义端点需三项齐全 |
| `OPENAI_API_KEY` | `OPENAI_BASE_URL` → `https://api.openai.com/v1`，`OPENAI_MODEL` → `gpt-4o-mini` |
| `DEEPSEEK_API_KEY` | `DEEPSEEK_BASE_URL` → `https://api.deepseek.com/v1`，`DEEPSEEK_MODEL` → `deepseek-chat` |
| `ANTHROPIC_API_KEY` | 模型 `claude-sonnet-5-5`（或 `LLM_MODEL` / `WXA_SKILL_CHECK_MODEL` / `--llm-model`） |

CLI：`--llm-model`、`--llm-base-url`、`--llm-provider`；`--model` 为 `--llm-model` 别名。`--no-cache` 关闭磁盘缓存（`<项目根>/.wxa-skill-check-cache/`）。

**`--llm` 发送内容：** 每个 Skill 一次请求，含 `SKILL.md`（截断 6000 字符）与 `mcp.json` 接口摘要。**不会**发送 `index.js`，除非其文字出现在 `SKILL.md` 或 `mcp.json` 中。

**级别：** `llm/description-quality` 最高 `warn`，单独不改变退出码。测试可用 `ScriptedLlm`；扩展可实现 `LlmClient`。两种 HTTP 客户端均有 stub `fetch` 单测；`--llm`、`--dry-run`、`--eval` 已对 OpenAI 兼容端点完成真实 API 验证。

## CI 用法

默认静态检查**不需要**任何密钥。GitHub Actions 示例（从 npm 安装；若要跟随未发布的 `main`，改用 `npm install github:finogeeks/wxa-skill-check#main`）：

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: '20'

- name: Install wxa-skill-check
  run: npm install -D wxa-skill-check

- name: Lint Mini Program skills
  run: npx wxa-skill-check . --json > wxa-skill-check.json

- name: Upload lint report
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: wxa-skill-check-diagnostics
    path: wxa-skill-check.json
```

本仓库在 `.github/workflows/ci.yml` 中对 Node 18/20/22 运行 `typecheck` 与 `test`。**没有** `--sarif` 选项。

可选 `--llm` / `--dry-run` / `--eval` 需在作业环境中配置模型 API key（见上表）。

## 与微信官方工具链的关系

[wechat-miniprogram/ai-mode-skills](https://github.com/wechat-miniprogram/ai-mode-skills) 提供 **`wxa-skills-generate`**、**`wxa-skills-validate`**、**`wxa-skills-eval`** 等能力。**wxa-skill-check** 不替代它们，而是补充**无登录、可进 CI** 的静态检查与**本地 VM 沙箱**，便于在 PR 阶段卡住问题并调试 `registerAPI` 实现。

## 开发本仓库

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run demo
npm run sandbox-demo
```