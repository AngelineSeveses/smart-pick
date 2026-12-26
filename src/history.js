import { DATA } from './data.js';

/** One game's history, unpacked. Draws are oldest first, numbers ascending. */
export function history(id) {
  const { draws, ...rest } = DATA[id];
  return { ...rest, draws: draws.split('|').map((d) => d.split(' ').map(Number)) };
}
