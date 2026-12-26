import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAMES, choose, drawSix, generate, matchChance, matchedRules, uniformInt } from '../src/engine.js';
import { chiSquareP, fairness } from '../src/stats.js';
import { seededUint32 } from '../scripts/seeded.mjs';

test('every combination is valid in every game and mode', () => {
  for (const { max } of GAMES)
    for (const [mode, filter] of [['pure', false], ['smart', false], ['smart', true]])
      for (let i = 0; i < 5000; i++) {
        const [numbers] = generate({ max, mode, filter }).tickets;
        assert.equal(new Set(numbers).size, 6);
        assert.ok(numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= max));
        assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
      }
});

test('the uneven tail of the 32-bit range is rejected', () => {
  const values = [2 ** 32 - 1, 2 ** 32 - 4, 85];
  assert.equal(uniformInt(42, () => values.shift()), 1);
  assert.equal(values.length, 0);
});

test('secure draws are even across all numbers', () => {
  for (const { id, max } of GAMES) {
    const draws = Array.from({ length: 40000 }, () => generate({ max, mode: 'pure' }).tickets[0]);
    // One in a million, so a healthy generator will not fail by bad luck.
    assert.ok(fairness(draws, max).p > 1e-6, id);
  }
});

test('whole combinations are equally likely, not just single numbers', () => {
  const random = seededUint32(6);
  const seen = new Map();
  const rounds = 84000;
  for (let i = 0; i < rounds; i++) {
    const key = drawSix(9, random).join('-');
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  assert.equal(seen.size, choose(9, 6));
  const expected = rounds / 84;
  const x2 = [...seen.values()].reduce((a, c) => a + (c - expected) ** 2 / expected, 0);
  assert.ok(chiSquareP(x2, 83) > 0.001);
});

test('Smart Pick without the filter is the same draw as Pure Random', () => {
  const [a, b] = [seededUint32(1), seededUint32(1)];
  for (let i = 0; i < 2000; i++)
    assert.deepEqual(
      generate({ max: 42, mode: 'smart', uint32: a }).tickets,
      generate({ max: 42, mode: 'pure', uint32: b }).tickets,
    );
});

test('Pure Random ignores the filter and ticket count even if passed in', () => {
  const random = seededUint32(2);
  let patterned = 0;
  for (let i = 0; i < 5000; i++) {
    const { tickets, filtered } = generate({ max: 42, mode: 'pure', count: 5, filter: true, uint32: random });
    assert.equal(tickets.length, 1);
    assert.equal(filtered, false);
    if (matchedRules(tickets[0]).length) patterned++;
  }
  assert.ok(patterned > 500, 'about 14% should still be patterned');
});

test('the filter only removes combinations; it never reorders or reweights', () => {
  const past = new Set(['1-10-20-30-40-42']);
  const [a, b] = [seededUint32(3), seededUint32(3)];
  for (let i = 0; i < 5000; i++) {
    let next;
    do next = drawSix(42, a);
    while (matchedRules(next, past).length);
    assert.deepEqual(generate({ max: 42, mode: 'smart', filter: true, past, uint32: b }).tickets, [next]);
  }
});

test('filter rules catch what they describe', () => {
  const rules = (list, past) => matchedRules(list, new Set(past));
  assert.deepEqual(rules([1, 2, 3, 4, 5, 6]), ['dates', 'run', 'steps']);
  assert.deepEqual(rules([7, 14, 21, 28, 35, 42]), ['steps']);
  assert.deepEqual(rules([3, 9, 15, 22, 30, 31]), ['dates']);
  assert.deepEqual(rules([2, 33, 34, 35, 36, 41]), ['run']);
  assert.deepEqual(rules([2, 33, 34, 35, 38, 41]), []);
  assert.deepEqual(rules([2, 9, 17, 28, 33, 40], ['2-9-17-28-33-40']), ['past']);
});

test('odds are exact', () => {
  assert.deepEqual(GAMES.map((g) => choose(g.max, 6)), [5245786, 8145060, 13983816, 28989675, 40475358]);
  for (const { max } of GAMES) {
    const all = [0, 1, 2, 3, 4, 5, 6].map((h) => matchChance(max, h));
    assert.ok(Math.abs(all.reduce((a, b) => a + b) - 1) < 1e-12);
  }
});

test('app code never uses Math.random, a seeded generator, or the network', () => {
  for (const file of ['engine', 'stats', 'history', 'app']) {
    const source = readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(source, /Math\.random|seeded|fetch\(|XMLHttpRequest|WebSocket|sendBeacon/, file);
  }
});
