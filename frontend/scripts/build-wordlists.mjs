// Rebuilds src/data/wordlists.json from SecLists (MIT) password lists used by pentesters.
// Run: node scripts/build-wordlists.mjs   (bump SECLISTS_SHA to update)
import { writeFile, mkdir } from 'node:fs/promises';

const SECLISTS_SHA = 'c2920da8a685ea1a0c88ddbe0898a650b006ba5d';
const BASE = `https://raw.githubusercontent.com/danielmiessler/SecLists/${SECLISTS_SHA}/Passwords/Common-Credentials/`;

// Order = label index used in the output bitmask
const SOURCES = [
  ['xato-net-10-million-passwords-100000.txt', 'Xato 10M passwords (top 100k)'],
  ['Pwdb_top-100000.txt', 'Pwdb breach aggregate (top 100k)'],
  ['100k-most-used-passwords-NCSC.txt', 'NCSC / HaveIBeenPwned top 100k'],
  ['darkweb2017_top-10000.txt', 'Dark web dumps 2017 (top 10k)'],
  ['probable-v2_top-12000.txt', 'Probable Wordlists v2 (top 12k)'],
  ['2025-199_most_used_passwords.txt', 'Most used passwords 2025'],
];

const best = new Map(); // password -> { rank (best fractional position across lists), mask }
for (const [i, [file]] of SOURCES.entries()) {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const words = (await res.text()).split(/\r?\n/).map(w => w.trim()).filter(Boolean);
  words.forEach((w, idx) => {
    const rank = idx / words.length; // normalise so lists of different length interleave by popularity
    const e = best.get(w);
    if (e) { e.rank = Math.min(e.rank, rank); e.mask |= 1 << i; }
    else best.set(w, { rank, mask: 1 << i });
  });
  console.log(`${file}: ${words.length}`);
}

const sorted = [...best.entries()].sort((a, b) => a[1].rank - b[1].rank);
const out = {
  source: `SecLists@${SECLISTS_SHA} Passwords/Common-Credentials (MIT)`,
  labels: SOURCES.map(s => s[1]),
  words: sorted.map(([w]) => w), // most common first: zxcvbn ranks dictionary entries by index
  // one char per word: charCode - 48 = bitmask of SOURCES that contain it (6 sources -> max 63)
  masks: sorted.map(([, e]) => String.fromCharCode(48 + e.mask)).join(''),
};
await mkdir(new URL('../src/data/', import.meta.url), { recursive: true });
await writeFile(new URL('../src/data/wordlists.json', import.meta.url), JSON.stringify(out));
console.log(`unique: ${out.words.length}`);
