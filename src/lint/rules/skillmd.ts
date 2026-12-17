import type { Diagnostic, Rule } from '../../core/types';
import { diag, mentions } from './util';

export const unreferencedInterface: Rule = {
  id: 'skillmd/unreferenced-interface',
  check: (s) =>
    s.interfaces
      .filter((i) => i.name && !mentions(s.skillMd, i.name))
      .map((i) =>
        diag('skillmd/unreferenced-interface', 'warn',
          `接口 ${i.name} 没有出现在 SKILL.md 里`, s.skillMdFile,
          '在业务流程里写明它在什么用户意图下被调用'),
      ),
};

export const unknownInterface: Rule = {
  id: 'skillmd/unknown-interface',
  check: (s) => {
    const known = new Set<string>([
      ...s.interfaces.map((i) => i.name),
      ...s.interfaces.flatMap((i) => i.params.map((p) => p.name)),
      ...s.components.map((c) => c.path),
    ]);
    const found = new Map<string, number>();
    const add = (name: string, line: number) => {
      if (!known.has(name) && !found.has(name)) found.set(name, line + 1);
    };

    s.skillMdLines.forEach((line, idx) => {
      // 流程箭头后面的标识符：--> foo / ──> foo / => foo
      for (const m of line.matchAll(/(?:[-─]+>|=>)\s*([A-Za-z_]\w*)/g)) add(m[1], idx);
      // 反引号里的驼峰标识符：`fooBar`
      for (const m of line.matchAll(/`([a-z][A-Za-z0-9_]*[A-Z][A-Za-z0-9_]*)`/g)) add(m[1], idx);
    });

    return [...found].map(([name, line]) =>
      diag('skillmd/unknown-interface', 'error',
        `第 ${line} 行引用了不存在的接口 ${name}`, s.skillMdFile,
        'AI 可能会尝试调用它而失败；检查拼写或补上接口声明'),
    );
  },
};

/** 官方建议：SKILL.md 写跨接口的流程与约束，不要重复单个接口的参数说明 */
export const duplicateParamDocs: Rule = {
  id: 'skillmd/duplicate-param-docs',
  check: (s) => {
    const out: Diagnostic[] = [];
    for (const i of s.interfaces) {
      const names = i.params.map((p) => p.name);
      s.skillMdLines.forEach((line, idx) => {
        if (!mentions(line, i.name)) return;
        const hitsParamDoc =
          /参数/.test(line) || names.some((n) => new RegExp(`\\b${n}\\b\\s*[:：]`).test(line));
        if (hitsParamDoc) {
          out.push(
            diag('skillmd/duplicate-param-docs', 'info',
              `第 ${idx + 1} 行疑似在重复 ${i.name} 的参数说明`, s.skillMdFile,
              '参数说明应只写在 mcp.json 里'),
          );
        }
      });
    }
    return out;
  },
};
