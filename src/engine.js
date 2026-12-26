// Number generation. History never reaches this file's random draw: the only
// thing past results can do is exclude an exact past winner, and only when the
// diversity filter is switched on.

export const GAMES = [
  { id: '6/42', name: 'Lotto', max: 42 },
  { id: '6/45', name: 'Mega Lotto', max: 45 },
  { id: '6/49', name: 'Super Lotto', max: 49 },
  { id: '6/55', name: 'Grand Lotto', max: 55 },
  { id: '6/58', name: 'Ultra Lotto', max: 58 },
];

export const PICK = 6;
/** The most tickets that can share no numbers in every game (42 / 6). */
export const MAX_TICKETS = 7;
const UINT32 = 2 ** 32;

/** One unpredictable 32-bit integer from the operating system. No Math.random fallback. */
export function secureUint32() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure randomness is not available in this browser.');
  }
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
}

/**
 * Uniform integer in [0, limit) by rejection sampling. A plain `value % limit`
 * would favour small results slightly, so the uneven tail is thrown away.
 */
export function uniformInt(limit, uint32 = secureUint32) {
  const ceiling = UINT32 - (UINT32 % limit);
  let value;
  do value = uint32();
  while (value >= ceiling);
  return value % limit;
}

/**
 * `count` tickets of six numbers from 1..max, with no number used twice: the
 * first 6 x count steps of a Fisher-Yates shuffle, cut into sixes. Every ticket
 * on its own is still equally likely to be any combination.
 */
export function deal(max, count, uint32 = secureUint32) {
  const size = PICK * count;
  if (!Number.isInteger(count) || count < 1 || size > max) throw new Error(`Cannot deal ${count} separate tickets from ${max} numbers`);
  const pool = Array.from({ length: max }, (_, i) => i + 1);
  for (let i = 0; i < size; i++) {
    const j = i + uniformInt(max - i, uint32);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: count }, (_, t) => pool.slice(t * PICK, (t + 1) * PICK).sort((a, b) => a - b));
}

/** Six unique numbers from 1..max. */
export const drawSix = (max, uint32 = secureUint32) => deal(max, 1, uint32)[0];

export function longestRun(sorted) {
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

/** The whole filter, in the words shown to the player. `sorted` is ascending. */
export const FILTER_RULES = [
  {
    id: 'dates',
    label: 'All six numbers are 31 or lower (birthdays and dates)',
    test: (sorted) => sorted[PICK - 1] <= 31,
  },
  {
    id: 'run',
    label: 'Four or more numbers in a row, like 7-8-9-10',
    test: (sorted) => longestRun(sorted) >= 4,
  },
  {
    id: 'steps',
    label: 'Evenly spaced numbers, like 5-10-15-20-25-30',
    test: (sorted) => sorted.every((n, i) => i === 0 || n - sorted[i - 1] === sorted[1] - sorted[0]),
  },
  {
    id: 'past',
    label: 'An exact copy of a past winning combination in our data',
    test: (sorted, past) => past.has(sorted.join('-')),
  },
];

export const matchedRules = (sorted, past = new Set()) =>
  FILTER_RULES.filter((rule) => rule.test(sorted, past)).map((rule) => rule.id);

/**
 * mode 'pure'  : one ticket, one uniform draw, returned as is. The filter and
 *                the ticket count are ignored.
 * mode 'smart' : one or more tickets that share no numbers. With `filter` on,
 *                a set holding any ticket that matches a rule is discarded
 *                whole and dealt again, so every set left over stays equally
 *                likely. For one ticket, that means every combination.
 */
export function generate({ max, mode, count = 1, filter = false, past = new Set(), uint32 = secureUint32 }) {
  if (mode !== 'smart' && mode !== 'pure') throw new Error(`Unknown mode: ${mode}`);
  const smart = mode === 'smart';
  const filtered = smart && filter;
  const next = () => deal(max, smart ? count : 1, uint32);
  let tickets = next();
  while (filtered && tickets.some((t) => matchedRules(t, past).length)) tickets = next();
  return { tickets, filtered };
}

export function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return Math.round(result);
}

/** Exact chance of matching `hits` of the six winning numbers (hypergeometric). */
export const matchChance = (max, hits) =>
  (choose(PICK, hits) * choose(max - PICK, PICK - hits)) / choose(max, PICK);

/**
 * Exact odds for `count` tickets in one draw.
 *
 * Spread tickets share no numbers, so two can both match 3+ only when the six
 * drawn numbers split 3 and 3 between them, and three never can. That makes the
 * overlap a simple count. Unrelated tickets are separate random picks.
 */
export function ticketOdds(max, count) {
  const one = [3, 4, 5, 6].reduce((total, hits) => total + matchChance(max, hits), 0);
  const twoWin = (choose(count, 2) * choose(PICK, 3) ** 2) / choose(max, PICK);
  return {
    jackpot: count / choose(max, PICK),
    spread: count * one - twoWin,
    unrelated: 1 - (1 - one) ** count,
    winners: count * one,
  };
}
