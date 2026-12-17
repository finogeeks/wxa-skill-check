import type { CallResult } from './types';

type Fn = (...args: any[]) => any;

export type CloudFunctionHandler = (data: any, ctx: { OPENID: string }) => unknown | Promise<unknown>;
export type RequestHandler = (req: {
  url: string;
  method: string;
  data: any;
  header: Record<string, string>;
}) => unknown | Promise<unknown>;

interface Route {
  match: string | RegExp;
  method?: string;
  handler: RequestHandler;
}

export interface BackendCall {
  kind: 'cloudFunction' | 'request';
  target: string;
  input: unknown;
  output?: unknown;
  error?: string;
}

const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** 测试用的假后端：替代云函数和自建服务，并记录所有调用 */
export class MockBackend {
  private cf = new Map<string, CloudFunctionHandler>();
  private routes: Route[] = [];
  private seq = 0;

  readonly storage = new Map<string, unknown>();
  readonly wxOverrides = new Map<string, Fn>();
  readonly extraPermissions = new Set<string>();
  readonly calls: BackendCall[] = [];

  onCloudFunction(name: string, handler: CloudFunctionHandler): this {
    this.cf.set(name, handler);
    return this;
  }

  onRequest(match: string | RegExp, handler: RequestHandler, method?: string): this {
    this.routes.push({ match, handler, method: method?.toUpperCase() });
    return this;
  }

  /** 给任意 wx API 加 mock；默认同时把它加入权限集（permit=false 可保持"无权限"） */
  mockWx(api: string, fn: Fn, permit = true): this {
    this.wxOverrides.set(api, fn);
    if (permit) this.extraPermissions.add(api);
    return this;
  }

  async callFunction(name: string, data: unknown, openid: string): Promise<CallResult> {
    const rec: BackendCall = { kind: 'cloudFunction', target: name, input: clone(data) };
    this.calls.push(rec);
    const h = this.cf.get(name);
    if (!h) {
      rec.error = 'function not found';
      throw { errMsg: `cloud.callFunction:fail function not found: ${name}` };
    }
    try {
      const result = clone(await h(clone(data) ?? {}, { OPENID: openid }));
      rec.output = result;
      return { errMsg: 'cloud.callFunction:ok', result, requestID: `mock-${++this.seq}` };
    } catch (e: any) {
      rec.error = String(e?.message ?? e);
      throw { errMsg: `cloud.callFunction:fail ${rec.error}` };
    }
  }

  async handleRequest(req: { url: string; method?: string; data?: unknown; header?: Record<string, string> }) {
    const method = (req.method ?? 'GET').toUpperCase();
    const rec: BackendCall = { kind: 'request', target: `${method} ${req.url}`, input: clone(req.data) };
    this.calls.push(rec);
    const route = this.routes.find(
      (r) =>
        (!r.method || r.method === method) &&
        (typeof r.match === 'string' ? r.match === req.url : r.match.test(req.url)),
    );
    if (!route) {
      rec.error = 'route not found';
      throw { errMsg: `request:fail mock route not found: ${method} ${req.url}` };
    }
    try {
      const out: any = await route.handler({ url: req.url, method, data: clone(req.data), header: req.header ?? {} });
      const isResp = out && typeof out === 'object' && 'statusCode' in out && 'data' in out;
      const data = clone(isResp ? out.data : out);
      rec.output = data;
      return { errMsg: 'request:ok', data, statusCode: isResp ? out.statusCode : 200, header: {}, cookies: [] };
    } catch (e: any) {
      rec.error = String(e?.message ?? e);
      throw { errMsg: `request:fail ${rec.error}` };
    }
  }
}
