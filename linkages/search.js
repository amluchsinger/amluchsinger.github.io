import {topology,bindingCompatible,getMoves} from './engine.js';

const compact = groups => groups.filter(g => g.length > 1);
const stateKey = groups => JSON.stringify(groups);

function bondCounts(model,groups) {
  const domains = new Map(model.nodes.map(n => [n.id,n.domain]));
  const totals = new Map();
  for (const group of groups) {
    const counts = new Map();
    for (const id of group) {
      const d = domains.get(id);
      if (!d) continue;
      const starred = d.endsWith('*'), base = starred ? d.slice(0,-1) : d;
      if (!counts.has(base)) counts.set(base,[0,0]);
      counts.get(base)[starred ? 1 : 0]++;
    }
    for (const [base,[a,b]] of counts) totals.set(base,(totals.get(base)||0)+Math.min(a,b));
  }
  return totals;
}

function witness(states,parents,index,target) {
  const path = [];
  while (index !== -1) {
    path.push(compact(states[index]));
    index = parents[index];
  }
  path.reverse();
  if (stateKey(path.at(-1)) !== stateKey(compact(target))) path.push(compact(target));
  return path;
}

// Enumerate set partitions of the permanent zero-link components. The canonical
// block insertion order visits each partition once. Positive-edge endpoint
// conflicts can be pruned before running the full generic rigidity test.
function partitions(model,limit,deadline) {
  const atoms = topology(model,[]).groups;
  const owner = new Map(atoms.flatMap((g,i) => g.map(id => [id,i])));
  const conflict = atoms.map(() => new Set());
  for (const edge of model.edges.filter(e => e.length !== 0)) {
    const i = owner.get(edge.a), j = owner.get(edge.b);
    conflict[i].add(j);
    conflict[j].add(i);
  }
  const groups = [], states = [];
  let checked = 0, complete = true;
  function visit(i) {
    if (!complete) return;
    if (i === atoms.length) {
      if (++checked > limit || performance.now() > deadline) { complete = false; return; }
      const state = topology(model,groups.map(g => g.flatMap(k => atoms[k])));
      if (state.valid) states.push(state.groups);
      return;
    }
    // Try a fresh block first to reach less contracted graphs early.
    const prior = groups.length;
    groups.push([i]); visit(i+1); groups.pop();
    for (let g=0; g<prior && complete; g++) {
      if (groups[g].some(j => conflict[i].has(j))) continue;
      groups[g].push(i); visit(i+1); groups[g].pop();
    }
  }
  visit(0);
  return {states,complete,checked};
}

export function testTarget(model,requested,limits={}) {
  const start = topology(model), goal = topology(model,requested);
  if (!start.valid) return {status:'invalid',message:'The current construction is not a topological state. '+start.reason};
  if (!goal.valid) return {status:'invalid',message:goal.reason};
  if (stateKey(start.groups) === stateKey(goal.groups))
    return {status:'found',message:'The target is the current state.',path:[compact(start.groups)]};
  if (bindingCompatible(model,start.groups,goal.groups))
    return {status:'found',message:'One direct step preserves a maximal binding of the current state.',path:[compact(start.groups),compact(goal.groups)]};
  const before = bondCounts(model,start.groups), after = bondCounts(model,goal.groups);
  for (const [base,count] of before) {
    if ((after.get(base)||0) < count) return {status:'unreachable',message:`The target has fewer ${base} bonds than the current state. Strong-bond displacement preserves or increases the bond count for each domain along every path.`};
  }
  const deadline = performance.now() + (limits.ms ?? 3500);
  const small = topology(model,[]).groups.length <= 9;
  const candidates = small ? partitions(model, limits.partitions ?? 12000,deadline) : null;
  const states = [start.groups], parents = [-1], seen = new Set([stateKey(start.groups)]);
  const maxStates = limits.states ?? 1100, maxTests = limits.tests ?? 90000;
  let checks = 0, expanded = 0, cutoff = false;
  loop: for (let head=0; head<states.length; head++) {
    if (performance.now() > deadline || states.length>=maxStates || checks>=maxTests) {cutoff=true;break;}
    expanded++;
    const current = states[head];
    const choices = small ? candidates.states : getMoves({...model,overlaps:compact(current)}).filter(m=>m.allowed).map(m=>m.groups);
    for (const next of choices) {
      const key = stateKey(next);
      if (seen.has(key)) continue;
      if (++checks>maxTests || states.length>=maxStates || performance.now()>deadline) {cutoff=true;break loop;}
      if (small && !bindingCompatible(model,current,next)) continue;
      states.push(next); parents.push(head); seen.add(key);
      if (bindingCompatible(model,next,goal.groups)) {
        const path = witness(states,parents,states.length-1,goal.groups);
        return {status:'found',path,message:`A verified sequence of ${path.length-1} topological steps reaches this target.`,expanded};
      }
    }
  }
  if (small && candidates.complete && !cutoff)
    return {status:'unreachable',message:`Exhaustive search checked the reachable set against all ${candidates.states.length} valid overlap partitions. No path reaches this target.`,expanded};
  return {status:'inconclusive',message:`No path was found within this search. ${expanded} reachable ${expanded===1?'state was':'states were'} expanded. ${small?'The enumeration or search reached its budget.':'The bounded search explored local binding and separation moves.'} Reachability remains open.`,expanded};
}
