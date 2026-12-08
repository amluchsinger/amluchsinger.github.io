import {renderNotationKey} from './notation-guide.js';
import {
  createSnapProbe,
  pullApart
} from './contact.js';
import {
  starterId,
  gestureHint
} from './playguide.js';
import {
  assess,
  getMoves,
  applyMove,
  tryMetricContact,
  topology
} from './engine.js';
import {
  constructions
} from './library.js';
import {
  parseLinkage,
  serializeLinkage,
  normalizeLinkage
} from './io.js';
import {
  cameraFor,
  drawDiagram,
  fromPixel,
  esc
} from './diagram.js';
import {
  readLaunchState,
  urlForState
} from './permalink.js';

const $ = id => document.getElementById(id);
const paths = {
  down: 'm6 9 6 6 6-6',
  file: 'M5 3h9l5 5v13H5z M14 3v6h5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.4-1.5 3 M12 17h.01',
  inspect: 'M3 20h18 M6 16v-5 M12 16V5 M18 16v-8',
  book: 'M3 4h5a5 5 0 0 1 4 2 5 5 0 0 1 4-2h5v15h-5a5 5 0 0 0-4 2 5 5 0 0 0-4-2H3z M12 6v15',
  upload: 'M12 15V3 m-5 5 5-5 5 5 M4 15v5h16v-5',
  download: 'M12 3v12 m-5-5 5 5 5-5 M4 16v4h16v-4',
  pointer: 'm4 3 6 17 3-7 7-3z',
  pencil: 'm14 5 5 5 M4 20l5-1L21 7l-4-4L5 15z',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5 m6 0h5v5 m0 6v5h-5 m-6 0H4v-5',
  info: 'M12 8h.01 M12 11v5 M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0',
  layers: 'm3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  x: 'm6 6 12 12 M18 6 6 18',
  'arrow-up-right': 'M6 18 18 6 M7 6h11v11',
  'arrow-right': 'M4 12h16 m-6-6 6 6-6 6',
  transform: 'M3 7h16 m-4-4 4 4-4 4 M21 17H5 m4-4-4 4 4 4',
  merge: 'm2 5 4 0 6 7h9m-5-5 5 5-5 5 M2 19h4l6-7',
  split: 'M3 12h7l7-7h4m-3-3 3 3-3 3 M10 12l7 7h4m-3-3 3 3-3 3',
  undo: 'M4 11h9a6 6 0 0 1 0 12 M4 11l5-5 M4 11l5 5',
  redo: 'M20 11h-9a6 6 0 0 0 0 12 M20 11l-5-5 M20 11l-5 5',
  history: 'M3 12a9 9 0 1 0 3-6L3 9 M3 4v5h5 M12 7v5l3 2',
  hand: 'M6 13V8a2 2 0 0 1 4 0v4-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v7-4a2 2 0 0 1 3 0v6q0 6-6 6h-3q-3 0-5-3l-4-5q-1-3 2-2z',
  link: 'm8 16 8-8 M10 7l2-2a5 5 0 0 1 7 7l-2 2 M14 17l-2 2a5 5 0 0 1-7-7l2-2',
  circle: 'M19 12a7 7 0 1 0-14 0 7 7 0 1 0 14 0',
  test: 'M5 20l6-8V4h3v8l6 8z M9 16h7',
  map: 'M8 6h7l4 7 M5 9l3 8 9-1 M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M23 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M11 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  check: 'm5 12 4 4 10-10',
  reset: 'M3 5v6h6 M3 11a9 9 0 1 1 3 8',
};

function icon(key) {
  return '<i data-icon="' + key +
    '" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (paths[key] || '') + '"/></svg></i>';
}
document.querySelectorAll('i[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
const localKey = 'chemical-linkages.lab.v2';
const starter = constructions.find(c => c.id === starterId);
const clone = val => structuredClone(val);
let model = clone(starter.model),
  preset = starter.id,
  mode = 'simulate';
let modified = false,
  launchError = '';

function sameConstruction(left, right) {
  if (!left || !right || left.nodes.length !== right.nodes.length || left.edges.length !== right.edges.length) return false;
  const shape = m => JSON.stringify([m.nodes.map(n => JSON.stringify([n.id, n.domain || ''])).sort(), m.edges.map(e => JSON.stringify([
    [e.a, e.b].sort(), e.length === 0
  ])).sort()]);
  return shape(left) === shape(right);
}
try {
  const saved = JSON.parse(localStorage.getItem(localKey));
  if (saved) {
    model = normalizeLinkage(saved.model);
    preset = constructions.find(c => c.id === saved.preset)?.id || null;
    modified = Boolean(saved.modified);
    mode = saved.mode === 'edit' ? 'edit' : 'simulate';
  }
} catch {
  /* An unavailable store or an old draft leaves the opening example intact. */
}
try {
  const state = readLaunchState(window.location.href);
  if (state) {
    model = normalizeLinkage(state.model);
    preset = state.preset;
    modified = state.modified;
    mode = 'simulate';
  }
} catch (error) {
  launchError = error.message;
}
let possible = [],
  analysis,
  selected = null,
  edgeSelected = -1;
let editTool = 'select',
  pendingLink = null,
  camera = null,
  zoomFactor = 1,
  liveNote = '',
  before = [],
  after = [];
let width = 0,
  height = 0,
  gesture = null,
  toastTimer = 0;
let keyProbe = null,
  keySnap = null;
const board = $('diagram'),
  panel = $('inspector');
const picker = $('joint-picker');

function persist() {
  try {
    localStorage.setItem(localKey, JSON.stringify({
      model,
      preset,
      modified,
      mode
    }));
    // Subsequent reloads should recover edits made to an opened share link.
    const current = new URL(location.href);
    if (current.searchParams.has('example') || current.hash.startsWith('#model=')) {
      current.searchParams.delete('example');
      current.searchParams.delete('step');
      if (current.hash.startsWith('#model=')) current.hash = '';
      history.replaceState(null, '', current);
    }
  } catch {
    /* The editor also works without browser storage. */
  }
}

function snapshot() {
  return {
    model: clone(model),
    preset,
    modified
  };
}

function pushUndo(previous) {
  before.push(previous);
  if (before.length > 65) before.shift();
  after = [];
}

function resetSelection() {
  closeJointPicker();
  keySnap = null;
  keyProbe = null;
  selected = null;
  edgeSelected = -1;
  pendingLink = null;
  liveNote = '';
}

function refresh({
  fit = false,
  library = false
} = {}) {
  closeJointPicker();
  analysis = assess(model);
  possible = getMoves(model, 80);
  const active = constructions.find(c => c.id === preset);
  $('construction-title').textContent = model.name;
  $('construction-source').textContent = active ? active.figure + ' · ' + active.category : 'Custom construction';
  $('construction-prompt').textContent = mode === 'edit' ? editorHint() : gestureHint(model, preset);
  $('simulate-mode').setAttribute('aria-pressed', mode === 'simulate');
  $('edit-mode').setAttribute('aria-pressed', mode === 'edit');
  $('stage').classList.toggle('editing', mode === 'edit');
  document.body.classList.toggle('AddJoint', mode === 'edit' && editTool === 'add');
  const bonds = countBonds();
  $('state-summary').textContent = model.nodes.length + ' joints · ' + bonds + (bonds === 1 ? ' bond' : ' bonds');
  $('undo').disabled = !before.length;
  $('redo').disabled = !after.length;
  $('walkthrough-btn').hidden = !sameConstruction(active?.model, model);
  renderPanel();
  if (fit) {
    camera = null;
    zoomFactor = 1;
  }
  renderCanvas();
  if (library) renderLibrary();
}

function updateModel(next, {
  fit = false,
  detach = false,
  changed = true
} = {}) {
  const previous = snapshot();
  try {
    next = normalizeLinkage(next);
  } catch (e) {
    toast(e.message);
    return false;
  }
  pushUndo(previous);
  model = next;
  if (detach) preset = null;
  if (changed) modified = true;
  resetSelection();
  refresh({
    fit,
    library: true
  });
  persist();
  return true;
}

function travel(direction) {
  const source = direction === 'undo' ? before : after,
    dest = direction === 'undo' ? after : before;
  if (!source.length) return;
  dest.push(snapshot());
  ({
    model,
    preset,
    modified
  } = source.pop());
  resetSelection();
  refresh({
    fit: true,
    library: true
  });
  persist();
  toast(direction === 'undo' ? 'Undid the last change.' : 'Redid the last change.');
}

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3300);
}

function closeDialog() {
  if ($('info-dialog').open) $('info-dialog').close();
}

function dialog(title, body) {
  closeDialog();
  $('dialog-title').textContent = title;
  $('dialog-body').innerHTML = body;
  $('info-dialog').showModal();
}
$('close-dialog').onclick = closeDialog;
$('info-dialog').addEventListener('click', e => {
  if (e.target === e.currentTarget) {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
  }
});
const paper =
  '<a href="https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.DNA.27.7" target="_blank" rel="noopener">Read the paper ↗</a>';

function help() {
  dialog('Quick guide',
    '<div class="dialog-copy"><h3>Bring the joints together</h3><p>Drag a filled binding site toward a hollow site with the same letter. A dashed ring marks a possible partner. A solid green ring and “Release to bind” appear when the solver has found an overlap. Release there to attach, or move away to keep flexing.</p><h3>Exchange partners</h3><p>A bound pair appears as a filled dot inside its matching ring. Bring a second filled site onto the pair. Two dots inside one ring show the competing partners. Pull either small dot, or the end of its rod, to leave the other pair bound. You can also tap the symbol, choose a joint by name, then drag the symbol. Undo reverses the whole gesture.</p><h3>Keyboard controls</h3><p>Tab to a joint and use the arrow keys to move it. Joints sharing a symbol remain individually reachable with Tab. Hold Shift for larger steps. Press Enter when a contact is highlighted to bind. Escape cancels a pointer drag.</p><h3>Build and explore</h3><p>Edit changes the construction. File opens, saves, or shares a model. Analyze explains contacts and permits abstract state changes. Test a target checks multi-step reachability. Paper walkthroughs replay the constructions.</p><h3>About</h3><p>Adapted from the paper by Keenan Breik, Austin Luchsinger, and David Soloveichik (DNA 27, 2021), under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Mechanical motion uses <a href="https://x.st/linkages/" target="_blank" rel="noopener">Harold Cooper’s rigidity calculations</a> from the <a href="https://github.com/amluchsinger/chemical-linkages" target="_blank" rel="noopener">mechanical simulator</a>. ' +
    paper + '</p></div>');
}
$('guide-btn').onclick = help;
$('legend-btn').onclick = () => dialog('Reading the linkage',
  '<div class="dialog-copy">' + renderNotationKey() +
  '<p>One filled dot inside its complementary ring represents a bound pair. Two dots inside one ring show a three-way contact with two possible partners and one bond. Adjacent site symbols belong to a joint carrying several sites. Each site can carry its own bond.</p><p>During displacement, several joints can share a position. Tap a shared symbol to see its participants. To pull a particular joint away, grab its dot or the end of its rod. You can also choose its name and drag the shared symbol.</p><p>A solid rod has fixed length. A small neutral circle is a hinge. A triangle marks a pin. A green snap cue appears when two joints can bind.</p></div>'
  );

function countBonds() {
  const domains = new Map(model.nodes.map(n => [n.id, n.domain]));
  let bonds = 0;
  for (const group of analysis.groups) {
    const counts = new Map();
    for (const id of group) {
      const d = domains.get(id);
      if (!d) continue;
      const type = d.endsWith('*') ? d.slice(0, -1) : d;
      if (!counts.has(type)) counts.set(type, [0, 0]);
      counts.get(type)[Number(d.endsWith('*'))]++;
    }
    for (const [p, q] of counts.values()) bonds += Math.min(p, q);
  }
  return bonds;
}

function renderPanel() {
  panel.hidden = mode !== 'edit';
  if (mode === 'edit') renderEditor();
}
$('undo').onclick = () => travel('undo');
$('redo').onclick = () => travel('redo');
$('inspect-moves').onclick = inspectMoves;
$('explore-btn').onclick = () => launchExplorer('target');
$('walkthrough-btn').onclick = () => launchExplorer('paper');
async function launchExplorer(tab) {
  try {
    const {
      openExplorer
    } = await import('./explore.js');
    openExplorer(clone(model), next => {
      if (updateModel(next)) toast('Loaded the selected state.');
    }, tab);
  } catch (error) {
    toast('Could not open the explorer. ' + error.message);
  }
}

function inspectMoves() {
  const legal = possible.filter(m => m.allowed),
    blocked = possible.filter(m => !m.allowed);
  const rows = blocked.map(m => '<li><strong>' + esc(m.label) + '</strong><br>' + esc(m.reason) + '</li>').join('');
  dialog('Analyze this state', '<div class="dialog-copy"><p>' + analysis.vertices + ' collapsed vertices · ' + analysis.edges + ' rods · ' +
    analysis.internalDof + ' internal degrees of freedom</p>' +
    (!analysis.valid ? '<p>' + esc(analysis.reason) + '</p>' : '') +
    (possible.truncated ? '<p>Showing the first 80 elementary candidates.</p>' : '') +
    '<h3>Topological transformations</h3><p>Test a change to the overlap groups. An abstract step may use a schematic drawing.</p>' +
    (legal.length ? '<div class="analyze-moves"><label>Choose a transformation<select id="analysis-choice">' + legal.map((m, i) =>
        '<option value="' + i + '">' + esc(m.label) + '</option>').join('') +
      '</select></label><button id="apply-move" class="button primary">Apply selected step</button></div>' :
      '<p>No available elementary moves.</p>') +
    '<h3>Blocked moves</h3>' + (rows ? '<ul class="blocked-list">' + rows + '</ul>' : '<p>No blocked candidates in this list.</p>') +
    '</div>');
  if ($('apply-move')) $('apply-move').onclick = () => {
    const m = legal[Number($('analysis-choice').value)];
    try {
      const fit = m.type === 'merge' && analysis.metricRealized && model.nodes.length <= 32 ? tryMetricContact(model, m) : null;
      const next = fit?.model || applyMove(model, m);
      if (updateModel(next)) {
        closeDialog();
        toast(m.label + '.');
      }
    } catch (e) {
      toast(e.message);
    }
  };
}

function editorHint() {
  return {
    select: 'Select a joint or rod to edit its properties. Drag a joint to redesign its incident rods.',
    add: 'Click an empty spot on the canvas to place a joint.',
    link: pendingLink ? 'Choose the second endpoint for the new rod.' : 'Choose two joints to connect with a rigid rod.'
  } [editTool];
}

function renderEditor() {
  const n = model.nodes.find(n => n.id === selected),
    e = model.edges[edgeSelected];
  const tool = (key, ico, title) => '<button data-tool="' + key + '" class="' + (editTool === key ? 'on' : '') + '" aria-pressed="' + (
    editTool ===
    key) + '">' + icon(ico) + title + '</button>';
  const pickOptions = '<option value="">Choose an object…</option><optgroup label="Joints">' + model.nodes.map((node, i) =>
      '<option value="n' + i +
      '" ' + (selected === node.id ? 'selected' : '') + '>' + esc(node.id) + (node.domain ? ' · ' + esc(node.domain) : '') + '</option>')
    .join('') +
    '</optgroup><optgroup label="Rods">' + model.edges.map((edge, i) => '<option value="e' + i + '" ' + (edgeSelected === i ? 'selected' :
        '') + '>' +
      esc(edge.a) + ' — ' + esc(edge.b) + '</option>').join('') + '</optgroup>';
  let props = '';
  if (n) {
    props = '<form id="joint-form" class="editor-box"><h3 class="form-label">Joint ' + esc(n.id) +
      '</h3><label>Domain<input id="domain-value" maxlength="128" value="' + esc(n.domain || '') +
      '" placeholder="e.g. a or a*"></label><label class="inline-check"><input id="pin-value" type="checkbox" ' + (n.pinned ? 'checked' :
        '') +
      '>Pin joint in metric simulation</label><div class="form-buttons"><button class="button primary">Save joint</button><button id="delete-joint" type="button" class="button subtle danger-button">Delete joint</button></div></form>';
  } else if (e) {
    props = '<form id="rod-form" class="editor-box"><h3 class="form-label">Rod ' + esc(e.a) + ' — ' + esc(e.b) +
      '</h3><label>Rest length<input id="length-value" type="number" step="any" min="0" required value="' + esc(e.length) +
      '"></label><p class="edit-hint">Length zero permanently joins both sites.</p><div class="form-buttons"><button class="button primary">Save rod</button><button id="delete-rod" type="button" class="button subtle danger-button">Delete rod</button></div></form>';
  }
  panel.innerHTML = '<div class="panel-head"><span class="panel-symbol">' + icon('pencil') +
    '</span><h2>Linkage editor</h2></div><p class="panel-copy">' + esc(editorHint()) + '</p><div class="editor-tools">' + tool('select',
      'pointer',
      'Select') + tool('add', 'plus', 'Add joint') + tool('link', 'link', 'Add rod') + '<button id="options-btn">' + icon('layers') +
    'Settings</button></div><div class="editor-box"><label>Selected object<select id="object-pick">' + pickOptions +
    '</select></label></div>' +
    props;
  panel.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => {
    editTool = b.dataset.tool;
    pendingLink = null;
    liveNote = '';
    refresh();
  });
  $('object-pick').onchange = ev => {
    const value = ev.target.value;
    selected = value[0] === 'n' ? model.nodes[+value.slice(1)].id : null;
    edgeSelected = value[0] === 'e' ? +value.slice(1) : -1;
    renderPanel();
    renderCanvas();
  };
  $('options-btn').onclick = editSettings;
  if (n) {
    $('joint-form').onsubmit = ev => {
      ev.preventDefault();
      const next = clone(model),
        node = next.nodes.find(p => p.id === n.id);
      node.domain = $('domain-value').value.trim();
      node.pinned = $('pin-value').checked;
      if (updateModel(next)) {
        selected = n.id;
        renderPanel();
        renderCanvas();
        toast('Joint updated.');
      }
    };
    $('delete-joint').onclick = () => {
      const next = clone(model);
      next.nodes = next.nodes.filter(p => p.id !== n.id);
      next.edges = next.edges.filter(e => e.a !== n.id && e.b !== n.id);
      next.overlaps = next.overlaps.map(g => g.filter(id => id !== n.id)).filter(g => g.length > 1);
      if (next.angles) next.angles = next.angles.filter(a => ![a.i, a.j, a.k].includes(n.id));
      updateModel(next);
      toast('Joint and incident rods removed.');
    };
  } else if (e) {
    $('rod-form').onsubmit = ev => {
      ev.preventDefault();
      const next = clone(model);
      next.edges[edgeSelected].length = Number($('length-value').value);
      const normalized = topology(next).groups;
      next.overlaps = normalized.filter(g => g.length > 1);
      if (updateModel(next)) toast('Rod length updated.');
    };
    $('delete-rod').onclick = () => {
      const next = clone(model);
      next.edges.splice(edgeSelected, 1);
      updateModel(next);
      toast('Rod removed.');
    };
  }
}

function editSettings() {
  dialog('Construction settings',
    '<form id="settings-form" class="editor-box"><label>Construction name<input required id="name-value" maxlength="240" value="' + esc(
      model
      .name) + '"></label><label>Current overlap groups<textarea id="group-value" rows="5" spellcheck="false">' + esc(JSON.stringify(model
      .overlaps,
      null, 2)) +
    '</textarea></label><p class="edit-hint">Use a JSON list of joint-ID lists. For example, [["A","A1"]]. Zero-length rods always join their endpoints. Editing sets the state directly.</p><p id="setting-feedback" class="edit-hint" role="alert"></p><div class="form-buttons"><button class="button primary">Save settings</button></div></form>'
  );
  $('settings-form').onsubmit = ev => {
    ev.preventDefault();
    try {
      const next = clone(model);
      next.name = $('name-value').value.trim();
      next.overlaps = JSON.parse($('group-value').value);
      normalizeLinkage(next);
      if (updateModel(next)) {
        closeDialog();
        toast('Construction settings updated.');
      }
    } catch (error) {
      $('setting-feedback').textContent = error.message;
    }
  };
}

function renderCanvas() {
  const rect = board.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  if (width < 1 || height < 1) return;
  if (!camera) camera = cameraFor(model.nodes, width, height);
  board.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  const snap = mode === 'simulate' ? gesture?.snap || keySnap : null;
  const held = gesture?.node || selected;
  const heldGroup = analysis.groups.find(g => g.includes(held)) || [];
  const eligible = [];
  if (gesture?.dragged && mode === 'simulate')
    for (const move of possible) {
      if (move.type !== 'merge' || !move.allowed) continue;
      if (heldGroup.includes(move.a)) eligible.push(move.b);
      else if (heldGroup.includes(move.b)) eligible.push(move.a);
    }
  const hint = mode === 'simulate' && analysis.metricRealized && !gesture && !selected && !modified && preset === starterId ? {
    a: 'A1',
    b: 'A2'
  } : null;
  board.innerHTML = drawDiagram(model, width, height, camera, {
    selected: held,
    edgeSelected,
    edit: mode === 'edit',
    groups: analysis.groups,
    interactive: true,
    snap,
    eligible,
    suggestion: hint,
    keyboard: !!keySnap && !gesture
  });
  board.classList.toggle('dragging', !!gesture?.dragged);
  const frame = $('canvas-frame');
  if (snap) frame.dataset.snapReady = snap.b;
  else delete frame.dataset.snapReady;
  const note = mode === 'edit' ? editorHint() : !analysis.metricRealized ?
    'Schematic state · choose a construction for a draggable starting pose.' :
    snap ? (gesture ? 'Release to bind ' : 'Press Enter to bind ') + snap.a + ' and ' + snap.b :
    gesture?.detached ? 'Site released · keep dragging to separate' : gesture?.node && gesture.dragged ?
    'Move toward a matching site, or release to stop.' : liveNote;
  const noteElement = $('canvas-note');
  if (noteElement.textContent !== note) noteElement.textContent = note;
}

const categorySelect = $('library-category');
for (const category of [...new Set(constructions.map(c => c.category))]) {
  categorySelect.add(new Option(category, category));
}
categorySelect.onchange = () => renderLibrary();

function renderLibrary() {
  const filtered = constructions.filter(c => !categorySelect.value || c.category === categorySelect.value);
  $('examples').innerHTML = filtered.map(c => {
    const current = c.id === preset && !modified;
    return '<button class="example ' + (current ? 'current' : '') + '" data-example="' + esc(c.id) + '" aria-label="Load ' + esc(c
        .title) + '">' +
      '<span class="thumb"><svg viewBox="0 0 260 100" aria-hidden="true">' + drawDiagram(c.model, 260, 100, cameraFor(c.model.nodes,
        260, 100,
        true), {
        mini: true
      }) + '</svg>' + (current ? '<span class="active-stamp">Loaded</span>' : '') +
      '</span><span class="example-body"><span class="example-source">' + esc(c.figure) + ' · ' + esc(c.category) +
      '</span><span class="example-title">' + esc(c.title) + icon('arrow-up-right') + '</span><span class="example-description">' + esc(
        c
        .description) + '</span></span></button>';
  }).join('');
  document.querySelectorAll('[data-example]').forEach(b => b.onclick = () => {
    const c = constructions.find(c => c.id === b.dataset.example);
    pushUndo(snapshot());
    model = clone(c.model);
    preset = c.id;
    modified = false;
    mode = 'simulate';
    resetSelection();
    refresh({
      fit: true,
      library: true
    });
    persist();
    if ($('library').open) $('library').close();
    $('workspace').scrollIntoView({
      block: 'start'
    });
    toast('Loaded ' + c.title + '.');
  });
}

function selectMode(next) {
  if (next === mode) return;
  mode = next;
  editTool = 'select';
  resetSelection();
  refresh();
  persist();
}
$('simulate-mode').onclick = () => selectMode('simulate');
$('edit-mode').onclick = () => selectMode('edit');

function changeZoom(factor) {
  if (!camera) return;
  const next = Math.min(5, Math.max(.3, zoomFactor * factor));
  camera.scale *= next / zoomFactor;
  zoomFactor = next;
  renderCanvas();
}
$('zoom-in').onclick = () => changeZoom(1.25);
$('zoom-out').onclick = () => changeZoom(.8);
$('fit-btn').onclick = () => {
  camera = null;
  zoomFactor = 1;
  renderCanvas();
};
const resize = new ResizeObserver(() => {
  if (!gesture) {
    const r = board.getBoundingClientRect();
    if (Math.abs(width - r.width) > .5 || Math.abs(height - r.height) > .5) {
      closeJointPicker();
      camera = null;
      zoomFactor = 1;
      renderCanvas();
    }
  }
});
resize.observe($('canvas-frame'));

function setSelected(n) {
  if (selected !== n.id) {
    keySnap = null;
    keyProbe = null;
  }
  selected = n.id;
  edgeSelected = -1;
  liveNote = 'Joint ' + n.id + (n.domain ? ' · Domain ' + n.domain : ' · Inert hinge') + (n.pinned ? ' · Pinned' : '');
  if (mode === 'edit') renderPanel();
  renderCanvas();
}

function addJoint(pos) {
  const next = clone(model);
  let i = 1;
  const ids = new Set(next.nodes.map(n => n.id));
  while (ids.has('J' + i)) i++;
  const id = 'J' + i;
  next.nodes.push({
    id,
    x: pos.x,
    y: pos.y
  });
  if (!updateModel(next)) return;
  selected = id;
  renderPanel();
  renderCanvas();
  toast('Added ' + id + '.');
}

function handleJoint(n) {
  if (mode === 'edit' && editTool === 'link') {
    if (!pendingLink) {
      pendingLink = n.id;
      setSelected(n);
      return;
    }
    const a = pendingLink,
      b = n.id;
    if (a === b) {
      toast('Choose a different second joint.');
      return;
    }
    if (model.edges.some(e => e.a === a && e.b === b || e.a === b && e.b === a)) {
      toast('These joints already share a rod.');
      return;
    }
    const pa = model.nodes.find(p => p.id === a),
      len = Math.hypot(n.x - pa.x, n.y - pa.y),
      next = clone(model);
    next.edges.push({
      a,
      b,
      length: len
    });
    if (updateModel(next)) {
      edgeSelected = next.edges.length - 1;
      renderPanel();
      renderCanvas();
      toast('Added rod ' + a + ' — ' + b + '.');
    }
    return;
  }
  setSelected(n);
}

function point(ev) {
  const r = board.getBoundingClientRect();
  return {
    x: ev.clientX - r.left,
    y: ev.clientY - r.top
  };
}

function world(ev) {
  const p = point(ev);
  return fromPixel(p.x, p.y, width, height, camera);
}

function localProbe(id) {
  return createSnapProbe(model, id, {
    isVisible: node => {
      if (!camera) return false;
      const x = (node.x - camera.x) * camera.scale + width / 2;
      const y = (node.y - camera.y) * camera.scale + height / 2;
      return x > 15 && y > 15 && x < width - 15 && y < height - 15;
    }
  });
}

function highlightArm(index) {
  board.querySelectorAll('[data-arm-joint]').forEach(arm => {
    arm.classList.toggle('inspect-arm', arm.dataset.armJoint === String(index));
  });
}

function closeJointPicker() {
  if (picker.hidden) return;
  picker.hidden = true;
  picker.replaceChildren();
  highlightArm(-1);
}

function focusJointByIndex(index) {
  board.querySelector('[data-joint="' + index + '"]')?.focus({preventScroll:true});
}

function showJointPicker(indices, p) {
  const choices = indices.map(index => {
    const n = model.nodes[index];
    const domain = n.domain ? n.domain.replace(/\*$/, '∗') : 'inert';
    return '<button type="button" data-pick-joint="' + index + '" aria-label="Choose joint ' +
      esc(n.id) + ', ' + esc(domain) + '"><span>' + esc(n.id) + '</span><small>' +
      esc(domain) + (n.pinned ? ' · pinned' : '') + '</small></button>';
  }).join('');
  picker.innerHTML = '<div class="pick-heading"><strong id="pick-heading">Choose a joint</strong>' +
    '<button type="button" data-pick-close aria-label="Close joint chooser">×</button></div>' +
    '<div class="pick-options">' + choices + '</div>';
  picker.hidden = false;
  const inset = 7, shift = 18;
  const px = Math.min(Math.max(p.x + shift, inset), width - picker.offsetWidth - inset);
  const py = p.y + shift + picker.offsetHeight < height - inset ? p.y + shift : p.y - shift - picker.offsetHeight;
  picker.style.left = Math.max(inset, px) + 'px';
  picker.style.top = Math.max(inset, py) + 'px';
  const current = picker.querySelector('[data-pick-joint="' + model.nodes.findIndex(n => n.id === selected) + '"]');
  (current || picker.querySelector('[data-pick-joint]'))?.focus({preventScroll:true});
}

picker.addEventListener('click', ev => {
  const choice = ev.target.closest('[data-pick-joint]');
  if (!choice && !ev.target.closest('[data-pick-close]')) return;
  closeJointPicker();
  if (!choice) {board.focus({preventScroll:true});return;}
  const index = Number(choice.dataset.pickJoint);
  const node = model.nodes[index];
  if (!node) return;
  handleJoint(node);
  if (mode === 'simulate') {
    liveNote = 'Joint ' + node.id + ' selected. Drag the shared symbol or use the arrow keys.';
    renderCanvas();
  }
  focusJointByIndex(index);
  highlightArm(index);
});
function previewChoice(event) {
  const button = event.target.closest('[data-pick-joint]');
  if (button) highlightArm(Number(button.dataset.pickJoint));
}
picker.addEventListener('pointerover', previewChoice);
picker.addEventListener('focusin', previewChoice);
board.addEventListener('focusin', ev => {
  const target = ev.target.closest('[data-joint]');
  if (!target || !target.matches(':focus-visible') || gesture || keySnap) return;
  const index = Number(target.dataset.joint);
  highlightArm(index);
  const node = model.nodes[index];
  if (node) $('canvas-note').textContent = 'Joint ' + node.id + (node.domain ? ' · ' + node.domain : ' · Inert hinge');
});
document.addEventListener('pointerdown', ev => {
  if (!picker.hidden && !picker.contains(ev.target)) closeJointPicker();
}, true);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !picker.hidden) {
    ev.preventDefault();
    closeJointPicker();
    board.focus({preventScroll:true});
  }
});

function targetForPointer(g, p) {
  // Grabbing a rod tip or an offset site slot keeps its true joint center
  // at the same relative distance from the pointer.
  return {
    x: g.jointStart.x + (p.x - g.start.x) / camera.scale,
    y: g.jointStart.y + (p.y - g.start.y) / camera.scale
  };
}

board.addEventListener('pointerdown', ev => {
  if (gesture || !ev.isPrimary || ev.button !== 0 || !camera) return;
  const hit = ev.target.closest('[data-joint]');
  const arm = ev.target.closest('[data-arm-joint]');
  const dot = ev.target.closest('[data-dot-joint]');
  const edge = ev.target.closest('[data-edge]');
  const memberData = ev.target.closest('[data-members]')?.dataset.members;
  const members = memberData ? memberData.trim().split(/\s+/).map(Number) : [];
  const shared = members.length > 1;
  // Mobile browsers otherwise focus the tapped SVG after its chooser opens.
  if (shared) ev.preventDefault();
  const named = shared ? members.find(i => model.nodes[i].id === selected) : undefined;
  const explicit = arm ? Number(arm.dataset.armJoint) : dot ? Number(dot.dataset.dotJoint) : undefined;
  const index = arm ? explicit : named ?? explicit ?? (hit ? Number(hit.dataset.joint) : members[0]);
  const node = model.nodes[index];
  if (mode === 'edit' && !node && edge) {
    selected = null;
    edgeSelected = Number(edge.dataset.edge);
    renderPanel();
    renderCanvas();
    return;
  }
  keySnap = null;
  keyProbe = null;
  const p = point(ev);
  gesture = {
    id: ev.pointerId,
    node: node?.id,
    members,
    start: p,
    last: p,
    jointStart: node ? {
      x: node.x,
      y: node.y
    } : null,
    oldCamera: {
      ...camera
    },
    original: null,
    moved: false,
    dragged: false,
    snap: null,
    // A plain center drag carries the entire overlap. Pulling an identified
    // participant (rod tip or prior choice) can perform a displacement.
    splitTried: shared && explicit === undefined && named === undefined,
    detached: false,
    probe: node && mode === 'simulate' && analysis.metricRealized ? localProbe(node.id) : null
  };
  board.setPointerCapture(ev.pointerId);
});

function updateGesture(ev) {
  const g = gesture;
  if (!g || g.id !== ev.pointerId) return;
  const p = point(ev);
  if (!g.dragged && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 4) return;
  if (g.dragged && g.last.x === p.x && g.last.y === p.y) return;
  g.dragged = true;
  g.last = p;
  if (!g.node) {
    if (mode === 'edit' && editTool === 'add') return;
    camera.x = g.oldCamera.x - (p.x - g.start.x) / camera.scale;
    camera.y = g.oldCamera.y - (p.y - g.start.y) / camera.scale;
    renderCanvas();
    return;
  }
  if ((mode === 'edit' && editTool !== 'select') || (mode === 'simulate' && !g.probe)) return;
  const n = model.nodes.find(node => node.id === g.node);
  if (!n) return;
  if (!g.original) g.original = snapshot();
  const pos = targetForPointer(g, p);
  if (mode === 'simulate') {
    if (n.pinned) return;
    if (!g.splitTried) {
      // A legal split only peels away the handle explicitly dragged. Strong
      // two-site bonds continue to move as a single mechanical vertex.
      g.splitTried = true;
      const next = pullApart(model, g.node, pos.x, pos.y);
      if (next) {
        model = next;
        g.probe = localProbe(g.node);
        g.detached = true;
        g.moved = true;
        analysis = assess(model);
      }
    }
    g.moved = g.probe.drag(model, pos.x, pos.y) || g.moved;
    const previousTarget = g.snap?.b;
    const radius = (previousTarget ? 31 : 25) / camera.scale;
    g.snap = null;
    if (g.moved && !g.detached) {
      const held = model.nodes.find(node => node.id === g.node);
      // The cursor also has to be at the contact. A pinned or constrained
      // handle can lag far behind the pointer at the edge of its travel.
      if (Math.hypot(held.x - pos.x, held.y - pos.y) <= radius * 1.35) {
        const fit = g.probe(model, radius, previousTarget);
        if (fit) {
          const partner = model.nodes.find(node => node.id === fit.b);
          if (fit.passive || Math.hypot(pos.x - partner.x, pos.y - partner.y) <= radius * 1.45) g.snap = fit;
        }
      }
    }
  } else {
    const group = topology({
      ...model,
      overlaps: []
    }).groups.find(group => group.includes(n.id)) || [n.id];
    const ids = new Set(group),
      dx = pos.x - n.x,
      dy = pos.y - n.y;
    model.nodes.forEach(j => {
      if (ids.has(j.id)) {
        j.x += dx;
        j.y += dy;
      }
    });
    const lookup = new Map(model.nodes.map(j => [j.id, j]));
    model.edges.forEach(e => {
      if (e.length > 0 && (ids.has(e.a) || ids.has(e.b))) {
        const a = lookup.get(e.a),
          b = lookup.get(e.b);
        e.length = Math.max(Number.EPSILON, Math.hypot(a.x - b.x, a.y - b.y));
      }
    });
    g.moved = true;
  }
  renderCanvas();
}
board.addEventListener('pointermove', updateGesture);

function cancelGesture() {
  if (!gesture) return;
  const g = gesture;
  gesture = null;
  if (g.original) model = g.original.model;
  camera = g.oldCamera;
  if (board.hasPointerCapture(g.id)) board.releasePointerCapture(g.id);
  refresh();
}

function endGesture(ev) {
  if (!gesture || gesture.id !== ev.pointerId) return;
  if (ev.type === 'pointercancel') {
    cancelGesture();
    return;
  }
  updateGesture(ev); // A final pointer sample can be delivered only on up.
  const g = gesture;
  gesture = null;
  if (board.hasPointerCapture(ev.pointerId)) board.releasePointerCapture(ev.pointerId);
  if (g.moved && g.original) {
    if (g.snap) model = g.snap.model;
    pushUndo(g.original);
    modified = true;
    selected = null;
    edgeSelected = -1;
    liveNote = g.snap ? g.snap.a + ' and ' + g.snap.b + ' bound.' : g.detached ? 'Released ' + g.node + '.' : '';
    refresh({
      library: true
    });
    persist();
    return;
  }
  if (g.dragged) {
    renderCanvas();
    return;
  }
  if (g.members.length > 1) {
    showJointPicker(g.members, point(ev));
    return;
  }
  if (g.node) {
    const n = model.nodes.find(node => node.id === g.node);
    if (n) handleJoint(n);
  } else if (mode === 'edit' && editTool === 'add') addJoint(world(ev));
  else {
    selected = null;
    edgeSelected = -1;
    pendingLink = null;
    liveNote = '';
    renderPanel();
    renderCanvas();
  }
}
board.addEventListener('pointerup', endGesture);
board.addEventListener('pointercancel', endGesture);
board.addEventListener('lostpointercapture', ev => {
  if (gesture?.id === ev.pointerId) cancelGesture();
});
window.addEventListener('blur', cancelGesture);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && gesture) {
    ev.preventDefault();
    cancelGesture();
  }
});
board.addEventListener('keydown', ev => {
  if (gesture) return;
  const target = ev.target.closest('[data-joint]');
  const n = target ? model.nodes[Number(target.dataset.joint)] : model.nodes.find(i => i.id === selected);
  if (!n) return;
  const dirs = {
    ArrowUp: [0, -1],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowRight: [1, 0]
  };
  if (!dirs[ev.key] && ev.key !== 'Enter' && ev.key !== ' ') return;
  ev.preventDefault();
  const index = model.nodes.indexOf(n);
  const focusJoint = () => focusJointByIndex(index);
  if (!dirs[ev.key]) {
    if (mode === 'simulate' && keySnap && selected === n.id) {
      updateModel(keySnap.model);
      liveNote = 'Sites bound.';
      renderCanvas();
    } else handleJoint(n);
    focusJoint();
    return;
  }
  if (mode !== 'simulate' || !analysis.metricRealized || n.pinned) return;
  if (selected !== n.id || !keyProbe) {
    keyProbe = localProbe(n.id);
    keySnap = null;
  }
  selected = n.id;
  const delta = (ev.shiftKey ? 22 : 6) / camera.scale;
  const [dx, dy] = dirs[ev.key];
  const dest = {
      x: n.x + dx * delta,
      y: n.y + dy * delta
    },
    prior = snapshot();
  const split = pullApart(model, n.id, dest.x, dest.y);
  if (split) {
    model = split;
    keyProbe = localProbe(n.id);
  }
  const moved = split || keyProbe.drag(model, dest.x, dest.y);
  if (moved) {
    pushUndo(prior);
    modified = true;
  }
  keySnap = split ? null : keyProbe(model, 25 / camera.scale, keySnap?.b);
  refresh({
    library: true
  });
  if (moved) persist();
  focusJoint();
});

$('new-btn').onclick = () => {
  pushUndo(snapshot());
  model = {
    name: 'Untitled linkage',
    nodes: [],
    edges: [],
    overlaps: []
  };
  preset = null;
  modified = false;
  mode = 'edit';
  editTool = 'add';
  resetSelection();
  refresh({
    fit: true,
    library: true
  });
  persist();
  $('workspace').scrollIntoView();
  toast('Click the canvas to place your first joint.');
};
$('import-btn').onclick = () => $('file-input').click();
$('file-input').onchange = async ev => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 1500000) throw new Error('Choose a file smaller than 1.5 MB.');
    const next = parseLinkage(await file.text());
    if (updateModel(next, {
        fit: true,
        detach: true
      })) {
      mode = 'simulate';
      refresh();
      persist();
      toast('Imported ' + model.name + '.');
    }
  } catch (error) {
    dialog('Import could not be completed', '<p class="dialog-copy">' + esc(error.message) + '</p>');
  } finally {
    ev.target.value = '';
  }
};
$('share-btn').onclick = async () => {
  try {
    const url = urlForState(model, window.location.href);
    try {
      await navigator.clipboard.writeText(url);
      toast('Copied a link to this state.');
    } catch {
      dialog('Link to this state', '<label class="field">Copy this URL<input id="share-url" readonly value="' + esc(url) +
      '"></label>');
      $('share-url').select();
    }
  } catch (error) {
    dialog('Sharing this state', '<p class="dialog-copy">' + esc(error.message) + '</p>');
  }
};
$('export-btn').onclick = () => {
  try {
    const text = serializeLinkage(model),
      blob = new Blob([text], {
        type: 'application/json'
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = (model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'linkage') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Exported ' + a.download + '.');
  } catch (error) {
    toast(error.message);
  }
};
document.addEventListener('keydown', ev => {
  if (document.querySelector('dialog[open]') || ev.target.closest('input,textarea,select,[contenteditable]')) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    if (gesture) cancelGesture();
    else travel(ev.shiftKey ? 'redo' : 'undo');
  }
});
const library = $('library');

function openLibrary() {
  renderLibrary();
  library.showModal();
}
$('library-btn').onclick = openLibrary;
$('choose-btn').onclick = openLibrary;
$('close-library').onclick = () => library.close();
library.addEventListener('click', e => {
  if (e.target === library) {
    const r = library.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) library.close();
  }
});
const fileMenu = $('file-menu');
document.addEventListener('click', e => {
  if (!fileMenu.contains(e.target) || e.target.closest('.file-popover button')) fileMenu.open = false;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') fileMenu.open = false;
});
try {
  const v1 = JSON.parse(localStorage.getItem('chemical-linkages.lab.v1'));
  if (v1?.model) {
    const old = normalizeLinkage(v1.model);
    const restore = document.createElement('button');
    restore.innerHTML = icon('history') + 'Restore earlier workspace';
    restore.onclick = () => {
      if (updateModel(clone(old), {
          detach: true,
          fit: true
        })) {
        preset = constructions.find(c => c.id === v1.preset)?.id || null;
        refresh({
          library: true
        });
        persist();
        toast('Restored earlier workspace.');
      }
    };
    fileMenu.querySelector('.file-popover').append(restore);
  }
} catch {
  /* An old draft may not be available. */ }
try {
  refresh({
    fit: true,
    library: true
  });
  if (launchError) dialog('Could not open the shared state', '<p class="dialog-copy">' + esc(launchError) + '</p>');
} catch (error) {
  $('startup-error').hidden = false;
  $('startup-error').className = 'status-error';
  $('startup-error').textContent = 'The simulator could not start. ' + error.message;
  console.error(error);
}
