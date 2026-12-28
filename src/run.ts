import { between, type Maze, type Point } from './maze';
import { solve } from './solver';

export type RunEvent = 'glide' | 'stop' | 'bump' | 'key' | 'locked' | 'win';

const SPEED = 15; // cells per second
const EXPLORE_TIME = 1.7;
const HINT_STEPS = 14;
const HINT_TIME = 7;

const KEY_DIRS: Point[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/** One attempt at a maze: where the firefly is, what it holds, and how it moves. */
export class Run {
  cell: number;
  /** Cell being moved into, or -1 at rest. */
  to = -1;
  t = 0;
  heading: Point = { x: 0, y: 1 };
  held = 0;
  elapsed = 0;
  started = false;
  won = false;
  hints = 0;
  solved = false;
  hint: number[] = [];
  hintLeft = 0;
  explored: number[] = [];
  /** 0 to 1 while the solver's search spreads through the maze. */
  exploring = 0;
  /** Walked edges, as [from, to]. */
  trail: [number, number][] = [];
  paused = false;
  /** Direction to try on stopping, such as a key still held down. */
  steer: () => Point | null = () => null;

  private walked = new Set<number>();
  private queued: Point | null = null;
  private auto: number[] = [];
  private autoSpeed = SPEED;

  constructor(
    readonly maze: Maze,
    private readonly emit: (event: RunEvent) => void = () => {},
  ) {
    this.cell = maze.start;
  }

  get allKeys(): boolean {
    return this.held === (1 << this.maze.keys.length) - 1;
  }

  get keysHeld(): number {
    return this.maze.keys.filter((_, i) => this.held & (1 << i)).length;
  }

  get position(): Point {
    return this.to < 0 ? this.maze.cells[this.cell] : between(this.maze, this.cell, this.to, this.t);
  }

  /** Any direction, such as a swipe. */
  move(dir: Point): void {
    if (this.won || this.solved || this.paused) return;
    if (this.to >= 0) {
      if (dir.x * this.heading.x + dir.y * this.heading.y < -0.7) {
        [this.cell, this.to] = [this.to, this.cell];
        this.t = 1 - this.t;
        this.heading = { x: -this.heading.x, y: -this.heading.y };
        this.queued = null;
        this.emit('glide');
      } else {
        this.queued = dir;
      }
      return;
    }
    const next = this.pick(dir);
    if (next < 0) {
      this.heading = dir;
      this.emit('bump');
    } else {
      this.go(next);
      this.emit('glide');
    }
  }

  /** The open neighbour in a direction, or -1. */
  pick(dir: Point): number {
    const byKey = KEY_DIRS.findIndex((d) => d.x === dir.x && d.y === dir.y);
    if (byKey >= 0) {
      const assigned = this.assignKeys()[byKey];
      if (assigned >= 0) return assigned;
    }
    let best = -1;
    let bestDot = 0.55;
    for (const link of this.maze.cells[this.cell].links) {
      const d = this.towards(link);
      const dot = d.x * dir.x + d.y * dir.y;
      if (dot > bestDot) {
        bestDot = dot;
        best = link;
      }
    }
    return best;
  }

  /**
   * Gives each open way its own arrow key. In a round maze a way can lie on a diagonal,
   * where two ways would otherwise want the same key and one could not be reached.
   */
  private assignKeys(): number[] {
    const links = this.maze.cells[this.cell].links;
    let best = [-1, -1, -1, -1];
    let bestScore = -1;
    const current = [-1, -1, -1, -1];
    const place = (i: number, score: number) => {
      if (i === links.length) {
        if (score > bestScore) {
          bestScore = score;
          best = [...current];
        }
        return;
      }
      const d = this.towards(links[i]);
      for (let k = 0; k < 4; k++) {
        const dot = d.x * KEY_DIRS[k].x + d.y * KEY_DIRS[k].y;
        if (current[k] >= 0 || dot <= 0.1) continue;
        current[k] = links[i];
        place(i + 1, score + 1 + dot);
        current[k] = -1;
      }
      place(i + 1, score);
    };
    place(0, 0);
    return best;
  }

  towards(link: number): Point {
    const a = this.maze.cells[this.cell];
    const b = this.maze.cells[link];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  }

  showHint(): void {
    if (this.won || this.solved) return;
    if (this.hintLeft <= 0) this.hints++;
    this.hint = solve(this.maze, this.to < 0 ? this.cell : this.to, this.held).path.slice(0, HINT_STEPS + 1);
    this.hintLeft = HINT_TIME;
  }

  /** Shows the search spreading, then walks the route it found. */
  autoSolve(): void {
    if (this.won || this.solved) return;
    if (this.to >= 0) {
      if (this.t >= 0.5) this.arrive();
      this.to = -1;
      this.t = 0;
      if (this.won) return;
    }
    const { path, explored } = solve(this.maze, this.cell, this.held);
    this.solved = true;
    this.started = true;
    this.queued = null;
    this.explored = explored;
    this.hint = path;
    this.hintLeft = Infinity;
    this.auto = path.slice(1);
    this.autoSpeed = Math.max(SPEED, path.length / 7);
  }

  update(dt: number): void {
    if (this.paused || this.won) return;
    if (this.started) this.elapsed += dt;
    if (this.hintLeft > 0) this.hintLeft -= dt;
    if (this.solved && this.exploring < 1) {
      this.exploring = Math.min(1, this.exploring + dt / EXPLORE_TIME);
      if (this.exploring < 1) return;
      if (this.auto.length) this.go(this.auto.shift()!);
      this.emit('glide');
    }
    if (this.to < 0) return;
    this.t += dt * (this.solved ? this.autoSpeed : SPEED);
    while (this.to >= 0 && this.t >= 1) {
      const extra = this.t - 1;
      this.arrive();
      if (this.to >= 0) this.t = extra;
    }
  }

  private go(next: number): void {
    this.started = true;
    this.heading = this.towards(next);
    this.to = next;
    this.t = 0;
  }

  private arrive(): void {
    const from = this.cell;
    this.cell = this.to;
    this.to = -1;
    this.t = 0;
    const edge = Math.min(from, this.cell) * this.maze.cells.length + Math.max(from, this.cell);
    if (!this.walked.has(edge)) {
      this.walked.add(edge);
      this.trail.push([from, this.cell]);
    }

    const key = this.maze.keys.indexOf(this.cell);
    if (key >= 0 && !(this.held & (1 << key))) {
      this.held |= 1 << key;
      this.emit('key');
    }
    if (this.cell === this.maze.exit) {
      this.won = this.allKeys;
      this.emit(this.won ? 'win' : 'locked');
      if (this.won) return;
    }
    if (this.solved) {
      if (this.auto.length) this.go(this.auto.shift()!);
      return;
    }

    // Follow the corridor until there is a choice to make.
    const links = this.maze.cells[this.cell].links;
    if (links.length === 2) {
      this.go(links[0] === from ? links[1] : links[0]);
      return;
    }
    const wish = this.queued ?? this.steer();
    this.queued = null;
    const next = wish ? this.pick(wish) : -1;
    if (next >= 0 && next !== from) {
      this.go(next);
      this.emit('glide');
    } else {
      this.emit('stop');
    }
  }
}
