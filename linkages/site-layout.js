// Separate permanent site positions on a physical joint from reversible occupancy
// at each position. Membership comes from topology, never screen distance.
import { overlapPartition } from './engine.js';

export const baseDomain = domain => (domain || '').replace(/\*$/, '');
export const displayDomain = domain => (domain || '').replace(/'/g, '′').replace(/\*$/, '∗');

function bucket(items, key) {
  const groups = new Map();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return groups;
}

function stateFor(slot) {
  const { domain, solid, open } = slot;
  const n = solid.length, m = open.length, bonds = Math.min(n, m);
  const name = displayDomain(domain), complement = name + '∗';
  if (!domain) return { kind: 'hinge', label: '', description: 'Inert hinge', bonds: 0 };
  if (!bonds) {
    const free = n ? name : complement, count = n + m;
    return { kind: n ? 'filled' : 'open', label: count === 1 ? free : count + ' ' + free + ' sites',
      description: count === 1 ? 'Free ' + free + ' site' : count + ' free ' + free + ' sites', bonds };
  }
  let label = name;
  let description = name + ' and ' + complement + ' bound, one bond';
  if (n + m > 2) {
    if (n === 2 && m === 1) {
      description = 'Two ' + name + ' sites and one ' + complement + ' site, one bond. Either ' + name + ' site can bind';
    } else if (n === 1 && m === 2) {
      description = 'One ' + name + ' site and two ' + complement + ' sites, one bond. Either ' + complement + ' site can bind';
    } else {
      const extra = Math.abs(n - m);
      label = name + ' · ' + bonds + (bonds === 1 ? ' bond' : ' bonds') +
        (extra ? ' + ' + extra + ' free ' + (n > m ? name : complement) : '');
      description = n + ' ' + name + ' and ' + m + ' ' + complement + ' sites, ' + (bonds === 1 ? 'one bond' : bonds + ' bonds');
    }
  }
  return { kind: 'bound', label, description, bonds };
}

function slotsForDomain(domain, sites, carrier) {
  // This is only a drawing assignment. The formal state records a maximum
  // number of bonds and does not choose which competing partner occupies one.
  const sorted = [...sites].sort((a, b) => carrier.get(a.id) - carrier.get(b.id) || a.index - b.index);
  const solid = sorted.filter(n => !n.domain.endsWith('*')), open = sorted.filter(n => n.domain.endsWith('*'));
  const size = Math.max(solid.length, open.length);
  // Align as many pairs as possible across different carriers. This keeps a
  // carrier presenting both polarities in separate slots when partners exist.
  let offset = 0, bestInternal = Infinity;
  for (let shift = 0; shift < size && bestInternal > 0; shift++) {
    let internal = 0;
    for (let i = 0; i < solid.length; i++) {
      const other = open[(i + shift) % size];
      if (other && carrier.get(solid[i].id) === carrier.get(other.id)) internal++;
    }
    if (internal < bestInternal) { offset = shift; bestInternal = internal; }
  }
  const slots = [];
  for (let i = 0; i < size; i++) {
    const plug = solid[i], socket = open[(i + offset) % size];
    const members = [plug, socket].filter(Boolean);
    const carriers = members.map(n => carrier.get(n.id));
    // A slot may summarize competing partners; two independent offerings
    // of the same real carrier must appear in two distinct adjacent slots.
    let slot = slots.find(s => carriers.every(c => !s.carriers.has(c)));
    if (!slot) {
      slot = { domain, solid: [], open: [], nodes: [], carriers: new Set() };
      slots.push(slot);
    }
    if (plug) slot.solid.push(plug);
    if (socket) slot.open.push(socket);
    slot.nodes.push(...members);
    carriers.forEach(c => slot.carriers.add(c));
  }
  return slots.map(slot => Object.assign(slot, stateFor(slot)));
}

function slotsForBlock(nodes, carrier) {
  const active = nodes.filter(n => n.domain);
  if (!active.length) {
    const slot = { domain: '', solid: [], open: [], nodes };
    return [Object.assign(slot, stateFor(slot))];
  }
  const slots = [];
  for (const [domain, sites] of [...bucket(active, n => baseDomain(n.domain))].sort(([a], [b]) => a.localeCompare(b))) {
    slots.push(...slotsForDomain(domain, sites, carrier));
  }

  // Only join neighbors which really occur on a common permanent carrier.
  // Independent species can coincide in an abstract state. Keep a textual
  // inventory for those species without manufacturing a multisite carrier.
  const byCarrier = new Map();
  for (const slot of slots) for (const n of slot.nodes) {
    const c = carrier.get(n.id);
    if (!byCarrier.has(c)) byCarrier.set(c, new Set());
    byCarrier.get(c).add(slot);
  }
  const unseen = new Set(slots), components = [];
  for (const first of slots) {
    if (!unseen.delete(first)) continue;
    const component = [first];
    for (let i = 0; i < component.length; i++) for (const n of component[i].nodes) {
      for (const neighbor of byCarrier.get(carrier.get(n.id))) {
        if (unseen.delete(neighbor)) component.push(neighbor);
      }
    }
    components.push(component);
  }
  components.sort((a,b) => b.length - a.length || Math.max(...b.map(s => s.bonds)) - Math.max(...a.map(s => s.bonds)));
  const visible = slots.filter(s => components[0].includes(s));
  const primary = visible[0];
  for (const slot of components.slice(1).flat()) {
    primary.nodes.push(...slot.nodes);
    primary.label += ' · ' + slot.label + (slot.bonds ? ' bound' : ' free');
    primary.description += '. Also at this location: ' + slot.description;
  }
  primary.nodes.push(...nodes.filter(n => !n.domain));
  return visible;
}

export function layoutSites(model, points, groups, mini) {
  const byId = new Map(points.map(n => [n.id, n]));
  const carrier = new Map();
  const permanent = overlapPartition(model, []);
  permanent.forEach((ids, i) => ids.forEach(id => carrier.set(id, i)));
  const blocks = groups?.length ? overlapPartition(model, groups) : permanent;
  const view = new Map(), glyphs = [], links = [];
  for (const ids of blocks) {
    const nodes = ids.map(id => byId.get(id));
    const center = {
      x: nodes.reduce((sum,n) => sum + n.px / nodes.length, 0),
      y: nodes.reduce((sum,n) => sum + n.py / nodes.length, 0)
    };
    const slots = slotsForBlock(nodes, carrier);
    const step = mini ? 9 : 19, columns = Math.min(slots.length, 4), rows = Math.ceil(slots.length / columns);
    slots.forEach((slot, i) => {
      const row = Math.floor(i / columns);
      const rowWidth = Math.min(columns, slots.length - row * columns);
      slot.x = center.x + ((i % columns) - (rowWidth - 1) / 2) * step;
      slot.y = center.y + (row - (rows - 1) / 2) * step;
      for (const node of slot.nodes) {
        const schematic = Math.hypot(node.px - center.x, node.py - center.y) > 2;
        const rod = schematic ? { x: node.px, y: node.py } : slot;
        view.set(node.id, { x: slot.x, y: slot.y, node, rod, schematic, slot });
      }
      glyphs.push(slot);
    });
    // Connect the slots in each original carrier. A bond never creates an adjacent-site link.
    const drawn = new Set();
    for (const members of bucket(nodes.filter(n => n.domain), n => carrier.get(n.id)).values()) {
      const positions = [...new Set(members.map(n => view.get(n.id).slot))].sort((a,b) => slots.indexOf(a) - slots.indexOf(b));
      positions.slice(1).forEach((q, i) => {
        const p = positions[i], key = slots.indexOf(p) + '/' + slots.indexOf(q);
        if (!drawn.has(key)) links.push([p, q]);
        drawn.add(key);
      });
    }
  }
  return { glyphs, links, view };
}
