import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadProject } from '../src/core/load';

export const iface = (
  name: string,
  props: Record<string, { type: string; description?: string }> = {},
  required: string[] = [],
  description = `${name} 的测试描述，长度足够`,
) => ({ name, description, inputSchema: { type: 'object', properties: props, required } });

/** 在临时目录里搭一个最小 Skill 项目，并用真实 loader 载入 */
export function makeSkill(opts: {
  interfaces: any[];
  indexJs: string;
  skillMd?: string;
  files?: Record<string, string>;
}) {
  const root = mkdtempSync(join(tmpdir(), 'wxa-skill-check-'));
  const dir = join(root, 'skills/s');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, 'app.json'), JSON.stringify({
    pages: [],
    subPackages: [{ root: 'skills/s', independent: true, pages: [] }],
    agent: { skills: [{ name: 's', path: 'skills/s', description: '测试 skill 描述' }] },
  }));
  writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ interfaces: opts.interfaces }));
  writeFileSync(join(dir, 'SKILL.md'), opts.skillMd ?? '# s');
  writeFileSync(join(dir, 'index.js'), opts.indexJs);
  for (const [f, content] of Object.entries(opts.files ?? {})) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), content);
  }
  const project = loadProject(root);
  return { project, skill: project.skills[0], root };
}
