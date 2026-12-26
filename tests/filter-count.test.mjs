// Lists every possible combination in all five games (about 97 million) and
// applies the real filter rules, one worker per game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { GAMES, choose, matchedRules, longestRun } from '../src/engine.js';
import { skippedByFilter } from '../src/stats.js';
import { history } from '../src/history.js';

if (!isMainThread) {
  const { id, max } = workerData;
  const past = new Set(history(id).draws.map((d) => d.join('-')));
  let skipped = 0;
  let all = 0;
  const c = [0, 0, 0, 0, 0, 0];
  for (c[0] = 1; c[0] <= max - 5; c[0]++) for (c[1] = c[0] + 1; c[1] <= max - 4; c[1]++) for (c[2] = c[1] + 1; c[2] <= max - 3; c[2]++)
    for (c[3] = c[2] + 1; c[3] <= max - 2; c[3]++) for (c[4] = c[3] + 1; c[4] <= max - 1; c[4]++) for (c[5] = c[4] + 1; c[5] <= max; c[5]++) {
      all++;
      // Same three pattern rules as the engine, without building strings 97 million times.
      const step = c[1] - c[0];
      if (c[5] <= 31 || longestRun(c) >= 4 ||
        (c[2] - c[1] === step && c[3] - c[2] === step && c[4] - c[3] === step && c[5] - c[4] === step)) skipped++;
    }
  for (const key of past) if (matchedRules(key.split('-').map(Number), past).join() === 'past') skipped++;
  parentPort.postMessage({ skipped, all });
} else {
  for (const { id, max } of GAMES)
    test(`${id}: filter count is exact`, { concurrency: true }, async () => {
      const listed = await new Promise((resolve, reject) =>
        new Worker(new URL(import.meta.url), { workerData: { id, max } }).once('message', resolve).once('error', reject));
      assert.deepEqual(skippedByFilter(max, history(id).draws, (d) => matchedRules(d)), listed);
      assert.equal(listed.all, choose(max, 6));
    });
}
