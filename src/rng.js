/**
 * Deterministic 32-bit PRNG (mulberry32) and sub-stream seed derivation
 * for fair multiplayer matches in Tic-Tac-Mole.
 */

export function deriveSubSeed(seed, salt = 0) {
  let h = (Number(seed) >>> 0) ^ 0x811c9dc5;
  const s = String(salt);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

export function createSeededRng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function mulberry32() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
