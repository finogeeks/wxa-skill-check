import type { EvalCase } from './types';
import type { ProjectIR, SkillIR } from '../core/types';

export function resolveSkillForCase(project: ProjectIR, case_: EvalCase): SkillIR {
  if (case_.skill) {
    const hit = project.skills.find((s) => s.name === case_.skill);
    if (!hit) {
      throw new Error(`用例 "${case_.id}" 指定的 skill "${case_.skill}" 未在项目中找到`);
    }
    return hit;
  }
  if (project.skills.length === 1) return project.skills[0]!;
  if (project.skills.length === 0) {
    throw new Error(`用例 "${case_.id}" 无法匹配 skill：项目未加载任何 Skill`);
  }
  throw new Error(`用例 "${case_.id}" 缺少 skill 字段：项目中有 ${project.skills.length} 个 Skill`);
}