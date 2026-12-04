// Writes the Staircase and Level transition report (output of tools/validate.mjs) to reports/transitions.txt.
// Run with:  npm run report
// Exits with the same code as the validation command, so a failing check still fails the script.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = spawnSync(process.execPath, [join(root, 'tools', 'validate.mjs')], { cwd: root, encoding: 'utf8' });
const out = `${run.stdout || ''}${run.stderr || ''}`;
const header = `Transition test report (node tools/validate.mjs)\nResult: ${run.status === 0 ? 'PASS' : 'FAIL'} (exit code ${run.status})\n\n`;
mkdirSync(join(root, 'reports'), { recursive: true });
const file = join(root, 'reports', 'transitions.txt');
writeFileSync(file, header + out);
console.log(`Wrote ${file}`);
process.exit(run.status === null ? 1 : run.status);
