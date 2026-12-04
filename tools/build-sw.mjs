// Run by the deploy workflow on the published folder: stamps sw.js with this release's version
// and the list of every file to save for offline play.
// Usage: node tools/build-sw.mjs _site <version>
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [dir = '_site', version = Date.now().toString(36)] = process.argv.slice(2);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(dir, p).split('\\').join('/'));
  }
})(dir);
const list = ['./', ...files.filter((f) => f !== 'sw.js' && !f.endsWith('.md') && !f.endsWith('LICENSE')).sort()];
const swPath = join(dir, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
sw = sw.replace(/const FILES = \[[^\]]*\];/, `const FILES = ${JSON.stringify(list)};`);
writeFileSync(swPath, sw);
console.log(`sw.js: version ${version}, ${list.length} files`);
