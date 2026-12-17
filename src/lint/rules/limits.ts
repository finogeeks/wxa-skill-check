import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Diagnostic, ProjectIR, Rule } from '../../core/types';
import { mcpJsonCountedUtf8Bytes } from '../mcp-byte-size';
import { diag } from './util';

const utf8ByteLength = (text: string) => Buffer.byteLength(text, 'utf8');

/** V014 + required entry: SKILL.md on disk must be exactly `SKILL.md`. */
export const skillMdStrictFilename: Rule = {
  id: 'project/skillmd-filename',
  check: (s) => {
    const names = readdirSync(s.dir);
    const hasExact = names.includes('SKILL.md');
    const wrongCase = names.some((n) => n.toLowerCase() === 'skill.md' && n !== 'SKILL.md');
    if (hasExact) return [];
    if (wrongCase) {
      return [
        diag(
          'project/skillmd-filename',
          'error',
          `Skill ${s.name} 目录存在 skill.md 但文件名必须为严格大写的 SKILL.md`,
          s.dir,
          '重命名为 SKILL.md（区分大小写系统上可先 mv 到临时名再改回）',
        ),
      ];
    }
    return [
      diag(
        'project/skillmd-filename',
        'error',
        `Skill ${s.name} 缺少 SKILL.md`,
        s.dir,
        '按官方模板创建 SKILL.md',
      ),
    ];
  },
};

/** WeChat integration §3: index.js is required. */
export const missingIndexJs: Rule = {
  id: 'project/missing-index-js',
  check: (s) => {
    if (existsSync(s.indexFile)) return [];
    return [
      diag(
        'project/missing-index-js',
        'error',
        `Skill ${s.name} 缺少 index.js`,
        s.indexFile,
        'index.js 用于注册原子接口，是官方必填文件',
      ),
    ];
  },
};

/** V020: SKILL.md UTF-8 byte limit (from host adapter). */
export const skillMdSize: Rule = {
  id: 'project/skillmd-size',
  check: (s, project) => {
    const max = project.sizeLimits.skillMdMaxBytes;
    const bytes = utf8ByteLength(s.skillMd);
    if (bytes <= max) return [];
    return [
      diag(
        'project/skillmd-size',
        'error',
        `SKILL.md 为 ${bytes} UTF-8 字节，超过上限 ${max}`,
        s.skillMdFile,
        '精简 SKILL.md 正文，接口契约保留在 mcp.json',
      ),
    ];
  },
};

/** V013: mcp.json UTF-8 bytes after stripping outputSchema and whitespace. */
export const mcpJsonSize: Rule = {
  id: 'project/mcp-json-size',
  check: (s, project) => {
    const max = project.sizeLimits.mcpJsonMaxBytes;
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(s.mcpFile, 'utf8'));
    } catch {
      return [];
    }
    const bytes = mcpJsonCountedUtf8Bytes(raw);
    if (bytes <= max) return [];
    return [
      diag(
        'project/mcp-json-size',
        'error',
        `mcp.json 计费用量为 ${bytes} UTF-8 字节（已排除 outputSchema 与空白），超过上限 ${max}`,
        s.mcpFile,
        '压缩 description / inputSchema 描述，或拆分 skill',
      ),
    ];
  },
};