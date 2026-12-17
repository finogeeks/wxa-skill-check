export type ApiHandler = (params: unknown) => unknown | Promise<unknown>;

export type Middleware = (
  ctx: { name: string; params: unknown },
  next: () => Promise<unknown>,
) => Promise<unknown>;

function compose(name: string, middlewares: Middleware[], handler: ApiHandler): ApiHandler {
  return async (params: unknown) => {
    let idx = -1;
    const dispatch = async (i: number): Promise<unknown> => {
      if (i <= idx) throw new Error('next() called multiple times');
      idx = i;
      const mw = middlewares[i];
      if (!mw) return handler(params);
      return mw({ name, params }, () => dispatch(i + 1));
    };
    return dispatch(0);
  };
}

export interface ModelContextMock {
  createSkill(_skillPath: string): {
    use(middleware: Middleware): void;
    registerAPI(name: string, fn: ApiHandler): void;
  };
  registerAPI(name: string, fn: ApiHandler): void;
}

export function createModelContext(handlers: Map<string, ApiHandler>): ModelContextMock {
  const register = (middlewares: Middleware[], name: string, fn: ApiHandler) => {
    if (typeof name !== 'string' || !name) throw new TypeError('registerAPI requires a non-empty api name');
    if (typeof fn !== 'function') throw new TypeError('registerAPI requires a function handler');
    handlers.set(name, compose(name, [...middlewares], fn));
  };

  return {
    createSkill(_skillPath: string) {
      const middlewares: Middleware[] = [];
      return {
        use(middleware: Middleware) {
          if (typeof middleware !== 'function') throw new TypeError('skill.use requires a function');
          middlewares.push(middleware);
        },
        registerAPI(name: string, fn: ApiHandler) {
          register(middlewares, name, fn);
        },
      };
    },
    registerAPI(name: string, fn: ApiHandler) {
      register([], name, fn);
    },
  };
}