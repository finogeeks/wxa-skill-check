import { join, relative } from 'node:path';
import { loadProject } from './core/load';
import { runLint } from './lint/run';
import { AnthropicClient } from './llm/anthropic';
import { CachedLlm } from './llm/cache';
import type { Diagnostic } from './core/types';
import type { LlmClient } from './llm/types';

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const root = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--model') ?? '.';

let llm: LlmClient | undefined;
if (flag('--llm')) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('--llm 需要环境变量 ANTHROPIC_API_KEY');
    process.exit(2);
  }
  const base = new AnthropicClient({ apiKey, model: opt('--model') ?? process.env.SKILLKIT_MODEL });
  llm = flag('--no-cache') ? base : new CachedLlm(base, join(root, '.skillkit-cache'));
}

const project = loadProject(root);
const diags = await runLint(project, { llm });

if (flag('--json')) {
  console.log(JSON.stringify(diags, null, 2));
} else {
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
  const n = (s: string) => diags.filter((d) => d.severity === s).length;
  console.log(`\n${n('error')} errors, ${n('warn')} warnings, ${n('info')} infos`);
  if (!llm) console.log('（加 --llm 可启用 AI 描述评审，需要 ANTHROPIC_API_KEY）');
}

process.exit(diags.some((d) => d.severity === 'error') ? 1 : 0);
