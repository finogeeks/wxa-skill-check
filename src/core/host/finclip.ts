import type { HostAdapter } from './types';
import { WECHAT_INTERFACE_JSAPI_ALLOWLIST } from './wechat-interface-jsapi';
import { WeChatHostAdapter } from './wechat';

const wechatMcp = new WeChatHostAdapter();

/**
 * FinClip AI-mode host: same mcp.json / size limits as WeChat; registration uses `ft.modelContext`.
 */
export class FinClipHostAdapter implements HostAdapter {
  readonly id = 'finclip';
  readonly registrationNamespace = 'ft.modelContext';
  readonly componentDriftWarning = false;
  readonly interfaceJsapiAllowlist = WECHAT_INTERFACE_JSAPI_ALLOWLIST;
  readonly sizeLimits = wechatMcp.sizeLimits;

  adaptMcp(raw: unknown) {
    return wechatMcp.adaptMcp(raw);
  }
}

export const finclipHostAdapter = new FinClipHostAdapter();