// Prepared witnesses for the redrawings in library.js. Each entry is one direct
// topological step, including the intermediate overlap for every displacement.
import { constructions } from './library.js';

const meet = (a, b, label) => ({a, b, label});
const release = (a, label) => ({a, label});

function catalystTour(count) {
  const steps = [];
  for (let i = 1; i <= count; i++) {
    steps.push(meet('cat' + i, 'socket' + i, 'Bring catalyst ' + i + ' to its latch.'),
      release('plug' + i, 'Release the displaced arm of latch ' + i + '.'));
  }
  steps.push(meet('flag', 'right', 'Bring the flag and both side sockets together.'),
    release('left', 'Leave the flag at the right socket.'));
  for (let i = 1; i <= count; i++) {
    steps.push(meet('plug' + i, 'socket' + i, 'Return the original arm to latch ' + i + '.'),
      release('cat' + i, 'Recover catalyst ' + i + '.'));
  }
  return steps;
}

function branchTour(tag) {
  return [
    meet(tag + '-flag', tag + '-input', 'Bind the input flag at the first socket.'),
    release(tag + '-1-tip', 'Release the tip of the first arm.'),
    meet(tag + '-1-middle', tag + '-relay', 'Bring the relay site to the middle socket.'),
    release(tag + '-2-tip', 'Release the tip of the second arm.'),
    meet(tag + '-2-middle', 'output', 'Bring the second arm to the output socket.'),
    release('out-flag', 'Release the output flag.'),
  ];
}

const actions = {
  allostery: [meet('A', 'A1', 'Form the a brace. The b brace is now blocked.')],
  'binding-sites': [
    meet('A1', 'A2', 'Bind the left a site to a*.'),
    meet('A2', 'A3', 'Form the three-way overlap. Either a can hold a*.'),
    release('A1', 'Separate the left a site to complete displacement.'),
  ],
  catalysis: catalystTour(1),
  'compound-catalysis': catalystTour(3),
  'multiple-sites': [
    meet('v1', 'v7', 'Bind the left a* site to the central a site.'),
    meet('v5', 'v6', 'Bind the right b site to b*. Both bonds share a location.'),
  ],
  cascade: branchTour('relay'),
  'or-gate': branchTour('top'),
  'and-gate': [
    meet('top-flag', 'top-A', 'Bind the upper input flag.'),
    release('top-a', 'Release the upper input arm.'),
    meet('top-b', 'top-B', 'Advance the upper relay.'),
    release('top-b2', 'Separate its displaced partner.'),
    meet('top-c', 'top-C', 'The upper branch reaches the output arm. The lower branch still holds it.'),
    meet('bottom-flag', 'bottom-A', 'Bind the lower input flag.'),
    release('bottom-a', 'Release the lower input arm.'),
    meet('bottom-b', 'bottom-B', 'Advance the lower relay.'),
    release('bottom-b2', 'Separate its displaced partner.'),
    meet('bottom-c', 'bottom-C', 'Both branches have reached the output arm.'),
    release('hand-c', 'Free both permanently linked sites of the output arm.'),
    meet('hand-d', 'D', 'Bring the free arm to the d socket.'),
    release('out', 'Release the d output flag.'),
  ],
  'motor-intact': [
    meet('fuel-x', 'X', 'Start in A. Dock the x end of intact fuel.'),
    release('arm-x', 'Release the motor’s x arm to reach B.'),
    meet('fuel-z', 'Z', 'Dock the z end of the same fuel bar.'),
    release('arm-z', 'Release the z arm to reach D. Open “Motor after fuel splitting” to continue from E.'),
  ],
  'motor-split': [
    meet('arm-x', 'X', 'Start in E. Return the motor’s x arm to its socket.'),
    release('fuel-x', 'Release the x fragment first to reach G.'),
    meet('arm-z', 'Z', 'Return the motor’s z arm to its socket.'),
    release('fuel-z', 'Release the z fragment. The motor has returned to A.'),
  ],
  'active-docking': [
    meet('a', 'ar', 'Dock the first pair, a and a*.'),
    meet('b', 'br', 'Dock the second pair, b and b*.'),
    meet('c', 'cr', 'Dock the third pair, c and c*.'),
  ],
  'inactive-docking': [
    meet('a', 'ar', 'Dock the a pair with the signal brace engaged.'),
    meet('c', 'cr', 'Dock the c pair. The remaining b contact would overbrace the complex.'),
  ],
};

function makeTour(model, actions) {
  // Start from the given partition, completing implicit singleton blocks.
  let groups = model.overlaps.map(group => [...group]);
  const assigned = new Set(groups.flat());
  for (const n of model.nodes) if (!assigned.has(n.id)) groups.push([n.id]);
  const zero = model.edges.filter(edge => edge.length === 0);
  return actions.map(({a, b, label}) => {
    const first = groups.find(group => group.includes(a));
    if (b !== undefined) {
      const second = groups.find(group => group.includes(b));
      if (first === second) throw new Error('Tour merge is already present at ' + label);
      groups = groups.filter(group => group !== first && group !== second).concat([[...first, ...second]]);
    } else {
      const bundle = new Set([a]);
      for (const id of bundle) {
        for (const link of zero) {
          if (link.a === id) bundle.add(link.b);
          if (link.b === id) bundle.add(link.a);
        }
      }
      const rest = first.filter(id => !bundle.has(id));
      if (!rest.length) throw new Error('Tour separation has no partner at ' + label);
      groups = groups.filter(group => group !== first).concat([[...bundle], rest]);
    }
    return {label, groups: groups.filter(group => group.length > 1).map(group => [...group])};
  });
}

export const tours = Object.fromEntries(constructions.map(({id, model}) => [id, makeTour(model, actions[id])]));
