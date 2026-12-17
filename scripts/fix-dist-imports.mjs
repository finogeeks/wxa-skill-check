#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const IMPORT_RE = /(from\s+['"])(\.\.?\/[^'"]+)(['"])/g;

function resolveImport(fromFile, spec) {
  if (spec.endsWith('.js')) return spec;
  const base = join(dirname(fromFile), spec);
  if (existsSync(`${base}.js`)) return `${spec}.js`;
  if (existsSync(join(base, 'index.js'))) return `${spec}/index.js`;
  return `${spec}.js`;
}

async function walk(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) await walk(p);
    else if (ent.name.endsWith('.js')) {
      let src = await readFile(p, 'utf8');
      src = src.replace(IMPORT_RE, (_, pre, spec, post) => {
        return `${pre}${resolveImport(p, spec)}${post}`;
      });
      await writeFile(p, src);
    }
  }
}

await walk(DIST);