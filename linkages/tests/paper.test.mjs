import test from 'node:test';
import assert from 'node:assert/strict';
import { constructions } from '../library.js';
import { tours } from '../tours.js';
import { applyMove, directlyReachable, getMoves, topology } from '../engine.js';

const preset = id => structuredClone(constructions.find(item => item.id === id).model);
const together = (groups, a, b) => groups.some(group => group.includes(a) && group.includes(b));

function localStates(model) {
  const initial = topology(model);
  const states = [initial.groups];
  const seen = new Set([JSON.stringify(initial.groups)]);
  for (let i = 0; i < states.length; i++) {
    for (const move of getMoves({...model, overlaps: states[i]})) {
      const key = JSON.stringify(move.groups);
      if (move.allowed && !seen.has(key)) {
        seen.add(key);
        states.push(move.groups);
      }
    }
  }
  return states;
}

for (const {id, model} of constructions) {
  test(id + ' replays its paper witness one offered step at a time', () => {
    let state = model;
    assert.equal(topology(state).valid, true);
    for (const step of tours[id]) {
      assert.equal(directlyReachable(state, state.overlaps, step.groups), true, step.label);
      const target = JSON.stringify(topology(state, step.groups).groups);
      const move = getMoves(state).find(m => m.allowed && JSON.stringify(m.groups) === target);
      assert.ok(move, 'A visitor can take the step in the move list: ' + step.label);
      state = applyMove(state, move);
    }
  });
}

test('the allosteric frame accepts exactly one competing diagonal', () => {
  const m = preset('allostery');
  assert.equal(localStates(m).length, 3);
  assert.equal(topology(m, [['A', 'A1'], ['B', 'B1']]).valid, false);
});

test('the two a sites of the binding example exchange only through a three-way displacement', () => {
  const m = preset('binding-sites');
  const steps = tours['binding-sites'];
  assert.equal(localStates(m).length, 4);
  assert.equal(directlyReachable(m, steps[0].groups, steps[2].groups), false);
  assert.ok(steps[1].groups.some(g => g.length === 3));
});

test('catalysts gate the flag transfer, and all three are required in compound catalysis', () => {
  for (const [id, catalysts] of [['catalysis', ['cat1']], ['compound-catalysis', ['cat1', 'cat2', 'cat3']]]) {
    for (const cat of catalysts) {
      const m = preset(id);
      m.nodes = m.nodes.filter(n => n.id !== cat);
      assert.ok(localStates(m).every(g => !together(g, 'right', 'flag')));
    }
    const m = preset(id);
    assert.ok(localStates(m).some(g => together(g, 'right', 'flag')));
  }
});

test('the cascade always holds at least one of its two external flags', () => {
  assert.ok(localStates(preset('cascade')).every(g =>
    together(g, 'relay-flag', 'relay-input') || together(g, 'out-flag', 'output')));
});

test('either OR input can release the output, and neither input alone can release the AND output', () => {
  const combinations = new Set();
  for (const g of localStates(preset('or-gate'))) {
    if (together(g, 'out-flag', 'output')) continue;
    combinations.add(Number(together(g, 'top-flag', 'top-input')) * 2 +
      Number(together(g, 'bottom-flag', 'bottom-input')));
  }
  assert.deepEqual([...combinations].sort(), [1, 2, 3]);
  const out = localStates(preset('and-gate')).filter(g => !together(g, 'out', 'D'));
  assert.ok(out.length > 0);
  assert.ok(out.every(g => together(g, 'top-flag', 'top-A') && together(g, 'bottom-flag', 'bottom-A')));
});

test('the brace blocks complete docking while active docking can complete', () => {
  const docked = g => ['a', 'b', 'c'].every(a => together(g, a, a + 'r'));
  assert.ok(localStates(preset('active-docking')).some(docked));
  assert.ok(localStates(preset('inactive-docking')).every(g => !docked(g)));
});

test('right-first intact docking is blocked and split products admit both release orders', () => {
  const m = preset('motor-intact');
  const C = [['X', 'arm-x'], ['Z', 'fuel-z']];
  const D = [['X', 'fuel-x'], ['Z', 'fuel-z']];
  const attemptedLeftDisplacement = [['X', 'arm-x', 'fuel-x'], ['Z', 'fuel-z']];
  assert.ok(localStates(m).some(g => together(g, 'X', 'arm-x') && together(g, 'Z', 'fuel-z')));
  assert.equal(topology(m, C).valid, true);
  assert.equal(topology(m, D).valid, true);
  assert.equal(topology(m, attemptedLeftDisplacement).valid, false);
  assert.equal(directlyReachable(m, C, D), false);

  const split = preset('motor-split');
  assert.deepEqual(m.edges.slice(0, -1), split.edges, 'Both phases use the same motor and metric lengths');
  const dockedX = split.nodes.find(n => n.id === 'fuel-x'), dockedZ = split.nodes.find(n => n.id === 'fuel-z');
  assert.ok(Math.abs(Math.hypot(dockedX.x - dockedZ.x, dockedX.y - dockedZ.y) - m.edges.at(-1).length) < 1e-5);
  assert.ok(topology(split, attemptedLeftDisplacement).valid);
  assert.ok(directlyReachable(split, D, attemptedLeftDisplacement));
  const rightFirst = [['X', 'fuel-x'], ['Z', 'arm-z', 'fuel-z']];
  const F = [['X', 'fuel-x'], ['Z', 'arm-z']];
  assert.ok(directlyReachable(split, D, rightFirst));
  assert.ok(directlyReachable(split, rightFirst, F));
});
