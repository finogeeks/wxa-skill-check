import type { AsyncRule } from '../../core/types';
import { descriptionQuality } from './description-quality';

export const llmRules: AsyncRule[] = [descriptionQuality];
