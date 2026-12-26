import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { GAMES, MAX_TICKETS, choose, deal, drawSix, generate, matchedRules, ticketOdds } from '../src/engine.js';
import { chiSquareP } from '../src/stats.js';
import { history } from '../src/history.js';
import { seededUint32 } from '../scripts/seeded.mjs';

if (!isMainThread) {
  // Every possible draw against seven real spread tickets. first[k] counts the
  // draws whose lowest-numbered winning ticket is k; winners[k] counts its wins.
  const { max } = workerData;
  const owner = new Int8Array(max + 1).fill(MAX_TICKETS);
  deal(max, MAX_TICKETS).forEach((ticket, t) => ticket.forEach((n) => (owner[n] = t)));
  const first = Array(MAX_TICKETS + 1).fill(0);
  const winners = Array(MAX_TICKETS + 1).fill(0);
  const hits = new Int8Array(MAX_TICKETS + 1);
  for (let a = 1; a <= max - 5; a++) for (let b = a + 1; b <= max - 4; b++) for (let c = b + 1; c <= max - 3; c++)
    for (let d = c + 1; d <= max - 2; d++) for (let e = d + 1; e <= max - 1; e++) for (let f = e + 1; f <= max; f++) {
      hits.fill(0);
      hits[owner[a]]++; hits[owner[b]]++; hits[owner[c]]++; hits[owner[d]]++; hits[owner[e]]++; hits[owner[f]]++;
      let lowest = MAX_TICKETS;
      for (let t = MAX_TICKETS - 1; t >= 0; t--) if (hits[t] >= 3) { winners[t]++; lowest = t; }
      first[lowest]++;
    }
  parentPort.postMessage({ first, winners });
} else {
  const near = (a, b, tolerance, note) => assert.ok(Math.abs(a - b) <= tolerance, `${note}: ${a} vs ${b}`);

  for (const { id, max } of GAMES)
    test(`${id}: spread odds match a count of every possible draw, 1 to 7 tickets`, async () => {
      const { first, winners } = await new Promise((resolve, reject) =>
        new Worker(new URL(import.meta.url), { workerData: { max } }).once('message', resolve).once('error', reject));
      const all = choose(max, 6);
      assert.equal(first.reduce((a, b) => a + b), all);
      let atLeastOne = 0;
      let wins = 0;
      for (let count = 1; count <= MAX_TICKETS; count++) {
        atLeastOne += first[count - 1];
        wins += winners[count - 1];
        const odds = ticketOdds(max, count);
        near(odds.spread, atLeastOne / all, 1e-12, `${count} spread`);
        near(odds.winners, wins / all, 1e-12, `${count} winners`);
        near(odds.jackpot, count / all, 1e-18, `${count} jackpot`);
        assert.ok(count === 1 ? Math.abs(odds.spread - odds.unrelated) < 1e-12 : odds.spread > odds.unrelated);
      }
    });

  test('tickets are valid and share no numbers, with and without the filter', () => {
    for (const { id, max } of GAMES) {
      const past = new Set(history(id).draws.map((d) => d.join('-')));
      for (const filter of [false, true])
        for (let count = 1; count <= MAX_TICKETS; count++)
          for (let i = 0; i < 200; i++) {
            const { tickets } = generate({ max, mode: 'smart', count, filter, past });
            const flat = tickets.flat();
            assert.equal(tickets.length, count);
            assert.ok(tickets.every((t) => t.length === 6));
            assert.equal(new Set(flat).size, count * 6);
            assert.ok(flat.every((n) => n >= 1 && n <= max));
            if (filter) assert.ok(tickets.every((t) => !matchedRules(t, past).length));
          }
    }
  });

  test('every ticket in a set is equally likely to be any combination', () => {
    const random = seededUint32(12);
    const rounds = 92400;
    const seen = [new Map(), new Map()];
    for (let i = 0; i < rounds; i++)
      deal(13, 2, random).forEach((t, k) => seen[k].set(t.join(), (seen[k].get(t.join()) ?? 0) + 1));
    const expected = rounds / choose(13, 6);
    for (const counts of seen) {
      assert.equal(counts.size, choose(13, 6));
      const x2 = [...counts.values()].reduce((a, c) => a + (c - expected) ** 2 / expected, 0);
      assert.ok(chiSquareP(x2, choose(13, 6) - 1) > 0.001);
    }
  });

  test('the filter redeals whole sets, so allowed sets stay equally likely', () => {
    const [a, b] = [seededUint32(21), seededUint32(21)];
    let deals = 0;
    for (let i = 0; i < 1000; i++) {
      let next;
      do { next = deal(42, 7, a); deals++; } while (next.some((t) => matchedRules(t).length));
      assert.deepEqual(generate({ max: 42, mode: 'smart', count: 7, filter: true, uint32: b }).tickets, next);
    }
    assert.ok(deals / 1000 < 20, `average deals needed: ${deals / 1000}`);
  });

  test('odds for unrelated tickets match a simulation', () => {
    const random = seededUint32(33);
    const rounds = 150000;
    let won = 0;
    for (let i = 0; i < rounds; i++) {
      const drawn = new Set(drawSix(42, random));
      for (let t = 0; t < 5; t++)
        if (drawSix(42, random).filter((n) => drawn.has(n)).length >= 3) { won++; break; }
    }
    near(won / rounds, ticketOdds(42, 5).unrelated, 0.004, 'unrelated');
  });

  test('more separate tickets than the game allows is refused', () => {
    assert.throws(() => deal(42, 8));
    assert.throws(() => deal(42, 0));
    assert.throws(() => deal(42, 1.5));
  });
}
