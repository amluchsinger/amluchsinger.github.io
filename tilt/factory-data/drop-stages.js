import { makeUrfCase, URF_TARGETS } from './factories.js';

const FULL_STAGES = 4;
const BANK_WIDTH = 136;
// In the last bank, column 116 precedes the special selector termination
// and the east product outlet. All starting pieces are left of this cut.
const END_CAP_START = 116;

function checkStages(stages) {
  if (!Number.isInteger(stages) || stages < 1 || stages > FULL_STAGES) {
    throw new Error('Choose one, two, three, or four constructor stages.');
  }
}

/** Available verified silhouettes and finite-run timings for this bank count. */
export function stageTargets(stages) {
  checkStages(stages);
  const omitted = FULL_STAGES - stages;
  return URF_TARGETS.filter((target) => target.cells.length <= stages).map((target) => ({
    ...structuredClone(target),
    firstTilt: target.firstTilt - 8 * omitted,
    count: target.count + omitted,
  }));
}

/**
 * Generate a shortened version of the 2×2 Figure 8 clean-start factory.
 * The replicas use unchanged 136-column banks and the right-hand end geometry
 * of the existing four-stage board. Each full tilt is run by the caller's
 * simulator. The expected data describe the displayed 75-cycle finite run.
 */
export async function makeStagedUrfCase(stages = FULL_STAGES, word) {
  const choices = stageTargets(stages);
  const target = word === undefined ? choices.at(-1) : choices.find((t) => t.word === word);
  if (!target)
    throw new Error('The selected shape needs more stages or uses an unknown instruction word.');
  const record = await makeUrfCase(target.word);
  record.options = { ...record.options, stages };
  if (stages === FULL_STAGES) return record;

  const removed = (FULL_STAGES - stages) * BANK_WIDTH;
  const cut = (stages - 1) * BANK_WIDTH + END_CAP_START;
  const full = record.board;
  const walls = [];
  for (const [x, y] of full.walls) {
    if (x < cut) walls.push([x, y]);
    else if (x >= cut + removed) walls.push([x - removed, y]);
  }
  record.board = {
    ...full,
    width: full.width - removed,
    walls,
    pieces: full.pieces.filter((piece) => piece.cells.every((c) => c.x < stages * BANK_WIDTH)),
  };
  record.expected = {
    firstTilt: target.firstTilt,
    interval: 8,
    count: target.count,
    lastTilt: target.firstTilt + 8 * (target.count - 1),
  };
  record.name = stages + '-stage drop-shape factory';
  record.source = 'Section 3 · shortened variation of the Figure 8 clean-start geometry';
  record.description = `This variation keeps ${stages} constructor ${stages === 1 ? 'bank' : 'banks'} and attaches the original output to the final bank. Each bank has its own selector and finite fuel supply.`;
  record.phases = record.phases.map((p) =>
    p.title === 'Collect products' ? { ...p, at: target.firstTilt } : p,
  );
  const width = record.board.width;
  record.regions = [
    { name: 'Selector banks', x: 0, y: 0, width, height: 34 },
    ...(stages === 1 ? [] : [{ name: 'First constructor', x: 70, y: 48, width: 66, height: 53 }]),
    { name: 'Fuel reservoirs', x: 0, y: 98, width, height: 24 },
    { name: 'Output constructor', x: width - 68, y: 47, width: 68, height: 54 },
  ];
  return record;
}
