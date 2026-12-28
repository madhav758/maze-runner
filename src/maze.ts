import { createRng, type Rng } from './rng';

export interface MazeSpec {
  seed: number;
  shape: 'grid' | 'round';
  /** Columns of a grid, or rings of a round maze. */
  cols: number;
  rows: number;
  /** 0 to 1. Low gives many short dead ends, high gives long misleading corridors. */
  winding: number;
  keys: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Cell extends Point {
  links: number[];
  /** Polar position, used by round mazes. */
  radius: number;
  angle: number;
}

export type Wall =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'arc'; r: number; a0: number; a1: number };

/** Lengths are in cells. A round maze is centred on (width / 2, height / 2). */
export interface Maze {
  shape: 'grid' | 'round';
  width: number;
  height: number;
  cells: Cell[];
  walls: Wall[];
  start: number;
  exit: number;
  keys: number[];
}

const TAU = Math.PI * 2;

/** `transpose` flips a grid on its diagonal: the same maze, laid out for a wide screen. */
export function generateMaze(spec: MazeSpec, transpose = false): Maze {
  const rng = createRng(spec.seed);
  const maze = spec.shape === 'round' ? roundMaze(spec, rng) : gridMaze(spec, rng, transpose);
  maze.keys = placeKeys(maze, spec.keys);
  return maze;
}

function link(cells: Cell[], a: number, b: number): void {
  cells[a].links.push(b);
  cells[b].links.push(a);
}

/** Growing tree. Taking the newest cell makes long corridors, a random one makes branches. */
function carve(
  cells: Cell[],
  near: number[][],
  first: number,
  winding: number,
  rng: Rng,
  allowed: (from: number, to: number) => boolean = () => true,
): void {
  const seen = new Uint8Array(cells.length);
  const active = [first];
  seen[first] = 1;
  while (active.length) {
    const i = rng() < winding ? active.length - 1 : Math.floor(rng() * active.length);
    const from = active[i];
    const open = near[from].filter((to) => !seen[to] && allowed(from, to));
    if (!open.length) {
      active.splice(i, 1);
      continue;
    }
    const to = open[Math.floor(rng() * open.length)];
    link(cells, from, to);
    seen[to] = 1;
    active.push(to);
  }
}

function gridMaze(spec: MazeSpec, rng: Rng, transpose: boolean): Maze {
  const { cols, rows } = spec;
  const id = (c: number, r: number) => r * cols + c;
  const cells: Cell[] = [];
  const near: number[][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ x: c + 0.5, y: r + 0.5, links: [], radius: 0, angle: 0 });
      const n: number[] = [];
      if (c > 0) n.push(id(c - 1, r));
      if (c < cols - 1) n.push(id(c + 1, r));
      if (r > 0) n.push(id(c, r - 1));
      if (r < rows - 1) n.push(id(c, r + 1));
      near.push(n);
    }
  }
  carve(cells, near, Math.floor(rng() * cells.length), spec.winding, rng);

  const walls: Wall[] = [];
  const wall = (x1: number, y1: number, x2: number, y2: number) =>
    walls.push(transpose ? { kind: 'line', x1: y1, y1: x1, x2: y2, y2: x2 } : { kind: 'line', x1, y1, x2, y2 });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const links = cells[id(c, r)].links;
      if (c < cols - 1 && !links.includes(id(c + 1, r))) wall(c + 1, r, c + 1, r + 1);
      if (r < rows - 1 && !links.includes(id(c, r + 1))) wall(c, r + 1, c + 1, r + 1);
    }
  }
  wall(0, 0, cols, 0);
  wall(0, rows, cols, rows);
  wall(0, 0, 0, rows);
  wall(cols, 0, cols, rows);
  if (transpose) for (const cell of cells) [cell.x, cell.y] = [cell.y, cell.x];

  const corners = [id(0, 0), id(cols - 1, 0), id(0, rows - 1), id(cols - 1, rows - 1)];
  const start = corners[Math.floor(rng() * 4)];
  return {
    shape: 'grid',
    width: transpose ? rows : cols,
    height: transpose ? cols : rows,
    cells,
    walls,
    start,
    exit: farthest(distances(cells, start)),
    keys: [],
  };
}

function roundMaze(spec: MazeSpec, rng: Rng): Maze {
  const rings = spec.cols;
  const counts = [1, 6];
  for (let r = 2; r < rings; r++) {
    const prev = counts[r - 1];
    counts.push((TAU * (r + 0.5)) / prev >= 2.2 ? prev * 2 : prev);
  }
  const first: number[] = [];
  const cells: Cell[] = [];
  counts.forEach((n, r) => {
    first.push(cells.length);
    for (let i = 0; i < n; i++) {
      const angle = ((i + 0.5) / n) * TAU;
      const radius = r === 0 ? 0 : r + 0.5;
      cells.push({
        x: rings + Math.cos(angle) * radius,
        y: rings + Math.sin(angle) * radius,
        links: [],
        radius,
        angle,
      });
    }
  });

  const near: number[][] = cells.map(() => []);
  /** The cell each one touches on its inner side. */
  const inner = new Array<number>(cells.length).fill(-1);
  for (let r = 1; r < rings; r++) {
    for (let i = 0; i < counts[r]; i++) {
      const me = first[r] + i;
      const next = first[r] + ((i + 1) % counts[r]);
      near[me].push(next);
      near[next].push(me);
      inner[me] = first[r - 1] + Math.floor((i * counts[r - 1]) / counts[r]);
      near[me].push(inner[me]);
      near[inner[me]].push(me);
    }
  }
  // At most one way outward per cell, so four directions always cover every choice.
  // Each ring is a closed loop, so every cell can still be reached. The heart is a dead end.
  const hasOutward = (cell: number) => cells[cell].links.some((l) => inner[l] === cell);
  carve(cells, near, first[rings - 1], spec.winding, rng, (from, to) => {
    if (from === 0) return false;
    if (inner[to] === from) return !hasOutward(from);
    if (inner[from] === to) return !hasOutward(to);
    return true;
  });

  const walls: Wall[] = [];
  for (let r = 1; r < rings; r++) {
    const n = counts[r];
    for (let i = 0; i < n; i++) {
      const me = first[r] + i;
      const a0 = (i / n) * TAU;
      const a1 = ((i + 1) / n) * TAU;
      if (!cells[me].links.includes(inner[me])) walls.push({ kind: 'arc', r, a0, a1 });
      if (!cells[me].links.includes(first[r] + ((i + 1) % n))) {
        const cos = Math.cos(a1);
        const sin = Math.sin(a1);
        walls.push({
          kind: 'line',
          x1: rings + cos * r,
          y1: rings + sin * r,
          x2: rings + cos * (r + 1),
          y2: rings + sin * (r + 1),
        });
      }
    }
  }
  walls.push({ kind: 'arc', r: rings, a0: 0, a1: TAU });

  const fromHeart = distances(cells, 0);
  let start = first[rings - 1];
  for (let i = start; i < cells.length; i++) if (fromHeart[i] > fromHeart[start]) start = i;
  return { shape: 'round', width: rings * 2, height: rings * 2, cells, walls, start, exit: 0, keys: [] };
}

export function distances(cells: Cell[], from: number): Int32Array {
  const dist = new Int32Array(cells.length).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let i = 0; i < queue.length; i++) {
    for (const next of cells[queue[i]].links) {
      if (dist[next] < 0) {
        dist[next] = dist[queue[i]] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

function farthest(dist: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < dist.length; i++) if (dist[i] > dist[best]) best = i;
  return best;
}

/** Keys go in dead ends, each as far as possible from the start, the gate and each other. */
function placeKeys(maze: Maze, count: number): number[] {
  const keys: number[] = [];
  const gap = distances(maze.cells, maze.start);
  const shrink = (from: number) => distances(maze.cells, from).forEach((d, i) => (gap[i] = Math.min(gap[i], d)));
  shrink(maze.exit);
  while (keys.length < count) {
    const score = maze.cells.map((c, i) => (c.links.length === 1 ? gap[i] : 0));
    const key = farthest(score);
    if (score[key] <= 0) break;
    keys.push(key);
    shrink(key);
  }
  return keys;
}

/** A point part of the way between two linked cells, following the curve in a round maze. */
export function between(maze: Maze, a: number, b: number, t: number): Point {
  const p = maze.cells[a];
  const q = maze.cells[b];
  if (maze.shape === 'grid' || p.radius === 0 || q.radius === 0) {
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
  }
  let turn = q.angle - p.angle;
  if (turn > Math.PI) turn -= TAU;
  if (turn < -Math.PI) turn += TAU;
  const angle = p.angle + turn * t;
  const radius = p.radius + (q.radius - p.radius) * t;
  return { x: maze.width / 2 + Math.cos(angle) * radius, y: maze.height / 2 + Math.sin(angle) * radius };
}
