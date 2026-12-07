// Self-check for crack-time estimates. Run: node src/utils/passwordAnalyzer.check.mjs
import assert from 'node:assert/strict';
import { analyzePassword, zxcvbnReady } from './passwordAnalyzer.js';

// Before dictionaries load: random-character brute force only
assert.ok(analyzePassword('xK9#mQ2v').timeToCrack.seconds > 0);
await zxcvbnReady;

const YEAR = 31536000;
const t = p => analyzePassword(p).timeToCrack.seconds;

// Human-pattern passwords must fall fast to an offline attack, whatever their character mix
for (const p of ['Password1!', 'P@ssw0rd2024', 'Summer2025!', 'aaaaaaaaaaaa', 'qwerty123456']) {
  assert.ok(t(p) < 3600, `${p} should crack in under an hour, got ${t(p)}s`);
  assert.notEqual(analyzePassword(p).strength, 'excellent', `${p} must not rate excellent`);
}
// Breached password: instant in every scenario
assert.ok(analyzePassword('Password1!').crackTimes.every(s => s.display === 'Instant'));
// A long random password still holds up offline
assert.ok(t('vR7#qLx2!mZp9@Tw4&Kd') > 100 * YEAR);
// Pentest/breach wordlists: hit carries rank and source names; dark-web list is among them
const hit = analyzePassword('letmein').wordlistHit;
assert.ok(hit && hit.rank > 0 && hit.sources.length > 0);
assert.ok(analyzePassword('letmein').isBreached);
assert.ok(analyzePassword('123456').wordlistHit.sources.some(s => s.includes('Dark web')));
assert.equal(analyzePassword('vR7#qLx2!mZp9@Tw4&Kd').wordlistHit, null);
// Scenarios are ordered fastest attacker first
const cs = analyzePassword('xK9#mQ2v').crackTimes.map(s => s.seconds);
assert.deepEqual([...cs].sort((a, b) => a - b), cs);

console.log('passwordAnalyzer checks passed');
