import type { Component, Diagnostic, Interface } from '../types';

/** Spec-backed size limits exposed per host (enforced in later PRs). */
export interface HostSizeLimits {
  /** SKILL.md max bytes (WeChat integration §3). */
  skillMdMaxBytes: number;
  /** mcp.json max bytes excluding outputSchema (WeChat integration §3). */
  mcpJsonMaxBytes: number;
  /** AGENTS.md max when agent.instruction is set (WeChat integration §1). */
  agentsMdMaxBytes: number;
}

export interface McpAdaptResult {
  interfaces: Interface[];
  components: Component[];
  diagnostics: Diagnostic[];
}

/**
 * Host-specific mapping from raw mcp.json (and related conventions) into normalized IR.
 * Lint, sandbox, and eval consume only the IR — not raw host JSON keys.
 */
export interface HostAdapter {
  readonly id: string;
  /** Registration API root, e.g. `wx.modelContext` or `ft.modelContext`. */
  readonly registrationNamespace: string;
  /**
   * When true, lint warns if a skill relies on 原子组件 fields (`componentPath`, `components[]`)
   * because FinClip still documents card components while WeChat's current docs prefer page relay.
   */
  readonly componentDriftWarning: boolean;
  /**
   * Interface-side JSAPI allowlist (full official list wired in sandbox PR 2 / #6).
   * Entries are short names as used by the sandbox permission checker (e.g. `request`, `cloud.callFunction`).
   */
  readonly interfaceJsapiAllowlist: readonly string[];
  readonly sizeLimits: HostSizeLimits;
  adaptMcp(raw: unknown): McpAdaptResult;
}