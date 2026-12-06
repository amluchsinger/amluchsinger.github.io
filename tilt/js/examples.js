const type = (id, name, color, glue = '') => ({ id, name, color, glues: Array(4).fill(glue) });
const base = {
  width: 15,
  height: 10,
  boundary: 'closed',
  bondMode: 'step',
  temperature: 1,
  glueStrengths: { A: 1 },
  outputs: [],
  types: [
    type('teal', 'Assembly tile', '#078b7c', 'A'),
    type('gold', 'Gold robot', '#eeb247'),
    type('red', 'Coral robot', '#d96950'),
  ],
};
const piece = (type, points) => ({ cells: points.map(([x, y]) => ({ x, y, type })) });
export function exampleBoard() {
  return {
    ...structuredClone(base),
    walls: [
      [2, 1],
      [2, 2],
      [2, 3],
      [3, 3],
      [4, 3],
      [8, 1],
      [9, 1],
      [10, 1],
      [10, 2],
      [12, 5],
      [12, 6],
      [12, 7],
      [11, 7],
      [7, 6],
      [7, 7],
      [7, 8],
      [4, 8],
      [3, 8],
      [2, 8],
    ],
    pieces: [
      piece('teal', [
        [5, 2],
        [6, 2],
        [5, 1],
      ]),
      piece('teal', [[9, 4]]),
      piece('red', [
        [3, 5],
        [4, 5],
      ]),
      piece('gold', [
        [10, 6],
        [10, 7],
        [9, 7],
      ]),
      piece('teal', [[5, 7]]),
    ],
  };
}
const asarg =
  'https://github.com/asarg/TumbleTiles/tree/6f452efa3924713d79dc6453a571ea567a24c795/Verification';
const paper =
  'https://github.com/AvilaBeto50/TumbleTiles-web/tree/7f6a8d6c4aa5e64878b9c3e7e7cec1b3c7dc9568/Verification';
export const EXAMPLES = [
  {
    id: 'assembly',
    title: 'First tilt board',
    description: 'Explore rigid motion and matching glues on a small board.',
    board: exampleBoard(),
    sequence: 'URDLURDL',
  },
  ...[
    ['cat', 'Cat', 'Cat.xml'],
    ['shuriken', 'Shuriken', 'Shuriken.xml'],
    ['relocation', 'Relocation gadget', 'Relocation.xml'],
    ['reconfiguration', 'Reconfiguration gadget', 'Reconfiguration.xml'],
    ['reset', 'Reset gadget E-2A', 'E-2A.xml'],
  ].map(([id, title, file]) => ({
    id,
    title,
    description: 'Original TumbleTiles verification board.',
    xml: '../boards/' + file,
    source: asarg,
    ...(id === 'reconfiguration'
      ? {
          sequence: 'DRDLDRDLDRDLDLDRD',
          description:
            'The locally verified 17-tilt route carries the blue square to the south port of the archived board.',
        }
      : {}),
    ...(id === 'reset'
      ? {
          sequence: 'ESENESENESENENESNWNESWNESWNESESWSWSWSWNESNWNE'.replace(
            /[NESW]/g,
            (c) => ({ N: 'U', E: 'R', S: 'D', W: 'L' })[c],
          ),
        }
      : {}),
  })),
  ...[
    ['original-domino', 'Original domino factory', 'domino-factory'],
    ['original-singleton', 'Original singleton factory', 'singleton-factory'],
    ['original-x', 'Original x-monotone replicator', 'x-monotone-replicator'],
  ].map(([id, title, file]) => ({
    id,
    title,
    description: 'Original companion XML, as distributed by the authors.',
    xml: '../boards/' + file + '.xml',
    source: paper,
  })),
];
