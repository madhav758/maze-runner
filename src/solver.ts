import type { Maze } from './maze';

export interface Solution {
  /** Cells from the starting one to the gate, both included. */
  path: number[];
  /** Cells in the order the search first reached them. */
  explored: number[];
}

/**
 * Breadth-first search over (cell, keys held), so the route found is the shortest one
 * that picks up every key still missing before it reaches the gate.
 */
export function solve(maze: Maze, from: number = maze.start, held = 0): Solution {
  const keyBit = new Map(maze.keys.map((cell, i) => [cell, 1 << i]));
  const sets = 1 << maze.keys.length;
  const all = sets - 1;
  const cameFrom = new Int32Array(maze.cells.length * sets).fill(-2);
  const seenCell = new Uint8Array(maze.cells.length);
  const explored: number[] = [];

  const first = from * sets + (held | (keyBit.get(from) ?? 0));
  cameFrom[first] = -1;
  const queue = [first];
  for (let i = 0; i < queue.length; i++) {
    const state = queue[i];
    const cell = Math.floor(state / sets);
    const keys = state % sets;
    if (!seenCell[cell]) {
      seenCell[cell] = 1;
      explored.push(cell);
    }
    if (cell === maze.exit && keys === all) {
      const path: number[] = [];
      for (let s = state; s >= 0; s = cameFrom[s]) path.push(Math.floor(s / sets));
      return { path: path.reverse(), explored };
    }
    for (const next of maze.cells[cell].links) {
      const to = next * sets + (keys | (keyBit.get(next) ?? 0));
      if (cameFrom[to] === -2) {
        cameFrom[to] = state;
        queue.push(to);
      }
    }
  }
  return { path: [], explored };
}
