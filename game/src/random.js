// Starward Survey — random.js
// Seeded RNG only. One seed = one Virelle system: same seed, same orbits, same
// asteroids, same flares. Separate streams per system so tuning one never shifts
// another. (mulberry32 is a standard tiny PRNG; written here from its definition.)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Streams derived from the run seed: layout, asteroids, flares, fx.
export function makeStreams(seed) {
  return {
    layout: mulberry32(hashSeed(`${seed}:layout`)),
    rocks: mulberry32(hashSeed(`${seed}:rocks`)),
    flare: mulberry32(hashSeed(`${seed}:flare`)),
    fx: mulberry32(hashSeed(`${seed}:fx`)),
  };
}

export function rollRange(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}
