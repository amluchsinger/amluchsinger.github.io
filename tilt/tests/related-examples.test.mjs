import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Simulator } from '../js/engine.js';
import { parseXML } from '../js/io.js';
import {
  makeGate,
  GATE_SEQUENCE,
  makeBitTunnels,
  tunnelSequence,
  RELATED_EXAMPLES,
} from '../js/related-examples.js';

test('ITCS 2026 Figure 23 truth tables on the physical lattice, all 96 cases', () => {
  for (const gate of ['and', 'or', 'majority'])
    for (let mask = 0; mask < 32; mask++) {
      const bits = mask.toString(2).padStart(5, '0');
      const ones = [...bits].filter((b) => b === '1').length;
      const expected = gate === 'and' ? ones === 5 : gate === 'or' ? ones > 0 : ones >= 3;
      const sim = new Simulator(makeGate(gate, bits));
      for (const d of GATE_SEQUENCE.slice(0, -1)) sim.tilt(d);
      assert.equal(sim.exits.length, 0);
      sim.tilt('U');
      assert.deepEqual(
        sim.exits.map((e) => [e.side, e.output, e.cells.length]),
        [['N', expected ? 'True' : 'False', 1]],
        gate + ' ' + bits,
      );
      assert.equal(sim.pieces.length, 4);
    }
});

test('SODA 2020 Figure 8 routes only the addressed payload through its west port', () => {
  for (const address of ['00', '01', '10', '11'])
    for (let side = 1; side <= 5; side++) {
      const b = makeBitTunnels();
      // The exported demonstration uses side=4. Try every smaller size and
      // the largest square clearing the five-cell opening at the same seat.
      for (let lane = 0; lane < 4; lane++) {
        const type = b.pieces[lane].cells[0].type;
        b.pieces[lane].cells = Array.from({ length: side * side }, (_, j) => ({
          x: 60 - side + (j % side),
          y: 17 - side + Math.floor(j / side) + 36 * lane,
          type,
        }));
      }
      const sim = new Simulator(b),
        sequence = tunnelSequence(address);
      assert.equal(sequence.length, 9);
      for (const d of sequence) sim.tilt(d);
      assert.deepEqual(
        sim.exits.map((e) => [e.side, e.output, e.cells.length]),
        [['W', address, side * side]],
        address + ' ' + side,
      );
      assert.equal(sim.pieces.length, 3);
    }
  assert.equal(tunnelSequence('01'), 'LULDLDLUL');
});

test('the downloadable XMLs replay the same default cases as the generators', () => {
  const expected = {
    'itcs-and': 'False',
    'itcs-or': 'True',
    'itcs-majority': 'True',
    'soda-bit-tunnels': '01',
  };
  for (const example of RELATED_EXAMPLES) {
    const path = new URL(example.xml.replace('../boards/', '../boards/'), import.meta.url);
    const sim = new Simulator(parseXML(readFileSync(path, 'utf8')));
    for (const d of example.sequence) sim.tilt(d);
    assert.deepEqual(
      sim.exits.map((e) => e.output),
      [expected[example.id]],
    );
  }
});

test('SODA 2019 original reconfiguration gadget carries the square from north to south', () => {
  const path = new URL('../boards/Reconfiguration.xml', import.meta.url);
  const sim = new Simulator(parseXML(readFileSync(path, 'utf8')));
  const anchors = () =>
    sim.pieces
      .slice()
      .sort((a, b) => b.cells.length - a.cells.length)
      .map((p) => [
        p.cells.length,
        Math.min(...p.cells.map((c) => c.x)),
        Math.min(...p.cells.map((c) => c.y)),
      ]);
  assert.deepEqual(anchors(), [
    [4, 29, 3],
    [1, 44, 11],
  ]);
  for (const d of 'DRDLDRDLDRDLDLDRD') sim.tilt(d);
  assert.deepEqual(anchors(), [
    [4, 26, 50],
    [1, 30, 43],
  ]);
});
