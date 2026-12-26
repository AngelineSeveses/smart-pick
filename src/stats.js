// Descriptive statistics on past draws. Nothing here feeds the generator.
// `draws` is always oldest first; each draw is six ascending numbers.
import { PICK, choose, longestRun } from './engine.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const sum = (list) => list.reduce((a, b) => a + b, 0);

export const isLow = (n, max) => n <= Math.floor(max / 2);
export const oddCount = (draw) => draw.filter((n) => n % 2).length;
export const lowCount = (draw, max) => draw.filter((n) => isLow(n, max)).length;
export const total = sum;

/** 1. How often each number was drawn, and what chance alone predicts. */
export function frequency(draws, max) {
  const counts = Array(max + 1).fill(0);
  for (const draw of draws) for (const n of draw) counts[n]++;
  const p = PICK / max;
  const expected = draws.length * p;
  const sd = Math.sqrt(draws.length * p * (1 - p));
  return {
    rows: range(1, max).map((n) => ({ n, count: counts[n] })),
    expected,
    usual: [expected - 1.96 * sd, expected + 1.96 * sd],
  };
}

/** 2. Draws since each number last appeared, with its average and longest wait. */
export function gaps(draws, max) {
  const seen = Array.from({ length: max + 1 }, () => []);
  draws.forEach((draw, i) => draw.forEach((n) => seen[n].push(i)));
  const rows = range(1, max).map((n) => {
    const at = seen[n];
    const waits = at.slice(1).map((v, i) => v - at[i]);
    return {
      n,
      current: at.length ? draws.length - 1 - at[at.length - 1] : draws.length,
      average: waits.length ? sum(waits) / waits.length : null,
      longest: waits.length ? Math.max(...waits) : null,
    };
  });
  return { rows, expected: max / PICK };
}

/** 3. How often each pair was drawn together, most frequent first. */
export function pairs(draws, max) {
  const counts = new Map();
  for (const draw of draws)
    for (let i = 0; i < PICK; i++)
      for (let j = i + 1; j < PICK; j++) {
        const key = draw[i] * 100 + draw[j];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
  const rows = [...counts]
    .map(([key, count]) => ({ a: Math.floor(key / 100), b: key % 100, count }))
    .sort((x, y) => y.count - x.count || x.a - y.a || x.b - y.b);
  return { rows, possible: choose(max, 2), expected: (draws.length * choose(PICK, 2)) / choose(max, 2) };
}

/** Observed share vs exact share for a 0..6 split, e.g. how many are odd. */
function split(draws, max, groupSize, countOf) {
  return range(0, PICK).map((k) => ({
    k,
    count: draws.filter((draw) => countOf(draw) === k).length,
    expected: (choose(groupSize, k) * choose(max - groupSize, PICK - k)) / choose(max, PICK),
  }));
}
/** 4 and 5. */
export const oddEven = (draws, max) => split(draws, max, Math.ceil(max / 2), oddCount);
export const lowHigh = (draws, max) => split(draws, max, Math.floor(max / 2), (d) => lowCount(d, max));

/** Exact number of combinations with each possible sum. */
export function sumWays(max) {
  const top = sum(range(max - PICK + 1, max));
  const ways = Array.from({ length: PICK + 1 }, () => Array(top + 1).fill(0));
  ways[0][0] = 1;
  for (let n = 1; n <= max; n++)
    for (let k = PICK; k >= 1; k--) for (let s = top; s >= n; s--) ways[k][s] += ways[k - 1][s - n];
  return ways[PICK];
}

/** 6. Sums in bands of 25, with rare outer bands folded into the ends. */
export function sums(draws, max, width = 25) {
  const ways = sumWays(max);
  const all = choose(max, PICK);
  const totals = draws.map(sum);
  let bands = range(0, Math.floor((ways.length - 1) / width)).map((b) => ({
    from: b * width,
    to: b * width + width - 1,
    count: totals.filter((t) => Math.floor(t / width) === b).length,
    expected: sum(ways.slice(b * width, (b + 1) * width)) / all,
  }));
  const merge = (a, b) => ({ from: a.from, to: b.to, count: a.count + b.count, expected: a.expected + b.expected });
  while (bands[0].expected < 0.02) bands = [merge(bands[0], bands[1]), ...bands.slice(2)];
  while (bands.at(-1).expected < 0.02) bands = [...bands.slice(0, -2), merge(bands.at(-2), bands.at(-1))];
  return { bands, average: sum(totals) / totals.length, expected: (PICK * (max + 1)) / 2 };
}

/** Exact number of combinations whose longest run is at most `limit`. */
export function waysWithRunUpTo(max, limit) {
  // The max-6 undrawn numbers leave max-5 slots; each slot holds one run.
  let poly = [1, ...Array(PICK).fill(0)];
  for (let slot = 0; slot < max - PICK + 1; slot++)
    poly = poly.map((_, k) => sum(range(0, Math.min(limit, k)).map((r) => poly[k - r])));
  return poly[PICK];
}

/** 7. Longest run of consecutive numbers in each draw. */
export function consecutive(draws, max) {
  const all = choose(max, PICK);
  const upTo = (r) => waysWithRunUpTo(max, r) / all;
  const runs = draws.map(longestRun);
  return [
    { label: 'None', count: runs.filter((r) => r === 1).length, expected: upTo(1) },
    { label: '2 in a row', count: runs.filter((r) => r === 2).length, expected: upTo(2) - upTo(1) },
    { label: '3 in a row', count: runs.filter((r) => r === 3).length, expected: upTo(3) - upTo(2) },
    { label: '4 or more', count: runs.filter((r) => r >= 4).length, expected: 1 - upTo(3) },
  ];
}

/** Upper tail of the chi-square distribution (regularised incomplete gamma). */
export function chiSquareP(x, df) {
  const a = df / 2;
  const z = x / 2;
  if (z <= 0) return 1;
  const lead = Math.exp(-z + a * Math.log(z) - logGamma(a));
  if (z < a + 1) {
    let term = 1 / a;
    let series = term;
    for (let i = 1; i < 1000 && term > series * 1e-15; i++) series += term *= z / (a + i);
    return 1 - lead * series;
  }
  let b = z + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return lead * h;
}
function logGamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  const t = x + 5.5;
  let series = 1.000000000190015;
  g.forEach((v, i) => (series += v / (x + 1 + i)));
  return (x + 0.5) * Math.log(t) - t + Math.log((2.5066282746310005 * series) / x);
}

/**
 * Are the numbers drawn evenly? Chi-square on the counts. Six numbers per draw
 * cannot repeat, which shrinks the plain statistic, so it is scaled back up by
 * (max - 1) / (max - 6).
 */
export function fairness(draws, max) {
  const { rows, expected } = frequency(draws, max);
  const plain = sum(rows.map((r) => (r.count - expected) ** 2 / expected));
  const statistic = (plain * (max - 1)) / (max - PICK);
  return { statistic, df: max - 1, p: chiSquareP(statistic, max - 1) };
}

/**
 * Walk forward through history: before each draw, back the six "hot" or six
 * "overdue" numbers using earlier draws only, then count matches.
 * Ties go to the lower number.
 */
export function backtest(draws, max, warmup = 100) {
  const counts = Array(max + 1).fill(0);
  const last = Array(max + 1).fill(-1);
  const hits = { hot: 0, overdue: 0 };
  const best = (score) => range(1, max).sort((a, b) => score(b) - score(a) || a - b).slice(0, PICK);
  draws.forEach((draw, i) => {
    if (i >= warmup) {
      hits.hot += best((n) => counts[n]).filter((n) => draw.includes(n)).length;
      hits.overdue += best((n) => -last[n]).filter((n) => draw.includes(n)).length;
    }
    for (const n of draw) {
      counts[n]++;
      last[n] = i;
    }
  });
  const tested = draws.length - warmup;
  const p = PICK / max;
  const expected = PICK * p;
  const se = Math.sqrt((PICK * p * (1 - p) * (max - PICK)) / (max - 1) / tested);
  return {
    tested,
    warmup,
    hot: hits.hot / tested,
    overdue: hits.overdue / tested,
    expected,
    usual: [expected - 1.96 * se, expected + 1.96 * se],
  };
}

/**
 * Exactly how many combinations the diversity filter skips, by counting each
 * rule and removing the overlaps (inclusion-exclusion). Tests confirm it by
 * listing every combination.
 */
export function skippedByFilter(max, pastDraws, matches) {
  const dates = 31;
  const evenSteps = (n) => sum(range(1, Math.floor((n - 1) / 5)).map((d) => n - 5 * d));
  const longRuns = (n) => choose(n, PICK) - waysWithRunUpTo(n, 3);
  const patterns =
    choose(dates, PICK) + longRuns(max) + evenSteps(max) -
    longRuns(dates) - evenSteps(dates) - (max - 5) + (dates - 5);
  const pastOnly = new Set(pastDraws.filter((d) => !matches(d).length).map((d) => d.join('-'))).size;
  return { skipped: patterns + pastOnly, all: choose(max, PICK) };
}
