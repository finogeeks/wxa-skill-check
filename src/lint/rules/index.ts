import type { ProjectRule, Rule } from '../../core/types';
import * as limits from './limits';
import * as mcp from './mcp';
import * as skillmd from './skillmd';
import * as safety from './safety';
import * as project from './project';
import * as projectAgent from './project-agent';
import * as compat from './compat';

export const rules: Rule[] = [
  ...Object.values(mcp),
  ...Object.values(skillmd),
  ...Object.values(safety),
  ...Object.values(project),
  ...Object.values(limits),
  ...Object.values(compat),
];

export const projectRules: ProjectRule[] = [
  ...Object.values(projectAgent),
];
