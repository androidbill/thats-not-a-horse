// Bumps js/version.js to YEAR.MONTH.DAY.NUMBER. Same day: the number goes up by one.
// A new day starts again at .01. Run it for every change: node dev/bump.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../js/version.js', import.meta.url));
const source = await readFile(file, 'utf8');
const old = /VERSION = '(\d{4})\.(\d{2})\.(\d{2})\.(\d{2})'/.exec(source);
if (!old) throw new Error('No YEAR.MONTH.DAY.NUMBER version found in js/version.js');

const now = new Date(); // the machine's own date, so "today" matches the person making the change
const pad = (n) => String(n).padStart(2, '0');
const today = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
const before = `${old[1]}.${old[2]}.${old[3]}`;
const number = before === today ? Number(old[4]) + 1 : 1;
if (number > 99) throw new Error('More than 99 releases in one day: widen the number first.');

const next = `${today}.${pad(number)}`;
await writeFile(file, source.replace(old[0], `VERSION = '${next}'`));
console.log(`${before}.${old[4]} -> ${next}`);
console.log(`Tag it after committing: git tag -a v${next} -m "Version ${next}"`);
