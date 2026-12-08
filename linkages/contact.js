// A probe lives for one pointer gesture. Topology and domains stay fixed while
// the rigidity solver moves the drawing. Recreate the probe after any edit,
// attachment, or separation. Radii are converted from CSS pixels by the caller.
import { topology, bindingCompatible } from './engine.js';
import { fitMetricPair, moveMetricJoint, metricInfo } from './metric.js';

function complement(domain) {
  if (!domain) return null;
  return domain.endsWith('*') ? domain.slice(0,-1) : domain+'*';
}

function candidatesFor(model,groups,heldId) {
  const byId = new Map(model.nodes.map((n,i) => [n.id,i]));
  const held = groups.find(g => g.includes(heldId));
  if (!held) return [];
  // Keep the handle named by the user first when several domains can bind
  // at one physical location. A zero-length bundle can expose other domains.
  const sources = [heldId,...held.filter(id => id !== heldId)];
  const partners = new Map();
  for (const a of sources) {
    const partner = complement(model.nodes[byId.get(a)].domain);
    if (partner && !partners.has(partner)) partners.set(partner,a);
  }
  const candidates = [];
  for (const group of groups) {
    if (group === held) continue;
    const b = group.find(id => partners.has(model.nodes[byId.get(id)].domain));
    if (b === undefined) continue;
    const a = partners.get(model.nodes[byId.get(b)].domain);
    const slot = byId.get(b);
    candidates.push({a,b,slot,group,held,initialX:model.nodes[slot].x,initialY:model.nodes[slot].y});
  }
  return candidates;
}

// When a bare hinge drives the motion, a site elsewhere on the connected
// mechanism can reach its partner. A spatial grid tests only neighboring
// visible site groups and only fresh approaches made by this gesture.
function indirectPairs(model,groups,heldId,isVisible) {
  const byId = new Map(model.nodes.map((node,i)=>[node.id,i]));
  const owner = new Map(groups.flatMap((g,i)=>g.map(id=>[id,i])));
  const held = owner.get(heldId);
  if (held === undefined || groups[held].some(id=>model.nodes[byId.get(id)].domain)) return null;
  const neighbors = groups.map(()=>new Set());
  function connect(a,b) {
    const u=owner.get(a), v=owner.get(b);
    neighbors[u].add(v);
    neighbors[v].add(u);
  }
  for (const {a,b} of model.edges) connect(a,b);
  for (const {i,j,k} of model.angles || []) {connect(i,j);connect(i,k);}
  const moving = new Set([held]);
  for (const g of moving) for (const next of neighbors[g]) moving.add(next);
  const sites = [];
  for (const [index,group] of groups.entries()) {
    const domains=new Map();
    for (const id of group) {
      const d=model.nodes[byId.get(id)].domain;
      if (d && !domains.has(d)) domains.set(d,id);
    }
    if (!domains.size) continue;
    const slot=byId.get(group[0]), {x,y}=model.nodes[slot];
    sites.push({index,group,slot,x,y,domains,moving:moving.has(index)});
  }
  if (sites.length<2 || !sites.some(s=>s.moving)) return null;
  const cache=new Map();
  function candidate(left,right) {
    const key=left.index*groups.length+right.index;
    if (cache.has(key)) return cache.get(key);
    let c=null;
    const [aSite,bSite]=left.moving?[left,right]:[right,left];
    for (const [domain,a] of aSite.domains) {
      const b=bSite.domains.get(complement(domain));
      if (b===undefined) continue;
      c={a,b,slot:byId.get(b),group:bSite.group,held:aSite.group,passive:true};
      break;
    }
    cache.set(key,c);
    return c;
  }

  return (current,radius,preferred,deadline) => {
    const grid=new Map(), nearby=[];
    for (const site of sites) {
      if (performance.now()>deadline) break;
      const n=current.nodes[site.slot];
      if (isVisible && !isVisible(n)) continue;
      const col=Math.floor(n.x/radius), row=Math.floor(n.y/radius);
      for (const dx of [-1,0,1]) for (const dy of [-1,0,1]) {
        const bucket=grid.get((col+dx)+','+(row+dy));
        if (!bucket) continue;
        for (const left of bucket) {
          if (!left.moving && !site.moving) continue;
          const other=current.nodes[left.slot], distance=Math.hypot(n.x-other.x,n.y-other.y);
          if (distance>radius) continue;
          const original=Math.hypot(site.x-left.x,site.y-left.y);
          if (original-distance < radius*.015) continue;
          const c=candidate(left,site);
          if (!c || (original<=radius && !(c.highlighted && c.group.includes(preferred)))) continue;
          nearby.push({c,distance,preferred:c.group.includes(preferred)});
        }
      }
      const key=col+','+row;
      if (!grid.has(key)) grid.set(key,[]);
      grid.get(key).push(site);
    }
    return nearby;
  };
}

export function createSnapProbe(model,heldId,options={}) {
  const start = topology(model), groups = start.groups;
  const sourceSlot = model.nodes.findIndex(n => n.id === heldId);
  const original = model.nodes[sourceSlot];
  const sx = original?.x, sy = original?.y;
  const choices = start.valid ? candidatesFor(model,groups,heldId) : [];
  const indirect = start.valid ? indirectPairs(model,groups,heldId,options.isVisible) : null;
  let anchor = null, movedInGesture=false;
  function moveFor(c) {
    if (c.move === undefined) {
      const merged = groups.filter(g => g !== c.held && g !== c.group).concat([[...c.held,...c.group]]);
      const target = topology(model,merged);
      c.move = target.valid && bindingCompatible(model,groups,target.groups)
        ? {type:'merge',a:c.a,b:c.b,groups:target.groups,allowed:true,label:'Join '+c.a+' and '+c.b}
        : null;
    }
    return c.move;
  }

  function probe(current,radius,preferredTargetId) {
    if (sourceSlot < 0 || !Number.isFinite(radius) || radius <= 0) return null;
    const source = current.nodes[sourceSlot];
    const deadline = performance.now()+24;
    const nearby = movedInGesture && indirect ? indirect(current,radius,preferredTargetId,deadline) : [];
    for (const c of choices) {
      const other = current.nodes[c.slot];
      const distance = Math.hypot(source.x-other.x,source.y-other.y);
      if (distance <= radius) nearby.push({c,distance,preferred:c.group.includes(preferredTargetId)});
    }
    nearby.sort((u,v) => Number(v.preferred)-Number(u.preferred) || u.distance-v.distance || u.c.slot-v.c.slot);
    for (const {c,distance} of nearby) {
      if (performance.now() >= deadline) break;
      const move = moveFor(c);
      if (!move) continue;
      const fit = fitMetricPair(current,groups,move.groups,c.a,c.b,{
        keepTarget:true, maxTravel:radius*1.5, budgetMs:Math.max(1,deadline-performance.now())
      });
      if (fit.status === 'found') {
        c.highlighted=true;
        return {a:c.a,b:c.b,distance,move,model:fit.model,residual:fit.residual,passive:Boolean(c.passive)};
      }
    }
    return null;
  }

  // An ungrounded linkage can translate as well as flex. If the cursor heads
  // toward a matching site, hold that site's position for this gesture so it
  // remains where the user aimed. This temporary constraint never becomes a
  // model pin. If it prevents motion, allow the ordinary unconstrained drag.
  function drag(current,x,y) {
    if (sourceSlot < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const dx = x-sx, dy = y-sy, distance = Math.hypot(dx,dy);
    if (distance > 0) {
      const aimed = [];
      for (const c of choices) {
        const ax = c.initialX-sx, ay = c.initialY-sy, span = Math.hypot(ax,ay);
        if (span === 0) continue;
        const alignment = (dx*ax+dy*ay)/(distance*span);
        if (alignment < .78) continue;
        // Prefer the target closest to the current pointer among those in its
        // direction. A small advantage for the active target avoids flicker.
        const gap = Math.hypot(x-c.initialX,y-c.initialY);
        aimed.push({c,score:(gap+span*(1-alignment))*(c === anchor ? .88 : 1)});
      }
      aimed.sort((u,v)=>u.score-v.score || u.c.slot-v.c.slot);
      const deadline = performance.now()+8;
      anchor = null;
      for (const {c} of aimed) {
        if (performance.now()>deadline) break;
        if (moveFor(c)) {anchor=c;break;}
      }
    }
    const held = current.nodes[sourceSlot];
    if (anchor) {
      const target = current.nodes[anchor.slot];
      const size = Math.hypot(anchor.initialX-sx,anchor.initialY-sy) || 1;
      // Keep the pre-release model infinitesimally open. Exactly hitting the
      // target in a one-pointer event must still produce a valid preview pose.
      let destX=x,destY=y;
      const gap = Math.hypot(target.x-x,target.y-y);
      const offset = size*1e-6;
      if (gap < offset) {
        const ax = held.x-target.x, ay = held.y-target.y, len = Math.hypot(ax,ay);
        if (len) {destX=target.x+offset*ax/len;destY=target.y+offset*ay/len;}
      }
      const options = {anchor:anchor.b,touchingPair:[heldId,anchor.b]};
      const moved = moveMetricJoint(current,groups,heldId,destX,destY,options);
      if (moved) {
        // Browsers can deliver a long flick as a single coalesced pointer
        // event. Settle a small model toward an explicitly aimed destination
        // with bounded additional integration; every step still enforces rods.
        if (current.nodes.length <= 32 && gap < size*.08) {
          const deadline = performance.now()+12;
          for (let k=0;k<5 && performance.now()<deadline;k++) {
            if (Math.hypot(held.x-destX,held.y-destY)<=offset) break;
            if (!moveMetricJoint(current,groups,heldId,destX,destY,options)) break;
          }
        }
        return true;
      }
      if (Math.hypot(held.x-destX,held.y-destY) <= offset) return false;
    }
    return moveMetricJoint(current,groups,heldId,x,y);
  }
  probe.drag=(current,x,y)=>{
    const moved=drag(current,x,y);
    movedInGesture ||= moved;
    return moved;
  };
  return probe;
}

// A legal displacement permits one permanent bundle to leave its current
// overlap. Pull it into a realized outgoing pose in the cursor's direction;
// the origin remains untouched if the bundle is required to retain a bond.
export function pullApart(model,siteId,x,y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const start = topology(model);
  if (!start.valid || !metricInfo(model,start.groups).metricRealized) return null;
  const group = start.groups.find(g=>g.includes(siteId));
  if (!group || group.length < 2) return null;
  const bundle = topology(model,[]).groups.find(g=>g.includes(siteId));
  const remainder = group.filter(id=>!bundle.includes(id));
  if (!remainder.length) return null;
  const next = topology(model,start.groups.filter(g=>g!==group).concat([bundle,remainder]));
  if (!next.valid || !bindingCompatible(model,start.groups,next.groups)) return null;
  const clone = {...model,nodes:model.nodes.map(node=>({...node})),overlaps:next.groups.filter(g=>g.length>1)};
  const options = {touchingPair:[siteId,remainder[0]],anchor:remainder[0]};
  let moved = moveMetricJoint(clone,next.groups,siteId,x,y,options);
  if (!moved) moved = moveMetricJoint(clone,next.groups,siteId,x,y,{touchingPair:options.touchingPair});
  if (!moved || !metricInfo(clone,next.groups).metricRealized) return null;
  return clone;
}
