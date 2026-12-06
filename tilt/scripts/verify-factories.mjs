// Run the user's actual browser engine against all exposed factory choices.
// node scripts/verify-factories.mjs [--quick] (requires Node 22+).
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Simulator } from '../js/engine.js';
import {
  URF_TARGETS,
  makeUrfCase,
  makeHorizonCase,
  makeColumnCase,
  validColumns,
} from '../factory-data/factories.js';
const nativeFetch = globalThis.fetch;
globalThis.fetch = async function (resource, options) {
  if (resource instanceof URL && resource.protocol === 'file:')
    return new Response(await readFile(resource));
  return nativeFetch(resource, options);
};
function normal(points) {
  const xmin = Math.min(...points.map((p) => p[0])),
    ymin = Math.min(...points.map((p) => p[1]));
  return points.map(([x, y]) => [x - xmin, y - ymin].join(',')).sort();
}
function replay(test) {
  const sim = new Simulator(test.board),
    events = [],
    expected = test.expected;
  const target = normal(test.target.cells);
  for (let i = 0; i < test.sequence.length; i++) {
    const n = i + 1,
      f = test.feed;
    if (
      f &&
      n >= f.firstTilt &&
      (n - f.firstTilt) % f.every === 0 &&
      (n - f.firstTilt) / f.every < f.batches
    )
      sim.addPieces(f.pieces);
    const idx = sim.exits.length;
    sim.tilt(test.sequence[i]);
    for (const e of sim.exits.slice(idx))
      if (e.output === 'Product') {
        assert.deepEqual(
          normal(e.cells.map((c) => [c.x, c.y])),
          target,
          `${test.name}, wrong product at tilt ${n}`,
        );
        events.push(n);
      }
  }
  assert.deepEqual(
    events,
    Array.from({ length: expected.count }, (_, i) => expected.firstTilt + expected.interval * i),
    test.name + ' ' + JSON.stringify(test.options),
  );
  return events.length;
}
const quick = process.argv.includes('--quick');
const columnHoppers = process.argv.includes('--column-hoppers');
let count = 0,
  products = 0;
async function check(test) {
  products += replay(await test);
  count++;
}
if (!columnHoppers) {
  for (const choice of quick ? URF_TARGETS.slice(-1) : URF_TARGETS) await check(makeUrfCase(choice.word));
  console.log('Drop-shape replays passed.');
  if (quick) await check(makeHorizonCase());
  else {
    for (let width = 1; width <= 4; width++) {
      for (let encoded = 0; encoded < 4 ** width; encoded++) {
        const heights = Array.from(
          { length: width },
          (_, col) => 1 + (Math.floor(encoded / 4 ** col) % 4),
        );
        await check(makeHorizonCase(heights));
      }
    }
  }
  console.log('Physical horizon replicator replays passed.');
}
if (quick) await check(makeColumnCase(undefined, { physicalHoppers: columnHoppers }));
else {
  const intervals = [];
  for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) intervals.push([i, j]);
  for (const a of intervals)
    for (const b of intervals)
      for (const c of intervals) {
        const cols = [a, b, c];
        if (validColumns(cols)) await check(makeColumnCase(cols, { physicalHoppers: columnHoppers }));
      }
}
console.log(`Verified ${count} simulations and ${products} product arrivals in the shared engine.`);
