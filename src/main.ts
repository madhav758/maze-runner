import './style.css';
import { levelSpec, starsFor, starTimes, TIERS, whatsNew, type LevelSpec, type Tier } from './difficulty';
import { canVibrate, Feedback } from './feedback';
import { generateMaze, type Point } from './maze';
import { Renderer, type Area } from './render';
import { Run, type RunEvent } from './run';
import { load, store, totalStars } from './save';
import { solve } from './solver';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICONS = {
  menu: svg('<path d="M8 5v14M16 5v14"/>'),
  hint: svg('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  solve: svg('<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h8a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h8"/>'),
  restart: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>'),
  map: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  sound: svg('<path d="M4 9.5v5h3.5L12 18.500V5.500L7.5 9.500zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'),
  soundOff: svg('<path d="M4 9.5v5h3.5L12 18.500V5.500L7.5 9.500zM16 10l4.5 4.500M20.5 10L16 14.5"/>'),
  buzz: svg('<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4.5 9v6M19.5 9v6"/>'),
  buzzOff: svg('<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 4l16 16"/>'),
  key: svg('<circle cx="8" cy="12" r="4"/><path d="M12 12h9M20 12v3.500M16.5 12v2.5"/>'),
  star: svg('<path d="M12 2.800l2.8 5.9 6.4.8-4.7 4.4 1.2 6.400L12 17.200l-5.7 3.1 1.2-6.400L2.8 9.500l6.4-.8z"/>'),
};
const TIER_INFO: Record<Tier, { name: string; line: string; icon: string }> = {
  easy: { name: 'Easy', line: 'Small gardens, full moon', icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.500a4.5 4.5 0 1 1-4.5 4.5" />') },
  medium: { name: 'Medium', line: 'Locked gates, then nightfall', icon: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 6a6 6 0 1 1-6 6M12 9.500a2.5 2.5 0 1 0 2.5 2.5"/>') },
  hard: { name: 'Hard', line: 'Vast, dark, many keys', icon: svg('<circle cx="12" cy="12" r="10"/><path d="M12 5a7 7 0 1 1-7 7M12 8.200A3.8 3.8 0 1 0 15.8 12M12 12h.01"/>') },
};

const save = load();
const feedback = new Feedback();
feedback.setSound(save.sound);
feedback.vibration = save.vibration;
const view = new Renderer($<HTMLCanvasElement>('canvas'));

let screen: 'home' | 'game' = 'home';
let spec: LevelSpec;
let run: Run;
let best = 0;
/** Changes with every new run, so a finished run's delayed result cannot show up over a new one. */
let session = 0;

/* ---------- Home ---------- */

function showHome(): void {
  screen = 'home';
  session++;
  document.body.classList.remove('night');
  $('game').hidden = true;
  $('home').hidden = false;
  $('tiers').innerHTML = TIERS.map((tier) => {
    const info = TIER_INFO[tier];
    return `<button class="tier" data-tier="${tier}">${info.icon}<span><strong>${info.name}</strong>${info.line}</span><em>Level ${save.tiers[tier].level}<small>${plural(totalStars(save, tier), 'star')}</small></em></button>`;
  }).join('');
  drawToggles();
  startDemo();
}

/** The labyrinth behind the title, with the solver walking it over and over. */
function startDemo(): void {
  const maze = generateMaze({ seed: 20 + session, shape: 'round', cols: 8, rows: 0, winding: 0.8, keys: 0 });
  const mine = session;
  run = new Run(maze, (event) => {
    if (event !== 'win') return;
    view.celebrate();
    setTimeout(() => {
      if (mine !== session) return;
      session++;
      startDemo();
    }, 2600);
  });
  view.show(run, null);
  view.map = true; // always show all of it
  setTimeout(() => mine === session && run.autoSolve(), 1200);
}

function drawToggles(): void {
  const html = (['sound', 'vibration'] as const)
    .filter((name) => name === 'sound' || canVibrate)
    .map((name) => {
      const on = save[name];
      const icon = name === 'sound' ? (on ? ICONS.sound : ICONS.soundOff) : on ? ICONS.buzz : ICONS.buzzOff;
      return `<button class="toggle" data-toggle="${name}" aria-pressed="${on}">${icon}${name === 'sound' ? 'Sound' : 'Vibration'} ${on ? 'on' : 'off'}</button>`;
    })
    .join('');
  $('home-toggles').innerHTML = $('menu-toggles').innerHTML = html;
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!button) return;
  const name = button.dataset.toggle as 'sound' | 'vibration' | undefined;
  if (name) {
    save[name] = !save[name];
    feedback.setSound(save.sound);
    feedback.vibration = save.vibration;
    store(save);
    const row = button.parentElement!;
    drawToggles();
    row.querySelector<HTMLElement>(`[data-toggle=${name}]`)?.focus();
  }
  feedback.unlock();
  feedback.tap();
  if (button.dataset.tier) {
    const tier = button.dataset.tier as Tier;
    play(tier, save.tiers[tier].level);
  }
  if (button.dataset.level) play(spec.tier, Number(button.dataset.level));
});

/* ---------- Playing ---------- */

function play(tier: Tier, level: number): void {
  $<HTMLDialogElement>('menu').close();
  $<HTMLDialogElement>('result').close();
  screen = 'game';
  session++;
  held.length = 0;
  $('home').hidden = true;
  $('game').hidden = false;
  spec = levelSpec(tier, level);
  const area = areaOf('field');
  const maze = generateMaze(spec, area.width > area.height);
  best = solve(maze).path.length - 1;
  run = new Run(maze, onEvent);
  run.steer = () => held.at(-1) ?? null;
  view.show(run, spec.light);
  document.body.classList.toggle('night', spec.light !== null);
  $('level-name').textContent = `${TIER_INFO[tier].name}, level ${level}`;
  $('map').hidden = !view.needsMap(area);
  $('map').setAttribute('aria-pressed', 'false');
  for (const id of ['hint', 'solve']) $<HTMLButtonElement>(id).disabled = false;
  drawKeys();
  $('field').focus({ preventScroll: true });
  const firstEver = save.tiers.easy.level + save.tiers.medium.level + save.tiers.hard.level === 3;
  const controls = matchMedia('(pointer: coarse)').matches ? 'Swipe to move Tavi.' : 'Use the arrow keys to move Tavi.';
  toast(firstEver ? `${controls} ${whatsNew(tier, level)}` : whatsNew(tier, level), 3400);
}

function drawKeys(): void {
  const total = run.maze.keys.length;
  const note = $('level-note');
  if (!total) {
    note.textContent = spec.shape === 'round' ? 'Reach the heart' : 'Reach the moon gate';
    return;
  }
  note.innerHTML = Array.from({ length: total }, (_, i) =>
    i < run.keysHeld ? ICONS.key.replace('<svg', '<svg class="held"') : ICONS.key,
  ).join('');
  note.setAttribute('aria-label', `${run.keysHeld} of ${plural(total, 'key')} found`);
}

function onEvent(event: RunEvent): void {
  feedback[event]();
  switch (event) {
    case 'bump':
      view.bump(run.heading);
      break;
    case 'stop':
      view.land();
      break;
    case 'key': {
      view.sparkle();
      drawKeys();
      const left = run.maze.keys.length - run.keysHeld;
      toast(left ? `${plural(left, 'key')} to go` : 'The moon gate is open');
      break;
    }
    case 'locked':
      if (!run.solved) toast(`Locked. ${plural(run.maze.keys.length - run.keysHeld, 'key')} still to find.`);
      break;
    case 'win':
      finish();
      break;
  }
}

function finish(): void {
  view.celebrate();
  const { tier, level } = spec;
  const mine = session;
  const progress = save.tiers[tier];
  const stars = starsFor(run.elapsed, run.hints, run.solved, starTimes(spec, best));
  const record = progress.best[level];
  const isRecord = !run.solved && (record === undefined || run.elapsed < record);
  if (isRecord) progress.best[level] = run.elapsed;
  progress.stars[level] = Math.max(progress.stars[level] ?? 0, stars);
  progress.level = Math.max(progress.level, level + 1);
  store(save);

  const times = starTimes(spec, best);
  $('result-title').textContent = run.solved ? 'The way through' : ['', 'You made it', 'Nicely done', 'Brilliant'][stars];
  $('result-time').textContent = run.solved
    ? 'The solver walked this one, so it earns no stars.'
    : `${clock(run.elapsed)}${record === undefined ? '' : isRecord ? ', a new best' : `, best ${clock(record)}`}. ` +
      (stars === 3
        ? 'Every star is yours.'
        : run.hints && run.elapsed <= times.three
          ? 'Three stars without hints.'
          : `Three stars under ${clock(times.three)}${run.hints ? ' without hints' : ''}.`);
  $('result-next').textContent = `Next: ${whatsNew(tier, level + 1)}`;
  const row = $('stars');
  row.innerHTML = ICONS.star.repeat(3);
  row.setAttribute('aria-label', `${stars} of 3 stars`);
  setTimeout(() => {
    if (mine !== session) return;
    $<HTMLDialogElement>('menu').close();
    $<HTMLDialogElement>('result').showModal();
    $('next').focus();
    for (let i = 0; i < stars; i++) {
      setTimeout(() => {
        if (mine !== session) return;
        row.children[i].classList.add('lit');
        feedback.star(i);
      }, 350 + i * 260);
    }
  }, 1150);
}

/* ---------- Buttons ---------- */

const label = (id: string, icon: string, text: string) => ($(id).innerHTML = `${icon}${text}`);
label('menu-button', ICONS.menu, '');
label('hint', ICONS.hint, 'Hint');
label('solve', ICONS.solve, 'Solve');
label('restart', ICONS.restart, 'Restart');
label('map', ICONS.map, 'Map');

function openMenu(): void {
  if (run.won) return;
  run.paused = true;
  held.length = 0;
  const { level, stars } = save.tiers[spec.tier];
  $('levels-title').textContent = `${TIER_INFO[spec.tier].name} levels`;
  $('levels').innerHTML = Array.from({ length: level }, (_, i) => {
    const n = i + 1;
    const earned = stars[n] ?? 0;
    return `<button data-level="${n}" ${n === spec.level ? 'aria-current="true"' : ''} aria-label="Level ${n}, ${plural(earned, 'star')}">${n}<i>${ICONS.star.repeat(earned)}</i></button>`;
  }).join('');
  $<HTMLDialogElement>('menu').showModal();
  $('resume').focus();
  // Scroll only the list: scrollIntoView would also move the dialog.
  const list = $('levels');
  const current = list.querySelector<HTMLElement>('[aria-current]');
  if (current) list.scrollTop = current.offsetTop - list.offsetTop - 60;
}

function toggleMap(): void {
  if ($('map').hidden) return;
  view.map = !view.map;
  $('map').setAttribute('aria-pressed', String(view.map));
}

function useSolver(): void {
  if (run.solved || run.won) return;
  run.autoSolve();
  for (const id of ['hint', 'solve']) $<HTMLButtonElement>(id).disabled = true;
  toast('Searching every path…', 1600);
}

function useHint(): void {
  if (run.solved || run.won) return;
  const costs = run.hintLeft <= 0;
  run.showHint();
  if (costs) toast('Follow the lights. That costs a star.');
}

const actions: Record<string, () => void> = {
  'menu-button': openMenu,
  hint: useHint,
  solve: useSolver,
  restart: () => play(spec.tier, spec.level),
  map: toggleMap,
  resume: () => $<HTMLDialogElement>('menu').close(),
  'go-home': () => {
    $<HTMLDialogElement>('menu').close();
    showHome();
  },
  next: () => play(spec.tier, spec.level + 1),
  again: () => play(spec.tier, spec.level),
};
for (const [id, action] of Object.entries(actions)) $(id).addEventListener('click', action);
$('menu').addEventListener('close', () => {
  run.paused = false;
  $('field').focus({ preventScroll: true });
});
// Escape on the result means the same as its button: go on.
$('result').addEventListener('cancel', (event) => {
  event.preventDefault();
  play(spec.tier, spec.level + 1);
});

/* ---------- Moving ---------- */

const DIRS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowRight: { x: 1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
};
Object.assign(DIRS, { KeyW: DIRS.ArrowUp, KeyD: DIRS.ArrowRight, KeyS: DIRS.ArrowDown, KeyA: DIRS.ArrowLeft });
/** Direction keys held down, the latest last. */
const held: Point[] = [];

addEventListener('keydown', (event) => {
  if (screen !== 'game' || document.querySelector('dialog[open]')) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const dir = DIRS[event.code];
  if (dir) {
    event.preventDefault();
    if (event.repeat) return;
    feedback.unlock();
    if (!held.includes(dir)) held.push(dir);
    run.move(dir);
    return;
  }
  if (event.repeat) return;
  const id = { KeyH: 'hint', KeyR: 'restart', KeyM: 'map', Escape: 'menu-button', KeyP: 'menu-button' }[event.code];
  if (id) {
    event.preventDefault();
    $(id).click();
  }
});
addEventListener('keyup', (event) => {
  const i = held.indexOf(DIRS[event.code]);
  if (i >= 0) held.splice(i, 1);
});
addEventListener('blur', () => (held.length = 0));

const field = $('field');
let touch: { id: number; x: number; y: number; moved: boolean } | null = null;
field.addEventListener('pointerdown', (event) => {
  feedback.unlock();
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  field.setPointerCapture(event.pointerId);
});
field.addEventListener('pointermove', (event) => {
  if (!touch || event.pointerId !== touch.id) return;
  const dx = event.clientX - touch.x;
  const dy = event.clientY - touch.y;
  const length = Math.hypot(dx, dy);
  if (length < 26) return;
  // Start measuring again from here, so one finger can chain turns without lifting.
  Object.assign(touch, { x: event.clientX, y: event.clientY });
  const dir = { x: dx / length, y: dy / length };
  if (!touch.moved || run.to >= 0 || run.pick(dir) >= 0) run.move(dir);
  touch.moved = true;
});
field.addEventListener('pointerup', (event) => {
  if (!touch || event.pointerId !== touch.id) return;
  if (!touch.moved) {
    // A tap moves towards the spot tapped.
    const at = view.toScreen(run.position);
    const dx = event.clientX - at.x;
    const dy = event.clientY - at.y;
    const length = Math.hypot(dx, dy);
    if (length > 12) run.move({ x: dx / length, y: dy / length });
  }
  touch = null;
});
field.addEventListener('pointercancel', () => (touch = null));

/* ---------- Loop ---------- */

function areaOf(id: string): Area {
  return $(id).getBoundingClientRect();
}
function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
let toastTimer = 0;
function toast(text: string, time = 2200): void {
  $('toast').textContent = text;
  // Keep clear of Tavi.
  const area = areaOf('field');
  const middle = area.y + area.height / 2;
  const at = run.started ? view.toScreen(run.position).y : middle + run.maze.cells[run.cell].y - run.maze.height / 2;
  $('toast').classList.toggle('high', at > middle);
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $('toast').classList.remove('show'), time);
}

addEventListener('resize', () => {
  if (screen === 'game') $('map').hidden = !view.needsMap(areaOf('field'));
});
document.addEventListener('visibilitychange', () => {
  feedback.hush(document.hidden);
  if (document.hidden && screen === 'game' && run.started && !run.solved && !document.querySelector('dialog[open]')) openMenu();
});

let last = performance.now();
let shownClock = '';
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  run.update(dt);
  view.draw(dt, areaOf(screen === 'home' ? 'window' : 'field'));
  const text = clock(run.elapsed);
  if (screen === 'game' && text !== shownClock) $('clock').textContent = shownClock = text;
  requestAnimationFrame(frame);
}

showHome();
requestAnimationFrame(frame);
