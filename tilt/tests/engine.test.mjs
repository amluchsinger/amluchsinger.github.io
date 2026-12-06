import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Simulator, normalizeBoard } from '../js/engine.js';
import { parseXML, exportXML, exportSVG } from '../js/io.js';

const types = [
  { id: 'inert', name: 'Inert', color: '#ffb824', glues: ['', '', '', ''] },
  { id: 'fuel', name: 'Fuel', color: '#208375', glues: ['F', 'F', 'F', 'F'] },
];
const cell = (x, y, type = 'inert') => ({ x, y, type });
const piece = (...cells) => ({ cells });
function board(pieces, overrides = {}) {
  return { width: 8, height: 6, types, pieces, walls: [], ...overrides };
}
const cellsOf = (sim) =>
  sim.pieces
    .flatMap((p) => p.cells)
    .map((c) => [c.x, c.y])
    .sort();

test('synchronous pushing, blocking propagation and rigid movement', () => {
  let sim = new Simulator(
    board([piece(cell(4, 2)), piece(cell(2, 2)), piece(cell(3, 2))], { walls: [[6, 2]] }),
  );
  assert.equal(sim.tilt('R'), 1);
  assert.deepEqual(cellsOf(sim), [
    [3, 2],
    [4, 2],
    [5, 2],
  ]);
  sim = new Simulator(board([piece(cell(4, 2), cell(4, 3)), piece(cell(3, 3))], { walls: [[5, 2]] }));
  assert.equal(sim.step('R'), false);
});

test('en-route contact is decisive in step-glue, even if glues initially off', () => {
  const b = board([piece(cell(2, 2, 'fuel')), piece(cell(0, 3, 'fuel'))], {
    walls: [[3, 2]],
    activateOnLoad: false,
  });
  const model = new Simulator(b),
    native = new Simulator({ ...b, bondMode: 'tilt' });
  model.tilt('E');
  native.tilt('E');
  assert.equal(model.pieces.length, 1);
  assert.deepEqual(cellsOf(model), [
    [2, 2],
    [2, 3],
  ]);
  assert.deepEqual(cellsOf(native), [
    [2, 2],
    [7, 3],
  ]);
  assert.equal(native.pieces.length, 2);
});

test('weighted whole-interface bonds and recursive threshold merger', () => {
  const a = piece(cell(1, 1, 'fuel'), cell(1, 2, 'fuel'), cell(2, 2, 'fuel'));
  const b = piece(cell(1, 3, 'fuel'), cell(2, 3, 'fuel'), cell(3, 3, 'fuel'));
  const c = piece(cell(3, 2, 'fuel'));
  assert.equal(new Simulator(board([a, b, c], { temperature: 2 })).pieces.length, 1);
  assert.equal(new Simulator(board([a, b, c], { temperature: 3 })).pieces.length, 3);
  assert.equal(new Simulator(board([a, b, c], { glueStrengths: { F: 0 } })).pieces.length, 3);
});

test('edge crossing removes the entire product; closed outlets respect aperture', () => {
  const b = board([piece(cell(2, 1), cell(2, 2), cell(3, 1))], {
    width: 4,
    outputs: [{ side: 'E', min: 1, max: 1, name: 'Product' }],
  });
  const sim = new Simulator(b);
  assert.equal(sim.step('R'), true);
  assert.equal(sim.pieces.length, 0);
  assert.equal(sim.exits[0].output, 'Product');
  assert.deepEqual(
    sim.exits[0].cells.map((c) => [c.x, c.y]),
    [
      [3, 1],
      [3, 2],
      [4, 1],
    ],
  );
  const blocked = new Simulator(
    board([piece(cell(3, 1), cell(3, 2))], { ...b, pieces: [piece(cell(3, 1), cell(3, 2))] }),
  );
  assert.equal(blocked.step('R'), false);
  const open = new Simulator({ ...b, outputs: [], boundary: 'open' });
  open.tilt('R');
  assert.equal(open.exits[0].output, null);
});

test('native border draining deletes individual border cells after the full tilt', () => {
  const s = new Simulator(board([piece(cell(4, 2), cell(3, 2))], { nativeBorderDrain: true }));
  s.tilt('E');
  assert.deepEqual(cellsOf(s), [[6, 2]]);
  assert.deepEqual(
    s.exits[0].cells.map((c) => [c.x, c.y]),
    [[7, 2]],
  );
});

test('input injection is atomic and does not replace past exits', () => {
  const s = new Simulator(board([piece(cell(7, 4))], { boundary: 'open' }));
  s.step('R');
  s.addPieces([piece(cell(1, 2))]);
  const before = s.toBoard();
  assert.throws(() => s.addPieces([piece(cell(3, 3)), piece(cell(1, 2))]), /occupied/);
  assert.throws(() => s.addPieces([piece(cell(3, 3)), piece(cell(3, 3))]), /overlap/);
  assert.deepEqual(s.toBoard(), before);
  assert.equal(s.exits.length, 1);
});

test('XML round trip retains per-face glue, type palette, groups, names, reserved text and outlets', () => {
  const palette = [
    ...types,
    { id: 'special', name: 'A < B & "C"', color: '#102034', glues: ['A&B', '', 'C', 'N'] },
  ];
  const b = board(
    [
      {
        id: 'g1',
        name: 'sample',
        cells: [
          { ...cell(1, 2, 'special'), uid: '23', nativeName: 'disk', nativeLabel: '#3', notes: '<a>' },
          cell(2, 2),
        ],
      },
    ],
    {
      types: palette,
      walls: [[3, 3]],
      outputs: [{ side: 'W', min: 0, max: 3, name: '<west>' }],
      temperature: 2,
      glueStrengths: { 'A&B': 3, C: 0 },
      boundary: 'open',
      name: '<script>unused</script>',
      notes: 'memo',
    },
  );
  const expected = normalizeBoard(b);
  assert.deepEqual(parseXML(exportXML(b)), expected);
  const svg = exportSVG(b);
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(!svg.includes('<script>'));
});

test('a mid-flight snapshot in terminal-glue mode reloads unattached neighbors', () => {
  const sim = new Simulator(
    board([piece(cell(2, 2, 'fuel')), piece(cell(0, 3, 'fuel'))], { walls: [[3, 2]], bondMode: 'tilt' }),
  );
  sim.step('R');
  sim.step('R');
  assert.equal(sim.pieces.length, 2);
  const s = new Simulator(parseXML(exportXML(sim.toBoard())));
  assert.equal(s.pieces.length, 2);
  s.tilt('R');
  assert.deepEqual(cellsOf(s), [
    [2, 2],
    [7, 3],
  ]);
});

test('XML rejects declarations, malformed data, duplicate sites, excessive dimensions and unsafe palette colors', () => {
  assert.throws(() => parseXML('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///abc">]><x/>'), /declarations/);
  assert.throws(() => parseXML('<board width="2" height="2"><tiles></board>'), /Mismatched/);
  assert.throws(
    () =>
      parseXML(
        '<board width="2" height="2"><tiles><tile x="1" y="1"/><tile x="1" y="1"/></tiles></board>',
      ),
    /overlap/,
  );
  assert.throws(() => parseXML('<board width="32000" height="32000"><tiles/></board>'), /limit/);
  const b = parseXML(
    '<board width="3" height="3"><tiles><tile x="1" y="2" color="url(javascript:bad)"><glue direction="W" label="A&amp;B"/></tile></tiles></board>',
  );
  assert.equal(b.types[0].color, '#5487bc');
  assert.deepEqual(b.types[0].glues, ['', '', '', 'A&B']);
});

test('published native factory XML and sample puzzles decode at native coordinates', () => {
  const cases = [
    ['domino-factory', 750, 150, 8455],
    ['singleton-factory', 309, 300, 7475],
    ['x-monotone-replicator', 600, 300, 4865],
    ['Cat', 45, 45, 191],
    ['Shuriken', 100, 100, 1301],
  ];
  for (const [name, w, h, units] of cases) {
    const text = readFileSync(new URL('../boards/' + name + '.xml', import.meta.url), 'utf8');
    const b = parseXML(text);
    assert.equal(b.width, w);
    assert.equal(b.height, h);
    assert.equal(b.walls.length + b.pieces.length, units);
    const engine = new Simulator(b);
    for (const d of 'URDL') engine.tilt(d);
    assert.ok(engine.pieces.length);
  }
});

test('original singleton factory reproduces the published-layout failure under the paper model', () => {
  const file = new URL('../boards/singleton-factory.xml', import.meta.url);
  const b = parseXML(readFileSync(file, 'utf8'));
  const sim = new Simulator({ ...b, boundary: 'open', nativeBorderDrain: false, bondMode: 'step' });
  const colors = new Map(b.types.map((t) => [t.id, t.color]));
  const outputs = [];
  let observed = 0;
  for (let tilt = 1; tilt <= 52; tilt++) {
    sim.tilt('URDL'[(tilt - 1) % 4]);
    if (tilt === 19) {
      const helper = sim.pieces.find((p) => p.cells.some((c) => c.x === 68 && c.y === 85));
      assert.deepEqual(helper.cells.map((c) => [c.x, c.y, colors.get(c.type)]).sort(), [
        [68, 85, '#0000ff'],
        [69, 85, '#0000ff'],
        [70, 85, '#0000ff'],
      ]);
    }
    for (const e of sim.exits.slice(observed)) {
      if (e.side !== 'W' || e.cells.length !== 5) continue;
      const xmin = Math.min(...e.cells.map((c) => c.x)),
        ymin = Math.min(...e.cells.map((c) => c.y));
      outputs.push([
        tilt,
        e.cells
          .map((c) => [c.x - xmin, c.y - ymin].join(','))
          .sort()
          .join(';'),
      ]);
    }
    observed = sim.exits.length;
  }
  const target = '0,0;1,0;1,1;1,2;2,1',
    bare = '0,2;1,0;1,1;1,2;2,2';
  assert.deepEqual(outputs, [
    [36, target],
    [40, bare],
    [44, bare],
    [48, bare],
    [52, target],
  ]);
});
