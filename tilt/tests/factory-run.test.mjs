import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FactoryRun } from '../js/factory-run.js';

const inert = { id: 'tile', name: 'Tile', color: '#4499aa', glues: ['', '', '', ''] };
const piece = (...xy) => ({ cells: xy.map(([x, y]) => ({ x, y, type: 'tile' })) });

function fixture() {
  // The two inlet pieces leave on R. Only the cell in row 1 is a product.
  // A third cell in the closed corner remains on the board across checkpoints.
  return {
    board: {
      width: 8,
      height: 5,
      types: [inert],
      walls: [
        [0, 3],
        [1, 4],
      ],
      pieces: [piece([0, 4])],
      boundary: 'closed',
      outputs: [
        { side: 'E', min: 1, max: 1, name: 'Product' },
        { side: 'E', min: 3, max: 3, name: 'Waste' },
      ],
    },
    target: { cells: [[3, 7]] },
    sequence: 'URDL'.repeat(20),
    feed: { firstTilt: 2, every: 4, batches: 17, pieces: [piece([2, 1]), piece([2, 3])] },
    expected: { count: 17, firstTilt: 2, interval: 4 },
  };
}
function reach(run, t) {
  if (run.t > t) run.seekBack(t);
  while (run.t < t) assert.equal(run.advance(), true);
}
function snapshot(run) {
  return structuredClone({ pieces: run.board().pieces, products: run.products, time: run.t });
}

test('factory replay through and between checkpoints preserves board and product ledger', () => {
  const def = fixture(),
    baseline = new FactoryRun(def),
    states = new Map();
  for (let i = 0; i <= def.sequence.length; i++) {
    reach(baseline, i);
    states.set(i, snapshot(baseline));
  }
  assert.deepEqual(
    baseline.products.map((p) => p.tilt),
    Array.from({ length: 17 }, (_, i) => 2 + 4 * i),
  );
  assert.ok(baseline.products.every((p) => p.size === 1 && p.match && p.side === 'E'));
  assert.equal(baseline.sim.exits.length, 34);
  assert.equal(baseline.result(), true);

  const run = new FactoryRun(def);
  // Seek backward to exact checkpoints, inside a checkpoint interval, and
  // before the first checkpoint. Replay through several already-cached times.
  for (const t of [80, 48, 53, 29, 25, 24, 23, 0, 75, 73, 49, 2, 80]) {
    reach(run, t);
    assert.deepEqual(snapshot(run), states.get(t), 'timeline diverged at tilt ' + t);
    assert.equal(run.result(), t === 80);
  }
  assert.equal(run.advance(), false);
  assert.deepEqual(snapshot(run), states.get(80));
  run.restart();
  assert.deepEqual(snapshot(run), states.get(0));
  reach(run, 80);
  assert.deepEqual(snapshot(run), states.get(80));
});

test('a wrong product earlier than a checkpoint remains visible and invalidates the replay', () => {
  const def = fixture();
  // R is the first move so the preloaded domino exits before new inlet singles.
  def.sequence = 'R'.repeat(60);
  def.board.pieces.push(piece([6, 1], [7, 1]));
  const run = new FactoryRun(def);
  reach(run, 60);
  assert.equal(run.products[0].size, 2);
  assert.equal(run.products[0].match, false);
  assert.equal(run.result(), false);
  const ledger = structuredClone(run.products);
  reach(run, 24);
  assert.equal(run.products[0].match, false);
  reach(run, 60);
  assert.deepEqual(run.products, ledger);
});
