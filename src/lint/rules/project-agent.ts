import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Diagnostic, ProjectIR, ProjectRule } from '../../core/types';
import { diag } from './util';

const utf8ByteLength = (text: string) => Buffer.byteLength(text, 'utf8');

/** V016: each agent.skills[] entry needs a non-empty description. */
export const agentSkillDescriptions: ProjectRule = {
  id: 'project/agent-skill-description',
  check: (project) => {
    const skills: { name?: string; path?: string; description?: string }[] =
      project.appJson.agent?.skills ?? [];
    const out: Diagnostic[] = [];
    for (const entry of skills) {
      const label = entry.name ?? entry.path ?? '(unnamed)';
      const desc = entry.description;
      if (typeof desc !== 'string' || !desc.trim()) {
        out.push(
          diag(
            'project/agent-skill-description',
            'error',
            `app.json agent.skills 条目 "${label}" 缺少非空 description`,
            join(project.root, 'app.json'),
            '后台注册要求每个 skill 条目都有 description',
          ),
        );
      }
    }
    return out;
  },
};

/** V020: AGENTS.md byte limit when agent.instruction points at a file. */
export const agentsMdSize: ProjectRule = {
  id: 'project/agents-md-size',
  check: (project) => {
    const instruction = project.appJson.agent?.instruction;
    if (instruction == null || String(instruction).trim() === '') return [];

    const rel = String(instruction).replace(/^\//, '');
    const file = resolve(project.root, rel);
    const max = project.sizeLimits.agentsMdMaxBytes;

    if (!existsSync(file)) {
      return [
        diag(
          'project/agents-md-missing',
          'error',
          `agent.instruction 指向的文件不存在：${rel}`,
          join(project.root, 'app.json'),
          '创建 AGENTS.md 或修正 agent.instruction 路径',
        ),
      ];
    }

    const bytes = utf8ByteLength(readFileSync(file, 'utf8'));
    if (bytes <= max) return [];
    return [
      diag(
        'project/agents-md-size',
        'error',
        `AGENTS.md（${rel}）为 ${bytes} UTF-8 字节，超过上限 ${max}`,
        file,
        '只保留跨 skill 的全局指引，单 skill 细节放回各自 SKILL.md',
      ),
    ];
  },
};