import { findContainingSubpackage } from '../../core/subpackage';
import type { Rule } from '../../core/types';
import { diag } from './util';

/** 官方要求：SKILL 放在独立分包里，并在 app.json 声明 */
export const skillInIndependentSubpackage: Rule = {
  id: 'project/skill-not-independent',
  check: (s, project) => {
    const subPackages = project.appJson.subPackages ?? project.appJson.subpackages ?? [];
    const sp = findContainingSubpackage(s.path, subPackages);
    if (!sp) {
      return [diag('project/skill-not-independent', 'error',
        `Skill ${s.name} 的路径 ${s.path} 不在任何分包的 root 之下`, 'app.json',
        '在 subPackages 里添加独立分包 root，并让 skill.path 等于或位于该 root 下')];
    }
    if (!sp.independent) {
      return [diag('project/skill-not-independent', 'error',
        `Skill ${s.name} 所在分包 ${sp.root} 没有设置 independent: true`, 'app.json')];
    }
    return [];
  },
};
