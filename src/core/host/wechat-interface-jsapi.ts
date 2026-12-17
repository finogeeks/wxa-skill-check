/**
 * Interface-side JSAPI allowlist for WeChat (subset until PR 2 / #6 imports JSAPI_WHITELIST.md).
 * Sandbox permission checks will read `WeChatHostAdapter.interfaceJsapiAllowlist`.
 */
export const WECHAT_INTERFACE_JSAPI_ALLOWLIST: readonly string[] = [
  'cloud.init',
  'cloud.callFunction',
  'cloud.database',
  'request',
  'login',
  'checkSession',
  'getStorage',
  'setStorage',
  'getStorageSync',
  'setStorageSync',
  'removeStorage',
  'clearStorage',
  'uploadFile',
  'downloadFile',
  'getLocation',
  'getFuzzyLocation',
  'modelContext.registerAPI',
  'modelContext.createSkill',
];