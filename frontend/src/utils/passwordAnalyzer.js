import { LOCAL_BREACHED_PASSWORDS } from './breachChecker.js';

const COMMON_PATTERNS = [
  /^(.)\1+$/, // All same characters
  /^(012|123|234|345|456|567|678|789|890)+/, // Sequential numbers
  /^(abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz)+/i, // Sequential letters
  /(.)\1{2,}/, // Repeated characters
];

// Calculate password entropy
function calculateEntropy(password) {
  let charSetSize = 0;
  
  if (/[a-z]/.test(password)) charSetSize += 26;
  if (/[A-Z]/.test(password)) charSetSize += 26;
  if (/[0-9]/.test(password)) charSetSize += 10;
  if (/[^a-zA-Z0-9]/.test(password)) charSetSize += 32;
  
  return password.length * Math.log2(charSetSize);
}

// zxcvbn models how real attackers guess (wordlists, leaked-password rules, keyboard walks, dates, l33t).
// Its dictionaries are ~850 KB gzipped, so they load in their own chunk; until then we use plain brute force.
// Pentest/breach wordlists (SecLists, rebuilt by scripts/build-wordlists.mjs) ride in the same lazy load.
let zxcvbn = null;
let wordlists = null; // { labels, masks, rank: Map<password, index> }
export const zxcvbnReady = Promise.all([
  import('@zxcvbn-ts/core'),
  import('@zxcvbn-ts/language-common'),
  import('@zxcvbn-ts/language-en'),
  import('../data/wordlists.json', { with: { type: 'json' } }),
]).then(([{ ZxcvbnFactory }, common, en, { default: lists }]) => {
  zxcvbn = new ZxcvbnFactory({
    translations: en.translations,
    graphs: common.adjacencyGraphs,
    // pentestWordlists: ordered most common first, so zxcvbn also prices variants of these (l33t, suffixes)
    dictionary: { ...common.dictionary, ...en.dictionary, pentestWordlists: lists.words },
  });
  wordlists = { labels: lists.labels, masks: lists.masks, rank: new Map(lists.words.map((w, i) => [w, i])) };
}).catch(err => console.error('Password pattern dictionaries failed to load:', err));

// Exact (then lowercase) match against the pentest/breach wordlists
function findInWordlists(password) {
  if (!wordlists) return null;
  const i = wordlists.rank.get(password) ?? wordlists.rank.get(password.toLowerCase());
  if (i === undefined) return null;
  const mask = wordlists.masks.charCodeAt(i) - 48;
  return { rank: i + 1, sources: wordlists.labels.filter((_, b) => mask & (1 << b)) };
}

// Guess rates, late 2026. zxcvbn's built-in rates (10B/s fast hash) date from 2012, so we use our own.
// shortcut: hand-picked hashcat-class figures, revisit when GPU generations change
export const ATTACK_SCENARIOS = [
  { key: 'offlineFast', label: 'Leaked fast hash (MD5/SHA-1/NTLM), 8-GPU rig', rate: 1e12 },
  { key: 'offlineSlow', label: 'Leaked slow hash (bcrypt/Argon2), 8-GPU rig', rate: 1e5 },
  { key: 'onlineNoThrottle', label: 'Online login, no rate limit', rate: 10 },
  { key: 'onlineThrottled', label: 'Online login, rate limited', rate: 100 / 3600 },
];

// Calculate time to crack from the estimated guess count
function calculateTimeToCrack(guesses, rate) {
  const seconds = guesses / rate;

  if (seconds < 1) return { seconds, display: 'Instant' };
  if (seconds < 60) return { seconds, display: `${Math.round(seconds)} seconds` };
  if (seconds < 3600) return { seconds, display: `${Math.round(seconds / 60)} minutes` };
  if (seconds < 86400) return { seconds, display: `${Math.round(seconds / 3600)} hours` };
  if (seconds < 2592000) return { seconds, display: `${Math.round(seconds / 86400)} days` };
  if (seconds < 31536000) return { seconds, display: `${Math.round(seconds / 2592000)} months` };
  if (seconds < 3153600000) return { seconds, display: `${Math.round(seconds / 31536000)} years` };
  
  return { seconds, display: 'Centuries' };
}

// Analyze password strength
export function analyzePassword(password) {
  const length = password.length;
  const hasLowercase = /[a-z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumbers = /[0-9]/.test(password);
  const hasSpecial = /[^a-zA-Z0-9]/.test(password);
  
  const characterTypes = [hasLowercase, hasUppercase, hasNumbers, hasSpecial].filter(Boolean).length;
  const uniqueChars = new Set(password).size;
  const entropy = calculateEntropy(password);
  const wordlistHit = findInWordlists(password);
  // Small built-in list covers the moment before the wordlists finish loading
  const isBreached = !!wordlistHit || LOCAL_BREACHED_PASSWORDS.has(password) ||
    LOCAL_BREACHED_PASSWORDS.has(password.toLowerCase());
  const zx = zxcvbn?.check(password);
  const zxFoundPattern = !!zx?.sequence.some(m => m.pattern !== 'bruteforce');
  // A breached password is tried first by wordlists and credential stuffing: treat as already known.
  // zxcvbn prices each unmatched char at 10 options, which makes mostly-random passwords look cheap.
  // When unmatched chars are at least half the password, re-price each unmatched chunk at the char
  // classes it contains (digits 10, +26 per letter case, +32 symbols). Mostly-human passwords
  // ("Summer2025!") keep zxcvbn's estimate, which matches how rule-based attacks append digits/symbols.
  // shortcut: the half-length cut-off is a heuristic, revisit if zxcvbn-ts makes the cardinality configurable
  const unmatched = zx?.sequence.filter(m => m.pattern === 'bruteforce') ?? [];
  const mostlyRandom = unmatched.reduce((n, m) => n + m.token.length, 0) >= length / 2;
  const guesses = isBreached ? 0
    : !zx ? 2 ** entropy / 2 // dictionaries not loaded yet: plain brute force (avg = half)
    : mostlyRandom ? unmatched.reduce((g, m) => g * 2 ** calculateEntropy(m.token) / 10 ** m.token.length, zx.guesses)
    : zx.guesses;
  const guessBits = Math.log2(Math.max(guesses, 1)); // "entropy" as attackers see it
  const crackTimes = ATTACK_SCENARIOS.map(s => ({ ...s, ...calculateTimeToCrack(guesses, s.rate) }));
  const timeToCrack = crackTimes[0]; // headline: offline fast-hash attack

  const vulnerabilities = [];
  const suggestions = [];
  let score = 0;

  // Check if password is in breach database
  if (isBreached) {
    vulnerabilities.push('⚠️ CRITICAL: This password was found in breach databases');
    if (wordlistHit) {
      vulnerabilities.push(`Ranked #${wordlistHit.rank.toLocaleString()} in attacker wordlists: ${wordlistHit.sources.join(', ')}`);
    }
    suggestions.push('IMMEDIATELY change this password - it has been compromised in data breaches');
    score -= 50; // Heavy penalty for breached passwords
  }
  
  // Length scoring
  if (length < 8) {
    vulnerabilities.push('Password is too short (minimum 8 characters)');
    suggestions.push('Use at least 12 characters for better security');
    score += length * 2;
  } else if (length < 12) {
    suggestions.push('Consider using 12+ characters for optimal security');
    score += length * 3;
  } else if (length < 16) {
    score += length * 4;
  } else {
    score += length * 5;
  }
  
  // Character diversity scoring
  if (!hasLowercase) {
    vulnerabilities.push('No lowercase letters');
    suggestions.push('Add lowercase letters (a-z)');
  } else {
    score += 5;
  }
  
  if (!hasUppercase) {
    vulnerabilities.push('No uppercase letters');
    suggestions.push('Add uppercase letters (A-Z)');
  } else {
    score += 5;
  }
  
  if (!hasNumbers) {
    vulnerabilities.push('No numbers');
    suggestions.push('Add numbers (0-9)');
  } else {
    score += 5;
  }
  
  if (!hasSpecial) {
    vulnerabilities.push('No special characters');
    suggestions.push('Add special characters (!@#$%^&*)');
  } else {
    score += 10;
  }
  
  // Pattern detection (zxcvbn: words, dates, keyboard runs). A mostly-random password with a tiny
  // accidental match isn't "built from" patterns, so it doesn't count.
  let hasPatterns = zxFoundPattern && !mostlyRandom;
  if (hasPatterns) {
    vulnerabilities.push(zx.feedback.warning || 'Built from words, dates or patterns that attackers guess first');
    suggestions.push('Avoid dictionary words, names, dates and common passwords');
    score -= 20;
  }
  if (!zx) suggestions.push('Pattern analysis still loading: crack times assume random characters for now');
  for (const pattern of COMMON_PATTERNS) {
    if (pattern.test(password)) {
      vulnerabilities.push('Contains predictable pattern or sequence');
      suggestions.push('Avoid sequential or repeated characters');
      score -= 15;
      hasPatterns = true;
      break;
    }
  }
  
  // Unique characters bonus
  const uniqueRatio = uniqueChars / length;
  if (uniqueRatio < 0.5) {
    vulnerabilities.push('Too many repeated characters');
    score -= 10;
  } else {
    score += Math.round(uniqueRatio * 10);
  }
  
  // Entropy bonus
  score += Math.min(Math.round(guessBits / 2), 30);
  
  // Normalize score to 0-100, capped by guess count. zxcvbn's own 0-4 score uses 2012 thresholds,
  // so excellent here needs >= 1e18 guesses (~12 days against a fast-hash GPU rig)
  const guessCap = guesses < 1e3 ? 10 : guesses < 1e6 ? 25 : guesses < 1e10 ? 45 : guesses < 1e14 ? 65 : guesses < 1e18 ? 84 : 100;
  score = Math.max(0, Math.min(100, score, guessCap));
  
  // Determine strength level
  let strength;
  if (score < 30) strength = 'weak';
  else if (score < 50) strength = 'fair';
  else if (score < 70) strength = 'good';
  else if (score < 85) strength = 'strong';
  else strength = 'excellent';
  
  return {
    score,
    strength,
    length,
    hasLowercase,
    hasUppercase,
    hasNumbers,
    hasSpecial,
    characterTypes,
    uniqueChars,
    entropy: guessBits,
    timeToCrack,
    crackTimes,
    guesses,
    vulnerabilities,
    suggestions,
    hasPatterns,
    isBreached,
    wordlistHit,
  };
}