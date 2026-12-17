import { wechatHostAdapter } from './host';
import type { Component, Interface } from './types';

/** @deprecated Import `wechatHostAdapter` from `./host` — kept for existing imports. */
export function adaptMcp(raw: unknown): { interfaces: Interface[]; components: Component[] } {
  const { interfaces, components } = wechatHostAdapter.adaptMcp(raw);
  return { interfaces, components };
}