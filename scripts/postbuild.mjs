// Runs after `next build` (npm "postbuild") on the static export in out/.
//
// 1. Flattens the router's prefetch files. The browser asks for names like
//    "loan/__next.loan.__PAGE__.txt", but on Windows `next build` writes them
//    as "loan/__next.loan/__PAGE__.txt" (it joins Windows paths with "\"), so
//    every prefetch 404s and in-app navigation shows a blank page. Builds on
//    Linux/macOS are already flat and pass through unchanged.
// 2. Writes the list of every file, and a hash of their contents as the
//    version, into out/sw.js so the service worker can store the whole app for
//    offline use.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = 'out';
const SKIP = new Set(['sw.js', '404.html', '.nojekyll']);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const toPosix = (f) => relative(OUT, f).split(sep).join('/');

// 1. "a/__next.a/b/__PAGE__.txt" -> "a/__next.a.b.__PAGE__.txt"
let flattened = 0;
const nestedRoots = new Set();
for (const file of walk(OUT).map(toPosix)) {
  const parts = file.split('/');
  const i = parts.findIndex((p, idx) => p.startsWith('__next.') && idx < parts.length - 1);
  if (i === -1) continue;
  const flat = [...parts.slice(0, i), parts.slice(i).join('.')].join('/');
  renameSync(join(OUT, file), join(OUT, flat));
  nestedRoots.add(parts.slice(0, i + 1).join('/'));
  flattened++;
}
for (const dir of nestedRoots) rmSync(join(OUT, dir), { recursive: true, force: true });

// 2. Service worker precache list and version.
const files = walk(OUT)
  .map(toPosix)
  .filter((f) => !SKIP.has(f) && !f.startsWith('_not-found') && !f.startsWith('404/'))
  .sort();

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(OUT, f)));
const buildId = hash.digest('hex').slice(0, 12);

// Pages are requested by folder ("loan/"), not "loan/index.html".
const precache = files.map((f) => (f === 'index.html' ? '' : f.endsWith('/index.html') ? f.slice(0, -'index.html'.length) : f));

const swPath = join(OUT, 'sw.js');
const sw = readFileSync(swPath, 'utf8')
  .replace("const BUILD_ID = 'dev';", `const BUILD_ID = '${buildId}';`)
  .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(precache)};`);
if (!sw.includes(buildId)) throw new Error('postbuild: placeholders not found in out/sw.js');
writeFileSync(swPath, sw);

const bytes = files.reduce((s, f) => s + statSync(join(OUT, f)).size, 0);
if (flattened) console.log(`postbuild: flattened ${flattened} prefetch files`);
console.log(`postbuild: ${files.length} files (${(bytes / 1024 / 1024).toFixed(1)} MB) precached as payoff-${buildId}`);
