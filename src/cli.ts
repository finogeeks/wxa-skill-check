#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadProject } from './core/load';
import { resolveHostAdapter } from './core/host';
import { runLint } from './lint/run';
import { CachedLlm } from './llm/cache';
import {
  createLlmClient,
  hasAnyLlmApiKey,
  LLM_KEY_HINT,
  type LlmProviderKind,
} from './llm/factory';
import type { Diagnostic } from './core/types';
import type { LlmClient } from './llm/types';
import { CaseFileError, loadCases, runDryRun, runEval, formatReportText } from './eval';
import type { EvalRunReport } from './eval';

export const CACHE_DIR_NAME = '.wxa-skill-check-cache';

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function getPackageVersion(): string {
  const pkg = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

export function printUsage(): void {
  const v = getPackageVersion();
  console.log(`wxa-skill-check ${v} — WeChat Mini Program AI Skill 静态检查

用法:
  wxa-skill-check [<项目根目录>] [选项]

选项:
  -h, --help      显示帮助并退出
  -v, --version   显示版本并退出
  --json          以 JSON 输出诊断结果
  --llm           启用 AI 描述评审（需任一 LLM API key，见 README）
  --model <id>    同 --llm-model（兼容旧参数）
  --llm-model <id>  模型 id（覆盖环境变量中的 *MODEL）
  --llm-base-url <url>  OpenAI 兼容 API 基址（覆盖 LLM_BASE_URL 等）
  --llm-provider <openai-compatible|anthropic>  强制提供商（默认自动）
  --no-cache      禁用 AI 评审磁盘缓存
  --host <id>     宿主方言：wechat（默认）或 finclip（ft.modelContext）
  --dry-run <f>   AI 干跑：用模型为 YAML/JSON 用例选择接口与参数（需 API key）
  --eval <f>      多轮评测：在用例 mocks 下跑沙箱并对轨迹做确定性断言（需 API key）
  --max-turns <n> --eval 每用例最大轮数（默认 10）

退出码:
  0  未发现 error 级诊断
  1  存在 error 级诊断
  2  用法或输入错误（缺失目录、缺失 app.json、JSON 无效、未知选项等）
`);
}

export type ParsedCli = {
  help: boolean;
  version: boolean;
  json: boolean;
  llm: boolean;
  noCache: boolean;
  model?: string;
  llmModel?: string;
  llmBaseUrl?: string;
  llmProvider?: LlmProviderKind;
  host: string;
  dryRunFile?: string;
  evalFile?: string;
  maxTurns?: number;
  root: string;
};

export function parseCliArgs(argv: string[]): ParsedCli | { error: string } {
  let help = false;
  let version = false;
  let json = false;
  let llm = false;
  let noCache = false;
  let model: string | undefined;
  let llmModel: string | undefined;
  let llmBaseUrl: string | undefined;
  let llmProvider: LlmProviderKind | undefined;
  let host = 'wechat';
  let dryRunFile: string | undefined;
  let evalFile: string | undefined;
  let maxTurns: number | undefined;
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--help' || a === '-h') {
      help = true;
      continue;
    }
    if (a === '--version' || a === '-v') {
      version = true;
      continue;
    }
    if (a === '--json') {
      json = true;
      continue;
    }
    if (a === '--llm') {
      llm = true;
      continue;
    }
    if (a === '--no-cache') {
      noCache = true;
      continue;
    }
    if (a === '--model') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--model 需要指定模型 id' };
      }
      model = next;
      continue;
    }
    if (a === '--llm-model') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--llm-model 需要指定模型 id' };
      }
      llmModel = next;
      continue;
    }
    if (a === '--llm-base-url') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--llm-base-url 需要指定 URL' };
      }
      llmBaseUrl = next;
      continue;
    }
    if (a === '--llm-provider') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--llm-provider 需要 openai-compatible 或 anthropic' };
      }
      if (next !== 'openai-compatible' && next !== 'anthropic') {
        return { error: '--llm-provider 须为 openai-compatible 或 anthropic' };
      }
      llmProvider = next;
      continue;
    }
    if (a === '--host') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--host 需要指定 wechat 或 finclip' };
      }
      if (!resolveHostAdapter(next)) {
        return { error: `未知宿主: ${next}（仅支持 wechat、finclip）` };
      }
      host = next;
      continue;
    }
    if (a === '--dry-run') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--dry-run 需要指定用例文件路径' };
      }
      dryRunFile = next;
      continue;
    }
    if (a === '--eval') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--eval 需要指定用例文件路径' };
      }
      evalFile = next;
      continue;
    }
    if (a === '--max-turns') {
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) {
        return { error: '--max-turns 需要指定正整数' };
      }
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1) {
        return { error: '--max-turns 需要指定正整数' };
      }
      maxTurns = n;
      continue;
    }
    if (a.startsWith('-')) {
      return { error: `未知选项: ${a}（使用 --help 查看用法）` };
    }
    positional.push(a);
  }

  if (positional.length > 1) {
    return { error: '多余的参数（仅支持一个项目根目录）' };
  }

  return {
    help,
    version,
    json,
    llm,
    noCache,
    model,
    llmModel,
    llmBaseUrl,
    llmProvider,
    host,
    dryRunFile,
    evalFile,
    maxTurns,
    root: positional[0] ?? '.',
  };
}

function llmClientOptions(parsed: ParsedCli) {
  return {
    provider: parsed.llmProvider,
    baseUrl: parsed.llmBaseUrl,
    model: parsed.llmModel ?? parsed.model,
  };
}

function wrapLlmCache(parsed: ParsedCli, client: LlmClient): LlmClient {
  if (parsed.noCache || !parsed.llm) return client;
  return new CachedLlm(client, join(parsed.root, CACHE_DIR_NAME));
}

function tryCreateLlm(parsed: ParsedCli): LlmClient | null {
  try {
    return createLlmClient(llmClientOptions(parsed));
  } catch (e) {
    console.error((e as Error).message);
    return null;
  }
}

function skippedReport(kind: EvalRunReport['kind'], reason: string): EvalRunReport {
  return { kind, passed: 0, total: 0, skipped: true, skipReason: reason, cases: [] };
}

async function runCaseCommand(
  parsed: ParsedCli,
  project: ReturnType<typeof loadProject>,
  kind: 'dry-run' | 'eval',
  file: string,
): Promise<{ report: EvalRunReport; failed: boolean }> {
  const cases = loadCases(file);

  if (!hasAnyLlmApiKey()) {
    const reason =
      kind === 'dry-run'
        ? `已跳过 --dry-run：未配置 LLM API key（${LLM_KEY_HINT}；干跑为可选步骤，不影响退出码）`
        : `已跳过 --eval：未配置 LLM API key（${LLM_KEY_HINT}；评测为可选步骤，不影响退出码）`;
    return { report: skippedReport(kind, reason), failed: false };
  }

  const llm = tryCreateLlm(parsed);
  if (!llm) {
    const reason =
      kind === 'dry-run'
        ? '已跳过 --dry-run：LLM 配置无效（见上方错误；干跑为可选步骤，不影响退出码）'
        : '已跳过 --eval：LLM 配置无效（见上方错误；评测为可选步骤，不影响退出码）';
    return { report: skippedReport(kind, reason), failed: false };
  }

  const client = wrapLlmCache(parsed, llm);

  const report =
    kind === 'dry-run'
      ? await runDryRun(project, cases, { llm: client })
      : await runEval(project, cases, { llm: client, maxTurns: parsed.maxTurns });
  return { report, failed: report.passed < report.total };
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

function readAppJson(root: string): void {
  const appFile = join(root, 'app.json');
  if (!existsSync(appFile)) {
    fail(`找不到 ${appFile}`);
  }
  try {
    JSON.parse(readFileSync(appFile, 'utf8'));
  } catch (e) {
    fail(`app.json 不是合法 JSON：${(e as Error).message}`);
  }
}

export async function runCli(argv: string[]): Promise<number> {
  const parsed = parseCliArgs(argv);
  if ('error' in parsed) {
    console.error(parsed.error);
    return 2;
  }

  if (parsed.help) {
    printUsage();
    return 0;
  }
  if (parsed.version) {
    console.log(getPackageVersion());
    return 0;
  }

  const root = parsed.root;
  if (!existsSync(root)) {
    console.error(`目录不存在: ${root}`);
    return 2;
  }

  readAppJson(root);

  const hostAdapter = resolveHostAdapter(parsed.host)!;

  let project;
  try {
    project = loadProject(root, hostAdapter);
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }

  const agentSkills = project.appJson.agent?.skills;
  const noSkillsConfigured = !agentSkills || agentSkills.length === 0;

  let llm: LlmClient | undefined;
  if (parsed.llm) {
    if (!hasAnyLlmApiKey()) {
      console.error(`--llm 需要配置 LLM API key（${LLM_KEY_HINT}）`);
      return 2;
    }
    const base = tryCreateLlm(parsed);
    if (!base) return 2;
    llm = wrapLlmCache(parsed, base);
  }

  const jsonLoadError = project.loadErrors.find((d) => d.rule === 'load/invalid-json');
  if (jsonLoadError) {
    console.error(jsonLoadError.message);
    return 2;
  }

  const diags = await runLint(project, { llm });

  const caseReports: EvalRunReport[] = [];
  let caseFailed = false;
  try {
    if (parsed.dryRunFile) {
      const { report, failed } = await runCaseCommand(parsed, project, 'dry-run', parsed.dryRunFile);
      caseReports.push(report);
      caseFailed ||= failed;
    }
    if (parsed.evalFile) {
      const { report, failed } = await runCaseCommand(parsed, project, 'eval', parsed.evalFile);
      caseReports.push(report);
      caseFailed ||= failed;
    }
  } catch (e) {
    if (e instanceof CaseFileError) {
      console.error(e.message);
      return 2;
    }
    throw e;
  }

  if (parsed.json) {
    if (caseReports.length === 0) {
      console.log(JSON.stringify(diags, null, 2));
    } else {
      console.log(
        JSON.stringify(
          {
            lint: diags,
            reports: caseReports,
          },
          null,
          2,
        ),
      );
    }
  } else {
    if (noSkillsConfigured) {
      console.error('未在 app.json 的 agent.skills 中发现任何 Skill 配置。');
    }
    const icon = { error: '✖ error', warn: '▲ warn ', info: '● info ' } as const;
    const byFile = new Map<string, Diagnostic[]>();
    for (const d of diags) {
      const f = d.file.startsWith('/') || d.file.includes(root) ? relative(root, d.file) || d.file : d.file;
      byFile.set(f, [...(byFile.get(f) ?? []), d]);
    }
    for (const [file, list] of byFile) {
      console.log(`\n${file}`);
      for (const d of list) {
        console.log(`  ${icon[d.severity]}  ${d.rule}\n           ${d.message}`);
        if (d.hint) console.log(`           ↳ ${d.hint}`);
      }
    }
    const n = (s: Diagnostic['severity']) => diags.filter((d) => d.severity === s).length;
    console.log(`\n${n('error')} errors, ${n('warn')} warnings, ${n('info')} infos`);
    if (!llm) console.log(`（加 --llm 可启用 AI 描述评审，需配置 ${LLM_KEY_HINT}）`);
    for (const report of caseReports) {
      console.log('');
      if (report.skipped) console.log(report.skipReason);
      else console.log(formatReportText(report));
    }
  }

  const lintFailed = diags.some((d) => d.severity === 'error');
  if (lintFailed || caseFailed) return 1;
  return 0;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return pathToFileURL(process.argv[1]).href === import.meta.url;
  }
})();

if (isMain) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(e.message);
      process.exit(2);
    });
}