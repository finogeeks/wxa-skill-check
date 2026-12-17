import type { Rule } from '../../core/types';
import { diag } from './util';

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
      .filter((i) => i.component && !s.components.some((c) => c.name === i.component))
      .map((i) =>
        diag('mcp/unknown-component', 'error',
          `接口 ${i.name} 引用了未声明的组件 ${i.component}`, s.mcpFile),
      ),
};

export const relatedPageMissing: Rule = {
  id: 'mcp/related-page-missing',
  check: (s, project) =>
    s.components
      .filter((c) => c.relatedPage && !project.pages.has(c.relatedPage.replace(/^\//, '')))
      .map((c) =>
        diag('mcp/related-page-missing', 'error',
          `组件 ${c.name} 的 relatedPage "${c.relatedPage}" 不在 app.json 的页面列表中`, s.mcpFile,
          '卡片右上角"进入小程序"会跳到该页面，路径写错会失效'),
      ),
};
