// Runs every browser check in tools/steps/ against a running local server, one fresh browser each, and fails if any
// reports a console error, an exception, a failed request or a failed expectation. Screenshots go to reports/shots/.
//   npm start            (in one terminal)
//   npm run smoke        (in another)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = process.argv[2] || 'http://localhost:8080/';
// in order: menus and the film, the first minutes of play, the tools, later Levels, the end
const RUNS = ['title', 'start-game', 'arrival', 'examine', 'photo', 'blueprint', 'ledger', 'objects', 'level2', 'visual', 'patrol', 'prologue', 'ending'];
let failed = 0;
for (const name of RUNS) {
  const r = spawnSync(process.execPath, [join(root, 'tools', 'smoke.mjs'), url, '--wait', '5000', '--steps', join(root, 'tools', 'steps', `${name}.json`)], { encoding: 'utf8', timeout: 240000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) console.log(out.split('\n').filter((l) => /problem|failed|error|exception/i.test(l)).map((l) => `      ${l.trim()}`).join('\n'));
}
console.log(failed ? `\n${failed} browser check(s) failed.` : '\nEvery browser check passed.');
process.exit(failed ? 1 : 0);
