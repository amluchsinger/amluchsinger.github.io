import {test} from 'node:test';
import assert from 'node:assert/strict';
import {constructions} from '../library.js';
import {parseLinkage,serializeLinkage,normalizeLinkage} from '../io.js';
import {testTarget} from '../search.js';
import {directlyReachable} from '../engine.js';

test('every preset round trips with the whole current state', () => {
  for (const {model} of constructions) assert.deepEqual(parseLinkage(serializeLinkage(model)),normalizeLinkage(model));
});
test('x.st text preserves rods, pins and fixed angle vertex order', () => {
  const m=parseLinkage('v\n0 0\n3 0\n0 4\nf\n0\ne\n0 1\n0 2\na\n0 1 2');
  assert.equal(m.nodes[0].pinned,true);
  assert.deepEqual(m.edges.map(e=>e.length),[3,4]);
  assert.deepEqual(m.angles,[{i:'J1',j:'J2',k:'J3'}]);
  assert.deepEqual(parseLinkage(serializeLinkage(m)),m);
});
test('invalid file versions, bad references, repeated groups and malformed complement markers are rejected', () => {
  assert.throws(()=>parseLinkage('{"format":"chemical-linkages","version":2}'),/version/);
  const src=constructions[0].model;
  assert.throws(()=>normalizeLinkage({...src,overlaps:[['A','A']]}),/appears twice/);
  assert.throws(()=>normalizeLinkage({...src,edges:[{a:'?',b:'A'}]}),/Unknown joint/);
  for(const domain of ['*','a**','a*b']){
    assert.throws(()=>normalizeLinkage({...src,nodes:src.nodes.map((n,i)=>i?n:{...n,domain})}),/domain/);
  }
  assert.equal(normalizeLinkage({...src,nodes:src.nodes.map((n,i)=>i?n:{...n,domain:'a∗'})}).nodes[0].domain,'a*');
});
test('search distinguishes direct, illegal, multi-step, irreversible, and incomplete', () => {
  const m=constructions.find(c=>c.id==='allostery').model;
  assert.equal(testTarget(m,[['A','A1']]).path.length,2);
  assert.equal(testTarget(m,[['A','A1'],['B','B1']]).status,'invalid');
  const binding=constructions.find(c=>c.id==='binding-sites').model;
  const initial={...binding,overlaps:[['A1','A2']]},goal=[['A2','A3']];
  const r=testTarget(initial,goal);
  assert.equal(r.status,'found');
  assert.ok(r.path.length>=3);
  for(let i=1;i<r.path.length;i++)assert.ok(directlyReachable(binding,r.path[i-1],r.path[i]));
  assert.equal(testTarget(initial,[]).status,'unreachable');
  assert.equal(testTarget(initial,goal,{states:1}).status,'inconclusive');
});
test('two competing sites cannot displace when a positive rod separates the competitors',()=>{
  const m={nodes:[{id:'a',domain:'a'},{id:'b',domain:'a'},{id:'c',domain:'a*'}],edges:[{a:'a',b:'b',length:1}],overlaps:[['a','c']]};
  const r=testTarget(m,[['b','c']]);
  assert.equal(r.status,'unreachable');
  assert.match(r.message,/Exhaustive/);
});

import {readLaunchState,urlForState} from '../permalink.js';
import {tours} from '../tours.js';
test('example, guided step, and edited geometry get reproducible share URLs',()=>{
  const url='https://example.org/linkages/';
  const c=constructions.find(c=>c.id==='and-gate'), step=tours[c.id].length;
  const last=readLaunchState(url+'?example='+c.id+'&step='+step);
  assert.equal(urlForState(last.model,url),url+'?example='+c.id+'&step='+step);
  assert.equal(urlForState(c.model,url+'?old=1#library'),url+'?example=and-gate');
  const copy=structuredClone(c.model);
  copy.name='Test ∗ / ♥ & #';
  const shared=urlForState(copy,url);
  assert.ok(shared.startsWith(url+'#model='));
  assert.deepEqual(readLaunchState(shared).model,normalizeLinkage(copy));
  assert.throws(()=>readLaunchState(url+'?example=and-gate&step=99'));
});

import {paperFrame} from '../walkthrough.js';
import {assess} from '../engine.js';
test('every guided share link opens a draggable realization with distinct unbound groups',()=>{
  for(const fixture of constructions) {
    for(let step=0;step<=tours[fixture.id].length;step++) {
      const {model,fitted}=paperFrame(fixture,step);
      const state=assess(model);
      assert.ok(fitted && state.valid && state.metricRealized,fixture.id+' step '+step);
      const nodes=new Map(model.nodes.map(n=>[n.id,n]));
      const locations=state.groups.map(g=>nodes.get(g[0]));
      for(let i=0;i<locations.length;i++) for(let j=0;j<i;j++) {
        assert.ok(Math.hypot(locations[i].x-locations[j].x,locations[i].y-locations[j].y)>1e-5);
      }
      assert.deepEqual(normalizeLinkage(readLaunchState(urlForState(model,'https://example.org/linkages/')).model),normalizeLinkage(model));
    }
  }
});
test('walkthroughs preserve a custom rod length or pin when previewing the topology',()=>{
  const c=constructions.find(c=>c.id==='binding-sites'),m=structuredClone(c.model);
  m.nodes[0].pinned=true;
  const frame=paperFrame(c,1,m);
  assert.equal(frame.fitted,false);
  assert.equal(frame.model.nodes[0].pinned,true);
  assert.deepEqual(frame.model.nodes,m.nodes);
});
