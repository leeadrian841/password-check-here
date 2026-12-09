// Self-check for crack-time estimates. Run: node src/utils/passwordAnalyzer.check.mjs
import assert from 'node:assert/strict';
import { analyzePassword, zxcvbnReady } from './passwordAnalyzer.js';

// Before dictionaries load: random-character brute force only, built-in list still flags the obvious
assert.ok(analyzePassword('xK9#mQ2v').timeToCrack.seconds > 0);
assert.ok(analyzePassword('password').isBreached);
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
// Random passwords with a small accidental pattern stay strong (zxcvbn prices unmatched chars at 10 each)
assert.ok(t('hal!)[D*rYi$frsH') > 100 * YEAR, 'random 16-char with tiny dictionary match');
assert.equal(analyzePassword('hal!)[D*rYi$frsH').hasPatterns, false, 'tiny accidental match is not a pattern');
// Entropy shown to users follows the guess count, not character variety
assert.ok(analyzePassword('Summer2025!').entropy < 30);
assert.ok(analyzePassword('vR7#qLx2!mZp9@Tw4&Kd').entropy > 100);
// "72v0" is a real wordlist entry, so only the other 8 chars need brute force: days, not "Instant"
assert.ok(t('72v0nu1<K03F') > 86400, 'random 12-char starting with a wordlist token');
// Same charset and length as the app's generator; observed worst is > 100 years, assert a loose floor
const { randomInt } = await import('node:crypto');
const GEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?';
for (let i = 0; i < 500; i++) {
  const p = Array.from({ length: 16 }, () => GEN[randomInt(GEN.length)]).join('');
  assert.ok(t(p) > YEAR, `generated password ${p} rated ${analyzePassword(p).timeToCrack.display}`);
}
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
