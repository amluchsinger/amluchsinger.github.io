// Interactive redrawings of Breik, Luchsinger & Soloveichik, DNA 27 (2021),
// doi:10.4230/LIPIcs.DNA.27.7, CC BY 4.0. Coordinates are illustrative.
// Unlabeled hinges stand for inert joints. Every listed bar is permanent.
function construction(id, title, category, figure, description, data) {
  const nodes = data.nodes.map(([id, x, y, domain]) => ({ id, x, y, ...(domain ? { domain } : {}) }));
  const byId = new Map(nodes.map(node => [node.id, node]));
  const edges = data.edges.map(([a, b, length]) => {
    const p = byId.get(a);
    const q = byId.get(b);
    return { a, b, length: length ?? Math.hypot(p.x - q.x, p.y - q.y) };
  });
  return { id, title, category, figure, description, model: { name: title, nodes, edges, overlaps: data.overlaps || [] } };
}

const allostery = construction(
  'allostery', 'Allosteric switch', 'Allostery', 'Example 2',
  'The four-bar frame can accept either diagonal brace. Form the a or b bond, then check whether the other can still form.',
  {
    nodes: [['A', -125, -79, 'a'], ['B', -162, 82, 'b'], ['U', 59, -96], ['V', 27, 83],
      ['A1', -37, -15, 'a*'], ['B1', 153, 1, 'b*']],
    edges: [['A', 'U'], ['U', 'V'], ['V', 'B'], ['B', 'A'], ['V', 'A1'], ['U', 'B1']],
  }
);

const binding = construction(
  'binding-sites', 'Binding and displacement', 'Binding', 'Example 1',
  'Two a sites compete for one a* partner. After binding, bring in the other a site, then release the original partner from the three-way overlap.',
  {
    nodes: [['L', -150, -42], ['M', 0, -75], ['R', 154, -55],
      ['A1', -149, 79, 'a'], ['A2', 24, 68, 'a*'], ['A3', 161, 93, 'a']],
    edges: [['L', 'M'], ['M', 'R'], ['L', 'A1'], ['M', 'A2'], ['R', 'A3']],
  }
);

function catalyst(count) {
  const nodes = [
    ['left', -154, 0, 'a*'], ['right', 156, 2, 'a*'], ['baseL', -124, 154], ['baseR', 119, 163],
    ['flag', -154, 0, 'a'],
  ];
  const edges = [['left', 'baseL'], ['baseL', 'baseR'], ['baseR', 'right']];
  const overlaps = [['left', 'flag']];
  for (let index = 0; index < count; index++) {
    const key = String(index + 1);
    const symbol = count === 1 ? 'c' : 'c' + key;
    const cx = [-17, 12, -2][index];
    const cy = count === 1 ? -33 : (index - 1) * 83 - 19;
    const ext = [-34, 30, -13][index];
    nodes.push(['socket' + key, cx, cy, symbol], ['plug' + key, cx, cy, symbol + '*'],
      ['cat' + key, cx + ext, count === 1 ? -152 : cy - 46, symbol + '*']);
    if (count > 1) nodes[nodes.length - 1][1] = 270 + ext;
    edges.push(['left', 'socket' + key], ['right', 'plug' + key]);
    overlaps.push(['socket' + key, 'plug' + key]);
  }
  return { nodes, edges, overlaps };
}

const catalysis = construction(
  'catalysis', 'Simple catalysis', 'Catalysis', 'Example 3',
  'A free catalyst displaces the center latch. Transfer the a flag to the opposite socket and close the latch to recover the catalyst.',
  catalyst(1)
);

const compound = construction(
  'compound-catalysis', 'Compound catalysis', 'Catalysis', 'Example 4',
  'Three independent latches hold the two sockets apart. All three catalysts must displace their latches before the a flag can switch sides.',
  catalyst(3)
);

const multiple = construction(
  'multiple-sites', 'Multiple binding sites', 'Binding', 'Example 5 · Figure 6',
  'The middle arm carries two sites joined by a zero-length link. Bring both outer sites to the middle to realize the four-joint overlap in Figure 6.',
  {
    nodes: [['v1', -145, 74, 'a*'], ['v2', -145, -61], ['v3', 0, -75], ['v4', 152, -66],
      ['v5', 156, 91, 'b'], ['v6', 4, 83, 'b*'], ['v7', 4, 83, 'a']],
    edges: [['v1', 'v2'], ['v2', 'v3'], ['v3', 'v4'], ['v4', 'v5'], ['v3', 'v6'], ['v6', 'v7', 0]],
    overlaps: [['v6', 'v7']],
  }
);

// Each three-bar arm is anchored at its input socket. Its tip occupies that
// socket initially. After displacement the middle site can reach the next socket.
function cascadeArm(prefix, source, site, nextSite, x, y, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const point = (id, dx, dy, domain) => [id, x + dx * c - dy * s, y + dx * s + dy * c, domain];
  const tip = prefix + '-tip', middle = prefix + '-middle', pivot = prefix + '-hinge';
  return {
    nodes: [point(pivot, -23, 90), point(middle, 72, 31, nextSite), point(tip, 0, 0, site)],
    edges: [[source, pivot], [pivot, middle], [middle, tip]],
    overlaps: [[source, tip]],
  };
}

function cascadeGate(twoInputs) {
  const branches = twoInputs
    ? [{ tag: 'top', y: -110, angle: -0.45, a: 'a', b: 'b' },
       { tag: 'bottom', y: 110, angle: 0.45, a: "a'", b: "b'" }]
    : [{ tag: 'relay', y: 0, angle: 0, a: 'a', b: 'b' }];
  const nodes = [['output', 165, 0, 'c*'], ['out-flag', 165, 0, 'c']];
  const edges = [];
  const overlaps = [['output', 'out-flag']];
  for (const row of branches) {
    const { tag, y, angle, a, b } = row;
    const ax = -175, bx = -9, by = y / 2;
    const src = tag + '-input', mid = tag + '-relay';
    nodes.push([src, ax, y, a + '*'], [mid, bx, by, b + '*'],
      [tag + '-flag', ax - 44, y - 64, a]);
    edges.push([src, mid], [mid, 'output']);
    for (const arm of [cascadeArm(tag + '-1', src, a, b, ax, y, angle),
      cascadeArm(tag + '-2', mid, b, 'c', bx, by, angle)]) {
      nodes.push(...arm.nodes);
      edges.push(...arm.edges);
      overlaps.push(...arm.overlaps);
    }
  }
  return { nodes, edges, overlaps };
}

const cascade = construction(
  'cascade', 'Signal cascade', 'Signals', 'Example 6',
  'Start with the a input free and the c output held. Bind the input flag and pass the displacement through b to release the output.',
  cascadeGate(false)
);

const orGate = construction(
  'or-gate', 'OR gate', 'Logic', 'Example 7',
  'Two signal cascades share the c output socket. Either input flag can initiate the displacements that release the output.',
  cascadeGate(true)
);

// Figure on p. 7:5. The left three-site carrier, right two-site carrier,
// and green two-site hand each require explicit permanent zero-length links.
function andGate() {
  const nodes = [
    ['H', 81, -38], ['K', 99, 57],
    ['D', -44, 0, 'd*'], ['out', -44, 0, 'd'],
    ['hand-d', 312, 17, 'd'], ['hand-c', 223, 0, 'c'], ['hand-cp', 223, 0, "c'"],
  ];
  const edges = [['D', 'H'], ['H', 'K'], ['K', 'hand-c'], ['hand-c', 'hand-cp', 0], ['hand-c', 'hand-d']];
  // The paper draws H as a fixed tap on the D–C bar. A small rigid triangle
  // gives that bar a third attachment point using ordinary binary links.
  for (const row of [
    { tag: 'top', sign: -1, a: "a'", b: "b'", c: "c'" },
    { tag: 'bottom', sign: 1, a: 'a', b: 'b', c: 'c' },
  ]) {
    const { tag, sign, a, b, c } = row;
    const socket = tag + '-A', center = tag + '-B', end = tag + '-C';
    const aTip = tag + '-a', bMid = tag + '-b', p = tag + '-p';
    const bTip = tag + '-b2', cTip = tag + '-c', q = tag + '-q';
    nodes.push([socket, -236, 113 * sign, a + '*'], [center, -44, 0, b + '*'], [end, 223, 0, c + '*'],
      [tag + '-flag', -265, 113 * sign - 48, a], [p, -119, 180 * sign], [bMid, -172, 100 * sign, b],
      [aTip, -236, 113 * sign, a], [q, 86, 106 * sign], [bTip, -44, 0, b], [cTip, -16, 64 * sign, c]);
    edges.push([socket, center], [socket, p], [p, bMid], [bMid, aTip],
      [center, 'D', 0], [end, q], [q, bTip], [bTip, cTip]);

  }
  edges.push(['top-C', 'bottom-C', 0], ['H', 'bottom-C'], ['D', 'bottom-C']);
  // Write whole partition blocks, including sites permanently joined together.
  return {
    nodes, edges,
    overlaps: [['D', 'out', 'top-B', 'bottom-B', 'top-b2', 'bottom-b2'],
      ['top-C', 'bottom-C', 'hand-c', 'hand-cp'], ['top-A', 'top-a'], ['bottom-A', 'bottom-a']],
  };
}

const and = construction(
  'and-gate', 'AND gate', 'Logic', 'Example 7',
  'Both input flags must occupy their sockets before the d output can be released. The paired c and c′ sites hold the output arm until both branches have signaled.',
  andGate()
);

function docking(inactive) {
  const nodes = [
    ['a', -132, -44, 'a'], ['sH', -69, 4], ['b', 8, -48, 'b'], ['c', 135, -44, 'c'],
    ['ar', -143, 100, 'a*'], ['br', -32, 99, 'b*'], ['rH', 53, 165], ['cr', 148, 95, 'c*'],
  ];
  const edges = [['a', 'sH'], ['sH', 'b'], ['b', 'c'], ['ar', 'br'], ['br', 'rH'], ['rH', 'cr']];
  const overlaps = [];
  if (inactive) {
    // A second domain on each end, as in Example 8, holds the signal's brace.
    nodes.push(['sa', -132, -44, 'x'], ['sb', 8, -48, 'y'],
      ['clampX', -132, -44, 'x*'], ['clampY', 8, -48, 'y*']);
    edges.push(['a', 'sa', 0], ['b', 'sb', 0], ['clampX', 'clampY']);
    overlaps.push(['a', 'sa', 'clampX'], ['b', 'sb', 'clampY']);
  }
  return { nodes, edges, overlaps };
}

const active = construction(
  'active-docking', 'Active docking', 'Recognition', 'Example 8',
  'An active signal and receptor each have three complementary sites. Find a sequence that docks all three pairs.',
  docking(false)
);
const inactive = construction(
  'inactive-docking', 'Inactive docking', 'Recognition', 'Example 8',
  'A bound brace fixes the a–b spacing of the signal. Try the same docking sequence as in Active docking and identify the pair that would overbrace the complex.',
  docking(true)
);

// The D→E split in §5.2 is a fuel primitive, detailed separately in §5.3.
// These two systems let both sides of the primitive be tested with ordinary bars.
function motorPhase(split) {
  const rest = [
    ['X', -143, 22, 'x*'], ['upper', 83, -95], ['lower', 83, 144],
    ['upper-hinge', -7, -69], ['Z', -70, 24, 'z*'], ['arm-x', -143, 22, 'x'],
    ['lower-hinge', -3, 111], ['arm-z', -70, 24, 'z'],
    ['fuel-x', -135, -155, 'x'], ['fuel-z', 72, -160, 'z'],
  ];
  const edges = [['X', 'upper'], ['upper', 'lower'], ['lower', 'X'],
    ['upper', 'upper-hinge'], ['upper-hinge', 'Z'], ['Z', 'arm-x'],
    ['lower', 'lower-hinge'], ['lower-hinge', 'arm-z']];
  if (!split) {
    edges.push(['fuel-x', 'fuel-z']);
    return {nodes: rest, edges, overlaps: [['X', 'arm-x'], ['Z', 'arm-z']]};
  }
  // A conformation of state D, just before splitting. Circle intersections
  // give the same metric rod lengths in both phases, including the fuel span.
  const docked = {
    'upper-hinge': [95.541644, -187.836992], Z: [22.365770, -102.612046],
    'arm-x': [-46.257531, -127.588885], 'lower-hinge': [158.455420, 91.165546],
    'arm-z': [66.361907, 31.359319], 'fuel-x': [-143, 22], 'fuel-z': [22.365770, -102.612046],
  };
  const nodes = rest.map(([id, x, y, domain]) => [id, ...(docked[id] ?? [x, y]), domain]);
  const lookup = new Map(rest.map(([id, x, y]) => [id, {x, y}]));
  const bars = edges.map(([a, b]) => [a, b, Math.hypot(lookup.get(a).x - lookup.get(b).x,
    lookup.get(a).y - lookup.get(b).y)]);
  return {nodes, edges: bars, overlaps: [['X', 'fuel-x'], ['Z', 'fuel-z']]};
}

const motorIntact = construction(
  'motor-intact', 'Motor with intact fuel', 'Fueled machines', 'Section 5.2 · A–D',
  'Try docking x first, then z. Docking z first blocks the next x displacement while the two fuel sites share a rigid bar.',
  motorPhase(false)
);
const motorSplit = construction(
  'motor-split', 'Motor after fuel splitting', 'Fueled machines', 'Section 5.2 · E–A',
  'Begin at E, just after the paper’s fuel-splitting primitive. The two fuel fragments can now be released in either order. Compare the order with intact-fuel docking.',
  motorPhase(true)
);

export const constructions = [allostery, binding, catalysis, multiple, cascade, orGate, and, compound, active, inactive, motorIntact, motorSplit];
