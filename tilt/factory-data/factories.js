// Factory presets use the same public board format as the editor. Every shape
// and every wall is part of the simulation. Expected traces are never rendered
// as products or used to move pieces.
const CYCLE = 'URDL';
const assets = new Map();
function asset(name) {
  if (!assets.has(name)) {
    assets.set(
      name,
      fetch(new URL(name, import.meta.url)).then((response) => {
        if (!response.ok) throw new Error('Cannot open factory asset ' + name);
        return response.json();
      }),
    );
  }
  return assets.get(name);
}
const clone = (obj) => structuredClone(obj);
const cellPiece = (x, y, type) => ({ cells: [{ x, y, type }] });
const poly = (points, type) => ({ cells: points.map(([x, y]) => ({ x, y, type })) });
const type = (id, name, color, glue = '') => ({ id, name, color, glues: Array(4).fill(glue) });
const region = (name, x, y, width, height) => ({ name, x, y, width, height });
const phase = (at, title, description) => ({ at, title, description });
function baseBoard(width, height, walls, types, pieces, outputs) {
  return {
    width,
    height,
    walls,
    types,
    pieces,
    outputs,
    temperature: 1,
    boundary: 'open',
    bondMode: 'step',
    glueStrengths: { F: 1 },
  };
}
function shapeRows(rows) {
  return rows.flatMap((row, y) => Array.from(row).flatMap((c, x) => (c === 'X' ? [[x, y]] : [])));
}
export const URF_TARGETS = [
  ['1000', 'Singleton', ['X.', '..'], 226, 12],
  ['1100', 'Horizontal domino', ['XX', '..'], 232, 13],
  ['1200', 'Vertical domino', ['X.', 'X.'], 228, 14],
  ['1110', 'L · upper left', ['X.', 'XX'], 230, 15],
  ['1120', 'L · upper right', ['.X', 'XX'], 234, 15],
  ['1150', 'L · lower right', ['XX', '.X'], 230, 17],
  ['1160', 'L · lower left', ['XX', 'X.'], 234, 17],
  ['1112', 'Square', ['XX', 'XX'], 232, 17],
].map(([word, label, rows, firstTilt, count]) => ({
  word,
  label,
  rows,
  cells: shapeRows(rows),
  firstTilt,
  count,
}));
export const HORIZON_DEFAULT = [3, 2, 4, 1];
export const XMONOTONE_DEFAULT = [
  [2, 2],
  [0, 2],
  [1, 1],
];
const SOURCES = {
  drop: 'Section 3 · Figures 3–8 · clean-start instance',
  horizon: 'Appendix B · Figure 17 with open drains and sixteen physical Figure 4(b) hoppers',
  column: 'Section 4 · Figure 13(c) · column-assembly module with explicit input ports',
};
const registry = [
  {
    id: 'drop-2x2',
    name: 'Programmable drop-shape factory',
    description:
      'Program a four-stage assembly line, then rotate to make repeated copies of a 2 × 2-bounded shape.',
    defaultOptions: { word: '1112' },
  },
  {
    id: 'horizon-4x4',
    name: 'Horizon-shape replicator',
    description:
      'Choose one to four column heights. A reader measures the template once, and finite fuel hoppers feed the repeated copies.',
    defaultOptions: { heights: HORIZON_DEFAULT },
  },
  {
    id: 'column-3x3',
    name: 'Column assembly module',
    description:
      'Combine pre-bonded green columns into the exact 3 × 3 input shape. The clocked ports model the upstream column feed.',
    defaultOptions: { columns: XMONOTONE_DEFAULT },
  },
];
export function listFactories() {
  return clone(registry);
}
export function dropProgram(word) {
  if (!URF_TARGETS.some((t) => t.word === word))
    throw new Error('Choose one of the eight 2 × 2 templates.');
  return (
    [...word]
      .filter((c) => c !== '0')
      .map((c) => CYCLE.repeat(Number(c)) + 'DL' + CYCLE.repeat(2))
      .join('') + 'URURDL'
  );
}
export async function makeUrfCase(word = '1112') {
  const target = URF_TARGETS.find((t) => t.word === word);
  const program = dropProgram(word);
  return {
    ...clone(registry[0]),
    source: SOURCES.drop,
    board: clone(await asset('drop-board.json')),
    sequence: program + CYCLE.repeat(75),
    programLength: program.length,
    target: { label: target.label, cells: clone(target.cells) },
    options: { word },
    feed: null,
    expected: {
      firstTilt: target.firstTilt,
      interval: 8,
      count: target.count,
      lastTilt: target.firstTilt + 8 * (target.count - 1),
    },
    phases: [
      phase(
        0,
        'Program the selectors',
        'The gold marker advances through the selector banks. Extra down–left pairs activate the selected red dominoes.',
      ),
      phase(
        program.length - 5,
        'Release the instructions',
        'The additional up–right pair extracts the selected dominoes from their active chambers.',
      ),
      phase(
        program.length + 1,
        'Clock the factory',
        'Each full tilt runs on the finite starting inventory. Empty leading fuel slots keep the pipeline quiet during programming.',
      ),
      phase(
        target.firstTilt,
        'Collect products',
        'The first product crosses the east output port. The next copy follows two rotations later.',
      ),
    ],
    regions: [
      region('Selector banks', 0, 0, 548, 34),
      region('First constructor', 70, 48, 66, 53),
      region('Fuel reservoirs', 0, 98, 548, 24),
      region('Output constructor', 480, 47, 68, 54),
    ],
  };
}
export async function makeHorizonCase(heights = HORIZON_DEFAULT) {
  if (
    !Array.isArray(heights) ||
    heights.length < 1 ||
    heights.length > 4 ||
    !heights.every((h) => Number.isInteger(h) && h >= 1 && h <= 4)
  ) {
    throw new Error('Choose one to four column heights, each between 1 and 4.');
  }
  const [core, hopper] = await Promise.all([asset('horizon-walls.json'), asset('inverted-hopper.json')]);
  const y0 = 388;
  const walls = core.map(([x, y]) => [x, y + y0]);
  const pieces = [];
  for (let i = 0; i < 16; i++) {
    const col = Math.floor(i / 4),
      within = 3 - (i % 4);
    const x = 8 + 18 * col - 2 * within,
      y = y0 - 4 - 24 * (15 - i);
    for (const [dx, dy] of hopper.walls) walls.push([x + dx, y + dy]);
    if (col < heights.length)
      for (const [dx, dy] of hopper.fuel) pieces.push(cellPiece(x + dx, y + dy, 'fuel'));
  }
  const cells = heights.flatMap((h, x) => Array.from({ length: h }, (_, y) => [x, y]));
  const template = poly(
    cells.map(([x, y]) => [125 + x, y0 + 29 + y]),
    'template',
  );
  const adapted = heights.length <= 2;
  if (adapted) {
    // The fixture attached to a narrow source spans the unused reader columns.
    // It has its own material; there are no fuel cells in those column hoppers.
    for (let x = heights.length; x < 4; x++)
      template.cells.push({ x: 125 + x, y: y0 + 29, type: 'adapter' });
  }
  pieces.push(template);
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) pieces.push(cellPiece(125 + x, y0 + 33 + y, 'reader'));
  return {
    ...clone(registry[1]),
    source: SOURCES.horizon,
    description: adapted
      ? 'For a one- or two-column template, a gray registration tab holds the source in the four-column reader. The idle lanes have no fuel, so every copy contains only the selected template.'
      : 'The reader measures the initial template. Physical hoppers supply the fuel for twelve copies, with one copy per clockwise rotation.',
    adapter: adapted ? 'Gray registration tab on the source only' : null,
    board: baseBoard(
      140,
      y0 + 90,
      walls,
      [
        type('fuel', 'Product fuel', '#2a947d', 'F'),
        type('reader', 'Reader', '#dea623'),
        type('template', 'Input template', '#ca4c42'),
        type('adapter', 'Registration tab', '#838c9d'),
      ],
      pieces,
      [{ side: 'W', min: y0 + 73, max: y0 + 84, name: 'Product' }],
    ),
    sequence: CYCLE.repeat(15),
    programLength: 0,
    options: { heights: [...heights] },
    target: { label: 'Heights ' + heights.join(' · '), cells },
    feed: null,
    expected: { firstTilt: 12, interval: 4, count: 12, lastTilt: 56 },
    phases: [
      phase(
        0,
        'Read the template',
        'An upward tilt presses sixteen yellow readers against the red template. The remaining reader positions encode its column heights.',
      ),
      phase(
        3,
        'Meter a fuel batch',
        'Each loaded physical hopper releases one free green singleton on the down tilt.',
      ),
      phase(
        6,
        'Select the occupied cells',
        'The reader pattern offsets excess fuel. A down tilt sends excess fuel through the waste drains.',
      ),
      phase(
        12,
        'Collect products',
        'The west port receives a new copy every full rotation until the finite fuel supply is exhausted.',
      ),
    ],
    regions: [
      region('Reading and assembly', 0, y0, 140, 90),
      region('Template reader', 104, y0 + 20, 31, 39),
      region('Selection and assembly', 44, y0 + 37, 85, 50),
      region('Physical fuel hoppers', 0, 0, 140, y0),
    ],
  };
}
export function validColumns(columns) {
  return (
    Array.isArray(columns) &&
    columns.length === 3 &&
    columns.every(
      (c) =>
        Array.isArray(c) &&
        c.length === 2 &&
        c.every((n) => Number.isInteger(n) && n >= 0 && n <= 2) &&
        c[0] <= c[1],
    ) &&
    Math.min(...columns.map(([lo]) => lo)) === 0 &&
    Math.max(...columns.map(([, hi]) => hi)) === 2 &&
    columns.slice(1).every(([lo, hi], i) => Math.max(lo, columns[i][0]) <= Math.min(hi, columns[i][1]))
  );
}
export async function makeColumnCase(columns = XMONOTONE_DEFAULT, { physicalHoppers = false } = {}) {
  if (!validColumns(columns))
    throw new Error('Use three connected column intervals spanning rows 0 to 2.');
  const walls = clone(await asset('column-walls.json')),
    pieces = [],
    cells = [],
    batch = [];
  for (let i = 0; i < 3; i++) {
    const [bottom, top] = columns[i],
      x = 35 + 2 * i;
    for (let k = 0; k < bottom; k++) pieces.push(cellPiece(x, 40 - k, 'reader'));
    const col = [];
    for (let k = bottom; k <= top; k++) {
      col.push([x, 40 - k]);
      cells.push([i, 2 - k]);
    }
    pieces.push(poly(col, 'fuel'));
    batch.push(
      poly(
        Array.from({ length: top - bottom + 1 }, (_, j) => [x, 3 + j]),
        'fuel',
      ),
    );
  }
  const result = {
    ...clone(registry[2]),
    source: SOURCES.column,
    options: { columns: clone(columns) },
    board: baseBoard(
      44,
      62,
      walls,
      [type('fuel', 'Pre-bonded column', '#2a947d', 'F'), type('reader', 'Spacer', '#dea623')],
      pieces,
      [{ side: 'W', min: 0, max: 61, name: 'Product' }],
    ),
    sequence: 'LURD'.repeat(16),
    programLength: 0,
    target: { label: 'Three-column template', cells },
    expected: { firstTilt: 9, interval: 16, count: 4, lastTilt: 57 },
    feed: { firstTilt: 16, every: 16, batches: 3, pieces: batch },
    phases: [
      phase(
        0,
        'Start with seated columns',
        'The input columns and their yellow spacers are in the positions reached after a down tilt.',
      ),
      phase(
        1,
        'Align the columns',
        'Repeated full tilts move the separate green columns into the assembly chamber and recirculate their spacers.',
      ),
      phase(9, 'Collect the assembly', 'The west boundary receives the bonded target.'),
      phase(
        16,
        'Admit the next column batch',
        'Three pre-bonded columns enter the stated upstream interface, once every four rotations.',
      ),
    ],
    regions: [
      region('Column inlet', 30, 1, 14, 43),
      region('Spacer return', 0, 40, 44, 22),
      region('Assembly chamber', 0, 6, 36, 35),
    ],
  };
  if (!physicalHoppers) return result;
  // A vertical stretch by k makes the single-tile hopper carry rigid 1-by-k
  // columns. Slots 4, 8, and 12 load one batch every fourth D with no injection.
  const hopper = await asset('inverted-hopper.json'),
    offset = 220;
  const physicalWalls = walls.map(([x, y]) => [x, y + offset]);
  const physicalPieces = pieces.map((p) => ({ cells: p.cells.map((c) => ({ ...c, y: c.y + offset })) }));
  for (let i = 0; i < 3; i++) {
    const k = columns[i][1] - columns[i][0] + 1,
      x = 35 + 2 * i,
      y = offset - 8 - 72 * (2 - i);
    for (const [dx, dy] of hopper.walls) {
      for (let r = 0; r < k; r++) physicalWalls.push([x + dx, y + dy * k + r]);
    }
    for (const [dx, dy] of [
      [7, -13],
      [15, -5],
      [20, -5],
    ]) {
      physicalPieces.push(
        poly(
          Array.from({ length: k }, (_, r) => [x + dx, y + dy * k + r]),
          'fuel',
        ),
      );
    }
  }
  return {
    ...result,
    options: { columns: clone(columns), supply: 'hoppers' },
    feed: null,
    description:
      'Three finite hoppers store ready-made green columns; tilts release one batch every four rotations. The assembly stage bonds the columns into the target.',
    source: 'Section 4 · Figure 13(c), extended with three finite pre-bonded-column hoppers',
    board: baseBoard(121, offset + 62, physicalWalls, result.board.types, physicalPieces, [
      { side: 'W', min: offset, max: offset + 61, name: 'Product' },
    ]),
    phases: result.phases.map((p) =>
      p.at !== 16
        ? p
        : phase(
            16,
            'Dispense the next column batch',
            'The stretched hoppers release their next pre-bonded columns on a down tilt.',
          ),
    ),
    regions: [
      region('Assembly stage', 0, offset, 44, 62),
      region('Finite column hoppers', 30, 0, 90, offset),
      ...result.regions.map((r) => ({ ...r, y: r.y + offset })),
    ],
  };
}
export function loadFactory(id, options = {}) {
  if (id === 'drop-2x2') return makeUrfCase(options.word);
  if (id === 'horizon-4x4') return makeHorizonCase(options.heights);
  if (id === 'column-3x3')
    return makeColumnCase(options.columns, { physicalHoppers: options.supply === 'hoppers' });
  return Promise.reject(new Error('Unknown factory: ' + id));
}
