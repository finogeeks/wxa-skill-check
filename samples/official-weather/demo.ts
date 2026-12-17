import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { loadProject } from '../../src/core/load';
import { SkillSandbox } from '../../src/runtime';

const root = dirname(fileURLToPath(import.meta.url));
const skill = loadProject(root).skills[0];
const sb = SkillSandbox.create(skill);

const r = await sb.call('getWeather', { city: '上海' });
const status = r.ok ? '✔' : `✖ ${r.error!.kind}`;
console.log(`\n${status}  getWeather(${JSON.stringify({ city: '上海' })})  ${r.durationMs}ms`);
if (r.result) {
  console.log('   content:', JSON.stringify(r.result.content));
  console.log('   structured:', JSON.stringify(r.result.structuredContent));
}
for (const w of r.warnings) console.log('   warn   :', w);