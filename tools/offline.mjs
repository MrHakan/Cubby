/**
 * List everything the game needs, for playing without a connection.
 *
 *   node tools/offline.mjs           write docs/sw.js
 *   node tools/offline.mjs --check   say whether it is up to date
 *
 * The version is a fingerprint of the files themselves, so any change to the
 * game is a new version, and the old copy is thrown away whole.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// The 2021 game has its own page and a lot of sound; it is not kept.
const files = walk(docs).map((p) => relative(docs, p)).filter((p) => /\.(html|js|css|woff2|svg|png|webmanifest)$/.test(p) && !p.startsWith('classic/') && p !== 'sw.js').sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(docs, f)));

export const text = `// Written by tools/offline.mjs. Keeps one whole copy of the game for when there
// is no connection. With one, everything comes fresh from the network.
const VERSION = 'cubby-${hash.digest('hex').slice(0, 12)}';
const FILES = [
  './',
${files.map((f) => `  '${f}',`).join('\n')}
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cubby-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/classic/')) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
`;

const at = join(docs, 'sw.js');
if (process.argv.includes('--check')) {
  let now = '';
  try { now = readFileSync(at, 'utf8'); } catch { /* not there */ }
  if (now !== text) { console.log('docs/sw.js is out of date: run node tools/offline.mjs'); process.exit(1); }
  console.log(`offline copy up to date, ${files.length} files`);
} else { writeFileSync(at, text); console.log(`wrote docs/sw.js, ${files.length} files`); }
