/**
 * The game as a zip that games sites like itch.io can play in a page of their own.
 *
 *   node tools/itch.mjs cubby.zip
 *
 * It is docs/ as it stands, less what only makes sense at its own address: the pages
 * that invitations and dares open on, the pictures shown with links to it, and the
 * offline copy. In somebody else's page the game hands out links to its own address.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(process.argv[2] || 'cubby.zip'), docs = fileURLToPath(new URL('../docs/', import.meta.url));
const AT_HOME = /^(gel|join|gec|beat|sw\.js|gallery\.json|assets\/(share|cover|worlds|invite-\w+|dare-\w+)\.jpg)(\/|$)/;
const dir = mkdtempSync(join(tmpdir(), 'cubby-'));
try {
  cpSync(docs, dir, { recursive: true, filter: (from) => !AT_HOME.test(from.slice(docs.length).replaceAll('\\', '/')) });
  const files = readdirSync(dir, { recursive: true }).filter((f) => statSync(join(dir, f)).isFile());
  rmSync(out, { force: true });
  execFileSync('zip', ['-q', '-X', '-r', out, '.'], { cwd: dir });
  // itch.io takes a thousand files at most, and index.html has to be at the top.
  if (!files.includes('index.html') || files.length > 900) throw new Error(`${files.length} files`);
  console.log(`${out}: ${files.length} files, ${(statSync(out).size / 1e6).toFixed(1)} MB`);
} finally { rmSync(dir, { recursive: true, force: true }); }
