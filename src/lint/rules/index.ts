import type { Rule } from '../../core/types';
import * as mcp from './mcp';
import * as skillmd from './skillmd';
import * as safety from './safety';
import * as project from './project';

export const rules: Rule[] = [
  ...Object.values(mcp),
  ...Object.values(skillmd),
  ...Object.values(safety),
  ...Object.values(project),
];
