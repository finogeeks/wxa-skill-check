import type { MockBackend } from './backend';
import { SandboxError } from './errors';
import type { WxCall } from './types';

/**
 * ⚠️ 假设的 interface 上下文权限集。
 * 官方只说三个执行上下文的权限不同，我没找到具体清单；
 * 拿到清单后改这里，或在 SandboxOptions.permissions 里覆盖。
 */
export const DEFAULT_INTERFACE_PERMISSIONS = [
  'cloud.init',
  'cloud.callFunction',
  'request',
  'getStorageSync',
  'setStorageSync',
  'removeStorageSync',
];

type Fn = (...args: any[]) => any;

const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

export interface WxEnv {
  backend: MockBackend;
  openid: string;
  permissions: Set<string>;
  record: (call: WxCall) => void;
}

export function createWx(env: WxEnv): any {
  const { backend, openid, record } = env;

  /** 同时支持 callback 风格（success/fail/complete）和 Promise 风格 */
  const settle = (api: string, opts: any, exec: (args: any) => Promise<any>) => {
    const { success, fail, complete, ...rest } = opts ?? {};
    const args = clone(rest);
    const p = exec(args).then(
      (res) => {
        record({ api, args, outcome: 'ok', response: clone(res) });
        return res;
      },
      (err) => {
        record({ api, args, outcome: 'fail', response: clone(err) });
        throw err;
      },
    );
    p.catch(() => {}); // 用户代码忽略了 Promise 也不会拖垮宿主进程
    if (success || fail || complete) {
      const safe = (f: Fn | undefined, v: unknown) => {
        try { f?.(v); } catch { /* 用户回调里的异常不影响宿主 */ }
      };
      p.then(
        (res) => { safe(success, res); safe(complete, res); },
        (err) => { safe(fail, err); safe(complete, err); },
      );
      return { abort() {} };
    }
    return p;
  };

  const impls = new Map<string, Fn>([
    ['cloud.init', () => undefined],
    ['cloud.callFunction', (o) => settle('cloud.callFunction', o, (a) => backend.callFunction(a.name, a.data, openid))],
    ['request', (o) => settle('request', o, (a) => backend.handleRequest(a))],
    ['getStorageSync', (key: string) => {
      const v = backend.storage.has(key) ? backend.storage.get(key) : '';
      record({ api: 'getStorageSync', args: { key }, outcome: 'ok', response: v });
      return clone(v);
    }],
    ['setStorageSync', (key: string, value: unknown) => {
      backend.storage.set(key, clone(value));
      record({ api: 'setStorageSync', args: { key }, outcome: 'ok' });
    }],
    ['removeStorageSync', (key: string) => {
      backend.storage.delete(key);
      record({ api: 'removeStorageSync', args: { key }, outcome: 'ok' });
    }],
  ]);
  for (const [api, fn] of backend.wxOverrides) {
    impls.set(api, (...a: unknown[]) => {
      record({ api, args: clone(a), outcome: 'ok' });
      return fn(...a);
    });
  }

  const namespace = (path: string): any =>
    new Proxy({}, {
      get(_t, prop) {
        if (typeof prop === 'symbol' || prop === 'then') return undefined;
        const full = path ? `${path}.${prop}` : prop;
        if ([...impls.keys()].some((k) => k.startsWith(`${full}.`))) return namespace(full);
        // 没实现的 API 也返回函数：调用时给出可操作的错误信息，而不是 "x is not a function"
        return (...args: unknown[]) => {
          if (!env.permissions.has(full)) {
            throw new SandboxError('permission',
              `wx.${full} 不在 interface 上下文的权限集中（如确认可用，通过 permissions 选项或 backend.mockWx 放行）`);
          }
          const impl = impls.get(full);
          if (!impl) {
            throw new SandboxError('no_mock', `wx.${full} 没有 mock 实现，可用 backend.mockWx("${full}", fn) 添加`);
          }
          return impl(...args);
        };
      },
    });

  return namespace('');
}
