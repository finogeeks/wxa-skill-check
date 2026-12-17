import { finclipHostAdapter } from './finclip';
import type { HostAdapter } from './types';
import { wechatHostAdapter } from './wechat';

export const HOST_IDS = ['wechat', 'finclip'] as const;
export type HostId = (typeof HOST_IDS)[number];

export function resolveHostAdapter(id: string): HostAdapter | undefined {
  if (id === 'wechat') return wechatHostAdapter;
  if (id === 'finclip') return finclipHostAdapter;
  return undefined;
}

export function parseHostId(raw: string | undefined): HostId {
  return raw === 'finclip' ? 'finclip' : 'wechat';
}