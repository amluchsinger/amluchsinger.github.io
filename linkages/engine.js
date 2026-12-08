// Chemical Linkages. Topological state semantics are from Breik, Luchsinger and
// Soloveichik, DNA 27, §4.3. See metric.js for the separate metric solver.
import { metricInfo, moveMetricJoint, fitMetricPair } from './metric.js';

class Components {
  constructor(size) {
    this.parent = Array.from({length:size}, (_, i) => i);
  }
  find(i) {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }
  join(i, j) {
    this.parent[this.find(i)] = this.find(j);
  }
}

function domainInfo(domain) {
  if (!domain) return null;
  const starred = domain.endsWith('*');
  return {base: starred ? domain.slice(0, -1) : domain, sign: starred ? 1 : 0};
}

function complement(a, b) {
  if (!a || !b) return false;
  const left = domainInfo(a), right = domainInfo(b);
  return left.base === right.base && left.sign !== right.sign;
}

// Build a full partition in node order, including mandatory zero-length links.
// Missing singles are allowed; unknown IDs and repeated memberships are errors.
function partition(model, requested) {
  const nodes = model.nodes;
  const byId = new Map(nodes.map((node, i) => [node.id, i]));
  if (byId.size !== nodes.length) throw new Error('Joint IDs must be unique.');
  const sets = new Components(nodes.length);
  const index = id => {
    if (!byId.has(id)) throw new Error('Unknown joint in a link or overlap: ' + id);
    return byId.get(id);
  };
  const seen = new Set();
  for (const group of requested || []) {
    if (!Array.isArray(group) || !group.length) throw new Error('An overlap group must contain at least one joint.');
    for (const id of group) {
      if (seen.has(id)) throw new Error('A joint appears twice in the overlap partition: ' + id);
      seen.add(id);
      sets.join(index(id), index(group[0]));
    }
  }
  for (const edge of model.edges) {
    const left = index(edge.a), right = index(edge.b);
    if (edge.length === 0) sets.join(left, right);
  }
  const buckets = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const root = sets.find(i);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root).push(nodes[i].id);
  }
  return [...buckets.values()];
}

// The diagram needs the same zero-length and overlap partition without a rigidity calculation.
export { partition as overlapPartition };

function membership(groups) {
  const result = new Map();
  groups.forEach((group, i) => group.forEach(id => result.set(id, i)));
  return result;
}

// Insert bars in a (2,3) pebble game. Four pebbles must be collected on
// the two endpoints before assigning one to the new edge. Path reversal
// redistributes ownership without changing the previously inserted graph.
function genericRigidity(size, bars) {
  const free = Array(size).fill(2);
  const out = Array.from({length:size}, () => new Set());
  const components = new Components(size);
  let rank = 0, reason = '';
  function collect(root, protectedVertex) {
    const parent = new Map([[root, -1], [protectedVertex, -1]]);
    const queue = [root];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const u = queue[cursor];
      for (const v of out[u]) {
        if (parent.has(v)) continue;
        parent.set(v, u);
        if (free[v] === 0) {
          queue.push(v);
          continue;
        }
        for (let child = v; child !== root;) {
          const p = parent.get(child);
          out[p].delete(child);
          out[child].add(p);
          child = p;
        }
        free[v]--;
        free[root]++;
        return true;
      }
    }
    return false;
  }
  for (const {u,v,a,b} of bars) {
    if (u === v) {
      reason ||= 'Positive-length rod ' + a + '–' + b + ' would collapse to a point.';
      continue;
    }
    components.join(u, v);
    while (free[u] + free[v] < 4 && (collect(u, v) || collect(v, u))) { /* collect another pebble */ }
    if (free[u] + free[v] < 4) {
      reason ||= 'The collapsed graph is overbraced. Rod ' + a + '–' + b + ' is redundant in a rigid subgraph.';
      continue;
    }
    free[u]--;
    out[u].add(v);
    rank++;
  }
  const sizes = new Map();
  for (let i = 0; i < size; i++) {
    const root = components.find(i);
    sizes.set(root, (sizes.get(root) || 0) + 1);
  }
  let trivial = 0;
  for (const count of sizes.values()) trivial += count === 1 ? 2 : 3;
  return {reason, rank, internalDof: 2 * size - rank - trivial};
}

export function topology(model, requested = model.overlaps || []) {
  let groups;
  try {
    groups = partition(model, requested);
  } catch (error) {
    return {valid:false, reason:error.message, groups:[], rank:0, vertices:0, edges:0, internalDof:0};
  }
  const member = membership(groups);
  const bars = model.edges.filter(e => e.length !== 0)
    .map(({a,b}) => ({a,b,u:member.get(a),v:member.get(b)}));
  const {rank, reason, internalDof} = genericRigidity(groups.length, bars);
  return {valid:!reason, reason, groups, rank, vertices:groups.length, edges:bars.length, internalDof};
}

// In one source block, all sites of type d can match every site d*.
// A maximal matching therefore has min(#d,#d*) bonds. It can survive in
// the target iff that many pairs can be made inside intersections of the
// source and target blocks. Such a matching can always extend maximally
// in the target. This avoids enumerating exponentially many matchings.
// Both group arguments must be full, normalized partitions.
export function bindingCompatible(model, sourceGroups, targetGroups) {
  const target = membership(targetGroups);
  const domains = new Map(model.nodes.map(n => [n.id,domainInfo(n.domain)]));
  for (const group of sourceGroups) {
    const labels = new Map();
    for (const id of group) {
      const d = domains.get(id);
      if (!d) continue;
      if (!labels.has(d.base)) labels.set(d.base, {counts:[0,0], parts:new Map()});
      const {counts, parts} = labels.get(d.base);
      counts[d.sign]++;
      const k = target.get(id);
      if (!parts.has(k)) parts.set(k,[0,0]);
      parts.get(k)[d.sign]++;
    }
    for (const {counts,parts} of labels.values()) {
      let preserved = 0;
      for (const [a,b] of parts.values()) preserved += Math.min(a,b);
      if (preserved < Math.min(...counts)) return false;
    }
  }
  return true;
}

export function directlyReachable(model, sourceGroups, targetGroups) {
  const a = topology(model,sourceGroups), b = topology(model,targetGroups);
  return a.valid && b.valid && bindingCompatible(model,a.groups,b.groups);
}

export function assess(model) {
  const state = topology(model);
  return {...state, ...metricInfo(model,state.groups)};
}

export function dragJoint(model,id,x,y) {
  const groups = partition(model, model.overlaps);
  return moveMetricJoint(model,groups,id,x,y);
}

function key(groups) {
  return JSON.stringify(groups);
}

export function getMoves(model, limit = 80) {
  const current = topology(model);
  if (!current.valid) return [];
  const groups = current.groups;
  const domains = new Map(model.nodes.map(n => [n.id,n.domain]));
  const permanent = partition(model, []);
  const permanentAt = membership(permanent);
  const seen = new Set(), candidates = [];
  function add(type, a, b, trial, label) {
    const t = topology(model,trial);
    const k = key(t.groups);
    if (seen.has(k)) return;
    seen.add(k);
    const compatible = t.valid && bindingCompatible(model,groups,t.groups);
    const reason = t.reason || (!compatible ? 'The separation would break a required strong bond.'
      : type === 'merge' ? 'The collapsed graph is independent and all existing bonds can be retained.'
      : 'A maximal binding can survive this separation.');
    candidates.push({type,a,b,groups:t.groups,allowed:compatible,label,reason});
  }
  for (let i = 0; i < groups.length; i++) {
    const first = groups[i];
    for (let j = i+1; j < groups.length; j++) {
      const second = groups[j];
      let pair = null;
      for (const a of first) {
        const b = second.find(id => complement(domains.get(a),domains.get(id)));
        if (b !== undefined) { pair = [a,b]; break; }
      }
      if (!pair) continue;
      if (candidates.length >= limit) { candidates.truncated = true; return candidates; }
      const trial = groups.filter((_, k) => k !== i && k !== j).concat([[...first,...second]]);
      add('merge', ...pair, trial, 'Overlap ' + pair[0] + ' and ' + pair[1]);
    }
    const bundleIds = [...new Set(first.map(id => permanentAt.get(id)))];
    if (bundleIds.length < 2) continue;
    const distinctSplits = bundleIds.length === 2 ? bundleIds.slice(0,1) : bundleIds;
    for (const bundle of distinctSplits) {
      if (candidates.length >= limit) { candidates.truncated = true; return candidates; }
      const split = permanent[bundle];
      const rest = first.filter(id => permanentAt.get(id) !== bundle);
      const trial = groups.filter((_, k) => k !== i).concat([split,rest]);
      add('split', split[0], rest[0], trial, 'Separate ' + split.join(', ') + ' from ' + rest.join(', '));
    }
  }
  return candidates;
}

export function applyMove(model,move) {
  if (!move || !Array.isArray(move.groups)) throw new Error('Choose a target overlap first.');
  const current = topology(model), next = topology(model,move.groups);
  if (!current.valid || !next.valid) throw new Error(current.reason || next.reason);
  if (!bindingCompatible(model,current.groups,next.groups)) throw new Error('This step would break a required strong bond.');
  return {...model, overlaps:next.groups.filter(g => g.length > 1)};
}

export function tryMetricContact(model,move) {
  if (!move || move.type !== 'merge' || !Array.isArray(move.groups)) {
    return {status:'unavailable',residual:null,message:'Select a suggested merge to fit a metric contact.'};
  }
  const start = topology(model), goal = topology(model,move.groups);
  if (!start.valid || !goal.valid || !bindingCompatible(model,start.groups,goal.groups)) {
    return {status:'unavailable',residual:null,message:start.reason || goal.reason || 'The proposed topological step would lose a required bond.'};
  }
  return fitMetricPair(model,start.groups,goal.groups,move.a,move.b);
}
