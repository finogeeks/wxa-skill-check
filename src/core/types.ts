import type { HostAdapter, HostSizeLimits } from './host/types';
import type { LlmClient } from '../llm/types';

export type Severity = 'error' | 'warn' | 'info';

export interface Diagnostic {
  rule: string;
  severity: Severity;
  message: string;
  file: string;
  hint?: string;
}

export interface Param {
  name: string;
  description?: string;
  type?: string;
  required: boolean;
}

export interface Interface {
  name: string;
  description?: string;
  params: Param[];
  /** Normalized UI component base path (from `_meta.ui.componentPath`). */
  componentPath?: string;
  /** Handoff relay page (from `_meta.ui.pagePath`). */
  pagePath?: string;
}

export interface Component {
  /** Official `components[].path`; legacy mcp.json may only provide `name` (mapped in the host adapter). */
  path: string;
  relatedPage?: string;
}

/** Skill 的中间表示：lint / eval / 转换器都只读它，不碰原始文件 */
export interface SkillIR {
  name: string;
  path: string; // app.json 里 agent.skills[].path
  /** Mini Program project root (directory containing app.json). */
  projectRoot: string;
  /** Independent subpackage root containing this skill, if any (app.json-relative path). */
  subpackageRoot?: string;
  /** Other agent.skills[].path values in the same subpackage (excluding this skill). */
  siblingSkillPaths: string[];
  dir: string;
  mcpFile: string;
  skillMdFile: string;
  indexFile: string;
  interfaces: Interface[];
  components: Component[];
  skillMd: string;
  skillMdLines: string[];
}

export interface ProjectIR {
  root: string;
  appJson: any;
  pages: Set<string>; // 主包 + 分包的完整页面路径
  skills: SkillIR[];
  loadErrors: Diagnostic[];
  /** Active host adapter for this load/lint run. */
  host: HostAdapter;
  /** Host spec limits used by size / required-file rules (from `HostAdapter.sizeLimits`). */
  sizeLimits: HostSizeLimits;
}

export interface Rule {
  id: string;
  check(skill: SkillIR, project: ProjectIR): Diagnostic[];
}

/** Project-scoped rules (V016, V020 AGENTS.md, etc.) — run once per lint, not per skill. */
export interface ProjectRule {
  id: string;
  check(project: ProjectIR): Diagnostic[];
}

export interface LintContext {
  llm?: LlmClient;
}

/** 需要调用 LLM 的规则：异步、可能失败、结果不完全确定，所以默认关闭 */
export interface AsyncRule {
  id: string;
  check(skill: SkillIR, project: ProjectIR, ctx: LintContext): Promise<Diagnostic[]>;
}