# Agent setup: wxa-skill-check

Instructions for coding agents (Cursor, Claude Code, Codex, etc.) helping a developer validate WeChat Mini Program AI-mode Skills. **Do not modify the user’s project files unless the user explicitly asks you to apply fixes.**

## 1. Verify Node.js ≥ 18

Run:

```bash
node -v
```

The checker requires Node **18 or newer** (`package.json` `engines.node`). If the version is too old, tell the user to upgrade Node before continuing.

## 2. Install or run wxa-skill-check

Static lint needs **no** WeChat DevTools, **no** FinClip login, and **no** API keys (unless using optional `--llm`).

Pick one (npm first; the clone and git options are fallbacks):

```bash
# npm, one-off (no install)
npx wxa-skill-check <project-root>

# npm, project dev dependency (recommended for consumer repos)
npm install -D wxa-skill-check
npx wxa-skill-check <project-root>

# npm, global
npm install -g wxa-skill-check
wxa-skill-check <project-root>

# Fallback: git dependency (tracks unreleased main)
npm install github:finogeeks/wxa-skill-check#main
npx wxa-skill-check <project-root>

# Fallback: clone and build from source
git clone https://github.com/finogeeks/wxa-skill-check.git
cd wxa-skill-check && npm ci && npm run build

# Fallback: one-off from a clone path
npx tsx /path/to/wxa-skill-check/src/cli.ts <project-root>
```

After a clone's `npm run build`, the CLI entry is `node dist/cli.js` (or `npx tsx src/cli.ts` from the checker repo).

## 3. Locate the Mini Program project root

The **project root** is the directory that contains **`app.json`**.

Confirm:

- `app.json` lists `agent.skills` (each entry has `name`, `path`, and should have `description`).
- Each `path` points to a skill folder with `mcp.json`, strictly named `SKILL.md`, and `index.js`.
- Skills should live under a **subpackage** with `"independent": true` in `app.json` → `subPackages` / `subpackages`.

If the user points at a subfolder, walk up until you find `app.json`.

## 4. Run static lint (and sandbox if present)

From the project root:

```bash
npx wxa-skill-check . 
# or machine-readable:
npx wxa-skill-check . --json
```

Exit codes:

- **0** — no `error`-severity diagnostics
- **1** — at least one `error`
- **2** — bad usage or input (missing directory, missing/invalid `app.json`, invalid flag, no LLM API key when `--llm` is set, etc.)

If the repo includes a sandbox demo or tests (for example `demo.ts` that uses `SkillSandbox`), you may run them **only** when the user asked for runtime checks. The checker repo itself uses `npm run sandbox-demo` on `samples/official-weather`.

Optional AI review (sends `SKILL.md` + interface metadata to the configured LLM — OpenAI-compatible by default; see README for `LLM_API_KEY` / `OPENAI_API_KEY` / `DEEPSEEK_API_KEY` / `ANTHROPIC_API_KEY`):

```bash
export OPENAI_API_KEY=...   # or another supported key
npx wxa-skill-check . --llm [--llm-model <id>] [--no-cache]
```

## 5. Explain every finding

For each diagnostic, report:

1. **Rule ID** (`rule` field), e.g. `mcp/missing-description`
2. **Severity**: `error` | `warn` | `info`
3. **File path** (relative to project root when possible)
4. **Message** and **hint** (if any)
5. **Why it matters** in one plain sentence (routing, independent subpackage, page handoff, size limits, etc.)

### Rule IDs you may see

**Per-skill rules** (`src/lint/rules/`):

| Rule ID | Severity |
|---------|----------|
| `mcp/missing-description` | error |
| `mcp/vague-description` | warn |
| `mcp/param-missing-description` | warn |
| `mcp/unknown-component` | error |
| `mcp/related-page-required` | error |
| `mcp/related-page-not-absolute` | error |
| `mcp/related-page-missing` | error |
| `mcp/page-path-not-absolute` | error |
| `mcp/page-path-missing` | error |
| `skillmd/unreferenced-interface` | warn |
| `skillmd/unknown-interface` | error |
| `skillmd/duplicate-param-docs` | info |
| `safety/destructive-without-confirm` | warn |
| `project/skill-not-independent` | error |
| `project/skillmd-filename` | error |
| `project/missing-index-js` | error |
| `project/skillmd-size` | error |
| `project/mcp-json-size` | error |

**Project-level rules:**

| Rule ID | Severity |
|---------|----------|
| `project/agent-skill-description` | error |
| `project/agents-md-size` | error |
| `project/agents-md-missing` | error |

**Load-time:**

| Rule ID | Severity |
|---------|----------|
| `load/missing-file` | error |
| `load/invalid-json` | error |
| `load/legacy-mcp-apis-key` | warn |
| `load/unknown-mcp-key` | error |
| `load/no-interfaces` | error |

**Optional `--llm`:**

| Rule ID | Severity |
|---------|----------|
| `llm/description-quality` | info / warn |
| `llm/request-failed` | warn |
| `llm/invalid-response` | warn |

Official cross-reference: [WeChat integration](https://developers.weixin.qq.com/miniprogram/dev/ai/integration.md), [VALIDATE_RULES](https://github.com/wechat-miniprogram/ai-mode-skills/blob/master/wxa-skills-validate/references/VALIDATE_RULES.md). Full table: repository `README.md`.

## 6. Propose fixes (do not apply unless asked)

Give concrete edits: which file, which field, example JSON or markdown snippets. Common patterns:

- Rename `interfaces` → `apis` in `mcp.json`; add meaningful `description` on each API and parameter.
- Add `independent: true` subpackage root wrapping the skill path; align `agent.skills[].path`.
- For `_meta.ui.componentPath`, add matching `components[].path` and `relatedPage` starting with `/`.
- Trim `SKILL.md` / `mcp.json` under official byte limits; keep parameters documented in `mcp.json`, not duplicated in `SKILL.md`.
- Register handlers via `wx.modelContext.createSkill(...).registerAPI(...)` in `index.js`.

**Do not** commit changes, open PRs in the user’s repo, or run destructive git commands unless the user explicitly requests it.

## 7. FinClip note (for the user)

Skills written for WeChat (`wx.modelContext`) can run unchanged on FinClip. Do **not** tell the user they can preview or chat with the AI inside FinClip Studio; use the FinClip App for real AI-mode runtime. CI checks here do not replace on-device testing in FinClip.

## 8. What this tool does not do (yet)

Do not promise: **`--sarif`**, **`--dry-run`**, or a shipped **eval** framework. Those are not in the current release.

**`--host finclip`** is available for skills that register with **`ft.modelContext`**. Default **`--host wechat`** is unchanged. **`compat/component-drift`** warns on WeChat runs when a skill still uses FinClip-documented 原子组件 fields instead of WeChat’s page-relay `pagePath`.