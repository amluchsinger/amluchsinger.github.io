import test from 'node:test';
import assert from 'node:assert/strict';
import { drawDiagram } from '../diagram.js';
import { constructions } from '../library.js';

const camera = { x: 0, y: 0, scale: 1 };
const drawing = (m, opts = {}) => drawDiagram(m, 600, 360, camera, opts);
const fixture = id => structuredClone(constructions.find(c => c.id === id).model);
const simple = (domains, zeroes = []) => ({
  nodes: domains.map((domain,i) => ({ id: 'n' + i, x: 0, y: 0, domain })),
  edges: zeroes.map(([a,b]) => ({ a: 'n' + a, b: 'n' + b, length: 0 })),
  overlaps: []
});
const all = m => [m.nodes.map(n => n.id)];
function attrs(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
}
function shapes(svg) {
  return [...svg.matchAll(/(<g data-site-symbol="[^>]*>)([\s\S]*?)<\/g>/g)].map(([, g, body]) => {
    const tag = attrs(g);
    const circles = [...body.matchAll(/<circle [^>]*\/>/g)].map(([s]) => attrs(s));
    return { kind: tag['data-site-symbol'], members: tag['data-members'], label: tag['aria-label'],
      rings: circles.filter(c => 'data-site-ring' in c), dots: circles.filter(c => 'data-site-dot' in c) };
  });
}
const occupied = svg => shapes(svg).filter(g => g.kind === 'bound');
const marks = (svg,name) => [...svg.matchAll(new RegExp(' ' + name + '="', 'g'))].length;
const cx = c => Number(c.cx);
const r = c => Number(c.r);
function nested(s) {
  assert.equal(s.rings.length, 1);
  assert.equal(s.dots.length, 1);
  const [ring] = s.rings, [dot] = s.dots;
  assert.equal(ring.cx, dot.cx);
  assert.equal(ring.cy, dot.cy);
  assert.ok(r(ring) - Number(ring['stroke-width']) / 2 - r(dot) >= 1);
  assert.notEqual(ring.fill, dot.fill);
  assert.equal(ring.stroke, dot.fill);
}

test('separate sites bind to exactly one concentric symbol in every drawing mode', () => {
  const m = simple(['x*','x']);
  m.overlaps = all(m);
  for (const options of [{}, { edit:true }, { mini:true }, { groups:m.overlaps, interactive:true }]) {
    const svg = drawing(m, options);
    const sites = shapes(svg);
    assert.equal(sites.length, 1);
    nested(sites[0]);
    assert.equal(sites[0].members, '0 1');
    assert.equal(marks(svg, 'data-carrier-link'), 0);
    assert.equal(marks(svg, 'data-joint'), options.mini ? 0 : 2);
  }
});

test('coincident unbound sites remain free, with an opaque open ring painted last in either input order', () => {
  for (const order of [['x','x*'],['x*','x']]) {
    const m = simple(order);
    for (const dx of [0, .125, 3]) {
      m.nodes[0].x = dx;
      const svg = drawing(m, { interactive:true, selected:'n0' });
      const [solid, open] = shapes(svg);
      assert.equal(solid.kind,'filled');
      assert.equal(open.kind,'open');
      assert.equal(open.dots.length, 0);
      assert.equal(solid.rings.length, 0);
      assert.notEqual(open.rings[0].fill,'none');
      assert.ok(r(solid.dots[0]) < r(open.rings[0]));
      assert.equal(marks(svg, 'data-carrier-link'), 0);
      assert.match(svg, /<path [^>]*class="focus-ring"/);
    }
  }
});

test('Example 1 displays competing filled sites inside one ring with one bond', () => {
  const m = fixture('binding-sites');
  m.overlaps = [['A1','A2','A3']];
  const svg = drawing(m, { interactive:true });
  const [g] = occupied(svg);
  assert.equal(g.members,'3 4 5');
  assert.match(g.label,/one bond/);
  assert.equal(g.rings.length,1);
  assert.equal(g.dots.length,2);
  assert.notEqual(cx(g.dots[0]),cx(g.dots[1]));
  for (const dot of g.dots) {
    assert.equal(dot.cy, g.rings[0].cy);
    assert.ok(Math.abs(cx(dot)-cx(g.rings[0])) + r(dot) < r(g.rings[0]) - Number(g.rings[0]['stroke-width'])/2);
  }
  assert.equal(marks(svg, 'data-carrier-link'),0);
  for (const index of [3,4,5]) assert.match(svg, new RegExp('data-arm-joint="' + index + '"'));
  for (const index of [3,5]) assert.match(svg, new RegExp('data-dot-joint="' + index + '"'));
});

test('reciprocal displacement shares one central filled dot between overlapping open rings', () => {
  const m = simple(['x*','x*','x']);
  const [g] = occupied(drawing(m, { groups:all(m) }));
  assert.equal(g.rings.length,2);
  assert.equal(g.dots.length,1);
  assert.ok(cx(g.rings[0]) < cx(g.dots[0]) && cx(g.dots[0]) < cx(g.rings[1]));
  for (const ring of g.rings) assert.ok(Math.abs(cx(ring)-cx(g.dots[0])) + r(g.dots[0]) < r(ring));
  assert.match(g.label,/one bond/);
});

test('Example 5 preserves its two adjacent permanent slots through partial and full binding', () => {
  const m = fixture('multiple-sites');
  const states = [
    [[], ['filled','open'], 0],
    [[['v1','v6','v7']], ['bound','open'], 1],
    [[['v5','v6','v7']], ['bound','filled'], 1],
    [[['v1','v5','v6','v7']], ['bound','bound'], 2]
  ];
  for (const [groups, expected, count] of states) {
    const svg = drawing(m, {groups});
    const slots = shapes(svg).filter(g => /(?:^| )[56](?: |$)/.test(g.members));
    assert.deepEqual(slots.map(s=>s.kind).sort(),expected.sort());
    assert.equal(occupied(svg).length, count);
    for (const s of occupied(svg)) nested(s);
    assert.equal(marks(svg, 'data-carrier-link'),1);
    assert.equal(marks(svg, 'data-joint'),m.nodes.length);
  }
});

test('repeated domains on a permanent carrier give distinct spatial positions and bonds', () => {
  const m = simple(['x','x','x*','x*'], [[0,1]]);
  const svg = drawing(m, {groups:all(m)});
  const pair = occupied(svg);
  assert.equal(pair.length, 2);
  assert.equal(marks(svg,'data-carrier-link'),1);
  pair.forEach(nested);
  assert.notEqual(pair[0].rings[0].cx, pair[1].rings[0].cx);
});

test('co-located species without a permanent multisite carrier have a textual inventory', () => {
  const m = simple(['a','a*','b','b*']);
  const svg = drawing(m, {groups:all(m)});
  const sites = shapes(svg);
  assert.equal(sites.length,1);
  assert.equal(sites[0].members,'0 1 2 3');
  assert.match(sites[0].label,/b and b∗ bound/);
  assert.equal(marks(svg,'data-carrier-link'),0);
});

test('schematic viewing preserves a single bond, original rod endpoints and explicit tethers', () => {
  const m = simple(['x*','x',null]);
  m.nodes[0].x = -100;
  m.nodes[1].x = 100;
  m.nodes[2].x = -110;
  m.edges.push({a:'n0',b:'n2',length:10});
  const svg = drawing(m, {groups:[['n0','n1']]});
  nested(occupied(svg)[0]);
  assert.match(svg,/<line x1="200" y1="180" x2="190"/);
  assert.match(svg,/<line x1="200" y1="180" x2="300" y2="180" [^>]*stroke-dasharray/);
});

test('a mixed-polarity carrier presents two adjacent occupied slots when both external partners bind', () => {
  const m = simple(['x','x*','x','x*'], [[0,1]]);
  const svg = drawing(m, { groups:all(m) });
  const sites = occupied(svg);
  assert.equal(sites.length,2);
  assert.equal(marks(svg,'data-carrier-link'),1);
  sites.forEach(nested);
  assert.deepEqual(sites.map(s=>s.members).sort(),['0 3','1 2']);
  const internal = occupied(drawing(m, { groups:[['n0','n1']] }));
  assert.equal(internal.length,1);
  nested(internal[0]);
});

test('static diagrams retain symbols without keyboard and pointer controls', () => {
  const m = fixture('binding-sites');
  m.overlaps = [['A1','A2','A3']];
  const svg = drawing(m, { interactive:false });
  assert.equal(occupied(svg).length,1);
  assert.equal(marks(svg,'data-joint'),0);
  assert.equal(marks(svg,'data-dot-joint'),0);
  assert.equal(marks(svg,'data-arm-joint'),0);
});
