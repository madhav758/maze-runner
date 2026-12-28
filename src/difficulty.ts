import type { MazeSpec } from './maze';
import { hashSeed } from './rng';

export type Tier = 'easy' | 'medium' | 'hard';
export const TIERS: Tier[] = ['easy', 'medium', 'hard'];

export interface LevelSpec extends MazeSpec {
  tier: Tier;
  level: number;
  /** Lantern radius in cells, or null when the whole garden is lit. */
  light: number | null;
}

interface TierCurve {
  size: number;
  growth: number;
  winding: number;
  /** Levels at which one more key appears. */
  keysAt: number[];
  fogAt: number;
  light: number;
  minLight: number;
}

const CURVES: Record<Tier, TierCurve> = {
  easy: { size: 6, growth: 0.5, winding: 0.55, keysAt: [8, 18], fogAt: Infinity, light: 0, minLight: 0 },
  medium: { size: 10, growth: 0.6, winding: 0.75, keysAt: [3, 9, 17], fogAt: 6, light: 7, minLight: 4.5 },
  hard: { size: 15, growth: 0.8, winding: 0.9, keysAt: [1, 4, 9, 15], fogAt: 1, light: 6, minLight: 3 },
};

const FAST_LEVELS = 20;
const MAX_SIZE = 46;

export function isRound(level: number): boolean {
  return level % 5 === 0;
}

/** Everything gets a little harder each level: quickly for 20 levels, then slowly without end. */
export function levelSpec(tier: Tier, level: number): LevelSpec {
  const c = CURVES[tier];
  const n = level - 1;
  const size = Math.min(MAX_SIZE, c.size + Math.min(n, FAST_LEVELS) * c.growth + Math.max(0, n - FAST_LEVELS) * 0.15);
  const round = isRound(level);
  return {
    tier,
    level,
    seed: hashSeed(`${tier}:${level}`),
    shape: round ? 'round' : 'grid',
    // A round maze of this many rings covers about the same ground as the grid it replaces.
    cols: round ? Math.max(4, Math.round(size * 0.62)) : Math.floor(size),
    rows: round ? 0 : Math.round(size * 1.3),
    winding: Math.min(1, c.winding + n * 0.015),
    keys: c.keysAt.filter((at) => level >= at).length,
    light: level >= c.fogAt ? c.minLight + (c.light - c.minLight) * Math.pow(0.93, level - c.fogAt) : null,
  };
}

/** One line on what the given level brings that the one before it did not. */
export function whatsNew(tier: Tier, level: number): string {
  const now = levelSpec(tier, level);
  if (level === 1) return 'Find the moon gate.';
  const before = levelSpec(tier, level - 1);
  if (now.light !== null && before.light === null) return 'Night falls. You only see what your light touches.';
  if (now.keys > before.keys) {
    return now.keys === 1 ? 'The gate is locked. Find the key first.' : `${now.keys} keys to find now.`;
  }
  if (now.shape === 'round') return 'A round labyrinth, with the gate at its heart.';
  if (now.light !== null) return 'A bigger garden and a dimmer light.';
  return 'The hedges grow a little further.';
}

export interface StarTimes {
  three: number;
  two: number;
}

/** Star times in seconds, from the length of the best route. */
export function starTimes(spec: LevelSpec, bestSteps: number): StarTimes {
  const perStep = spec.light === null ? 0.24 : 0.36;
  const three = Math.ceil(8 + bestSteps * perStep + spec.keys * 5);
  return { three, two: three * 2 };
}

export function starsFor(time: number, hints: number, solved: boolean, times: StarTimes): number {
  if (solved) return 0;
  const base = time <= times.three ? 3 : time <= times.two ? 2 : 1;
  return Math.max(1, base - hints);
}
