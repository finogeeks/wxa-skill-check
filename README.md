English | [中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](package.json)

# wxa-skill-check

Headless, CI-first checker and local tester for WeChat Mini Program AI-mode Skills (`mcp.json` + `SKILL.md` + `index.js`) — no WeChat DevTools login required.

> Run `curl -fsSL https://raw.githubusercontent.com/finogeeks/wxa-skill-check/main/docs/agent-setup.md`, read all of it, and set it up for me.

Check in CI with `wxa-skill-check`, then run it for real in [FinClip](https://www.finclip.com/). Skills written for WeChat (`wx.modelContext`) can run unchanged on FinClip. FinClip Studio does not provide an in-app AI chat panel today; exercising AI-mode skills on FinClip still uses the FinClip App as the host runtime (not Studio chat/preview).

## Demo output (`samples/official-weather`)

Static lint:

```text
$ npm run demo

> wxa-skill-check@0.1.1 demo
> tsx src/cli.ts samples/official-weather


0 errors, 0 warnings, 0 infos
（加 --llm 可启用 AI 描述评审，需配置 LLM API key — 见下文）
```

Interface sandbox:

```text
$ npm run sandbox-demo

> wxa-skill-check@0.1.1 sandbox-demo
> tsx samples/official-weather/demo.ts


✔  getWeather({"city":"上海"})  3ms
   content: [{"type":"text","text":"上海 当前 26°C，晴。"}]
   structured: {"city":"上海","temperatureC":26,"condition":"晴"}
```

## Install and CLI

**Requirements:** Node.js ≥ 18 (`engines.node` in `package.json`).

| How | Command |
|-----|---------|
| npm, no install | `npx wxa-skill-check <project-root>` |
| npm, project dev dependency | `npm install -D wxa-skill-check` then `npx wxa-skill-check <project-root>` |
| npm, global | `npm install -g wxa-skill-check` then `wxa-skill-check <project-root>` |
| Fallback: git dependency (tracks unreleased `main`) | `npm install github:finogeeks/wxa-skill-check#main` then `npx wxa-skill-check <project-root>` |
| Fallback: clone this repo (dev) | `git clone https://github.com/finogeeks/wxa-skill-check.git && cd wxa-skill-check && npm ci && npm run build` |
| Fallback: run source without build | `npx tsx path/to/wxa-skill-check/src/cli.ts <project-root>` |
| Fallback: packed tarball | `npm pack` in this repo, then `npm install -g ./wxa-skill-check-0.1.1.tgz` |

`wxa-skill-check` is published on [npm](https://www.npmjs.com/package/wxa-skill-check) (`wxa-skill-check@0.1.1`). The binary is `./dist/cli.js` in a clone after `npm run build`.

```text
wxa-skill-check [<project-root>] [options]

  -h, --help       Usage and exit codes
  -v, --version    Package version
  --json           Diagnostics as JSON
  --llm            AI description review (needs an LLM API key; see below)
  --model <id>     Alias for --llm-model
  --llm-model <id> Override model id
  --llm-base-url <url>  OpenAI-compatible API base (overrides env)
  --llm-provider <openai-compatible|anthropic>  Force provider (default: auto)
  --no-cache       Skip on-disk LLM cache
  --host <id>      Host dialect: wechat (default) or finclip (`ft.modelContext`)
  --dry-run <file> AI dry-run on YAML/JSON cases (needs an LLM API key)
  --eval <file>    Multi-turn eval in sandbox (needs an LLM API key)
  --max-turns <n>  Max model turns per eval case (default 10)

Exit codes:
  0 — no error-level diagnostics
  1 — at least one error-level diagnostic
  2 — usage/input failure (missing directory, missing app.json, invalid JSON, unknown flag, etc.)
```

If `app.json` has no `agent.skills` entries, the CLI prints an explicit notice (still exits `0` when there are no error-level diagnostics).

## Static lint rules

Rules registered under `src/lint/rules/` (per-skill rules run for each loaded skill; project rules run once per project). Official WeChat references: [integration guide](https://developers.weixin.qq.com/miniprogram/dev/ai/integration.md), [VALIDATE_RULES V001–V021](https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-validate/references/VALIDATE_RULES.md).

| Rule ID | Severity | What it checks | WeChat doc / VALIDATE_RULES |
|---------|----------|----------------|----------------------------|
| `mcp/missing-description` | error | Interface has no `description` | Integration §3.1 — AI routing |
| `mcp/vague-description` | warn | Interface `description` shorter than 8 characters | Toolkit best practice |
| `mcp/param-missing-description` | warn | Parameter in `inputSchema` missing `description` | Integration §3.1 |
| `mcp/unknown-component` | error | `_meta.ui.componentPath` not listed in `components[].path` | V012 |
| `mcp/related-page-required` | error | Component used by an interface but `relatedPage` missing | V015 |
| `mcp/related-page-not-absolute` | error | `components[].relatedPage` does not start with `/` | V015 |
| `mcp/related-page-missing` | error | `relatedPage` not a routable page in `app.json` | V015 / pages |
| `mcp/page-path-not-absolute` | error | `_meta.ui.pagePath` does not start with `/` | V017 |
| `mcp/page-path-missing` | error | `pagePath` not a routable page in `app.json` | V017 |
| `compat/component-drift` | warn | Skill uses FinClip-style 原子组件 fields (`componentPath`, `components[]`) while WeChat’s current docs emphasize page relay (`pagePath`) | FinClip vs WeChat UI spec drift |
| `skillmd/unreferenced-interface` | warn | Declared interface name never mentioned in `SKILL.md` | Integration — skill narrative |
| `skillmd/unknown-interface` | error | `SKILL.md` references a name not in `mcp.json` | Integration |
| `skillmd/duplicate-param-docs` | info | `SKILL.md` likely duplicates parameter docs | Keep params in `mcp.json` |
| `safety/destructive-without-confirm` | warn | Destructive-looking interface without nearby confirm text in `SKILL.md` | Safety best practice |
| `project/skill-not-independent` | error | Skill path not under an `independent: true` subpackage | Integration §2; V001 (subpackage boundary) |
| `project/skillmd-filename` | error | Missing or wrong-case `SKILL.md` | V014; integration §3 |
| `project/missing-index-js` | error | Missing `index.js` | Integration §3 |
| `project/skillmd-size` | error | `SKILL.md` UTF-8 bytes > 16 000 | V020 (size table) |
| `project/mcp-json-size` | error | `mcp.json` billed size > 24 000 (strips `outputSchema` + whitespace) | V013 |
| `project/agent-skill-description` | error | `agent.skills[]` entry missing non-empty `description` | V016 |
| `project/agents-md-size` | error | `agent.instruction` file exceeds 10 000 UTF-8 bytes | V020 (`AGENTS.md`) |
| `project/agents-md-missing` | error | `agent.instruction` points to a missing file | Integration §1 |

**Load-time diagnostics** (emitted while reading skills; not separate `Rule` modules but appear in `--json` output):

| Rule ID | Severity | What it checks |
|---------|----------|----------------|
| `load/missing-file` | error | Skill directory missing `mcp.json` |
| `load/invalid-json` | error | `mcp.json` is not valid JSON |
| `load/legacy-mcp-apis-key` | warn | Uses `interfaces` / `tools` instead of `apis` |
| `load/unknown-mcp-key` | error | API-like array under an unknown top-level key |
| `load/no-interfaces` | error | `apis` (or legacy list) present but no valid `name` entries loaded |

## Interface sandbox

The sandbox executes **your** skill’s `index.js` in Node’s `vm` module. It mirrors the official registration model:

- `wx.modelContext.createSkill(skillPath)` → `skill.registerAPI(name, fn)` and optional `skill.use(middleware)` (middleware runs in registration order around each handler).
- `wx.modelContext.registerAPI(name, fn)` for project-level APIs.
- FinClip-native sources use the same shape with `ft.modelContext`; pass `host: finclipHostAdapter` to `loadProject` / `SkillSandbox.create` (or run the CLI with `--host finclip`).
- Implementations may live in `apis/*.js` and be loaded via `require` (see `samples/official-weather/pkg/weatherSkill/index.js`).

Return values are normalized to the official shape: `content` as `{ type: 'text', text }[]`, plus optional `isError`, `structuredContent`, `handoff`, and `apiCalls` recorded on the call trace. Legacy `module.exports = { apiName: fn }` still works with a warning.

**`require` boundary:** relative `require` only; resolution stays inside the skill’s **independent subpackage root** (including shared folders such as `_shared/`), not inside a sibling skill’s private directory.

**JSAPI allowlist:** interface-context `wx.*` calls are checked against the official [JSAPI_WHITELIST §1 (interface side)](https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-generate/references/JSAPI_WHITELIST.md). Allowlisted APIs without a built-in mock report `no_mock`, not `permission`. Disallowed APIs report `permission`.

```ts
import { loadProject } from './src/core/load';
import { MockBackend, SkillSandbox } from './src/runtime';

const skill = loadProject('./my-miniprogram').skills[0];
const sb = SkillSandbox.create(skill, {
  backend: new MockBackend().mockWx('request', () => ({ statusCode: 200, data: {} })),
  openid: 'mock-openid',
});
const rec = await sb.call('getWeather', { city: '上海' });
// rec.ok, rec.result.{content,isError,structuredContent,apiCalls}, rec.wxCalls, rec.warnings, rec.durationMs
```

> **Warning:** Node `vm` is **not** a security boundary. Use the sandbox only to test code you trust.

Use **`--host finclip`** when a skill registers APIs with **`ft.modelContext`** (FinClip-native source). Default **`--host wechat`** checks the WeChat dialect and is unchanged for existing projects. On the WeChat host, **`compat/component-drift`** warns if a skill still relies on 原子组件 card fields documented on FinClip instead of WeChat’s page-relay `pagePath`. The same **`--host`** applies to **`--dry-run`** and **`--eval`** (project IR + eval sandbox use the selected adapter).

## Dry-run and eval (optional, needs your API key)

Both commands read the same case file format (`.yaml`, `.yml`, or `.json`). They use the normalized skill IR (`SKILL.md` + interface list from `mcp.json`) and the shared `LlmClient` abstraction. **Default static lint does not call a model.**

```bash
export OPENAI_API_KEY=...      # or LLM_API_KEY / DEEPSEEK_API_KEY / ANTHROPIC_API_KEY
npx wxa-skill-check <project-root> --dry-run cases.yaml
npx wxa-skill-check <project-root> --host finclip --eval cases.yaml [--max-turns 10]
```

**Offline-safe:** if **no** LLM API key is configured, `--dry-run` / `--eval` print a clear skip notice and **exit `0`** (CI is not failed for a missing key). Failed assertions still exit `1`.

**`--json`:** when dry-run or eval is requested, stdout is `{ "lint": [...], "reports": [...] }`. Lint-only `--json` still prints a diagnostics array.

Example case (`cases.yaml`):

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
        todoId: 0   # must appear in prompt or prior tool output (call index)
      mustSucceed: true
    mocks:
      cloudFunctions:
        todo:
          when:
            - match: { action: list }
              result: { items: [{ id: "t1", title: "x" }] }
            - match: { action: delete }
              result: {}
```

| Mode | What it does |
|------|----------------|
| **`--dry-run`** | One model turn per case: pick `api` + `args`; checks `expect.api` and `inputSchema` validity; deterministic pass/mis-pick report. |
| **`--eval`** | Multi-turn loop: model → `SkillSandbox` (with case `mocks`) → tool output back to model until `{"done":true}` or `--max-turns`. Asserts call order, schema, provenance, and sandbox success. |

Programmatic API: `runDryRun(project, cases, { llm })` and `runEval(project, cases, { llm, maxTurns })` from `src/eval` (inject `ScriptedLlm` in tests).

## LLM configuration (`--llm`, `--dry-run`, `--eval`)

**wxa-skill-check is LLM-neutral.** The same `createLlmClient()` factory powers `--llm`, `--dry-run`, and `--eval`. Default protocol is **OpenAI-compatible** `POST /chat/completions` (`OpenAICompatibleClient`); **Anthropic** is optional when `ANTHROPIC_API_KEY` is set or `--llm-provider anthropic` is passed.

| Env (first match wins when auto-detecting) | Defaults |
|--------------------------------------------|----------|
| `LLM_API_KEY` + `LLM_BASE_URL` + `LLM_MODEL` | (none — you set all three for a custom endpoint) |
| `OPENAI_API_KEY` | `OPENAI_BASE_URL` → `https://api.openai.com/v1`, `OPENAI_MODEL` → `gpt-4o-mini` |
| `DEEPSEEK_API_KEY` | `DEEPSEEK_BASE_URL` → `https://api.deepseek.com/v1`, `DEEPSEEK_MODEL` → `deepseek-chat` |
| `ANTHROPIC_API_KEY` | model `claude-sonnet-5-5` (or `LLM_MODEL` / `WXA_SKILL_CHECK_MODEL` / `--llm-model`) |

CLI overrides: `--llm-model`, `--llm-base-url`, `--llm-provider`. Legacy `--model` is an alias for `--llm-model`. Disable disk cache with `--no-cache`; cache directory: `<project-root>/.wxa-skill-check-cache/`.

**What is sent (`--llm`):** For each skill, one LLM request with that skill’s `SKILL.md` (truncated to 6000 characters) and JSON summaries of all interfaces from `mcp.json`. **No** `index.js` unless its text appears in `SKILL.md` or `mcp.json`.

**Severity:** LLM findings use `llm/description-quality` (max `warn`; they do not change the exit code by themselves).

**Extension:** implement `LlmClient` in `src/llm/types.ts` or pass a custom client in tests via `ScriptedLlm`.

Unit tests stub `fetch` for both clients. Live `--llm`, `--dry-run`, and `--eval` runs were verified against an OpenAI-compatible endpoint.

## CI usage

Default static lint needs **no secrets**. Example GitHub Actions steps (install from npm; to track unreleased `main`, use `npm install github:finogeeks/wxa-skill-check#main` instead):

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

This repo runs `npm run typecheck` and `npm test` on Node 18/20/22 in `.github/workflows/ci.yml`. There is **no** `--sarif` output flag.

Optional `--llm` / `--dry-run` / `--eval` need a model API key in the job environment (see table above).

## How this complements the official WeChat toolkit

[wechat-miniprogram/ai-mode-skills](https://github.com/wechat-miniprogram/ai-mode-skills) provides **`wxa-skills-generate`**, **`wxa-skills-validate`**, and **`wxa-skills-eval`** inside the WeChat ecosystem. **wxa-skill-check** does not replace them. It adds a **headless, zero-login** static checker and a **local VM sandbox** so you can gate pull requests in CI and exercise `registerAPI` handlers without opening WeChat DevTools.

## Develop

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run demo
npm run sandbox-demo
```