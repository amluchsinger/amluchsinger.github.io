import {
  assess,
  getMoves,
  applyMove,
  dragJoint,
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
const localKey = 'chemical-linkages.lab.v1';
const clone = val => structuredClone(val);
let model = clone(constructions[0].model),
  preset = constructions[0].id,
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
  /* An unavailable store or an old draft leaves the opening example intact. */ }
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
  analysis, moveIndex = 0,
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
const board = $('diagram'),
  panel = $('inspector');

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
  selected = null;
  edgeSelected = -1;
  pendingLink = null;
  moveIndex = 0;
  liveNote = '';
}

function refresh({
  fit = false,
  library = false
} = {}) {
  analysis = assess(model);
  possible = getMoves(model, 80);
  if (moveIndex >= allowed().length) moveIndex = 0;
  $('construction-title').textContent = model.name;
  const active = constructions.find(c => c.id === preset);
  $('construction-source').textContent = active ? active.figure + ' · ' + (sameConstruction(active.model, model) ? 'Paper construction' :
    'Edited construction') : 'Custom construction';
  $('simulate-mode').setAttribute('aria-pressed', mode === 'simulate');
  $('edit-mode').setAttribute('aria-pressed', mode === 'edit');
  document.body.classList.toggle('AddJoint', mode === 'edit' && editTool === 'add');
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
const paper = '<a href="https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.DNA.27.7" target="_blank" rel="noopener">Read the paper ↗</a>';

function help() {
  dialog('Quick guide',
    '<div class="dialog-copy"><p>Start with the allosteric switch. Select the <i>a</i> or <i>b</i> overlap in Transformations, then apply it. Inspect the blocked moves to see why the other pair can no longer meet. Undo to try the other branch.</p><h3>Move a mechanism</h3><p>Drag a joint in Simulate to flex the drawn linkage with rods, pins, and coincident sites constrained. A topological transformation changes the overlap partition. For a small mechanism, Apply also tries to fit the selected contact to the rods. When a local fit succeeds, the canvas shows its endpoint. Dotted bridges connect separated drawing positions representing a shared topological joint. Metric dragging resumes when the drawing realizes its state.</p><h3>Build your own</h3><p>Choose Edit to add or connect joints, change domains, pin joints, and specify rod lengths or overlap groups. A trailing * denotes a complement. Edits can be undone. Import and export save the current geometry and overlap state.</p><h3>Explore possible states</h3><p>The sidebar suggests one contact or separation at a time. The state explorer checks arbitrary target partitions and can search across intermediate states. Strong bonds are preserved according to the paper’s maximal-binding rule.</p><h3>About Linkage Lab</h3><p>Interactive companion to <em>Molecular Machines from Topological Linkages</em> by Keenan Breik, Austin Luchsinger, and David Soloveichik (DNA 27, 2021). Example drawings are adaptations under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Mechanical motion builds on <a href="https://x.st/linkages/" target="_blank" rel="noopener">x.st Linkages</a> and the <a href="https://github.com/amluchsinger/chemical-linkages" target="_blank" rel="noopener">senior project simulator</a>. ' +
    paper + '</p></div>');
}
$('guide-btn').onclick = help;
$('legend-btn').onclick = () => dialog('Diagram legend',
  '<div class="dialog-copy"><h3>Rods and joints</h3><p>A solid bar is a rigid positive-length link. Small neutral circles are inert hinges. Each colored circle is a binding site. A solid circle and a hollow circle with the same letter carry complementary domains, such as <i>a</i> and <i>a∗</i>. A triangle beneath a joint marks a metric pin.</p><h3>Preview and current overlaps</h3><p>A dashed curve in the domain color previews the selected move. A green outline marks a joint in an overlap group. Green dotted bridges join separated symbols that occupy a single topological vertex. Coincident symbols are fanned out for selection. A permanent zero-length rod keeps its two endpoints together in every topological state.</p><h3>Degrees of freedom</h3><p>Internal DOF counts the generic internal motions of the collapsed rod graph, subtracting the free rigid-body motions of each connected component. The metric solver uses the displayed coordinates, pins, and angles.</p></div>'
  );

function allowed() {
  return possible.filter(m => m.allowed);
}

function chosen() {
  return allowed()[moveIndex];
}

function nameOf(id) {
  return model.nodes.find(n => n.id === id)?.domain?.replace(/\*/g, '∗') || id;
}

function moveTitle(m) {
  return m.type === 'split' ? 'Separate sites' : 'Overlap ' + nameOf(m.a) + ' and ' + nameOf(m.b);
}

function statusBlock() {
  return '<div class="status-block"><div class="status-inner"><div class="status-title"><h3>Current state</h3><div class="history-buttons">' +
    '<button class="icon-button" id="undo" title="Undo last change" aria-label="Undo last change" ' + (!before.length ? 'disabled' : '') + '>' + icon(
      'undo') + '</button>' +
    '<button class="icon-button" id="redo" title="Redo last change" aria-label="Redo last change" ' + (!after.length ? 'disabled' : '') + '>' + icon(
      'redo') + '</button></div></div>' +
    '<div class="metrics"><div class="metric"><b>' + model.nodes.length + '</b>Joints</div><div class="metric"><b>' + model.edges.length +
    '</b>Links</div><div class="metric" title="Generic internal degrees of freedom of the collapsed graph"><b>' + analysis.internalDof +
    '</b>Internal DOF</div></div>' +
    (!analysis.valid ? '<p class="notice danger">Topologically invalid. ' + esc(analysis.reason) + '</p>' : '') + '</div></div>';
}

function renderPanel() {
  if (mode === 'edit') renderEditor();
  else {
    const legal = allowed();
    panel.innerHTML = '<div class="panel-head"><span class="panel-symbol">' + icon('transform') +
      '</span><h2>Transformations</h2><span class="count" title="Available elementary moves">' + legal.length + '</span></div>' +
      '<p class="panel-copy">Preview a suggested overlap or separation.' + (possible.truncated ? ' Showing the first 80 candidates.' : '') + '</p>' +
      (legal.length ? '<div class="moves" role="group" aria-label="Suggested topological moves">' + legal.map((m, i) => '<button class="move-row ' + (
          i === moveIndex ? 'on' : '') + '" data-move="' + i + '" aria-pressed="' + (i === moveIndex) + '"><span class="move-ico">' + icon(m.type) +
        '</span><span class="move-text">' + esc(moveTitle(m)) + '<span class="move-ids">' + esc(m.a) + ' ↔ ' + esc(m.b) +
        '</span></span><span class="radio"></span></button>').join('') + '</div>' : '<div class="empty-state">' + (!analysis.valid ?
        'Resolve the invalid rod graph in Edit to test moves.' : 'No suggested moves are available in this state.') + '</div>') +
      '<button id="apply-move" class="button primary apply" ' + (!legal.length ? 'disabled' : '') + '>Apply transformation ' + icon('arrow-right') +
      '</button>' +
      '<div class="action-line"><button id="inspect-moves" class="text-button">' + icon('info') +
      'Inspect moves</button><button id="explore-btn" class="text-button">' + icon('map') + 'Test a target</button></div>' + (sameConstruction(
          constructions.find(c => c.id === preset)?.model, model) ? '<button id="walkthrough-btn" class="walkthrough">' + icon('book') +
        'Paper walkthrough' + icon('arrow-right') + '</button>' : '') + statusBlock();
    panel.querySelectorAll('[data-move]').forEach(b => b.onclick = () => {
      moveIndex = Number(b.dataset.move);
      selected = null;
      liveNote = '';
      renderPanel();
      renderCanvas();
      panel.querySelector('[data-move="' + moveIndex + '"]')?.focus({
        preventScroll: true
      });
    });
    $('apply-move').onclick = () => {
      const move = chosen();
      if (!move) return;
      try {
        const next = applyMove(model, move);
        const canFit = move.type === 'merge' && analysis.metricRealized && model.nodes.length <= 32;
        const fit = canFit ? tryMetricContact(model, move) : null;
        const fitted = fit?.status === 'found';
        if (updateModel(fitted ? fit.model : next)) {
          liveNote = fitted ? 'Metric contact fitted · ' + move.label : move.label;
          renderCanvas();
          toast(fitted ? 'Applied with a local metric fit.' : analysis.metricRealized ? 'Applied. ' + move.label + '.' : 'Applied topologically. The drawing is schematic.');
        }
      } catch (e) {
        toast(e.message);
      }
    };
    $('inspect-moves').onclick = inspectMoves;
    $('explore-btn').onclick = () => launchExplorer('target');
    if ($('walkthrough-btn')) $('walkthrough-btn').onclick = () => launchExplorer('paper');
  }
  if ($('undo')) $('undo').onclick = () => travel('undo');
  if ($('redo')) $('redo').onclick = () => travel('redo');
}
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
  const row = m => '<li><b>' + esc(m.label) + '</b><br>' + esc(m.reason) + '</li>';
  const blocked = possible.filter(m => !m.allowed);
  const move = chosen();
  const fitPanel = move?.type === 'merge' && analysis.metricRealized ?
    '<h3>Metric contact</h3><p>Try fitting the selected contact while preserving rod lengths and pins. A fitted endpoint gives a candidate geometry for this topological state.</p><button type="button" class="button subtle fit-metric" id="fit-contact">Fit metric contact</button><div id="fit-result" role="status"></div>' :
    '';
  const detail = analysis.metricRealized ? 'Metric infinitesimal DOF (including any permitted rigid-body motion): ' + analysis.dof + '.' : (analysis
    .metricReason || 'The drawing does not realize all current overlaps.');
  dialog('Inspect transformations',
    '<div class="dialog-copy"><p>Suggested moves test complementary contacts and separations of individual permanent site bundles. The state explorer accepts arbitrary target partitions.</p><h3>Available · ' +
    allowed().length + '</h3>' + (allowed().length ? '<ul class="blocked-list">' + allowed().map(row).join('') + '</ul>' :
      '<p>No suggested move is available.</p>') + '<h3>Blocked · ' + blocked.length + '</h3>' + (blocked.length ? '<ul class="blocked-list">' +
      blocked.map(row).join('') + '</ul>' : '<p>Every suggested move passes the current tests.</p>') + '<h3>Rigidity</h3><p>' + analysis.vertices +
    ' collapsed vertices, ' + analysis.edges + ' positive rods, generic rank ' + analysis.rank + ', internal DOF ' + analysis.internalDof + '. ' +
    esc(detail) + '</p>' + fitPanel + '</div>');
  if ($('fit-contact')) $('fit-contact').onclick = async () => {
    const button = $('fit-contact');
    button.disabled = true;
    try {
      const fit = tryMetricContact(model, move);
      const message = fit.message;
      if (fit.status === 'found' && fit.model && updateModel(fit.model)) {
        dialog('Metric contact fitted', '<p class="dialog-copy">' + esc(message) + '</p>');
      } else {
        $('fit-result').textContent = message;
      }
    } catch (error) {
      $('fit-result').textContent = error.message;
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
  const tool = (key, ico, title) => '<button data-tool="' + key + '" class="' + (editTool === key ? 'on' : '') + '" aria-pressed="' + (editTool ===
    key) + '">' + icon(ico) + title + '</button>';
  const pickOptions = '<option value="">Choose an object…</option><optgroup label="Joints">' + model.nodes.map((node, i) => '<option value="n' + i +
      '" ' + (selected === node.id ? 'selected' : '') + '>' + esc(node.id) + (node.domain ? ' · ' + esc(node.domain) : '') + '</option>').join('') +
    '</optgroup><optgroup label="Rods">' + model.edges.map((edge, i) => '<option value="e' + i + '" ' + (edgeSelected === i ? 'selected' : '') + '>' +
      esc(edge.a) + ' — ' + esc(edge.b) + '</option>').join('') + '</optgroup>';
  let props = '';
  if (n) {
    props = '<form id="joint-form" class="editor-box"><h3 class="form-label">Joint ' + esc(n.id) +
      '</h3><label>Domain<input id="domain-value" maxlength="128" value="' + esc(n.domain || '') +
      '" placeholder="e.g. a or a*"></label><label class="inline-check"><input id="pin-value" type="checkbox" ' + (n.pinned ? 'checked' : '') +
      '>Pin joint in metric simulation</label><div class="form-buttons"><button class="button primary">Save joint</button><button id="delete-joint" type="button" class="button subtle danger-button">Delete joint</button></div></form>';
  } else if (e) {
    props = '<form id="rod-form" class="editor-box"><h3 class="form-label">Rod ' + esc(e.a) + ' — ' + esc(e.b) +
      '</h3><label>Rest length<input id="length-value" type="number" step="any" min="0" required value="' + esc(e.length) +
      '"></label><p class="edit-hint">Length zero permanently joins both sites.</p><div class="form-buttons"><button class="button primary">Save rod</button><button id="delete-rod" type="button" class="button subtle danger-button">Delete rod</button></div></form>';
  }
  panel.innerHTML = '<div class="panel-head"><span class="panel-symbol">' + icon('pencil') +
    '</span><h2>Linkage editor</h2></div><p class="panel-copy">' + esc(editorHint()) + '</p><div class="editor-tools">' + tool('select', 'pointer',
      'Select') + tool('add', 'plus', 'Add joint') + tool('link', 'link', 'Add rod') + '<button id="options-btn">' + icon('layers') +
    'Settings</button></div><div class="editor-box"><label>Selected object<select id="object-pick">' + pickOptions + '</select></label></div>' +
    props + statusBlock();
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
    '<form id="settings-form" class="editor-box"><label>Construction name<input required id="name-value" maxlength="240" value="' + esc(model
    .name) + '"></label><label>Current overlap groups<textarea id="group-value" rows="5" spellcheck="false">' + esc(JSON.stringify(model.overlaps,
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
  board.innerHTML = drawDiagram(model, width, height, camera, {
    move: mode === 'simulate' ? chosen() : null,
    selected,
    edgeSelected,
    edit: mode === 'edit',
    groups: analysis.groups
  });
  const note = mode === 'edit' ? editorHint() : !analysis.metricRealized ? 'Schematic state · metric dragging is unavailable' : liveNote || (model
    .nodes.length ? 'Drag a joint to flex the linkage.' : '');
  $('canvas-note').innerHTML = note ? icon(mode === 'edit' ? 'pencil' : analysis.metricRealized ? 'hand' : 'info') + esc(note) : '';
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
    return '<button class="example ' + (current ? 'current' : '') + '" data-example="' + esc(c.id) + '" aria-label="Load ' + esc(c.title) + '">' +
      '<span class="thumb"><svg viewBox="0 0 260 100" aria-hidden="true">' + drawDiagram(c.model, 260, 100, cameraFor(c.model.nodes, 260, 100,
        true), {
        mini: true
      }) + '</svg>' + (current ? '<span class="active-stamp">Loaded</span>' : '') +
      '</span><span class="example-body"><span class="example-source">' + esc(c.figure) + ' · ' + esc(c.category) +
      '</span><span class="example-title">' + esc(c.title) + icon('arrow-up-right') + '</span><span class="example-description">' + esc(c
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
    $('workspace').scrollIntoView({
      behavior: 'smooth'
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
      camera = null;
      zoomFactor = 1;
      renderCanvas();
    }
  }
});
resize.observe($('canvas-frame'));

function setSelected(n) {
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
board.addEventListener('pointerdown', ev => {
  if (!ev.isPrimary || ev.button !== 0 || !camera) return;
  const ji = ev.target.closest('[data-joint]'),
    ei = ev.target.closest('[data-edge]');
  const n = ji ? model.nodes[+ji.dataset.joint] : null;
  if (mode === 'edit' && !n && ei) {
    edgeSelected = Number(ei.dataset.edge);
    selected = null;
    renderPanel();
    renderCanvas();
    return;
  }
  const p = point(ev);
  gesture = {
    id: ev.pointerId,
    node: n?.id,
    start: p,
    last: p,
    oldCamera: {
      ...camera
    },
    original: null,
    dragged: false,
    moved: false
  };
  board.setPointerCapture(ev.pointerId);
});
board.addEventListener('pointermove', ev => {
  if (!gesture || gesture.id !== ev.pointerId) return;
  const g = gesture,
    p = point(ev);
  if (!g.dragged && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 4) return;
  g.dragged = true;
  if (!g.node) {
    if (mode === 'edit' && editTool === 'add') return;
    camera.x = g.oldCamera.x - (p.x - g.start.x) / camera.scale;
    camera.y = g.oldCamera.y - (p.y - g.start.y) / camera.scale;
    renderCanvas();
    return;
  }
  if (mode === 'edit' && editTool !== 'select' || mode === 'simulate' && !analysis.metricRealized) return;
  const n = model.nodes.find(n => n.id === g.node);
  if (!n) return;
  if (!g.original) g.original = snapshot();
  const pos = world(ev);
  if (mode === 'simulate') {
    if (n.pinned) return;
    g.moved = dragJoint(model, n.id, pos.x, pos.y) || g.moved;
  } else {
    // Free redesign moves all permanently coincident sites together and resets incident rest lengths.
    const group = topology({
      ...model,
      overlaps: []
    }).groups.find(g => g.includes(n.id)) || [n.id];
    const dx = pos.x - n.x,
      dy = pos.y - n.y,
      ids = new Set(group);
    model.nodes.forEach(p => {
      if (ids.has(p.id)) {
        p.x += dx;
        p.y += dy;
      }
    });
    const byId = new Map(model.nodes.map(p => [p.id, p]));
    model.edges.forEach(e => {
      if (e.length > 0 && (ids.has(e.a) || ids.has(e.b))) {
        const u = byId.get(e.a),
          v = byId.get(e.b);
        e.length = Math.max(Number.EPSILON, Math.hypot(u.x - v.x, u.y - v.y));
      }
    });
    g.moved = true;
  }
  g.last = p;
  renderCanvas();
});

function endGesture(ev) {
  if (!gesture || gesture.id !== ev.pointerId) return;
  const g = gesture;
  gesture = null;
  if (board.hasPointerCapture(ev.pointerId)) board.releasePointerCapture(ev.pointerId);
  if (g.moved && g.original) {
    pushUndo(g.original);
    modified = true;
    refresh({
      library: true
    });
    persist();
    return;
  }
  if (ev.type === 'pointercancel') return;
  if (g.dragged) {
    if (g.node && mode === 'simulate' && !analysis.metricRealized) toast('The current drawing is schematic. Undo or change its coordinates in Edit.');
    return;
  }
  if (g.node) {
    const n = model.nodes.find(p => p.id === g.node);
    if (n) handleJoint(n);
  } else if (mode === 'edit' && editTool === 'add') addJoint(world(ev));
  else if (mode === 'edit') {
    selected = null;
    edgeSelected = -1;
    pendingLink = null;
    renderPanel();
    renderCanvas();
  }
}
board.addEventListener('pointerup', endGesture);
board.addEventListener('pointercancel', endGesture);
board.addEventListener('keydown', ev => {
  if (!['Enter', ' '].includes(ev.key)) return;
  const target = ev.target.closest('[data-joint]');
  if (target) {
    ev.preventDefault();
    handleJoint(model.nodes[+target.dataset.joint]);
  }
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
      dialog('Link to this state', '<label class="field">Copy this URL<input id="share-url" readonly value="' + esc(url) + '"></label>');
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
    travel(ev.shiftKey ? 'redo' : 'undo');
  }
});
const links = [...document.querySelectorAll('.navlink')];
new IntersectionObserver(entries => {
  for (const e of entries)
    if (e.target.id === 'library') {
      const area = e.isIntersecting && e.boundingClientRect.top < window.innerHeight * .6 ? 'library' : 'workspace';
      links.forEach(a => a.classList.toggle('active', a.dataset.area === area));
    }
}, {
  rootMargin: '0px 0px -30% 0px',
  threshold: [0, .15, .5, 1]
}).observe($('library'));
links.forEach(a => a.onclick = () => links.forEach(b => b.classList.toggle('active', b === a)));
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
