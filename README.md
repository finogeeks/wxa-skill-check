# wxa-skill-check

微信小程序 Skill 的开发工具：**lint**（静态规则 + 可选 AI 评审）和**接口沙箱**（评测框架的执行层）。

    npm install
    npm test                           # 单元测试
    npm run build                      # 编译 CLI 到 dist/
    npm run demo                       # 对 samples/official-weather 跑静态 lint
    npm run sandbox-demo               # 在沙箱里调用示例接口，打印调用轨迹
    npm run lint -- <项目根目录>         # 对你自己的项目跑 lint（--json 输出 JSON）

## CLI 选项

| 选项 | 说明 |
|------|------|
| `-h`, `--help` | 用法与退出码 |
| `-v`, `--version` | 包版本 |
| `--json` | JSON 格式输出诊断 |
| `--llm` | 启用 AI 描述评审（需 `ANTHROPIC_API_KEY`） |
| `--model <id>` | 模型 id（默认 `claude-sonnet-5-5`；或环境变量 `WXA_SKILL_CHECK_MODEL`） |
| `--no-cache` | 不读写 AI 评审缓存 |

退出码：`0` 无 error；`1` 有 error 级诊断；`2` 用法或输入错误。

发布后可通过 `npx wxa-skill-check <项目根>` 运行（本仓库保持私有，不发布到 npm；本地可用 `npm pack` 安装）。

## 在 GitHub Actions 中使用

在小程序仓库的检查步骤中安装并运行（默认静态路径不需要密钥）：

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: '20'
    cache: npm

# 若 checker 以 git 依赖或 npm 包形式提供，替换为对应安装方式
- name: Install wxa-skill-check
  run: npm install github:finogeeks/wxa-skill-check#main
  # 或: npm install wxa-skill-check@0.1.0  # 公开发布后

- name: Lint Mini Program skills
  run: npx wxa-skill-check . --json > wxa-skill-check.json

- name: Upload lint report
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: wxa-skill-check-diagnostics
    path: wxa-skill-check.json
```

可选 AI 评审需单独配置 `ANTHROPIC_API_KEY` 并加上 `--llm`；未实现 SARIF 输出，请勿使用 `--sarif`。

## AI 描述评审（可选）

    export ANTHROPIC_API_KEY=...
    npm run lint -- <项目根目录> --llm [--model <模型名>] [--no-cache]

- 默认模型 `claude-sonnet-5-5`，可用 `--model` 或环境变量 `WXA_SKILL_CHECK_MODEL` 覆盖。
- 每个 Skill 只发一次请求（所有接口放在一起评审，才能判断接口之间的边界冲突）。
- 结果缓存在 `<项目根>/.wxa-skill-check-cache/`；AI 评审最高只给 warn，不影响退出码。
- 想换模型厂商：实现 `src/llm/types.ts` 里的 `LlmClient` 即可。

## 接口沙箱

```ts
import { loadProject } from './src/core/load';
import { MockBackend, SkillSandbox } from './src/runtime';

const skill = loadProject('./my-miniprogram').skills[0];
const backend = new MockBackend()
  .onCloudFunction('todo', (data, { OPENID }) => ({ /* ... */ }))
  .onRequest(/api\.example\.com/, (req) => ({ /* ... */ }))
  .mockWx('getSystemInfoSync', () => ({ platform: 'ios' }));

const sb = SkillSandbox.create(skill, { backend, openid: 'user-1' });
const rec = await sb.call('addTodo', { title: '买牛奶' });
// rec: { ok, result, error{kind,message}, wxCalls[], logs[], warnings[], durationMs }
// sb.trace：所有调用记录；backend.calls：后端收到的所有请求
```

沙箱做了什么：每次调用一个独立的 `vm` 上下文；注入 mock 的 `wx`（`cloud.callFunction` 自动带 OPENID，
`request` 同时支持 callback 和 Promise 风格）；按 mcp.json 校验参数；同步死循环和 Promise 悬挂都会超时；
`require` 只允许 Skill 目录内的相对路径；默认禁用 `eval`；返回值经过序列化检查，缺 `content` 会给警告。

> ⚠️ Node 的 `vm` 不是安全边界。它用来测试**你自己的**代码，不要拿来运行不可信的代码。

## 假设清单（拿到官方规范后逐项核对）

| 假设 | 在哪改 |
|---|---|
| mcp.json 的字段名（`apis`、`_meta.ui`、components / relatedPage）与各宿主 JSAPI、体积上限 | `src/core/host/wechat.ts`（`WeChatHostAdapter`） |
| index.js 的导出形态 `module.exports = { 接口名: async (params) => ({content, data}) }` | `src/runtime/sandbox.ts` 的 `handler()` |
| interface 上下文的 wx 权限集 | `WeChatHostAdapter.interfaceJsapiAllowlist`（官方 JSAPI_WHITELIST §1） |
| 接口上下文是否跨调用保留状态（默认按"每次全新"，更严格） | `SandboxOptions.isolation` |
| 运行时是否禁用 eval | `SandboxOptions.allowEval` |
| 接口返回里 `content` 字段的含义（官方文档提到它对 AI 决策权重最高） | `normalizeResult()` |

## 尚未验证的部分

- `AnthropicClient` 只用 stub 的 `fetch` 验证了请求格式和响应解析，**没有真实调用过 API**。
- 沙箱只实现了"接口"上下文；组件、实时动态组件两个上下文还没做。