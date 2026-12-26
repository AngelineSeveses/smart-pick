import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, choose, drawSix, longestRun } from '../src/engine.js';
import * as stats from '../src/stats.js';
import { history } from '../src/history.js';
import { seededUint32 } from '../scripts/seeded.mjs';

const near = (a, b, tolerance, note) => assert.ok(Math.abs(a - b) <= tolerance, `${note ?? ''} ${a} vs ${b}`);
const add = (list) => list.reduce((a, b) => a + b, 0);
const fair = (max, length, seed) => {
  const random = seededUint32(seed);
  return Array.from({ length }, () => drawSix(max, random));
};
function* combos(max) {
  for (let a = 1; a <= max - 5; a++) for (let b = a + 1; b <= max - 4; b++) for (let c = b + 1; c <= max - 3; c++)
    for (let d = c + 1; d <= max - 2; d++) for (let e = d + 1; e <= max - 1; e++) for (let f = e + 1; f <= max; f++)
      yield [a, b, c, d, e, f];
}

test('worked example by hand', () => {
  const draws = [[1, 2, 3, 4, 5, 6], [1, 2, 10, 11, 12, 42], [2, 7, 20, 21, 22, 41]];
  const f = stats.frequency(draws, 42);
  assert.equal(f.rows[1].count, 3);
  assert.equal(f.rows[29].count, 0);
  const g = stats.gaps(draws, 42).rows;
  assert.deepEqual(g[0], { n: 1, current: 1, average: 1, longest: 1 });
  assert.deepEqual(g[2], { n: 3, current: 2, average: null, longest: null });
  assert.equal(g[1].current, 0);
  assert.equal(g[29].current, 3);
  assert.deepEqual(stats.pairs(draws, 42).rows[0], { a: 1, b: 2, count: 2 });
  assert.equal(stats.oddEven(draws, 42)[3].count, 2);
  assert.equal(stats.lowHigh(draws, 42)[6].count, 1);
  assert.deepEqual(stats.consecutive(draws, 42).map((r) => r.count), [0, 0, 2, 1]);
});

test('real history adds up in every game', () => {
  for (const { id, max } of GAMES) {
    const { draws } = history(id);
    const n = draws.length;
    assert.equal(add(stats.frequency(draws, max).rows.map((r) => r.count)), n * 6);
    assert.equal(add(stats.pairs(draws, max).rows.map((r) => r.count)), n * 15);
    for (const rows of [stats.oddEven(draws, max), stats.lowHigh(draws, max), stats.consecutive(draws, max), stats.sums(draws, max).bands]) {
      assert.equal(add(rows.map((r) => r.count)), n);
      near(add(rows.map((r) => r.expected)), 1, 1e-9);
    }
    assert.ok(stats.gaps(draws, max).rows.filter((r) => r.current === 0).length === 6);
  }
});

test('exact expectations match a full listing', () => {
  const max = 20;
  const all = [...combos(max)];
  assert.equal(all.length, choose(max, 6));
  const ways = stats.sumWays(max);
  for (const s of [21, 60, 63, 105]) assert.equal(ways[s], all.filter((c) => add(c) === s).length);
  for (const r of [1, 2, 3, 6]) assert.equal(stats.waysWithRunUpTo(max, r), all.filter((c) => longestRun(c) <= r).length);
  stats.oddEven(all, max).forEach((r) => near(r.count / all.length, r.expected, 1e-12));
  stats.lowHigh(all, max).forEach((r) => near(r.count / all.length, r.expected, 1e-12));
});

test('chi-square tail matches published critical values', () => {
  for (const [x, df, p] of [[3.841, 1, 0.05], [18.307, 10, 0.05], [55.758, 40, 0.05], [63.691, 40, 0.01], [29.051, 40, 0.9]])
    near(stats.chiSquareP(x, df), p, 1e-4);
});

test('fairness check: calm on fair draws, loud on rigged ones', () => {
  const ps = Array.from({ length: 2000 }, (_, i) => stats.fairness(fair(42, 700, 1000 + i), 42).p);
  near(ps.filter((p) => p < 0.05).length / ps.length, 0.05, 0.015, 'false alarm rate');
  near(add(ps) / ps.length, 0.5, 0.03, 'average p');
  const random = seededUint32(9);
  const rigged = fair(42, 700, 8).map((d) => (random() % 5 === 0 && !d.includes(7) ? [7, ...d.slice(1)].sort((a, b) => a - b) : d));
  assert.ok(stats.fairness(rigged, 42).p < 0.001);
});

test('backtest: no edge on fair draws, finds one when it exists', () => {
  const runs = Array.from({ length: 200 }, (_, i) => stats.backtest(fair(42, 700, 5000 + i), 42));
  near(add(runs.map((r) => r.hot)) / 200, 36 / 42, 0.01, 'hot');
  near(add(runs.map((r) => r.overdue)) / 200, 36 / 42, 0.01, 'overdue');
  const outside = runs.filter((r) => r.hot < r.usual[0] || r.hot > r.usual[1]).length / 200;
  near(outside, 0.05, 0.05, 'outside usual range');
  const random = seededUint32(4);
  const biased = fair(42, 700, 3).map((d) => (random() % 2 ? [1, 2, ...d.filter((n) => n > 2).slice(0, 4)] : d));
  const { hot, usual } = stats.backtest(biased, 42);
  assert.ok(hot > usual[1]);
});
