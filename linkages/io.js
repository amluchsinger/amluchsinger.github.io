// All parsers accept data only. The x.st text reader uses the original zero-based indexing.
const FORMAT = 'chemical-linkages';
const MAX_JOINTS = 300;
const MAX_EDGES = 4000;

function requireValue(test, message) {
  if (!test) throw new Error(message);
}

function array(value, label) {
  requireValue(Array.isArray(value), `${label} must be a list.`);
  return value;
}

function name(value, label, limit = 128) {
  requireValue(typeof value === 'string' && value.trim().length > 0 && value.length <= limit,
    `${label} must be text between 1 and ${limit} characters.`);
  return value.trim();
}

function finite(value, label) {
  requireValue(typeof value === 'number' && Number.isFinite(value), `${label} must be a finite number.`);
  return value;
}

export function normalizeLinkage(value) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), 'A linkage must be a JSON object.');
  const rawNodes = array(value.nodes, 'Joints');
  requireValue(rawNodes.length <= MAX_JOINTS, `The editor supports up to ${MAX_JOINTS} joints per file.`);
  const ids = new Set();
  const nodes = rawNodes.map((n, index) => {
    requireValue(n && typeof n === 'object', `Joint ${index + 1} must be an object.`);
    const id = name(n.id, `ID of joint ${index + 1}`);
    requireValue(!ids.has(id), `Joint ID “${id}” occurs more than once.`);
    ids.add(id);
    const item = { id, x: finite(n.x, `x of ${id}`), y: finite(n.y, `y of ${id}`) };
    if (n.domain != null && n.domain !== '') {
      const domain = name(n.domain, `Binding domain of ${id}`).replace(/[∗⋆]$/u, '*');
      requireValue(/^[^*∗⋆]+\*?$/u.test(domain), 'A domain needs a name, optionally followed by one complement marker (*).');
      item.domain = domain;
    }
    if (n.label != null && n.label !== '') item.label = name(n.label, `Label of ${id}`);
    if (n.pinned !== undefined) {
      requireValue(typeof n.pinned === 'boolean', `Pinned status of ${id} must be true or false.`);
      if (n.pinned) item.pinned = true;
    }
    return item;
  });
  function endpoint(ref) {
    requireValue(ids.has(ref), `Unknown joint “${String(ref)}”. Use an existing joint ID.`);
    return ref;
  }
  const byId = new Map(nodes.map(n => [n.id,n]));
  const rawEdges = array(value.edges, 'Links');
  requireValue(rawEdges.length <= MAX_EDGES, `The editor supports up to ${MAX_EDGES} links per file.`);
  const edges = rawEdges.map((e, index) => {
    requireValue(e && typeof e === 'object', `Link ${index + 1} must specify endpoints.`);
    const a = endpoint(e.a), b = endpoint(e.b);
    requireValue(a !== b, `Link ${index + 1} joins ${a} to itself.`);
    const u = byId.get(a), v = byId.get(b);
    const length = e.length === undefined ? Math.hypot(u.x - v.x,u.y - v.y) : finite(e.length, `Length of link ${index + 1}`);
    requireValue(length >= 0 && Number.isFinite(length), 'Link lengths must be nonnegative finite numbers.');
    requireValue(e.length !== undefined || length > 0, 'Specify length 0 explicitly for a permanent overlap.');
    return {a,b,length};
  });
  const used = new Set();
  const overlaps = array(value.overlaps ?? [], 'Overlaps').map(group => {
    requireValue(Array.isArray(group) && group.length > 0, 'An overlap group must list at least one joint.');
    return group.map(id => {
      endpoint(id);
      requireValue(!used.has(id), `Joint “${id}” appears twice in the overlap partition.`);
      used.add(id);
      return id;
    });
  }).filter(group => group.length > 1);
  const rawAngles = array(value.angles ?? [], 'Fixed angles');
  requireValue(rawAngles.length <= MAX_EDGES, 'Too many fixed angles.');
  const angles = rawAngles.map(angle => {
    requireValue(angle && typeof angle === 'object','A fixed angle must specify three joints.');
    const i = endpoint(angle.i), j = endpoint(angle.j), k = endpoint(angle.k);
    requireValue(new Set([i,j,k]).size === 3, 'A fixed angle needs three distinct joints.');
    return {i,j,k};
  });
  const result = {name: name(value.name || 'Untitled linkage', 'Construction name',240), nodes,edges,overlaps};
  if (angles.length) result.angles = angles;
  return result;
}

function fromLegacy(data) {
  const vertices = array(data.vertices, 'Legacy vertices');
  const ids = vertices.map((_,i) => `J${i+1}`);
  function ref(i) {
    requireValue(Number.isInteger(i) && i >= 0 && i < ids.length, `Unknown legacy vertex index “${i}”.`);
    return ids[i];
  }
  const pins = new Set(array(data.fixed ?? [], 'Fixed vertices').map(ref));
  const nodes = vertices.map((v,i) => {
    requireValue(Array.isArray(v) && v.length === 2, 'A legacy vertex must be an [x,y] pair.');
    return {id:ids[i],x:v[0],y:v[1],pinned:pins.has(ids[i])};
  });
  const edges = array(data.edges ?? [], 'Legacy edges').map(edge => {
    const i = edge.i ?? edge[0], j = edge.j ?? edge[1];
    return {a:ref(i),b:ref(j)};
  });
  const angles = array(data.angles ?? [], 'Legacy angles').map(angle => ({
    i:ref(angle.i ?? angle[0]), j:ref(angle.j ?? angle[1]), k:ref(angle.k ?? angle[2])
  }));
  return normalizeLinkage({name:data.name || 'Imported mechanical linkage',nodes,edges,angles});
}

function fromText(text) {
  const data = {vertices:[],fixed:[],edges:[],angles:[]};
  const fields = {v:['vertices',2], f:['fixed',1], e:['edges',2], a:['angles',3]};
  let section;
  for (const [index,line] of text.split(/\r?\n/).entries()) {
    const row = line.replace(/#.*/, '').trim();
    if (!row) continue;
    if (Object.hasOwn(fields,row)) {section = row; continue;}
    requireValue(section, 'Choose a Linkage Lab JSON file or an x.st v/f/e/a text file.');
    const [key, count] = fields[section];
    const entries = row.split(/\s+/).map(Number);
    requireValue(entries.length === count && entries.every(Number.isFinite), `Invalid ${section} record on line ${index+1}.`);
    data[key].push(section === 'f' ? entries[0] : entries);
  }
  return fromLegacy(data);
}

export function parseLinkage(text) {
  requireValue(typeof text === 'string' && text.trim(), 'The linkage file is empty.');
  requireValue(text.length <= 1500000, 'Choose a linkage file smaller than 1.5 MB.');
  const data = text.trim();
  if (!data.startsWith('{') && !data.startsWith('[')) return fromText(data);
  let obj;
  try { obj = JSON.parse(data); } catch { throw new Error('Invalid JSON. Check the linkage file for missing quotes or commas.'); }
  if (obj?.format !== undefined) {
    requireValue(obj.format === FORMAT, 'This file uses an unrecognized linkage format.');
    requireValue(obj.version === 1, `Unsupported linkage file version “${obj.version}”.`);
    return normalizeLinkage(obj.model);
  }
  return obj?.vertices ? fromLegacy(obj) : normalizeLinkage(obj);
}

export function serializeLinkage(model) {
  return JSON.stringify({format:FORMAT,version:1,model:normalizeLinkage(model)}, null, 2) + '\n';
}
