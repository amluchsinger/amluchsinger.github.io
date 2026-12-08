import test from 'node:test';
import assert from 'node:assert/strict';
import { constructions } from '../library.js';
import { assess } from '../engine.js';
import { createSnapProbe, pullApart } from '../contact.js';

function opening(id) {
  return structuredClone(constructions.find(c=>c.id===id).model);
}
function site(model,id) {
  return model.nodes.find(n=>n.id===id);
}
function free(nodes,edges=[],overlaps=[]) {
  return {name:'Drag fixture',nodes:nodes.map(([id,x,y,domain,pinned])=>({id,x,y,domain,pinned})),edges,overlaps};
}
function dragTo(model,heldId,targetId) {
  const probe=createSnapProbe(model,heldId);
  const start={...site(model,heldId)}, target={...site(model,targetId)};
  for (let step=1;step<=18;step++) {
    const t=step/18;
    probe.drag(model,start.x+(target.x-start.x)*t,start.y+(target.y-start.y)*t);
  }
  const pose=structuredClone(model);
  const candidate=probe(model,10,targetId);
  assert.ok(candidate);
  assert.deepEqual(model,pose);
  const held=site(candidate.model,heldId), partner=site(candidate.model,targetId);
  assert.equal(held.x,partner.x);
  assert.equal(held.y,partner.y);
  assert.equal(partner.x,target.x);
  assert.equal(partner.y,target.y);
  assert.ok(assess(candidate.model).metricRealized);
  assert.ok(candidate.model.nodes.every(n=>!n.pinned));
  return candidate.model;
}

test('aimed straight drags land on either stationary allosteric partner from either side',()=>{
  for (const [a,b] of [['A','A1'],['A1','A'],['B','B1'],['B1','B']]) {
    const result=dragTo(opening('allostery'),a,b);
    assert.ok(result.overlaps.some(g=>g.includes(a)&&g.includes(b)));
  }
});

test('a second competitor joins and the original site can physically leave a three-way contact',()=>{
  const pair=dragTo(opening('binding-sites'),'A1','A2');
  const a=site(pair,'A1');
  assert.equal(pullApart(pair,'A1',a.x-12,a.y-10),null);
  const triple=dragTo(pair,'A3','A2');
  assert.deepEqual(triple.overlaps,[['A1','A2','A3']]);
  const p=site(triple,'A1');
  assert.equal(pullApart(triple,'A2',p.x+12,p.y),null);
  const split=pullApart(triple,'A1',p.x-15,p.y-8);
  assert.deepEqual(split.overlaps,[['A2','A3']]);
  assert.ok(assess(split).metricRealized);
  assert.ok(Math.hypot(site(split,'A1').x-p.x,site(split,'A1').y-p.y)>1);
});

test('snap checks proximity, matching polarity, pins, and contraction legality',()=>{
  const m=free([['a',0,0,'s'],['wrong',.1,0,'s'],['b',8,0,'s*']]);
  const probe=createSnapProbe(m,'a');
  assert.equal(probe(m,1),null);
  const fit=probe(m,10);
  assert.equal(fit.b,'b');
  assert.deepEqual([site(fit.model,'b').x,site(fit.model,'b').y],[8,0]);
  const pinned=free([['a',0,0,'s',true],['b',.01,0,'s*',true]]);
  assert.equal(createSnapProbe(pinned,'a')(pinned,10),null);
  const rigid=free([['a',0,0,'s'],['mid',1,2],['b',.1,0,'s*']],[
    {a:'a',b:'mid',length:Math.hypot(1,2)},{a:'mid',b:'b',length:Math.hypot(.9,2)}]);
  assert.equal(createSnapProbe(rigid,'a')(rigid,10),null);
});

test('exact contact with unrelated or blocked sites never traps ordinary dragging',()=>{
  for(const [domain,edges] of [['s',[]],['s*',[{a:'moving',b:'other',length:15}]]]) {
    const m=free([['moving',0,0,'s'],['other',15,0,domain]],edges);
    const probe=createSnapProbe(m,'moving');
    probe.drag(m,15,0);
    assert.ok(assess(m).metricRealized);
    assert.equal(probe(m,30),null);
    assert.ok(probe.drag(m,4,10));
    assert.ok(assess(m).metricRealized);
  }
});

test('a physically coincident complementary pair can be joined by an explicit tap',()=>{
  const m=free([['a',2,3,'a'],['b',2,3,'a*']]);
  const fit=createSnapProbe(m,'a')(m,1);
  assert.ok(assess(fit.model).metricRealized);
  assert.deepEqual(fit.model.overlaps,[['a','b']]);
});

test('the held handle may be inert on a multi-site carrier and choices remain deterministic',()=>{
  const m=free([['handle',0,0],['a',0,0,'s'],['left',-5,0,'s*'],['right',5,0,'s*']],
    [{a:'handle',b:'a',length:0}]);
  const probe=createSnapProbe(m,'handle');
  assert.equal(probe(m,8).a,'a');
  assert.equal(probe(m,8).b,'left');
  assert.equal(probe(m,8,'right').b,'right');
});

test('snap candidates are selected in physical space before the list-view suggestion cap',()=>{
  const nodes=[['handle',0,0,'a']];
  for(let i=0;i<85;i++) nodes.push(['partner'+i,100+i,0,'a*']);
  nodes.push(['near',2,0,'a*']);
  const m=free(nodes);
  assert.equal(createSnapProbe(m,'handle')(m,4).b,'near');
});

test('pulling an inert handle can bring its carried site to a visible partner',()=>{
  const m=free([['handle',-40,0],['A',0,0,'a'],['B',80,0,'a*',true],['u',5,50,'b'],['v',6,50,'b*']],
    [{a:'handle',b:'A',length:40}]);
  const probe=createSnapProbe(m,'handle',{isVisible:()=>true});
  assert.equal(probe(m,12),null);
  for (let x=-35;x<=34;x+=3) probe.drag(m,x,0);
  const result=probe(m,12);
  assert.equal(result.passive,true);
  assert.equal(result.a,'A');assert.equal(result.b,'B');
  assert.deepEqual(result.model.overlaps,[['A','B']]);
  assert.ok(assess(result.model).metricRealized);
  assert.ok(Math.abs(site(result.model,'A').x-80)<1e-8);
  assert.ok(Math.abs(site(result.model,'handle').x-40)<1e-8);
});

test('passive contacts exclude off-canvas, already-near, and untouched pairs',()=>{
  function attempt(targetX,visible) {
    const m=free([['H',-40,0],['A',0,0,'a'],['B',targetX,0,'a*',true],['u',4,30,'b'],['v',5,30,'b*']],
      [{a:'H',b:'A',length:40}]);
    const probe=createSnapProbe(m,'H',{isVisible:visible});
    for(let x=-39;x<targetX-44;x+=2) probe.drag(m,x,0);
    return probe(m,12);
  }
  assert.equal(attempt(80,n=>n.id!=='B'),null);
  assert.equal(attempt(11,()=>true),null);
});

test('moving the unlabelled V hinge closes the a brace on the paper allosteric switch',()=>{
  const m=opening('allostery'), probe=createSnapProbe(m,'V',{isVisible:()=>true});
  const h={...site(m,'V')};
  for(let step=1;step<=8;step++) probe.drag(m,h.x-step*3.83,h.y-step*9.24);
  const contact=probe(m,18);
  assert.ok(contact?.passive);
  assert.deepEqual(contact.model.overlaps,[['A','A1']]);
  assert.ok(assess(contact.model).metricRealized);
});
