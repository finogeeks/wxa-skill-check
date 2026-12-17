import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wechatHostAdapter, type HostAdapter } from './host';
import { normalizedSubpackageRoot, siblingSkillPaths } from './subpackage';
import type { Diagnostic, ProjectIR, SkillIR } from './types';

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function loadProject(root: string, host: HostAdapter = wechatHostAdapter): ProjectIR {
  const appFile = join(root, 'app.json');
  if (!existsSync(appFile)) throw new Error(`找不到 ${appFile}`);

  const appJson = readJson(appFile);
  const loadErrors: Diagnostic[] = [];

  const pages = new Set<string>(appJson.pages ?? []);
  for (const sp of appJson.subPackages ?? appJson.subpackages ?? []) {
    for (const p of sp.pages ?? []) pages.add(`${String(sp.root).replace(/\/$/, '')}/${p}`);
  }

  const agentSkills: { name: string; path: string }[] = appJson.agent?.skills ?? [];
  const allSkillPaths = agentSkills.map((s) => String(s.path));
  const subPackages = appJson.subPackages ?? appJson.subpackages ?? [];

  const skills: SkillIR[] = [];
  for (const s of agentSkills) {
    const dir = join(root, s.path);
    const mcpFile = join(dir, 'mcp.json');
    const skillMdFile = join(dir, 'SKILL.md');
    const dirEntries = existsSync(dir) ? readdirSync(dir) : [];
    const hasStrictSkillMd = dirEntries.includes('SKILL.md');

    if (!existsSync(mcpFile)) {
      loadErrors.push({
        rule: 'load/missing-file',
        severity: 'error',
        message: `Skill "${s.name}" 缺少 mcp.json`,
        file: dir,
      });
      continue;
    }

    if (!hasStrictSkillMd) {
      const wrongCase = dirEntries.some((n) => n.toLowerCase() === 'skill.md' && n !== 'SKILL.md');
      loadErrors.push({
        rule: 'project/skillmd-filename',
        severity: 'error',
        message: wrongCase
          ? `Skill "${s.name}" 存在 skill.md 但文件名必须为严格大写的 SKILL.md`
          : `Skill "${s.name}" 缺少 SKILL.md`,
        file: dir,
      });
      continue;
    }

    let raw: unknown;
    try {
      raw = readJson(mcpFile);
    } catch (e) {
      loadErrors.push({
        rule: 'load/invalid-json',
        severity: 'error',
        message: `mcp.json 不是合法 JSON：${(e as Error).message}`,
        file: mcpFile,
      });
      continue;
    }

    const { interfaces, components, diagnostics } = host.adaptMcp(raw);
    for (const d of diagnostics) {
      loadErrors.push({ ...d, file: d.file || mcpFile });
    }

    const skillMd = readFileSync(skillMdFile, 'utf8');
    const skillPath = String(s.path);
    skills.push({
      name: s.name,
      path: skillPath,
      projectRoot: root,
      subpackageRoot: normalizedSubpackageRoot(skillPath, subPackages),
      siblingSkillPaths: siblingSkillPaths(skillPath, allSkillPaths, subPackages),
      dir,
      mcpFile,
      skillMdFile,
      indexFile: join(dir, 'index.js'),
      interfaces,
      components,
      skillMd,
      skillMdLines: skillMd.split('\n'),
    });
  }

  return { root, appJson, pages, skills, loadErrors, host, sizeLimits: host.sizeLimits };
}