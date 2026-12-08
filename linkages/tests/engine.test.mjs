import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,applyMove,bindingCompatible,directlyReachable,dragJoint,getMoves,topology} from '../engine.js';

function joints(n) {
  return Array.from({length:n}, (_,i) => ({id:String(i),x:i,y:i*i}));
}

function sparseByLaman(n,edges) {
  for (let mask = 1; mask < (1 << n); mask++) {
    const included = Array.from({length:n},(_,i) => (mask & (1<<i)) !== 0);
    const size = included.filter(Boolean).length;
    if (size < 2) continue;
    const count = edges.filter(e => included[Number(e.a)] && included[Number(e.b)]).length;
    if (count > 2 * size - 3) return false;
  }
  return true;
}

test('pebble game matches every induced-subgraph inequality on all five-vertex graphs', () => {
  const n = 5, nodes = joints(n), pairs = [];
  for (let i = 0; i < n; i++) for (let j = i+1; j < n; j++) pairs.push({a:String(i),b:String(j)});
  for (let mask = 0; mask < (1<<pairs.length); mask++) {
    const edges = pairs.filter((_,i) => mask & (1<<i));
    assert.equal(topology({nodes,edges}).valid,sparseByLaman(n,edges));
  }
});

test('contraction retains parallel bars, rejects positive self-loops and contracts zero rods', () => {
  const m = {nodes:joints(4),edges:[{a:'0',b:'1'},{a:'1',b:'2'},{a:'2',b:'3',length:0}]};
  assert.deepEqual(topology(m).groups,[['0'],['1'],['2','3']]);
  assert.match(topology(m,[['0','2']]).reason,/overbraced/);
  assert.match(topology(m,[['1','3']]).reason,/collapse to a point/);
  assert.equal(topology(m,[['0','3'],['1','3']]).valid,false);
});

function partitions(values) {
  if (!values.length) return [[]];
  const [first,...rest] = values, all = [];
  for (const p of partitions(rest)) {
    all.push([[first],...p]);
    for (let i = 0; i < p.length; i++) all.push(p.map((g,j) => i === j ? [first,...g] : g));
  }
  return all;
}

// Independent oracle: enumerate all matchings literally, keep inclusion-maximal
// ones, and check the paper's subset relation on their edge sets.
function maximal(domain,p) {
  const edges = [];
  for (const g of p) for (let i=0;i<g.length;i++) for (let j=i+1;j<g.length;j++) {
    const a = domain[g[i]], b = domain[g[j]];
    if (a+'*'===b || b+'*'===a) edges.push([g[i],g[j]]);
  }
  const result = [];
  for (let mask=0;mask<(1<<edges.length);mask++) {
    const used = new Set(), chosen = new Set(); let matching = true;
    for (let i = 0; i < edges.length; i++) if (mask & (1<<i)) {
      const [a,b] = edges[i];
      if (used.has(a)||used.has(b)) { matching=false; break; }
      used.add(a); used.add(b); chosen.add([a,b].sort().join('/'));
    }
    if (matching && edges.every(([a,b]) => used.has(a)||used.has(b))) result.push(chosen);
  }
  return result;
}

test('direct reachability agrees with exhaustive maximal matching extension on every pair of five-site partitions', () => {
  const ps = partitions(['0','1','2','3','4']);
  for (const domains of [['a','a*','a*','a','a'],['a','a*','b','b*','a']]) {
    const m = {nodes:joints(5).map((n,i)=>({...n,domain:domains[i]})),edges:[]};
    const all = ps.map(p => maximal(domains,p));
    for (let i=0;i<ps.length;i++) for (let j=0;j<ps.length;j++) {
      const expected = all[i].some(a => all[j].some(b => [...a].every(pair=>b.has(pair))));
      assert.equal(bindingCompatible(m,ps[i],ps[j]),expected);
    }
  }
});

test('strong bonds displace only via a three-way overlap; applyMove rechecks and leaves input intact', () => {
  const m = {nodes:joints(3).map((n,i)=>({...n,domain:i===1?'a*':'a'})),edges:[],overlaps:[['0','1']]};
  const target = [['1','2']];
  assert.equal(directlyReachable(m,m.overlaps,target),false);
  const contact = getMoves(m).find(e=>e.type==='merge');
  assert.equal(contact.allowed,true);
  const middle = applyMove(m,contact);
  assert.deepEqual(m.overlaps,[['0','1']]);
  assert.equal(directlyReachable(m,middle.overlaps,target),true);
  assert.throws(()=>applyMove(m,{groups:target}),/break/);
});

function length(n,m) { return Math.hypot(n.x-m.x,n.y-m.y); }

test('rod and pinned hinge motion preserve length over repeated constrained drags', () => {
  const m={nodes:[{id:'A',x:0,y:0,pinned:true},{id:'B',x:30,y:0}],edges:[{a:'A',b:'B',length:30}]};
  assert.equal(assess(m).dof,1);
  for (let i=1;i<=40;i++) {
    assert.equal(dragJoint(m,'B',30*Math.cos(i*.1),30*Math.sin(i*.1)),true);
    assert.ok(Math.abs(length(...m.nodes)-30)<1e-7);
  }
  assert.equal(m.nodes[0].x,0); assert.equal(m.nodes[0].y,0);
  assert.ok(Math.abs(m.nodes[1].y-30*Math.sin(4))<1e-6);
  assert.equal(dragJoint(m,'A',40,40),false);
});

test('fixed angles remain constrained even at a straight joint; zero-length sites move as one', () => {
  const m={nodes:[{id:'A',x:-1,y:0},{id:'B',x:0,y:0,pinned:true},{id:'C',x:1,y:0},{id:'D',x:1,y:0}],
    edges:[{a:'A',b:'B',length:1},{a:'C',b:'B',length:1},{a:'C',b:'D',length:0}],
    angles:[{i:'B',j:'A',k:'C'}]};
  assert.equal(assess(m).dof,1);
  assert.equal(dragJoint(m,'D',0,1),true);
  const [a,,c,d] = m.nodes;
  assert.ok(Math.hypot(a.x+c.x,a.y+c.y)<1e-8);
  assert.equal(c.x,d.x); assert.equal(c.y,d.y);
});

test('unrealized drawings decline metric drags without moving rods', () => {
  const m={nodes:joints(3),edges:[{a:'0',b:'1',length:10}],overlaps:[]};
  const saved=structuredClone(m);
  assert.equal(assess(m).metricRealized,false);
  assert.equal(dragJoint(m,'0',3,4),false);
  assert.deepEqual(m,saved);
});

test('sparse integration preserves rest lengths for a larger pinned chain', () => {
  const nodes = joints(70).map((n,i)=>({...n,x:2*i,y:20*Math.sin(i),pinned:i===0}));
  const edges = nodes.slice(1).map((n,i)=>({a:nodes[i].id,b:n.id,length:length(nodes[i],n)}));
  const m={nodes,edges};
  assert.equal(dragJoint(m,'4',12,35),true);
  for (let i=0;i<edges.length;i++) assert.ok(Math.abs(length(nodes[i],nodes[i+1])-edges[i].length)<1e-7);
  assert.equal(assess(m).metricRealized,true);
});

test('large candidate sets respect the caller limit', () => {
  const m = {nodes:joints(20).map((n,i)=>({...n,domain:i%2?'a':'a*'})),edges:[]};
  const result=getMoves(m,3);
  assert.equal(result.length,3);
  assert.equal(result.truncated,true);
});

import {tryMetricContact} from '../engine.js';
import {constructions} from '../library.js';

test('both alternative allosteric contacts have numerical endpoint poses respecting the original lengths', () => {
  const m = constructions.find(c => c.id === 'allostery').model;
  const saved = structuredClone(m);
  for (const move of getMoves(m).filter(t=>t.allowed)) {
    const fit = tryMetricContact(m,move);
    assert.equal(fit.status,'found');
    assert.ok(fit.residual < 1e-7);
    assert.equal(assess(fit.model).metricRealized,true);
    const next = new Map(fit.model.nodes.map(n=>[n.id,n]));
    assert.equal(length(next.get(move.a),next.get(move.b)),0);
    for (const e of m.edges) assert.ok(Math.abs(length(next.get(e.a),next.get(e.b))-e.length) < 1e-7);
  }
  assert.deepEqual(m,saved);
});

test('a topologically legal merge between separated pinned sites remains metrically inconclusive', () => {
  const m = {nodes:[{id:'p',x:0,y:0,pinned:true,domain:'a'},{id:'q',x:1,y:0,pinned:true,domain:'a*'}],edges:[]};
  const move=getMoves(m)[0];
  assert.equal(move.allowed,true);
  const fit = tryMetricContact(m,move);
  assert.equal(fit.status,'inconclusive'); assert.equal(fit.residual,1);
  assert.equal(fit.model,undefined);
});

test('a nanometer-scale framework retains the same rank and ability to form a contact', () => {
  const m = structuredClone(constructions.find(c => c.id === 'allostery').model);
  for (const n of m.nodes) { n.x *= 1e-11; n.y *= 1e-11; }
  for (const e of m.edges) e.length *= 1e-11;
  assert.equal(assess(m).metricRealized,true);
  assert.equal(assess(m).dof,6);
  const fit = tryMetricContact(m,getMoves(m)[0]);
  assert.equal(fit.status,'found');
  assert.ok(fit.residual < 1e-17);
});
