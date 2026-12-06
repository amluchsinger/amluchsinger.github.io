// Geometry transcribed from the vector lattice in Avila-Jimenez et al.,
// ITCS 2026, Figure 23(a–c), printed page 14:22, CC BY 4.0.
// x=0 is the leftmost concrete column, y=0 is the topmost concrete row.
// Only the five bottom-row inputs are initially occupied. The colored tiles
// farther along the arrows in the published diagram depict later positions.
const DOI = 'https://doi.org/10.4230/LIPIcs.ITCS.2026.14';
const decode = (s) =>
  s
    .trim()
    .split(/\s+/)
    .map((p) => p.split(',').map(Number));
const COMMON = decode(
  '0,0 2,0 4,0 20,0 21,0 22,0 23,0 24,0 25,0 26,0 27,0 28,0 29,0 30,0 31,0 32,0 33,0 34,0 35,0 36,0 37,0 38,0 39,0 40,0 41,0 0,1 2,1 4,1 5,1 6,1 7,1 8,1 9,1 10,1 11,1 12,1 13,1 14,1 15,1 16,1 17,1 18,1 19,1 20,1 41,1 0,2 2,2 4,2 20,2 21,2 22,2 23,2 24,2 37,2 38,2 39,2 40,2 41,2 0,3 2,3 4,3 40,3 0,4 2,4 4,4 7,4 11,4 15,4 19,4 23,4 40,4 0,5 2,5 4,5 37,5 40,5 0,6 2,6 4,6 5,6 9,6 13,6 17,6 21,6 31,6 37,6 40,6 0,7 2,7 4,7 30,7 33,7 35,7 40,7 0,8 2,8 4,8 24,8 30,8 40,8 0,9 2,9 4,9 26,9 28,9 40,9 0,10 2,10 40,10 0,11 40,11 0,12 1,12 2,12 3,12 4,12 24,12 25,12 26,12 27,12 28,12 29,12 30,12 31,12 32,12 33,12 34,12 35,12 36,12 37,12 38,12 39,12 40,12 4,13 6,13 8,13 10,13 12,13 14,13 16,13 18,13 20,13 22,13 24,13',
);
const DETAILS = {
  and: decode('32,7 34,7 27,9 29,9 37,10 30,11 36,11'),
  or: decode('34,7 36,7 25,9 27,9 33,10 30,11 32,11'),
  majority: decode('32,7 36,7 25,9 29,9 35,10 28,11 34,11'),
};
const names = { and: 'AND', or: 'OR', majority: 'majority' };
export const GATE_SEQUENCE = 'URDLU';
/** A fresh editable Figure 23 board for five input bits ordered left to right. */
export function makeGate(kind, bits = [1, 0, 1, 1, 0]) {
  if (!Object.hasOwn(names, kind)) throw new Error('Unknown logic gate.');
  if (typeof bits === 'string') bits = Array.from(bits);
  if (
    !Array.isArray(bits) ||
    bits.length !== 5 ||
    !bits.every((v) => [0, 1, '0', '1', false, true].includes(v))
  )
    throw new Error('A logic gate requires five binary inputs.');
  const values = bits.map(Number);
  return {
    name: 'Five-input ' + names[kind] + ' gate',
    width: 42,
    height: 15,
    boundary: 'open',
    bondMode: 'step',
    nativeBorderDrain: false,
    temperature: 1,
    source: DOI,
    figure: '23' + { and: 'a', or: 'b', majority: 'c' }[kind],
    attribution:
      'Alberto Avila-Jimenez, David Barreda, Sarah-Laurie Evans, Austin Luchsinger, Aiden Massie, Robert Schweller, Evan Tomai, and Tim Wylie. General Computation Using Slidable Tiles with Deterministic Global Forces, ITCS 2026, Figure 23. Grid transcribed into native tiles; colors adapted. CC BY 4.0, https://creativecommons.org/licenses/by/4.0/',
    walls: [...COMMON, ...DETAILS[kind]].map((p) => p.slice()),
    types: [
      { id: 'true', name: 'True input', color: '#f48a22', glues: ['', '', '', ''] },
      { id: 'false', name: 'False input', color: '#08aeb3', glues: ['', '', '', ''] },
    ],
    pieces: values.map((bit, i) => ({
      cells: [{ x: 5 + 4 * i + (bit ? 0 : 2), y: 13, type: bit ? 'true' : 'false' }],
    })),
    glueStrengths: {},
    outputs: [
      { name: 'True', side: 'N', min: 1, max: 1 },
      { name: 'False', side: 'N', min: 3, max: 3 },
    ],
  };
}
export const RELATED_EXAMPLES = Object.keys(names).map((kind) => ({
  id: 'itcs-' + kind,
  title: 'Five-input ' + names[kind] + ' gate',
  description:
    'ITCS 2026, Figure 23. The fifth tilt sends one tile through the true or false rail for inputs 1,0,1,1,0.',
  xml: '../boards/related/itcs-' + kind + '.xml',
  sequence: GATE_SEQUENCE,
  source: DOI,
}));

// SODA 2020 Figure 8: the unit-square perimeter of each shaded concrete
// block is sufficient; the interior is unreachable from the drawing's seat.
const TUNNEL_COMMON = decode(
  '0,0 1,0 2,0 3,0 4,0 5,0 6,0 7,0 8,0 9,0 10,0 11,0 12,0 13,0 14,0 15,0 16,0 17,0 18,0 19,0 20,0 21,0 22,0 23,0 24,0 25,0 26,0 27,0 28,0 29,0 30,0 31,0 32,0 33,0 34,0 35,0 36,0 37,0 38,0 39,0 40,0 41,0 42,0 43,0 44,0 45,0 46,0 47,0 48,0 49,0 50,0 51,0 52,0 53,0 54,0 77,0 78,0 79,0 80,0 81,0 82,0 83,0 84,0 85,0 86,0 0,1 86,1 0,2 86,2 0,3 86,3 0,4 86,4 0,5 86,5 0,6 1,6 2,6 3,6 4,6 5,6 6,6 7,6 8,6 9,6 10,6 11,6 12,6 13,6 14,6 15,6 21,6 22,6 23,6 24,6 25,6 26,6 27,6 28,6 29,6 30,6 31,6 32,6 33,6 34,6 35,6 36,6 37,6 43,6 44,6 45,6 46,6 47,6 48,6 49,6 50,6 51,6 52,6 53,6 54,6 60,6 61,6 62,6 63,6 64,6 65,6 66,6 67,6 68,6 69,6 70,6 71,6 86,6 0,7 21,7 43,7 54,7 60,7 71,7 86,7 0,8 21,8 43,8 54,8 60,8 71,8 86,8 0,9 21,9 43,9 54,9 60,9 71,9 86,9 0,10 21,10 43,10 54,10 60,10 71,10 86,10 0,11 1,11 2,11 3,11 4,11 5,11 21,11 22,11 23,11 24,11 25,11 26,11 27,11 43,11 44,11 45,11 46,11 47,11 48,11 49,11 50,11 51,11 52,11 53,11 54,11 60,11 71,11 86,11 11,12 15,12 33,12 37,12 60,12 71,12 86,12 11,13 15,13 33,13 37,13 60,13 71,13 86,13 11,14 15,14 33,14 37,14 60,14 71,14 86,14 11,15 15,15 33,15 37,15 60,15 71,15 86,15 11,16 15,16 33,16 37,16 60,16 71,16 86,16 0,17 1,17 2,17 3,17 4,17 5,17 21,17 22,17 23,17 24,17 25,17 26,17 27,17 43,17 44,17 45,17 46,17 47,17 48,17 49,17 50,17 51,17 52,17 53,17 54,17 55,17 56,17 57,17 58,17 59,17 60,17 71,17 86,17 0,18 21,18 43,18 71,18 86,18 0,19 21,19 43,19 71,19 86,19 0,20 21,20 43,20 71,20 86,20 0,21 21,21 43,21 71,21 86,21 0,22 1,22 2,22 3,22 4,22 5,22 6,22 7,22 8,22 9,22 10,22 11,22 12,22 13,22 14,22 15,22 21,22 22,22 23,22 24,22 25,22 26,22 27,22 28,22 29,22 30,22 31,22 32,22 33,22 34,22 35,22 36,22 37,22 43,22 44,22 45,22 46,22 47,22 48,22 49,22 50,22 51,22 52,22 53,22 54,22 55,22 56,22 57,22 58,22 59,22 60,22 61,22 62,22 63,22 64,22 65,22 66,22 67,22 68,22 69,22 70,22 71,22 86,22 0,23 86,23 0,24 86,24 0,25 86,25 0,26 86,26 0,27 86,27 0,28 1,28 2,28 3,28 4,28 5,28 6,28 7,28 8,28 9,28 10,28 11,28 12,28 13,28 14,28 15,28 16,28 17,28 18,28 19,28 20,28 21,28 22,28 23,28 24,28 25,28 26,28 27,28 28,28 29,28 30,28 31,28 32,28 33,28 34,28 35,28 36,28 37,28 38,28 39,28 40,28 41,28 42,28 43,28 44,28 45,28 46,28 47,28 48,28 49,28 50,28 51,28 52,28 53,28 54,28 55,28 56,28 57,28 58,28 59,28 60,28 61,28 62,28 63,28 64,28 65,28 66,28 67,28 68,28 69,28 70,28 71,28 86,28 0,29 71,29 86,29 0,30 71,30 86,30 0,31 71,31 86,31 0,32 71,32 86,32 0,33 1,33 2,33 3,33 4,33 5,33 6,33 7,33 8,33 9,33 10,33 11,33 12,33 13,33 14,33 15,33 16,33 17,33 18,33 19,33 20,33 21,33 22,33 23,33 24,33 25,33 26,33 27,33 28,33 29,33 30,33 31,33 32,33 33,33 34,33 35,33 36,33 37,33 38,33 39,33 40,33 41,33 42,33 43,33 44,33 45,33 46,33 47,33 48,33 49,33 50,33 51,33 52,33 53,33 54,33 55,33 56,33 57,33 58,33 59,33 60,33 61,33 62,33 63,33 64,33 65,33 66,33 67,33 68,33 69,33 70,33 71,33 72,33 73,33 74,33 75,33 76,33 77,33 78,33 79,33 80,33 81,33 82,33 83,33 84,33 85,33 86,33',
);
const TUNNEL_DIFFERENCES = [
  decode(
    '15,7 37,7 15,8 37,8 15,9 37,9 15,10 37,10 6,11 7,11 8,11 9,11 10,11 11,11 15,11 28,11 29,11 30,11 31,11 32,11 33,11 37,11 12,16 13,16 14,16 34,16 35,16 36,16 5,18 27,18 5,19 27,19 5,20 27,20 5,21 27,21 16,22 17,22 18,22 19,22 20,22 38,22 39,22 40,22 41,22 42,22',
  ),
  decode(
    '38,6 39,6 40,6 41,6 42,6 15,7 27,7 15,8 27,8 15,9 27,9 15,10 27,10 6,11 7,11 8,11 9,11 10,11 11,11 15,11 34,12 35,12 36,12 12,16 13,16 14,16 28,17 29,17 30,17 31,17 32,17 33,17 37,17 5,18 37,18 5,19 37,19 5,20 37,20 5,21 37,21 16,22 17,22 18,22 19,22 20,22',
  ),
  decode(
    '16,6 17,6 18,6 19,6 20,6 5,7 37,7 5,8 37,8 5,9 37,9 5,10 37,10 28,11 29,11 30,11 31,11 32,11 33,11 37,11 12,12 13,12 14,12 34,16 35,16 36,16 6,17 7,17 8,17 9,17 10,17 11,17 15,17 15,18 27,18 15,19 27,19 15,20 27,20 15,21 27,21 38,22 39,22 40,22 41,22 42,22',
  ),
  decode(
    '16,6 17,6 18,6 19,6 20,6 38,6 39,6 40,6 41,6 42,6 5,7 27,7 5,8 27,8 5,9 27,9 5,10 27,10 12,12 13,12 14,12 34,12 35,12 36,12 6,17 7,17 8,17 9,17 10,17 11,17 15,17 28,17 29,17 30,17 31,17 32,17 33,17 37,17 15,18 37,18 15,19 37,19 15,20 37,20 15,21 37,21',
  ),
];
const TUNNEL_NAMES = ['00', '01', '10', '11'];
const TUNNEL_PAPER = 'https://doi.org/10.1137/1.9781611975994.160';
/** The address is written as in Fig. 8. The payload reads the right bit first. */
export function tunnelSequence(address = '01') {
  if (!TUNNEL_NAMES.includes(address)) throw new Error('Select a two-bit tunnel address.');
  return Array.from(address)
    .reverse()
    .map((bit) => (bit === '1' ? 'LULDL' : 'LDLUL'))
    .join('')
    .replaceAll('LL', 'L');
}
/** Four separate tracks from panels a–d stacked vertically for comparison.
 * Top to bottom: 00, 01, 10, 11. Each carries one rigid 4 by 4 payload.
 * Each address's nine tilts produce one west exit, output equal to the address.
 */
export function makeBitTunnels() {
  const colors = ['#a65d4a', '#18549d', '#9165ac', '#368780'];
  const board = {
    name: 'Two-bit address tunnels',
    width: 87,
    height: 142,
    boundary: 'open',
    bondMode: 'step',
    nativeBorderDrain: false,
    temperature: 1,
    glueStrengths: {},
    walls: [],
    pieces: [],
    outputs: [],
    types: [],
    source: TUNNEL_PAPER,
    figure: '8(a–d)',
    attribution:
      'Adapted from José Balanza-Martinez et al., Hierarchical Shape Construction and Complexity for Slidable Polyominoes under Uniform External Forces, SODA 2020, Figure 8 and Table 4. The four independent tunnel panels are stacked vertically, with a four-by-four payload at each illustrated loading seat.',
  };
  for (let i = 0; i < 4; i++) {
    const name = TUNNEL_NAMES[i],
      offset = i * 36;
    for (const [x, y] of [...TUNNEL_COMMON, ...TUNNEL_DIFFERENCES[i]]) board.walls.push([x, y + offset]);
    board.types.push({
      id: 'payload-' + name,
      name: 'Payload ' + name,
      color: colors[i],
      glues: ['', '', '', ''],
    });
    const cells = Array.from({ length: 16 }, (_, j) => ({
      x: 56 + (j % 4),
      y: 13 + Math.floor(j / 4) + offset,
      type: 'payload-' + name,
    }));
    board.pieces.push({ id: 'piece-' + name, cells });
    board.outputs.push({ side: 'W', min: offset, max: offset + 33, name });
  }
  return board;
}
RELATED_EXAMPLES.push({
  id: 'soda-bit-tunnels',
  title: 'Two-bit address tunnels',
  description:
    'SODA 2020, Figure 8. The published nine tilts send the second of four payloads through its west exit.',
  xml: '../boards/related/soda-bit-tunnels.xml',
  sequence: tunnelSequence('01'),
  source: TUNNEL_PAPER,
});
