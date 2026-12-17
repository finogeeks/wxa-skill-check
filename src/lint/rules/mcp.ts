import type { Rule } from '../../core/types';
import { diag, isRoutablePage } from './util';

const MIN_DESC_LEN = 8; // 粗略阈值，按你的语料调整

export const missingDescription: Rule = {
  id: 'mcp/missing-description',
  check: (s) =>
    s.interfaces
      .filter((i) => !i.description?.trim())
      .map((i) =>
        diag('mcp/missing-description', 'error', `接口 ${i.name} 没有描述`, s.mcpFile,
          'AI 选择接口主要靠 description，缺失会直接影响调用准确率'),
      ),
};

export const vagueDescription: Rule = {
  id: 'mcp/vague-description',
  check: (s) =>
    s.interfaces
      .filter((i) => i.description && i.description.trim().length < MIN_DESC_LEN)
      .map((i) =>
        diag('mcp/vague-description', 'warn',
          `接口 ${i.name} 的描述过短（"${i.description}"）`, s.mcpFile,
          '写明：做什么、什么时候该用、什么时候不该用、返回什么'),
      ),
};

export const paramMissingDescription: Rule = {
  id: 'mcp/param-missing-description',
  check: (s) =>
    s.interfaces.flatMap((i) =>
      i.params
        .filter((p) => !p.description?.trim())
        .map((p) =>
          diag('mcp/param-missing-description', 'warn',
            `${i.name}.${p.name} 缺少参数描述`, s.mcpFile,
            '说明含义、格式、取值来源（例如"必须来自 listTodos 返回的 id"）'),
        ),
    ),
};

export const unknownComponent: Rule = {
  id: 'mcp/unknown-component',
  check: (s) =>
    s.interfaces
      .filter((i) => i.componentPath && !s.components.some((c) => c.path === i.componentPath))
      .map((i) =>
        diag('mcp/unknown-component', 'error',
          `接口 ${i.name} 的 componentPath "${i.componentPath}" 在 components[] 中没有对应 path`, s.mcpFile,
          '在 mcp.json 顶层 components 添加 { "path": "<与 componentPath 完全一致>", "relatedPage": "/..." }'),
      ),
};

/** 关联了组件的接口：components[] 必须配置 relatedPage（官方 V015）。 */
export const relatedPageRequired: Rule = {
  id: 'mcp/related-page-required',
  check: (s) => {
    const out = [];
    for (const i of s.interfaces) {
      if (!i.componentPath) continue;
      const comp = s.components.find((c) => c.path === i.componentPath);
      if (!comp || comp.relatedPage?.trim()) continue;
      out.push(
        diag('mcp/related-page-required', 'error',
          `组件 path "${i.componentPath}"（接口 ${i.name}）缺少 relatedPage`, s.mcpFile,
          'relatedPage 必须以 / 开头，指向 app.json 中可路由的页面'),
      );
    }
    return out;
  },
};

export const relatedPageNotAbsolute: Rule = {
  id: 'mcp/related-page-not-absolute',
  check: (s) =>
    s.components
      .filter((c) => c.relatedPage?.trim() && !c.relatedPage.trim().startsWith('/'))
      .map((c) =>
        diag('mcp/related-page-not-absolute', 'error',
          `组件 ${c.path} 的 relatedPage "${c.relatedPage}" 必须以 / 开头`, s.mcpFile),
      ),
};

export const relatedPageMissing: Rule = {
  id: 'mcp/related-page-missing',
  check: (s, project) =>
    s.components
      .filter((c) => c.relatedPage?.trim() && c.relatedPage.trim().startsWith('/'))
      .filter((c) => !isRoutablePage(c.relatedPage!, project))
      .map((c) =>
        diag('mcp/related-page-missing', 'error',
          `组件 ${c.path} 的 relatedPage "${c.relatedPage}" 不在 app.json 的页面列表中`, s.mcpFile,
          '卡片右上角"进入小程序"会跳到该页面，路径写错会失效'),
      ),
};

export const pagePathNotAbsolute: Rule = {
  id: 'mcp/page-path-not-absolute',
  check: (s) =>
    s.interfaces
      .filter((i) => i.pagePath?.trim() && !i.pagePath.trim().startsWith('/'))
      .map((i) =>
        diag('mcp/page-path-not-absolute', 'error',
          `接口 ${i.name} 的 pagePath "${i.pagePath}" 必须以 / 开头`, s.mcpFile),
      ),
};

export const pagePathMissing: Rule = {
  id: 'mcp/page-path-missing',
  check: (s, project) =>
    s.interfaces
      .filter((i) => i.pagePath?.trim() && i.pagePath.trim().startsWith('/'))
      .filter((i) => !isRoutablePage(i.pagePath!, project))
      .map((i) =>
        diag('mcp/page-path-missing', 'error',
          `接口 ${i.name} 的 pagePath "${i.pagePath}" 不在 app.json 的页面列表中`, s.mcpFile,
          'handoff 接力页必须是 app.json 中可路由的页面'),
      ),
};