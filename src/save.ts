import { TIERS, type Tier } from './difficulty';

interface TierSave {
  /** Highest level open to play. */
  level: number;
  stars: Record<number, number>;
  best: Record<number, number>;
}

export interface Save {
  tiers: Record<Tier, TierSave>;
  sound: boolean;
  vibration: boolean;
}

const KEY = 'moonhedge.v1';

function fresh(): Save {
  const tier = (): TierSave => ({ level: 1, stars: {}, best: {} });
  return { tiers: { easy: tier(), medium: tier(), hard: tier() }, sound: true, vibration: true };
}

export function load(): Save {
  const save = fresh();
  try {
    const old = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    for (const t of TIERS) Object.assign(save.tiers[t], old.tiers?.[t]);
    save.sound = old.sound ?? true;
    save.vibration = old.vibration ?? true;
  } catch {
    // Storage is blocked or damaged: start fresh.
  }
  return save;
}

export function store(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Playing without saved progress still works.
  }
}

export function totalStars(save: Save, tier: Tier): number {
  return Object.values(save.tiers[tier].stars).reduce((a, b) => a + b, 0);
}
