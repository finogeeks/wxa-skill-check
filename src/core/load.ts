import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wechatHostAdapter } from './host';
import { normalizedSubpackageRoot, siblingSkillPaths } from './subpackage';
import type { Diagnostic, ProjectIR, SkillIR } from './types';

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function loadProject(root: string, host = wechatHostAdapter): ProjectIR {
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

    if (!existsSync(mcpFile) || !existsSync(skillMdFile)) {
      loadErrors.push({
        rule: 'load/missing-file',
        severity: 'error',
        message: `Skill "${s.name}" 缺少 mcp.json 或 SKILL.md`,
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

  return { root, appJson, pages, skills, loadErrors };
}