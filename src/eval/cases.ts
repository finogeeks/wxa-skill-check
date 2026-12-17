import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { EvalCase } from './types';

export class CaseFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaseFileError';
  }
}

function asCaseList(raw: unknown, source: string): EvalCase[] {
  let list: unknown;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { cases?: unknown }).cases)) {
    list = (raw as { cases: unknown[] }).cases;
  } else {
    throw new CaseFileError(`${source}：根节点须为用例数组，或包含 cases 数组的对象`);
  }

  const cases: EvalCase[] = [];
  for (let i = 0; i < (list as unknown[]).length; i++) {
    const item = (list as unknown[])[i];
    if (!item || typeof item !== 'object') {
      throw new CaseFileError(`${source}：第 ${i + 1} 条用例不是对象`);
    }
    const c = item as Record<string, unknown>;
    if (typeof c.id !== 'string' || !c.id.trim()) {
      throw new CaseFileError(`${source}：第 ${i + 1} 条用例缺少非空 id`);
    }
    if (typeof c.prompt !== 'string') {
      throw new CaseFileError(`${source}：用例 "${c.id}" 缺少 prompt 字符串`);
    }
    if (!c.expect || typeof c.expect !== 'object') {
      throw new CaseFileError(`${source}：用例 "${c.id}" 缺少 expect 对象`);
    }
    const exp = c.expect as Record<string, unknown>;
    const hasApi = typeof exp.api === 'string';
    const hasCalls = Array.isArray(exp.calls) && exp.calls.length > 0;
    if (!hasApi && !hasCalls) {
      throw new CaseFileError(`${source}：用例 "${c.id}" 的 expect 须包含 api 或 calls`);
    }
    cases.push({
      id: c.id,
      skill: typeof c.skill === 'string' ? c.skill : undefined,
      prompt: c.prompt,
      expect: c.expect as EvalCase['expect'],
      mocks: c.mocks as EvalCase['mocks'],
    });
  }
  return cases;
}

function parseContent(text: string, ext: string, source: string): EvalCase[] {
  try {
    const raw = ext === '.json' ? JSON.parse(text) : parseYaml(text);
    return asCaseList(raw, source);
  } catch (e) {
    if (e instanceof CaseFileError) throw e;
    throw new CaseFileError(
      `${source}：解析失败 — ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

/** Load eval/dry-run cases from a `.yaml`, `.yml`, or `.json` file. Order is file order. */
export function loadCases(file: string): EvalCase[] {
  if (!existsSync(file)) {
    throw new CaseFileError(`找不到用例文件: ${file}`);
  }
  const ext = extname(file).toLowerCase();
  if (ext !== '.yaml' && ext !== '.yml' && ext !== '.json') {
    throw new CaseFileError(`不支持的用例文件扩展名 ${ext}（支持 .yaml / .yml / .json）`);
  }
  return parseContent(readFileSync(file, 'utf8'), ext, file);
}