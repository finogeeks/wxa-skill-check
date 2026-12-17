# wxa-skill-check: working plan

Status: private repo. It goes public only when Fino asks. Nothing is tagged, released or published to npm without Fino's Go.

License: **MIT, copyright FinoGeeks** (Fino's decision, 2026-12-17). It is added in #10 (Phase 2).

Goal: a headless, CI-first checker and local tester for WeChat Mini Program AI-mode Skills (mcp.json + SKILL.md + index.js). It should run in CI with no WeChat DevTools login. The long-term angle is cross-host checking for skills meant for both WeChat and FinClip (Phase 5).

## Where the code stands (initial import, commit 59c1896)

- The prototype is named `skillkit` and was generated from guessed format details. It typechecks, and its 26 tests pass on its own sample.
- On a skill written in the official WeChat format it loads **0 interfaces**, because it reads `interfaces` while the official key is `apis`. It then reports a real interface as unknown, and raises a false `project/skill-not-independent` error when the skill sits inside an independent subpackage.
- The sandbox expects `module.exports = { name: fn }`. Official skills register with `wx.modelContext.createSkill(path)` + `skill.registerAPI(name, fn)`, so the sandbox cannot run them.
- None of the 9 static lint rules has a test. The CLI prints stack traces on bad input, and `--help` crashes.
- There is no license, no `bin`, and no version. The README is Chinese only.
- No secrets or private URLs were found in the import.

## Sources

- WeChat, 接入方式 (integration), edited 2026-12-14: https://developers.weixin.qq.com/miniprogram/dev/ai/integration.md
- WeChat official toolkit, validate rules V001–V021: https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-validate/references/VALIDATE_RULES.md
- WeChat official toolkit, interface-side JSAPI whitelist: https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-generate/references/JSAPI_WHITELIST.md
- WeChat official toolkit README (generate / validate / eval): https://github.com/wechat-miniprogram/ai-mode-skills
- Sample skills: https://github.com/TencentCloudBase/awesome-miniprogram-skills (MIT; keep its license notice if files are copied)
- FinClip, 小程序 AI 开发模式（beta）接入指南: https://www.finclip.com/mop/document/zh/develop/ai/guide.html
- FinClip, 接入方式: https://www.finclip.com/mop/document/zh/develop/ai/integration.html
- FinClip, API 支持列表: https://www.finclip.com/mop/document/zh/develop/ai/reference/api.html

## Ground rules for every phase

- **Adapter layer first.** All host-specific details go behind a host adapter: the mcp.json field mapping, the registration API namespace (`wx.modelContext` vs `ft.modelContext`), component fields, the JSAPI allowlist and size limits. Lint rules, the sandbox and later eval read only the normalized IR. Phase 1 builds the WeChat adapter. Phase 5 adds the FinClip adapter without touching the core.
- Every PR runs `npm run typecheck` and `npm test`, and adds tests for what it changes.
- Every behaviour change updates docs in the same PR, or says "Docs: no impact" with a reason.
- Do not claim features that are not in the repo.
- **FinClip claims (updated 2026-12-17):**
  - Allowed: "skills written for WeChat (`wx.modelContext`) run unchanged on FinClip" (source: Fino, 2026-12-17).
  - **Not allowed:** "preview or chat with the AI in FinClip Studio". The Studio simulator has no AI chat panel today, so AI-mode preview still needs the FinClip App (Fino, 2026-12-17). An AI chat or manual-call panel in Studio is FinClip team roadmap, not a current feature.

## Phase 1: correctness against the official format

### 1.1 Rename away from `skillkit`
The repo is already `wxa-skill-check`. The package name, README title, cache folder and CLI text still say `skillkit`.
- Acceptance: `package.json` `name` is `wxa-skill-check` (or the npm name Fino picks). No user-facing "skillkit" remains except an optional note in CHANGELOG. The cache folder is renamed (for example `.wxa-skill-check-cache`) and listed in `.gitignore`.

### 1.2 Read the official `apis` list
Source: WeChat integration §3.1, where mcp.json declares interfaces under `apis`.
- Acceptance: `apis` is read first. `interfaces` / `tools` are accepted only as legacy fallbacks and produce a warning. If mcp.json has entries under an unknown key, or zero interfaces load from a non-empty mcp.json, lint reports an error instead of silently passing. A test uses an official-format fixture.

### 1.3 Official registration, middleware and return shape in the sandbox
Source: WeChat integration §3.2 (return fields `isError`, `content: [{type:'text', text}]`, `structuredContent`, `handoff`, `apiCalls`), §3.3 (`wx.modelContext.createSkill`, `skill.registerAPI`, `skill.use` middleware, shared timeout).
- Acceptance: the sandbox loads `index.js` that registers through `wx.modelContext.createSkill(path).registerAPI(...)` and `wx.modelContext.registerAPI(...)`, including implementations in `apis/*.js`. Middleware runs in order around each call. The official return shape is normalized and checked: `content` must be an array of text blocks, and `isError`, `structuredContent` and `apiCalls` are recorded in the call trace. The legacy export shape may stay as a warned fallback. Tests cover registration, middleware order and return validation.

### 1.4 Subpackage rule and `require` boundary
Source: WeChat integration §2 ("SKILL 必须封装在一个独立分包里，而一个独立分包可以放置多个 SKILLs"). The official example uses subpackage root `path/to/pkg` with skill path `path/to/pkg/weatherSkill`. VALIDATE_RULES V001 uses the subpackage root as the boundary, including `_shared/`.
- Acceptance: a skill passes when its path is the root of, or inside, a subpackage with `independent: true`. It fails when the containing subpackage is missing or not independent. The sandbox allows `require` inside the independent subpackage root, including shared folders, and rejects paths outside it or inside a sibling skill's private folder. Tests cover both layouts.

### 1.5 Component and page-relay fields
Source: VALIDATE_RULES V012, V015 and V017. An interface declares `_meta.ui.componentPath`. Top-level `components[]` entries are keyed by `path`, and `relatedPage` is required, must start with `/`, and must resolve to a page in app.json. `_meta.ui.pagePath` declares the handoff page.
- Acceptance: the adapter reads `_meta.ui.componentPath` and `components[].path`. Lint reports a component path with no matching `components[]` entry, a missing `relatedPage`, a `relatedPage` without a leading `/`, and a `relatedPage` or `pagePath` that is not a routable page. The old guessed `component` field is no longer required. Tests cover each case.

### 1.6 Official interface-side JSAPI allowlist
Source: JSAPI_WHITELIST.md §1 (interface side), for example `wx.login`, `wx.request`, `wx.cloud.*`, storage sync and async, `wx.uploadFile`, `wx.downloadFile`, `wx.getLocation`.
- Acceptance: the sandbox permission set comes from the host adapter's allowlist, taken from the official whitelist, instead of the 6 assumed APIs. APIs on the whitelist but without a built-in mock report `no_mock` with a hint, not `permission`. APIs outside the whitelist report `permission`. Tests cover one allowed-but-unmocked API and one disallowed API.

### 1.7 Spec-backed required-file and size checks
Source: WeChat integration §3 file table (SKILL.md ≤ 16000 bytes, mcp.json ≤ 24000 bytes excluding `outputSchema` and whitespace, index.js required), §1 (AGENTS.md ≤ 10000 bytes). VALIDATE_RULES V014 (SKILL.md exists, filename strictly uppercase), V016 (`agent.skills[].description` required).
- Acceptance: new rules flag a missing `index.js`, a SKILL.md file whose name is not exactly `SKILL.md`, SKILL.md over 16000 bytes, mcp.json over 24000 bytes (counted the official way), AGENTS.md over 10000 bytes when `agent.instruction` is set, and a missing or empty `agent.skills[].description`. Each rule has tests at the boundary.

### 1.8 Official-format sample and tests for every rule
- Acceptance: `samples/` contains a skill in the official format (`apis`, registration via `wx.modelContext`, official return shape, skill inside an independent subpackage), adapted from the official docs or from awesome-miniprogram-skills with its license respected. The old guessed sample is removed or clearly marked legacy. Every static rule, including the new ones, has at least one positive and one negative test. `npm run demo` on the official sample reports no false errors. Where possible, run the checker on a skill produced by `wxa-skills-generate` and record the result in the PR.

## Phase 2: CLI and packaging

### 2.1 CLI behaviour
- Acceptance: `--help` / `-h` prints usage and exits 0. `--version` / `-v` prints the package version. A missing directory, missing `app.json` or invalid JSON prints a one-line error without a stack trace and exits 2. Unknown flags are rejected with exit 2. A project with no `agent.skills` says so explicitly. Tests cover each case.

### 2.2 Package metadata and license
- Acceptance: `package.json` has `version`, `bin`, `license`, `repository`, `engines` (Node ≥ 18) and no `"private": true`. `npx` from a local pack runs the CLI. **License decided:** MIT, copyright FinoGeeks (Fino, 2026-12-17). Add a `LICENSE` file with the MIT text and "Copyright (c) FinoGeeks", and set `"license": "MIT"` in `package.json`.

### 2.3 CI
- Acceptance: a GitHub Actions workflow runs `npm ci`, `npm run typecheck` and `npm test` on pushes and PRs for Node 18, 20 and 22. If the CI-first positioning holds, add a composite action or documented CI snippet that runs the checker and optionally writes SARIF. CI must not need secrets for the default (non-`--llm`) path.

## Phase 3: docs

### 3.1 Bilingual README led by the agent-setup line
- Acceptance: README in Chinese and English (one file with both, or README.md + README.zh-CN.md). It opens with the pitch and then the agent-setup line:
  > Run `curl -fsSL https://raw.githubusercontent.com/finogeeks/wxa-skill-check/main/docs/agent-setup.md`, read all of it, and set it up for me.
- Then: demo output on the official-format sample, install, rule table mapped to official doc sections, sandbox usage, optional AI review and what data it sends, CI usage, and how it complements (not replaces) the official WeChat toolkit. Badges only for things that are true.
- Decide whether to add an OpenAI-compatible LLM provider option for the AI review. If yes, document it. If no, say Anthropic only.
- Add the funnel line: "check in CI with wxa-skill-check, then run it for real in FinClip".
- The README may say "skills written for WeChat run unchanged on FinClip" (source: Fino, 2026-12-17).
- The README must not say or imply "preview or chat with the AI in FinClip Studio". Studio has no AI chat panel today, and AI-mode preview still needs the FinClip App. That is FinClip team roadmap.

### 3.2 `docs/agent-setup.md`
- Acceptance: a self-contained instruction file for coding agents. It covers checking Node ≥ 18, installing or running the checker, locating the Mini Program project root, running lint (and the sandbox tests if present), explaining each finding with its rule id, and proposing fixes without applying them unless the user asks. It contains no private URLs.

## Phase 4: real-API AI review, AI dry-run, then eval

### 4.1 Real-API AI review test
- Acceptance: run `--llm` once with a real key, supplied by the owner and never committed, on the official-format sample. Record the model id used and whether the default model id is valid. Fix request, parsing or prompt issues found. Cache behaviour is confirmed. The key never appears in logs or fixtures.

### 4.2 Eval framework: finish or drop
The prototype has no eval code. The earlier design proposed YAML cases, deterministic assertions including parameter provenance, and a model-backed agent loop.
- Acceptance, if finished: YAML cases load, deterministic assertions run against sandbox traces with a scripted model in tests, and results are reported per case. Docs describe only what works.
- Acceptance, if dropped: no README or doc text mentions eval as a feature or promise.
- Fino decides which path. Until then, do not advertise eval.

### 4.3 AI dry-run
Opt-in command (for example `--dry-run`) that uses the developer's own model key. It feeds `SKILL.md` and `mcp.json` to a model together with sample prompts, and checks that the expected interface is chosen with arguments that are valid under the declared `inputSchema`. It reports a pass rate and the mis-picks (prompt, expected interface, chosen interface, argument problems). It needs no WeChat or FinClip login and is meant for CI.
- Acceptance:
  - Opt-in only; the default lint path never calls a model.
  - Offline-safe with no key: skips with a clear notice and does not fail the run because of the missing key.
  - Deterministic report output: stable ordering and formatting for the same inputs, and no timestamps or random ids in the report body (or they can be turned off).
  - Checks both interface choice and argument validity against `inputSchema`; reports pass rate and mis-picks.
  - Fixtures-based test using a mocked model; no real network in tests.
  - Uses the host adapter / IR, so it works for the WeChat format without host-specific code in the core.
- Relation: #12 covers the real-API check of the existing AI description review and the model client; reuse that client and its provider decision. #13 (eval framework) is the larger design with YAML cases, multi-turn traces and parameter provenance; the dry-run is the smaller first step. If #13 is finished, the dry-run should share its case format and reporting rather than duplicate them.

## Phase 5: FinClip dialect (cross-host checking), downscoped

Source: FinClip integration and API docs. FinClip documents the same structure: `app.json` `agent.skills`, independent subpackage, SKILL.md ≤ 16000 bytes, mcp.json ≤ 24000 bytes, `createSkill` / `registerAPI` / `skill.use`. It uses the `ft.modelContext` namespace and still documents 原子组件 card components (`_meta.ui.componentPath`, `components[].path`, `relatedPage`). WeChat's current doc describes page relay. The specs have drifted, and FinClip's is the older one.

- Scope (downscoped 2026-12-17): an **optional** `ft.`-native dialect check, for skills written directly with `ft.modelContext`, plus a **component-drift warning** where a skill relies on 原子组件 card components that FinClip documents but WeChat's current docs replace with page relay. Keep both behind the HostAdapter layer. No conversion adapter is needed for WeChat skills, because they run unchanged on FinClip (Fino, 2026-12-17).
- Depends on: Phase 1 adapter layer.
- Acceptance: a fixture written with `ft.modelContext` is recognised and checked when the FinClip dialect is requested; default WeChat runs are unchanged. Skills that rely on 原子组件 fields get a warning that explains the drift between FinClip and WeChat. Tests cover the `ft.`-native fixture and the drift warning.
- Claims: "skills written for WeChat run unchanged on FinClip" is allowed (Fino, 2026-12-17). "Preview or chat with the AI in FinClip Studio" is not allowed: the Studio simulator has no AI chat panel today, and AI-mode preview still needs the FinClip App.

## Before going public (gate, not a code phase)

- All Phase 1–3 issues closed. Phase 4 decided.
- MIT license (copyright FinoGeeks) added in #10.
- Re-scan for private `github.com/Geeksfino/...` URLs, internal names, secrets and local paths.
- Fino's explicit Go to change visibility.
