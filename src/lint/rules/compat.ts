import type { Rule } from '../../core/types';
import { diag } from './util';

/** Warn when the active host documents page relay but the skill still uses FinClip-style 原子组件 fields. */
export const componentDrift: Rule = {
  id: 'compat/component-drift',
  check: (s, project) => {
    if (!project.host.componentDriftWarning) return [];

    const componentPaths = s.interfaces
      .filter((i) => i.componentPath?.trim())
      .map((i) => i.componentPath!.trim());
    const componentEntries = s.components.filter((c) => c.path?.trim()).map((c) => c.path.trim());
    if (componentPaths.length === 0 && componentEntries.length === 0) return [];

    const fields: string[] = [];
    if (componentPaths.length > 0) fields.push('_meta.ui.componentPath');
    if (componentEntries.length > 0) fields.push('components[].path / relatedPage');

    return [
      diag(
        'compat/component-drift',
        'warn',
        `Skill 使用了原子组件卡片字段（${fields.join('、')}），与微信当前文档的页面接力（_meta.ui.pagePath）存在规格漂移；FinClip 仍文档化原子组件。`,
        s.mcpFile,
        '若主要面向微信 AI 模式，优先用 pagePath 做接力；若需兼容 FinClip 原子组件，可保留 components 并在 FinClip App 中验证 UI。',
      ),
    ];
  },
};