import { describe, expect, it } from 'vitest';
import { levelSpec, starsFor, starTimes, TIERS } from '../src/difficulty';
import { distances, generateMaze } from '../src/maze';
import { Run, type RunEvent } from '../src/run';
import { solve } from '../src/solver';

const LEVELS = [1, 2, 4, 5, 8, 10, 15, 20, 25, 40, 95, 200];
const all = TIERS.flatMap((tier) => LEVELS.map((level) => levelSpec(tier, level)));

describe('mazes', () => {
  it.each(all)('$tier $level reaches every cell and has no loops', (spec) => {
    const maze = generateMaze(spec);
    expect(Math.min(...distances(maze.cells, maze.start))).toBe(0);
    const ends = maze.cells.reduce((n, c) => n + c.links.length, 0);
    expect(ends / 2).toBe(maze.cells.length - 1);
    expect(maze.keys.length).toBe(spec.keys);
    expect(new Set([maze.start, maze.exit, ...maze.keys]).size).toBe(spec.keys + 2);
  });

  it('is the same maze each time, and turned for wide screens', () => {
    const spec = levelSpec('medium', 4);
    const tall = generateMaze(spec);
    const wide = generateMaze(spec, true);
    expect(generateMaze(spec)).toEqual(tall);
    expect(wide.width).toBe(tall.height);
    expect(solve(wide).path).toEqual(solve(tall).path);
  });
});

describe('solver', () => {
  it.each(all)('$tier $level gives a walkable route through every key', (spec) => {
    const maze = generateMaze(spec);
    const { path } = solve(maze);
    expect(path[0]).toBe(maze.start);
    expect(path.at(-1)).toBe(maze.exit);
    for (let i = 1; i < path.length; i++) expect(maze.cells[path[i - 1]].links).toContain(path[i]);
    for (const key of maze.keys) expect(path).toContain(key);
  });
});

describe('difficulty', () => {
  it.each(TIERS)('%s never gets easier', (tier) => {
    for (let level = 2; level <= 150; level++) {
      const a = levelSpec(tier, level - 1);
      const b = levelSpec(tier, level);
      if (a.shape === b.shape) expect(b.cols * b.rows).toBeGreaterThanOrEqual(a.cols * a.rows);
      expect(b.keys).toBeGreaterThanOrEqual(a.keys);
      if (a.light !== null) expect(b.light!).toBeLessThanOrEqual(a.light);
    }
  });

  it('takes stars for time and hints, but a finish always earns one', () => {
    const times = starTimes(levelSpec('easy', 1), 20);
    expect(starsFor(1, 0, false, times)).toBe(3);
    expect(starsFor(1, 1, false, times)).toBe(2);
    expect(starsFor(9999, 5, false, times)).toBe(1);
    expect(starsFor(1, 0, true, times)).toBe(0);
  });
});

describe('run', () => {
  const play = (tier: (typeof TIERS)[number], level: number, drive: (run: Run) => void) => {
    const events: RunEvent[] = [];
    const run = new Run(generateMaze(levelSpec(tier, level)), (e) => events.push(e));
    for (let i = 0; i < 60 * 600 && !run.won; i++) {
      drive(run);
      run.update(1 / 60);
    }
    return { run, events };
  };

  it.each(all.filter((s) => s.level <= 40))('$tier $level can be finished with arrow keys alone', ({ tier, level }) => {
    const keys = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
    ];
    const { run, events } = play(tier, level, (r) => {
      if (r.to >= 0) return;
      const next = solve(r.maze, r.cell, r.held).path[1];
      const key = keys.find((k) => r.pick(k) === next);
      expect(key).toBeDefined();
      r.move(key!);
    });
    expect(run.won).toBe(true);
    expect(events.filter((e) => e === 'key').length).toBe(run.maze.keys.length);
    expect(events).not.toContain('bump');
  });

  it('auto-solves', () => {
    const { run } = play('hard', 10, (r) => r.autoSolve());
    expect(run.won).toBe(true);
    expect(run.solved).toBe(true);
  });

  it('keeps the gate shut until the keys are found', () => {
    const maze = generateMaze(levelSpec('hard', 1));
    const events: RunEvent[] = [];
    const run = new Run(maze, (e) => events.push(e));
    run.cell = maze.cells[maze.exit].links[0];
    run.move(run.towards(maze.exit));
    for (let i = 0; i < 30; i++) run.update(1 / 60);
    expect(events).toContain('locked');
    expect(run.won).toBe(false);
  });
});
