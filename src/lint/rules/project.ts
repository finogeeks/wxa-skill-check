import type { Rule } from '../../core/types';
import { diag } from './util';

/** 官方要求：SKILL 放在独立分包里，并在 app.json 声明 */
export const skillInIndependentSubpackage: Rule = {
  id: 'project/skill-not-independent',
  check: (s, project) => {
    const norm = (p: string) => p.replace(/\/$/, '');
    const sp = (project.appJson.subPackages ?? project.appJson.subpackages ?? []).find(
      (x: any) => norm(String(x.root)) === norm(s.path),
    );
    if (!sp) {
      return [diag('project/skill-not-independent', 'error',
        `Skill ${s.name} 的路径 ${s.path} 不是任何分包的 root`, 'app.json',
        '在 subPackages 里添加 { "root": "' + s.path + '", "independent": true, "pages": [] }')];
    }
    if (!sp.independent) {
      return [diag('project/skill-not-independent', 'error',
        `Skill ${s.name} 所在分包没有设置 independent: true`, 'app.json')];
    }
    return [];
  },
};
