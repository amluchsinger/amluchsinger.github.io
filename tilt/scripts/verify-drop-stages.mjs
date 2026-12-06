// Replay the 11 new shortened-board cases. The other eight are covered by
// verify-factories.mjs. Add --include-reference to replay all 19 cases here.
// node scripts/verify-drop-stages.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Simulator } from '../js/engine.js';
import { makeUrfCase } from '../factory-data/factories.js';
import { makeStagedUrfCase, stageTargets } from '../factory-data/drop-stages.js';

const networkFetch = globalThis.fetch;
globalThis.fetch = (resource, options) =>
  resource instanceof URL && resource.protocol === 'file:'
    ? readFile(resource).then((bytes) => new Response(bytes))
    : networkFetch(resource, options);

function signature(cells) {
  const left = Math.min(...cells.map(([x]) => x));
  const top = Math.min(...cells.map(([, y]) => y));
  return cells.map(([x, y]) => `${x - left},${y - top}`).sort();
}

let verified = 0;
const stageCounts = process.argv.includes('--include-reference') ? [1, 2, 3, 4] : [1, 2, 3];
for (const stages of stageCounts) {
  const targets = stageTargets(stages);
  assert.equal(targets.length, [1, 3, 7, 8][stages - 1]);
  for (const t of targets) {
    const run = await makeStagedUrfCase(stages, t.word);
    const s = new Simulator(run.board);
    const observed = [];
    const goal = signature(t.cells);
    assert.equal(run.board.width, 136 * stages + 4);
    assert.equal(run.board.height, 122);
    assert.equal(run.board.pieces.filter((p) => p.cells[0].type === 'instruction').length, 8 * stages);
    assert.equal(run.sequence.length, run.programLength + 75 * 4);
    if (stages === 4) assert.deepEqual(run.board, (await makeUrfCase(t.word)).board);
    for (const [i, d] of [...run.sequence].entries()) {
      const start = s.exits.length;
      s.tilt(d);
      for (const e of s.exits.slice(start).filter((exit) => exit.output === 'Product')) {
        assert.equal(e.side, 'E');
        assert(e.cells.every((c) => c.type === 'fuel'));
        assert.deepEqual(signature(e.cells.map((c) => [c.x, c.y])), goal);
        observed.push(i + 1);
      }
    }
    const { firstTilt, interval, count, lastTilt } = run.expected;
    assert.deepEqual(
      observed,
      Array.from({ length: count }, (_, i) => firstTilt + interval * i),
    );
    assert.equal(observed.at(-1), lastTilt);
    console.log(stages, t.word, 'first', firstTilt, 'period', interval, 'last', lastTilt, 'count', count);
    verified++;
  }
}
await assert.rejects(makeStagedUrfCase(1, '1112'));
assert.throws(() => stageTargets(0));
console.log(`Verified ${verified} physical board and target combinations.`);
