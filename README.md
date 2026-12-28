# Moonhedge

A maze and labyrinth game set in a moonlit hedge garden. You guide Tavi, a blocky girl with yellow hair, along the paths to the moon gate, and a built-in solver can give you a hint or walk the whole route for you. She swears, mildly, when she walks into a hedge.

It is written in TypeScript and drawn on an HTML canvas. There are no runtime dependencies and no image or audio files: the hedges, Tavi and every sound are made in code. The only outside request is for two Google Fonts, with system fonts as a fallback.

**[Play it in your browser](https://madhav758.github.io/maze-runner/)**

## Run it

You need Node.js 22 or newer.

```sh
npm install
npm run dev      # play locally, reloading as you edit
npm test         # check mazes, solver, difficulty and movement
npm run build    # type-check, then write a static site to dist/
npm run preview  # serve the built site
```

`dist/` uses relative paths, so it can be hosted in any folder on any static host.

### Publishing

`.github/workflows/pages.yml` tests and builds every pull request. When a change reaches `main`, it also publishes the game to GitHub Pages at the link above.

## How to play

Reach the moon gate. Tavi runs along a path by herself and stops when there is a choice to make.

| Action | Touch or mouse | Keyboard |
| --- | --- | --- |
| Move | Swipe, drag to chain turns, or tap where you want to go | Arrow keys or WASD |
| Hint: lights the next steps, costs a star | Hint button | H |
| Solve: shows the search, then walks the route, no stars | Solve button | None |
| Restart | Restart button | R |
| See the whole maze, when it is too big for the screen | Map button | M |
| Pause, replay levels, sound and vibration | Pause button | Esc or P |

You can't fail a maze. Finishing earns one to three stars, based on your time and the hints you used.

### Difficulty

Each tier is its own endless run of levels, and your place in each is saved.

| | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Size at level 1 | 6 × 8 | 10 × 13 | 15 × 20 |
| Keys appear at levels | 8, 18 | 3, 9, 17 | 1, 4, 9, 15 |
| Night, when you see only near Tavi | Never | From level 6 | Always |
| Corridors | Short dead ends | Longer | Long and misleading |

Mazes grow quickly for about 20 levels, then slowly up to 46 cells wide. At night the light keeps shrinking towards a minimum. Every fifth level is a round labyrinth with the gate at its centre.

### Feedback

Moving, stopping, hitting a hedge, finding a key, reaching a locked gate, winning and earning a star each have their own sound and vibration, and most have a movement or particle effect too. Wind and crickets play quietly behind them.

Vibration works in Android browsers. iPhone browsers don't offer it to web pages, so the vibration switch is hidden there. If a device asks for reduced motion, the shaking, bobbing and transitions are turned off.

## Project structure

```
maze-runner/
├── .github/workflows/
│   └── pages.yml       Tests, builds and publishes the game
├── index.html          Page markup: home, game, pause menu, result
├── src/
│   ├── main.ts         Screens, buttons, input and the game loop
│   ├── run.ts          One attempt at a maze: movement and rules
│   ├── maze.ts         Builds grid and round mazes
│   ├── solver.ts       Finds the shortest route
│   ├── difficulty.ts   Level settings and stars
│   ├── render.ts       Draws everything on the canvas
│   ├── feedback.ts     Sound and vibration
│   ├── save.ts         Progress in local storage
│   ├── rng.ts          Seeded random numbers
│   └── style.css       Layout and look of the interface
├── tests/
│   └── game.test.ts    Tests for everything that isn't drawing
├── package.json        Scripts and development tools
├── tsconfig.json       Strict TypeScript settings
└── vite.config.ts      Build settings
```

### How the parts fit together

```
difficulty.ts ──settings──▶ maze.ts ──maze──▶ run.ts ◀──route── solver.ts
                                               │  ▲
                                        events │  │ moves
                                               ▼  │
             save.ts ◀──────────────────────  main.ts ──▶ feedback.ts
                                               │
                                               ▼
                                           render.ts
```

1. You pick a tier, and `main.ts` asks `difficulty.ts` for that level's settings.
2. `maze.ts` builds the maze from those settings and `main.ts` starts a `Run`.
3. Swipes and key presses become `run.move(direction)`.
4. On every frame, `run.update()` advances the game and `render.ts` draws it.
5. When something happens, the run sends an event such as `key` or `win`, and `main.ts` responds with sound, vibration, effects and saving.

The game rules never touch the page or the canvas, which is why the tests can play whole levels without a browser.

## What each file does

### `src/rng.ts`
A small random number generator that starts from a seed. The seed comes from the tier and level, so Easy level 7 is the same maze every time and best times can be compared.

### `src/difficulty.ts`
The `CURVES` table holds the starting size, growth, key levels and light for each tier. **Change the game's balance here.** `levelSpec()` turns a tier and level into maze settings, `whatsNew()` writes the line that introduces a level, and `starTimes()` and `starsFor()` decide the stars from the length of the best route.

### `src/maze.ts`
Builds a maze as a list of cells, each linked to the cells you can reach from it, plus the walls to draw. Grid and round mazes share this format, so the solver and movement code work on both.

- **Carving** uses the growing tree algorithm. Continuing from the newest cell makes long corridors, and from a random cell makes short branches; the `winding` setting mixes the two. Every cell is reachable, and there is exactly one path between any two.
- **Round mazes** are rings of cells that split in two as the rings get wider.
- **The gate** goes in the cell farthest from the start, or at the centre of a round maze.
- **Keys** go in dead ends, spread far from the start, the gate and each other.
- On wide screens a grid is turned on its side, which keeps it the same puzzle.

### `src/solver.ts`
A breadth-first search. It tracks which keys are held as well as the current cell, so it finds the shortest route that collects every missing key before the gate. It also returns the order in which it explored, which is what the Solve animation shows.

### `src/run.ts`
The `Run` class holds the state of one attempt: position, keys, time, hints and trail. It handles gliding, turning back mid-path, remembering a turn pressed early, the locked gate, hints and auto-solve. In round mazes it gives each open path its own arrow key, so diagonal paths can always be reached.

### `src/render.ts`
The `Renderer` paints the lawn and hedges once per level onto a hidden canvas, then each frame draws that picture with the moving parts on top: trail, gate, keys, darkness, hints, Tavi and particles. It also runs the camera, which follows Tavi when a maze is too big for the screen.

Tavi is drawn from small square boxes in `drawTavi()`. What she says when she hits a hedge is the `CUSSES` list at the top of the file.

### `src/feedback.ts`
The `Feedback` class makes all sound with the Web Audio API and holds the vibration patterns in the `BUZZ` table. Notes come from a five-note scale, so they always sound good together. Browsers only allow sound after a tap or key press, so it starts on your first one.

### `src/save.ts`
Loads and stores levels reached, stars, best times and the sound and vibration settings. The game still works if storage is blocked, but progress is then lost on closing the page.

### `src/main.ts`
Connects everything: the home screen with its self-solving labyrinth, starting and finishing levels, the menus, messages, keyboard and touch input, and the frame loop.

### `src/style.css` and `index.html`
The page markup and its look. Colours are variables at the top of the stylesheet. Layouts adapt to phones, desktops and short landscape screens.

### `tests/game.test.ts`
Runs levels from 1 to 200 in every tier. The tests check that every cell can be reached, mazes have no loops, the solver's route is walkable and collects every key, difficulty never goes down, the gate stays locked without its keys, and mazes, round ones included, can be finished with arrow keys alone.
