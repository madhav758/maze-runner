import { between, type Maze, type Point } from './maze';
import { createRng } from './rng';
import type { Run } from './run';

const TAU = Math.PI * 2;
const PAD = 0.7; // hedge that spills over the edge of the maze, in cells
const MAX_PIXELS = 11_000_000; // phones refuse larger canvases
const FOLLOW_SIZE = 42; // cells never get smaller than this unless the map is open

/** What Tavi says when she walks into a hedge. */
const CUSSES = ['Damn it!', 'Oh, crap!', 'What the hell?!', '@#$%&!', 'Son of a hedge!', 'Dammit, ow!', 'Bloody hell!', 'Hell no!', '#@%*!!', 'Ow! Crap!'];
const CUSS_TIME = 1.3;

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Particle extends Point {
  vx: number;
  vy: number;
  life: number;
  span: number;
  size: number;
  color: string;
}

export class Renderer {
  /** Zooms out to the whole maze. */
  map = false;
  light: number | null = null;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private ctx: CanvasRenderingContext2D;
  private run!: Run;
  private garden = document.createElement('canvas');
  private gardenScale = 1;
  private glow = glowSprite('255, 216, 130');
  private moon = glowSprite('214, 240, 228');
  private width = 0;
  private height = 0;
  private scale = 0;
  private camera: Point = { x: 0, y: 0 };
  private centre: Point = { x: 0, y: 0 };
  private settled = false;
  private time = 0;
  private particles: Particle[] = [];
  private flies: { x: number; y: number; seed: number }[] = [];
  private nudge: Point = { x: 0, y: 0 };
  private squash = 0;
  private cuss = '';
  private cussLeft = 0;
  private wonAt = -1;
  private lift = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 26; i++) this.flies.push({ x: Math.random(), y: Math.random(), seed: Math.random() * 100 });
  }

  show(run: Run, light: number | null): void {
    this.run = run;
    this.light = light;
    this.map = false;
    this.settled = false;
    this.particles = [];
    this.wonAt = -1;
    this.cussLeft = 0;
    this.lift = 0;
    this.time = 0;
    this.gardenScale = 0;
  }

  /** True when the maze is too big to see all of it at a comfortable size. */
  needsMap(area: Area): boolean {
    return this.fit(area) < FOLLOW_SIZE - 6;
  }

  private fit(area: Area): number {
    const m = this.run.maze;
    return Math.min(area.width / (m.width + PAD * 2), area.height / (m.height + PAD * 2), 74);
  }

  bump(dir: Point): void {
    if (!this.calm) this.nudge = { x: dir.x * 0.32, y: dir.y * 0.32 };
    this.squash = 1;
    const fresh = CUSSES.filter((c) => c !== this.cuss);
    this.cuss = fresh[Math.floor(Math.random() * fresh.length)];
    this.cussLeft = CUSS_TIME;
    this.burst(this.run.position, 7, ['#5fa36a', '#2f6b45'], 2.4);
  }
  land(): void {
    this.squash = 0.6;
  }
  sparkle(): void {
    this.burst(this.run.position, 26, ['#ffd982', '#fff4d0', '#ff9db4'], 4.5);
  }
  celebrate(): void {
    this.wonAt = this.time;
    this.burst(this.run.position, 90, ['#ffd982', '#fff4d0', '#ff9db4', '#d6f0e4'], 8);
  }

  private burst(at: Point, count: number, colors: string[], speed: number): void {
    if (this.calm) count = Math.ceil(count / 4);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.7);
      const span = 0.5 + Math.random() * 0.8;
      this.particles.push({
        x: at.x,
        y: at.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: span,
        span,
        size: 0.05 + Math.random() * 0.08,
        color: colors[i % colors.length],
      });
    }
  }

  draw(dt: number, area: Area): void {
    const { ctx, run } = this;
    const maze = run.maze;
    this.time += dt;
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w !== this.width || h !== this.height || this.canvas.width !== Math.round(w * dpr)) {
      this.width = w;
      this.height = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.settled = false;
    }

    this.centre = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    const fit = this.fit(area);
    const near = this.needsMap(area) ? FOLLOW_SIZE : fit;
    const goalScale = this.map || run.solved ? fit : near;
    const player = run.position;
    const goal = {
      x: this.follow(player.x, maze.width, area.width / goalScale),
      y: this.follow(player.y, maze.height, area.height / goalScale),
    };
    const ease = this.settled && !this.calm ? 1 - Math.exp(-dt * 7) : 1;
    this.scale += (goalScale - this.scale) * ease;
    this.camera.x += (goal.x - this.camera.x) * ease;
    this.camera.y += (goal.y - this.camera.y) * ease;
    this.settled = true;

    const best = Math.min(near * dpr, Math.sqrt(MAX_PIXELS / ((maze.width + PAD * 2) * (maze.height + PAD * 2))));
    if (Math.abs(best - this.gardenScale) > 0.5) {
      this.gardenScale = best;
      paintGarden(this.garden, maze, best);
    }

    const fade = Math.exp(-dt * 14);
    this.nudge.x *= fade;
    this.nudge.y *= fade;
    this.squash *= Math.exp(-dt * 9);
    this.cussLeft = run.to >= 0 ? Math.min(this.cussLeft, 0.35) - dt : this.cussLeft - dt;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.scale * dpr;
    ctx.setTransform(
      s,
      0,
      0,
      s,
      this.centre.x * dpr - (this.camera.x + this.nudge.x * 0.3) * s,
      this.centre.y * dpr - (this.camera.y + this.nudge.y * 0.3) * s,
    );
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.drawImage(this.garden, -PAD, -PAD, maze.width + PAD * 2, maze.height + PAD * 2);

    this.drawExplored();
    this.drawTrail(0.8);
    this.drawGate();
    this.drawKeys();
    this.drawNight(player);
    this.drawBeacon();
    if (this.light !== null) this.drawTrail(0.22);
    this.drawHint(player);
    this.drawWave();
    this.drawChoices();
    this.drawTavi(player);
    this.drawParticles(dt);
    if (goalScale > fit) this.fadeEdges(area);
    this.drawFlies(area);
    this.drawCuss(area);
  }

  /** Where a point of the maze is on the page. */
  toScreen(p: Point): Point {
    return { x: (p.x - this.camera.x) * this.scale + this.centre.x, y: (p.y - this.camera.y) * this.scale + this.centre.y };
  }

  private follow(at: number, size: number, view: number): number {
    const full = size + PAD * 2;
    if (full <= view + 0.01) return size / 2;
    return Math.max(view / 2 - PAD, Math.min(size + PAD - view / 2, at));
  }

  private sprite(img: HTMLCanvasElement, at: Point, radius: number, alpha: number): void {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(img, at.x - radius, at.y - radius, radius * 2, radius * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /** Adds the line from cell a to cell b to the current path. */
  private trace(a: number, b: number, upTo = 1): void {
    const { ctx } = this;
    const maze = this.run.maze;
    const steps = maze.shape === 'grid' ? 1 : 5;
    const p = maze.cells[a];
    ctx.moveTo(p.x, p.y);
    for (let i = 1; i <= steps; i++) {
      const q = between(maze, a, b, (i / steps) * upTo);
      ctx.lineTo(q.x, q.y);
    }
  }

  private drawTrail(alpha: number): void {
    const { ctx, run } = this;
    ctx.beginPath();
    for (const [a, b] of run.trail) this.trace(a, b);
    if (run.to >= 0) this.trace(run.cell, run.to, run.t);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(255, 205, 110, .2)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 222, 150, .75)';
    ctx.lineWidth = 0.1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawExplored(): void {
    const { ctx, run } = this;
    if (!run.solved) return;
    const count = Math.floor(run.explored.length * run.exploring);
    ctx.fillStyle = 'rgba(190, 240, 225, .3)';
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const c = run.maze.cells[run.explored[i]];
      ctx.moveTo(c.x + 0.24, c.y);
      ctx.arc(c.x, c.y, 0.24, 0, TAU);
    }
    ctx.fill();
  }

  private drawHint(player: Point): void {
    const { ctx, run } = this;
    if (run.hintLeft <= 0 || (run.solved && run.exploring < 1)) return;
    const alpha = Math.min(1, run.hintLeft);
    run.hint.forEach((id, i) => {
      if (i === 0) return;
      const c = run.maze.cells[id];
      const beat = 0.5 + 0.5 * Math.sin(this.time * 6 - i * 0.7);
      ctx.globalAlpha = alpha * (0.45 + beat * 0.55);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.08 + beat * 0.06, 0, TAU);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    this.sprite(this.glow, player, 1.4, 0.3 * alpha);
  }

  private drawGate(): void {
    const { ctx, run } = this;
    const at = run.maze.cells[run.maze.exit];
    const open = run.allKeys;
    ctx.save();
    ctx.translate(at.x, at.y);
    // A round stone moon gate.
    ctx.fillStyle = open ? '#eaf7ee' : '#20342f';
    ctx.beginPath();
    ctx.arc(0, 0, 0.27, 0, TAU);
    ctx.fill();
    if (!open) {
      ctx.strokeStyle = '#93a89f';
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      for (const x of [-0.13, 0, 0.13]) {
        const y = Math.sqrt(0.27 ** 2 - x * x);
        ctx.moveTo(x, -y);
        ctx.lineTo(x, y);
      }
      ctx.moveTo(-0.26, 0);
      ctx.lineTo(0.26, 0);
      ctx.stroke();
    }
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = '#5d736b';
    ctx.beginPath();
    ctx.arc(0, 0.015, 0.31, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = '#c9d8cf';
    ctx.beginPath();
    ctx.arc(0, -0.005, 0.31, Math.PI * 0.95, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();
  }

  private drawBeacon(): void {
    const { run } = this;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    this.sprite(this.moon, run.maze.cells[run.maze.exit], run.allKeys ? 1.5 + pulse * 0.3 : 0.9, run.allKeys ? 0.75 : 0.3);
    if (this.light !== null) {
      run.maze.keys.forEach((key, i) => {
        if (!(run.held & (1 << i))) this.sprite(this.glow, run.maze.cells[key], 0.8, 0.22 + pulse * 0.15);
      });
    }
  }

  private drawKeys(): void {
    const { ctx, run } = this;
    run.maze.keys.forEach((id, i) => {
      if (run.held & (1 << i)) return;
      const at = run.maze.cells[id];
      this.sprite(this.glow, at, 0.85, 0.55);
      ctx.save();
      ctx.translate(at.x, at.y + (this.calm ? 0 : Math.sin(this.time * 2.6 + i) * 0.05));
      ctx.rotate(0.6);
      ctx.lineCap = 'butt';
      for (const [color, dy] of [
        ['#6b4a12', 0.035],
        ['#ffd66e', 0],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.075;
        ctx.beginPath();
        ctx.arc(0, -0.14 + dy, 0.105, 0, TAU);
        ctx.moveTo(0, -0.04 + dy);
        ctx.lineTo(0, 0.29 + dy);
        ctx.moveTo(0, 0.25 + dy);
        ctx.lineTo(0.13, 0.25 + dy);
        ctx.moveTo(0, 0.13 + dy);
        ctx.lineTo(0.1, 0.13 + dy);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  /** Darkness around the player: soft on lit levels, nearly complete at night. */
  private drawNight(player: Point): void {
    const { ctx, run } = this;
    const { width, height } = run.maze;
    if (run.solved || run.won) this.lift = Math.min(1, this.lift + 0.02);
    const night = this.light !== null;
    const radius = this.light ?? Math.max(6, Math.min(width, height) * 0.6);
    const alpha = (night ? 0.965 : 0.34) * (1 - this.lift * (night ? 0.7 : 1));
    if (alpha > 0.01) {
      const shade = ctx.createRadialGradient(player.x, player.y, radius * 0.35, player.x, player.y, radius);
      shade.addColorStop(0, 'rgba(5, 18, 14, 0)');
      shade.addColorStop(0.55, `rgba(5, 18, 14, ${alpha * 0.45})`);
      shade.addColorStop(1, `rgba(5, 18, 14, ${alpha})`);
      ctx.fillStyle = shade;
      ctx.beginPath();
      // At night the page around the maze is dark too, so only a lit maze needs a close outline.
      if (night) ctx.rect(-99, -99, width + 198, height + 198);
      else if (run.maze.shape === 'round') ctx.arc(width / 2, height / 2, width / 2 + 0.2, 0, TAU);
      else ctx.roundRect(-0.2, -0.2, width + 0.4, height + 0.4, 0.2);
      ctx.fill();
    }
    this.sprite(this.glow, player, 2.6, 0.42);
  }

  /** On winning, a ring of moonlight rolls out over the hedges. */
  private drawWave(): void {
    if (this.wonAt < 0) return;
    const { ctx, run } = this;
    const t = (this.time - this.wonAt) / 1.3;
    if (t > 1) return;
    const at = run.maze.cells[run.maze.exit];
    const r = t * Math.hypot(run.maze.width, run.maze.height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(214, 240, 228, ${0.35 * (1 - t)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, TAU);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Small arrows on the ways open from here. */
  private drawChoices(): void {
    const { ctx, run } = this;
    if (run.to >= 0 || run.won || run.solved) return;
    const at = run.maze.cells[run.cell];
    const beat = this.calm ? 0 : Math.sin(this.time * 4) * 0.03;
    ctx.strokeStyle = 'rgba(255, 240, 200, .85)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (const link of run.maze.cells[run.cell].links) {
      const d = run.towards(link);
      const x = at.x + d.x * (0.56 + beat);
      const y = at.y + d.y * (0.56 + beat);
      ctx.moveTo(x - d.x * 0.1 - d.y * 0.1, y - d.y * 0.1 + d.x * 0.1);
      ctx.lineTo(x, y);
      ctx.lineTo(x - d.x * 0.1 + d.y * 0.1, y - d.y * 0.1 - d.x * 0.1);
    }
    ctx.stroke();
  }

  /** Tavi: a blocky girl with long yellow hair and a lantern, built from square "pixels". */
  private drawTavi(at: Point): void {
    const { ctx, run } = this;
    const moving = run.to >= 0;
    const cross = this.cussLeft > 0;
    const stride = moving && !this.calm ? Math.sin(this.time * 26) : 0;
    const side = Math.abs(run.heading.x) > Math.abs(run.heading.y);
    const back = !side && run.heading.y < 0;
    const breathe = moving || this.calm ? 0 : Math.sin(this.time * 3) * 0.25;
    const hop = Math.abs(stride) * -0.9;
    const HAIR = '#ffd83d';
    const HAIR_LIT = '#fff08a';
    const HAIR_DARK = '#dba520';
    const SKIN = '#f7c9a0';
    const TOP = '#ee5f8a';
    const TOP_DARK = '#c9416d';
    const JEANS = '#4668b8';
    const BOOTS = '#4a2f27';

    // Boxes as [x, y, width, height, colour] in pixels. Feet stand at y = 0.
    const boxes: [number, number, number, number, string][] = [];
    const box = (x: number, y: number, w: number, h: number, color: string) => boxes.push([x, y, w, h, color]);
    const legL = Math.max(0, stride) * 1.8;
    const legR = Math.max(0, -stride) * 1.8;
    if (side) {
      for (const [swing, color] of [[-stride, '#38549a'], [stride, JEANS]] as const) {
        box(-2 + swing * 2, -6, 4, 4, color);
        box(-2 + swing * 2.6, -2, 5, 2, BOOTS);
      }
      const y = hop + breathe;
      box(-3, -13 + y, 6, 7.5, TOP);
      box(-6, -23 + y, 11, 11, HAIR);
      box(-6, -13 + y, 4, 6, HAIR_DARK);
      box(-6, -24 + y, 11, 2, HAIR_LIT);
      box(0, -19 + y, 5.5, 7, SKIN);
      box(3, -17 + y, 1.5, 2.5, '#2b4fa3');
      box(4, -13.8 + y, 1.5, cross ? 1.6 : 0.8, '#a13c3c');
      if (cross) box(2, -18.4 + y, 3.5, 1, '#8a5a10');
      box(-1.5 + stride * 2, -12 + y, 3, 5, TOP_DARK);
      box(-1.5 + stride * 3, -7.5 + y, 3, 2, SKIN);
    } else {
      box(-4, -6 - legL, 3.9, 4, JEANS);
      box(0.1, -6 - legR, 3.9, 4, JEANS);
      box(-4, -2 - legL, 3.9, 2, BOOTS);
      box(0.1, -2 - legR, 3.9, 2, BOOTS);
      const y = hop + breathe;
      const raise = cross ? -4 : 0;
      box(-4, -13 + y, 8, 7.5, TOP);
      for (const s of [-1, 1]) {
        const swing = stride * s;
        box(s * 5.5 - 1.5, -12.5 + y + swing + raise, 3, 5, TOP_DARK);
        box(s * 5.5 - 1.5, (cross ? -14.5 : -7.5) + y + swing + (cross ? raise : 0), 3, 2, SKIN);
      }
      box(-6, -23 + y, 12, 11, HAIR);
      box(-6, -24 + y, 12, 2, HAIR_LIT);
      if (back) {
        box(-5, -13 + y, 10, 6, HAIR);
        box(-2.5, -20 + y, 1, 12, HAIR_DARK);
        box(1.5, -18 + y, 1, 10, HAIR_DARK);
      } else {
        box(-6, -13 + y, 2.2, 5, HAIR_DARK);
        box(3.8, -13 + y, 2.2, 5, HAIR_DARK);
        box(-4, -19 + y, 8, 7, SKIN);
        box(-4, -19.2 + y, 3, 1.4, HAIR);
        const blink = !cross && this.time % 3.7 < 0.12;
        for (const x of [-3, 1.4]) {
          box(x, -16.5 + y + (blink ? 1 : 0), 1.6, blink ? 0.6 : 2.4, '#2b4fa3');
          if (cross) box(x - 0.3, -17.8 + y, 2.2, 1, '#8a5a10');
        }
        box(-1.2, -13.8 + y, 2.4, cross ? 1.6 : 0.8, '#a13c3c');
      }
      box(3, -25 + y, 3.5, 2.5, TOP);
    }

    // The lantern that lights her way.
    const hand = side ? 3 + stride * 3 : back ? -7 : 7;
    const swing = stride * 0.8;
    box(hand - 1.5, -6 + swing, 3, 0.9, '#5a4326');
    box(hand - 1.5, -5.1 + swing, 3, 3, '#fff3b8');

    ctx.save();
    ctx.translate(at.x + this.nudge.x, at.y + this.nudge.y + 0.31);
    const flip = side && run.heading.x < 0 ? -1 : 1;
    let k = 0.047;
    if (run.won) k *= Math.max(0, 1 - (this.time - this.wonAt) * 2.2);
    ctx.fillStyle = 'rgba(6, 24, 18, .4)';
    ctx.beginPath();
    ctx.ellipse(0, 0, k * 7, k * 2.4, 0, 0, TAU);
    ctx.fill();
    ctx.scale(k * flip * (1 + this.squash * 0.12), k * (1 - this.squash * 0.14));
    ctx.fillStyle = '#26160f';
    for (const [x, y, w, h] of boxes) ctx.fillRect(x - 0.6, y - 0.6, w + 1.2, h + 1.2);
    for (const [x, y, w, h, color] of boxes) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  /** Her speech bubble, in screen pixels so it reads at any zoom. */
  private drawCuss(area: Area): void {
    if (this.cussLeft <= 0) return;
    const { ctx } = this;
    const dpr = this.canvas.width / this.width;
    const at = this.toScreen(this.run.position);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = "800 20px 'Alegreya Sans', 'Trebuchet MS', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(this.cuss).width + 26;
    const h = 36;
    const x = Math.max(8 + w / 2, Math.min(this.width - 8 - w / 2, at.x));
    // Above her head, or under her feet when there is no room above.
    const above = at.y - this.scale * 0.95 - 12 - h > area.y - 8;
    const tip = above ? at.y - this.scale * 0.95 : at.y + this.scale * 0.42;
    const mid = above ? tip - 10 - h / 2 : tip + 10 + h / 2;
    const age = CUSS_TIME - this.cussLeft;
    const pop = this.calm ? 1 : Math.min(1, 0.5 + age * 6) + Math.max(0, 0.15 - age) * 0.8;
    ctx.translate(at.x, tip);
    ctx.scale(pop, pop);
    ctx.translate(-at.x, -tip);
    ctx.globalAlpha = Math.min(1, this.cussLeft * 5);
    ctx.fillStyle = '#fffdf4';
    const edge = above ? mid + h / 2 - 1 : mid - h / 2 + 1;
    const tail = Math.max(x - w / 2 + 18, Math.min(x + w / 2 - 18, at.x));
    ctx.beginPath();
    ctx.roundRect(x - w / 2, mid - h / 2, w, h, 12);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tail - 8, edge);
    ctx.lineTo(at.x, tip);
    ctx.lineTo(tail + 8, edge);
    ctx.fill();
    ctx.fillStyle = '#a81f45';
    ctx.fillText(this.cuss, x, mid + 1);
    ctx.restore();
  }

  private drawParticles(dt: number): void {
    const { ctx } = this;
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-dt * 2.5);
      p.vx *= drag;
      p.vy = p.vy * drag + dt * 1.2;
      ctx.globalAlpha = p.life / p.span;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Fades out a scrolling maze before it runs under the buttons. */
  private fadeEdges(area: Area): void {
    const { ctx } = this;
    const dpr = this.canvas.width / this.width;
    const h = this.height;
    const soft = 14;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    const mask = ctx.createLinearGradient(0, 0, 0, h);
    mask.addColorStop(Math.max(0, (area.y - soft) / h), '#000');
    mask.addColorStop(area.y / h, 'transparent');
    mask.addColorStop((area.y + area.height) / h, 'transparent');
    mask.addColorStop(Math.min(1, (area.y + area.height + soft) / h), '#000');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, this.width, h);
    ctx.restore();
  }

  /** Distant fireflies drifting over the whole screen. */
  private drawFlies(area: Area): void {
    const { ctx } = this;
    const m = ctx.getTransform();
    const dpr = this.canvas.width / this.width;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = this.calm ? 0 : this.time;
    for (const f of this.flies) {
      const x = f.x * this.width + Math.sin(t * 0.3 + f.seed) * 40;
      const y = f.y * this.height + Math.cos(t * 0.23 + f.seed * 2) * 34;
      const over = x > area.x && x < area.x + area.width && y > area.y && y < area.y + area.height;
      const shine = Math.max(0, Math.sin(t * 0.9 + f.seed * 3));
      this.sprite(this.glow, { x, y }, 9, shine * (!over ? 0.75 : this.light === null ? 0.3 : 0));
    }
    ctx.setTransform(m);
  }
}

function glowSprite(rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb}, 1)`);
  g.addColorStop(0.25, `rgba(${rgb}, .45)`);
  g.addColorStop(0.6, `rgba(${rgb}, .1)`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

/** Paints the lawn and hedges once per level. Moonlight comes from the top left. */
function paintGarden(canvas: HTMLCanvasElement, maze: Maze, scale: number): void {
  const { width, height } = maze;
  canvas.width = Math.ceil((width + PAD * 2) * scale);
  canvas.height = Math.ceil((height + PAD * 2) * scale);
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(maze.cells.length * 31 + maze.start);
  ctx.scale(canvas.width / (width + PAD * 2), canvas.height / (height + PAD * 2));
  ctx.translate(PAD, PAD);
  ctx.lineCap = 'round';

  const ground = () => {
    ctx.beginPath();
    if (maze.shape === 'round') ctx.arc(width / 2, height / 2, width / 2, 0, TAU);
    else ctx.rect(0, 0, width, height);
  };
  const lawn = ctx.createLinearGradient(0, 0, width * 0.6, height);
  lawn.addColorStop(0, '#7d9c86');
  lawn.addColorStop(1, '#4b7063');
  ctx.fillStyle = lawn;
  ground();
  ctx.fill();

  ctx.save();
  ground();
  ctx.clip();
  for (const color of ['rgba(215, 235, 215, .16)', 'rgba(20, 50, 40, .16)']) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < maze.cells.length * 5; i++) {
      const x = rng() * width;
      const y = rng() * height;
      const r = 0.02 + rng() * 0.035;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fill();
  }
  ctx.restore();

  const cx = width / 2;
  const cy = height / 2;
  const hedge = new Path2D();
  const leaves: Point[] = [];
  for (const w of maze.walls) {
    const length = w.kind === 'arc' ? w.r * (w.a1 - w.a0) : Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (w.kind === 'arc') {
      hedge.moveTo(cx + Math.cos(w.a0) * w.r, cy + Math.sin(w.a0) * w.r);
      hedge.arc(cx, cy, w.r, w.a0, w.a1);
    } else {
      hedge.moveTo(w.x1, w.y1);
      hedge.lineTo(w.x2, w.y2);
    }
    const n = Math.ceil(length / 0.085);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = w.kind === 'arc' ? w.a0 + (w.a1 - w.a0) * t : 0;
      const x = w.kind === 'arc' ? cx + Math.cos(a) * w.r : w.x1 + (w.x2 - w.x1) * t;
      const y = w.kind === 'arc' ? cy + Math.sin(a) * w.r : w.y1 + (w.y2 - w.y1) * t;
      leaves.push({ x: x + (rng() - 0.5) * 0.25, y: y + (rng() - 0.5) * 0.25 });
    }
  }

  ctx.save();
  ctx.translate(0.1, 0.15);
  ctx.strokeStyle = 'rgba(8, 28, 24, .5)';
  ctx.lineWidth = 0.36;
  ctx.stroke(hedge);
  ctx.restore();
  ctx.strokeStyle = '#0f3324';
  ctx.lineWidth = 0.37;
  ctx.stroke(hedge);

  const tuft = (color: string, dx: number, dy: number, r: number, share: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const l of leaves) {
      if (rng() > share) continue;
      const s = r * (0.7 + rng() * 0.6);
      ctx.moveTo(l.x + dx + s, l.y + dy);
      ctx.arc(l.x + dx, l.y + dy, s, 0, TAU);
    }
    ctx.fill();
  };
  tuft('#16432d', 0.01, 0.02, 0.085, 0.9);
  tuft('#22603c', -0.01, -0.015, 0.07, 0.75);
  tuft('#3d8653', -0.035, -0.045, 0.045, 0.5);
  tuft('#86c08a', -0.06, -0.075, 0.021, 0.3);

  // Night roses.
  for (const l of leaves) {
    if (rng() > 0.014) continue;
    ctx.fillStyle = rng() < 0.6 ? '#f08aa5' : '#f6ecdf';
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      ctx.moveTo(l.x + Math.cos(a) * 0.05 + 0.042, l.y + Math.sin(a) * 0.05);
      ctx.arc(l.x + Math.cos(a) * 0.05, l.y + Math.sin(a) * 0.05, 0.042, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = '#ffd66e';
    ctx.beginPath();
    ctx.arc(l.x, l.y, 0.026, 0, TAU);
    ctx.fill();
  }
}
