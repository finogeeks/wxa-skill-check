import type { Diagnostic, ProjectIR, Severity } from '../../core/types';

export const diag = (
  rule: string,
  severity: Severity,
  message: string,
  file: string,
  hint?: string,
): Diagnostic => ({ rule, severity, message, file, hint });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 以"完整标识符"的方式匹配，避免 addTodo 命中 addTodoItem */
export const mentions = (text: string, name: string) =>
  new RegExp(`(?<![A-Za-z0-9_])${escapeRe(name)}(?![A-Za-z0-9_])`).test(text);

/** Drop leading `/` and query for comparison against `ProjectIR.pages`. */
export const routablePageKey = (pagePath: string): string =>
  pagePath.split('?')[0].replace(/^\//, '').replace(/\/$/, '');

export const isRoutablePage = (pagePath: string, project: ProjectIR): boolean =>
  project.pages.has(routablePageKey(pagePath));
