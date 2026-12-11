// node dev/check-sw.mjs
// Makes sure the offline file list in sw.js names every file the game needs, and nothing that does not exist.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const listed = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((f) => f !== './');

const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const needed = ['index.html', 'manifest.webmanifest', ...walk('css'), ...walk('js'), ...walk('icons')];

const missing = needed.filter((f) => !listed.includes(f));
const stale = listed.filter((f) => !existsSync(join(root, f)));
if (missing.length) console.log('not in sw.js:', missing.join(', '));
if (stale.length) console.log('listed in sw.js but gone:', stale.join(', '));
console.log(missing.length || stale.length ? 'FAIL' : `ok, ${listed.length} files listed`);
process.exit(missing.length || stale.length ? 1 : 0);
