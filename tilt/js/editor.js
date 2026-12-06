import { Simulator, normalizeBoard } from './engine.js';
import { parseXML, exportXML, exportSVG } from './io.js';
import { BoardView } from './board-view.js';
import { EXAMPLES } from './examples.js';
import {
  RELATED_EXAMPLES,
  makeGate,
  GATE_SEQUENCE,
  makeBitTunnels,
  tunnelSequence,
} from './related-examples.js';

const $ = (id) => document.getElementById(id);
const canvas = $('boardCanvas');
const view = new BoardView(canvas);
const clone = (value) => structuredClone(value);
const STORAGE_KEY = 'tilt.editor.saves.v1';
const TRANSFER_KEY = 'tilt.editor.transfer.v1';
const history = [];
const defaultType = (id, name, color, glue = '') => ({ id, name, color, glues: Array(4).fill(glue) });
const blank = (width = 20, height = 14) => ({
  width,
  height,
  walls: [],
  pieces: [],
  types: [
    defaultType('teal', 'Teal tile', '#168979', 'A'),
    defaultType('amber', 'Amber tile', '#e4a33b'),
    defaultType('blue', 'Blue tile', '#537cb0', 'B'),
  ],
  boundary: 'closed',
  bondMode: 'step',
  temperature: 1,
  outputs: [],
  glueStrengths: { A: 1, B: 1 },
});
let board,
  sim,
  baseline,
  selected,
  tool = 'wall',
  group = null,
  feed = null;
let ticks = 0,
  exits = 0,
  portCounts = new Map(),
  sequenceState = null,
  running = false,
  timer = 0,
  renderPending = false,
  dirty = false;
let wallMap = new Map(),
  pieceMap = new Map(),
  gesture = null,
  editingType = null;
let activeSave = null,
  openRequest = 0,
  regions = [];
const key = (x, y) => y * board.width + x;
const message = (msg, error = false) => {
  $('status').textContent = msg;
  $('status').dataset.error = String(error);
};
function reindex() {
  wallMap = new Map(board.walls.map((p, i) => [key(...p), i]));
  pieceMap = new Map();
  for (const piece of board.pieces) for (const c of piece.cells) pieceMap.set(key(c.x, c.y), piece);
}
function render() {
  renderPending = false;
  view.setBoard(board);
  const n = board.pieces.reduce((sum, p) => sum + p.cells.length, 0);
  $('boardStats').textContent =
    `${board.width} × ${board.height}  ·  ${n.toLocaleString()} tile${n === 1 ? '' : 's'}  ·  ${board.pieces.length.toLocaleString()} piece${board.pieces.length === 1 ? '' : 's'}${ticks || exits ? `  ·  ${ticks} tilt${ticks === 1 ? '' : 's'}  ·  ${exits} exit${exits === 1 ? '' : 's'}` : ''}`;
  if (portCounts.size) {
    const summary = [...portCounts].map(([name, number]) => name + ' ' + number).join(', ');
    $('boardStats').textContent += ' · ' + summary;
  }
  $('undo').disabled = history.length === 0;
  $('reset').disabled = !baseline;
  $('pause').disabled = !running;
  $('run').textContent = running ? 'Running…' : sequenceState ? 'Resume' : 'Run sequence';
  $('run').disabled = running;
}
function scheduleRender() {
  if (!renderPending) {
    renderPending = true;
    requestAnimationFrame(render);
  }
}
function syncInputs() {
  $('boardWidth').value = board.width;
  $('boardHeight').value = board.height;
  $('boundary').value = board.boundary;
  $('bondMode').value = board.bondMode;
  $('temperature').value = board.temperature;
  $('nativeDrain').checked = board.nativeBorderDrain;
  renderPalette();
  renderStrengths();
  render();
}
function renderStrengths() {
  const container = $('strengths');
  container.replaceChildren();
  const labels = new Set(board.types.flatMap((t) => t.glues).filter(Boolean));
  for (const g of labels) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.textContent = g + ' strength';
    input.type = 'number';
    input.min = '0';
    input.max = '1000000';
    input.value = board.glueStrengths[g] ?? 1;
    label.append(input);
    container.append(label);
    input.onchange = () =>
      guard(() => {
        const v = Number(input.value);
        if (!Number.isSafeInteger(v) || v < 0 || v > 1000000) {
          input.value = board.glueStrengths[g] ?? 1;
          throw new Error('Glue strength must be a whole number from 0 to 1,000,000.');
        }
        checkpoint();
        startEdit();
        Object.defineProperty(board.glueStrengths, g, {
          value: v,
          writable: true,
          enumerable: true,
          configurable: true,
        });
        render();
        message('Glue strength updated.');
      });
  }
}
function renderRegions() {
  const select = $('regions');
  select.replaceChildren(new Option('Whole board', ''));
  regions.forEach((r, i) =>
    select.append(new Option(r.name ?? r.label ?? 'Region ' + (i + 1), String(i))),
  );
  select.hidden = !regions.length;
}
$('regions').onchange = () => {
  const v = $('regions').value;
  if (v === '') view.fit();
  else {
    const { x, y, width, height } = regions[Number(v)];
    view.setRegion(x, y, width, height);
  }
};
function finishPiece() {
  group = null;
  $('finishGroup').hidden = true;
  $('groupHint').textContent = 'Paint adjacent tiles, then finish the piece.';
}
function stopRun(clear = false) {
  clearTimeout(timer);
  running = false;
  if (clear) {
    sequenceState = null;
    $('progress').textContent = '';
  }
}
function snapshot() {
  // Board objects after a tilt are independent of the engine. Baselines are
  // immutable while held in history, so large boards share a single baseline.
  return {
    board: clone(board),
    name: $('boardName').value,
    baseline,
    ticks,
    exits,
    portCounts: new Map(portCounts),
    feed,
    save: activeSave,
    sequence: $('sequence').value,
    repeat: $('repeat').value,
  };
}
function checkpoint() {
  history.push(snapshot());
  const limit = board.walls.length + pieceMap.size > 15000 ? 5 : 22;
  if (history.length > limit) history.shift();
}
function startEdit() {
  openRequest++;
  stopRun(true);
  sim = null;
  baseline = null;
  ticks = 0;
  exits = 0;
  portCounts = new Map();
  dirty = true;
}
function load(data, name = 'Untitled board', settings = {}) {
  const normalized = normalizeBoard(data);
  openRequest++;
  if (!normalized.types.length) normalized.types = [defaultType('tile', 'Tile', '#168979')];
  stopRun(true);
  sim = null;
  baseline = null;
  ticks = 0;
  exits = 0;
  portCounts = new Map();
  board = normalized;
  feed = settings.feed ?? settings.injection ?? null;
  activeSave = settings.save ?? null;
  regions = Array.isArray(settings.regions) ? settings.regions : [];
  renderRegions();
  const source =
    typeof settings.source === 'string' && /^https?:\/\//.test(settings.source) ? settings.source : null;
  $('boardSource').hidden = !source;
  if (source) $('boardSource').href = source;
  selected = board.types[0].id;
  finishPiece();
  history.length = 0;
  dirty = false;
  $('boardName').value = name;
  $('sequence').value = sequenceText(settings.sequence ?? 'URDL');
  $('repeat').value = settings.repeat ?? 1;
  reindex();
  syncInputs();
  view.fit();
}
function sequenceText(seq) {
  return Array.isArray(seq) ? seq.join('') : String(seq ?? '');
}
function setTool(value) {
  tool = value;
  canvas.dataset.tool = value;
  for (const btn of document.querySelectorAll('[data-tool]'))
    if (btn !== canvas) btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
}
function renderPalette() {
  const p = $('palette');
  p.replaceChildren();
  for (const type of board.types) {
    const btn = document.createElement('button'),
      swatch = document.createElement('span');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(selected === type.id));
    btn.title = `${type.name} · N/E/S/W: ${type.glues.map((g) => g || '—').join(' / ')}`;
    swatch.className = 'palette-swatch';
    swatch.style.backgroundColor = type.color;
    btn.append(swatch, document.createTextNode(type.name));
    btn.addEventListener('click', () => {
      selected = type.id;
      setTool('tile');
      renderPalette();
    });
    p.append(btn);
  }
}
function openType(edit) {
  editingType = edit ? selected : null;
  const t = board.types.find((t) => t.id === editingType);
  $('typeTitle').textContent = edit ? 'Edit tile type' : 'Add tile type';
  $('typeName').value = t?.name ?? '';
  $('typeColor').value = t?.color ?? '#168979';
  for (const [i, d] of [...'NESW'].entries()) $('glue' + d).value = t?.glues[i] ?? '';
  $('typeDialog').showModal();
  $('typeName').focus();
}
$('typeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('typeName').value.trim();
  if (!name) {
    $('typeName').focus();
    return;
  }
  const id = editingType ?? `type-${crypto.randomUUID?.() ?? Date.now()}`;
  const type = {
    id,
    name,
    color: $('typeColor').value,
    glues: [...'NESW'].map((d) => $('glue' + d).value.trim()),
  };
  checkpoint();
  startEdit();
  if (editingType)
    Object.assign(
      board.types.find((t) => t.id === id),
      type,
    );
  else board.types.push(type);
  for (const g of type.glues)
    if (g && !Object.hasOwn(board.glueStrengths, g))
      Object.defineProperty(board.glueStrengths, g, {
        value: 1,
        writable: true,
        enumerable: true,
        configurable: true,
      });
  selected = id;
  setTool('tile');
  $('typeDialog').close();
  renderPalette();
  renderStrengths();
  render();
  message('Tile type saved.');
});
$('addType').onclick = () => openType(false);
$('editType').onclick = () => openType(true);
$('closeType').onclick = $('cancelType').onclick = () => $('typeDialog').close();
$('rigidGroup').onchange = () => {
  finishPiece();
  if ($('rigidGroup').checked) setTool('tile');
};
$('finishGroup').onclick = () => {
  finishPiece();
  message('Rigid piece finished.');
};
for (const b of document.querySelectorAll('button[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
function beginStroke() {
  if (!gesture.started) {
    checkpoint();
    startEdit();
    gesture.started = true;
  }
}
function paint(x, y) {
  const k = key(x, y),
    wall = wallMap.has(k),
    existing = pieceMap.get(k);
  if (tool === 'wall' && !wall && !existing) {
    beginStroke();
    wallMap.set(k, board.walls.length);
    board.walls.push([x, y]);
  } else if (tool === 'tile' && !wall && !existing) {
    const grouped = $('rigidGroup').checked;
    if (grouped && group && !group.cells.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) === 1)) {
      message('New tiles in a rigid piece must touch an existing tile along an edge.', true);
      return;
    }
    beginStroke();
    const cell = { x, y, type: selected };
    if (grouped && group) group.cells.push(cell);
    else {
      const p = { cells: [cell] };
      board.pieces.push(p);
      if (grouped) group = p;
    }
    pieceMap.set(k, grouped ? group : board.pieces.at(-1));
    if (grouped) {
      $('finishGroup').hidden = false;
      $('groupHint').textContent =
        `${group.cells.length} tile${group.cells.length === 1 ? '' : 's'} in this piece.`;
    }
  } else if (tool === 'erase' && (wall || existing)) {
    beginStroke();
    if (wall) {
      const idx = wallMap.get(k),
        last = board.walls.pop();
      wallMap.delete(k);
      if (idx < board.walls.length) {
        board.walls[idx] = last;
        wallMap.set(key(...last), idx);
      }
    } else {
      if (group === existing) finishPiece();
      board.pieces.splice(board.pieces.indexOf(existing), 1);
      for (const c of existing.cells) pieceMap.delete(key(c.x, c.y));
    }
  } else return;
  scheduleRender();
}
function strokeLine(a, b) {
  if (!a) {
    paint(b.x, b.y);
    return;
  }
  // A four-connected digital line lets strokes create a single rigid piece.
  let x = a.x,
    y = a.y,
    ix = 0,
    iy = 0;
  const dx = Math.abs(b.x - x),
    dy = Math.abs(b.y - y),
    sx = Math.sign(b.x - x),
    sy = Math.sign(b.y - y);
  while (ix < dx || iy < dy) {
    if (iy === dy || (ix < dx && (2 * ix + 1) * dy <= (2 * iy + 1) * dx)) {
      x += sx;
      ix++;
    } else {
      y += sy;
      iy++;
    }
    paint(x, y);
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (gesture || e.button > 1) return;
  canvas.focus({ preventScroll: true });
  e.preventDefault();
  const pan = tool === 'pan' || e.button === 1 || e.altKey;
  gesture = { id: e.pointerId, pan, px: e.clientX, py: e.clientY, last: null, started: false };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.toggle('panning', pan);
  const c = view.cellAt(e.clientX, e.clientY);
  if (c && !pan) {
    paint(c.x, c.y);
    gesture.last = c;
  }
});
canvas.addEventListener('pointermove', (e) => {
  const c = view.cellAt(e.clientX, e.clientY);
  $('coordinate').textContent = c ? `Cell ${c.x}, ${c.y}` : 'Cell —';
  if (!gesture || gesture.id !== e.pointerId) return;
  if (gesture.pan) view.panBy(e.clientX - gesture.px, e.clientY - gesture.py);
  else if (c) strokeLine(gesture.last, c);
  gesture.px = e.clientX;
  gesture.py = e.clientY;
  gesture.last = c;
});
for (const action of ['pointerup', 'pointercancel', 'lostpointercapture'])
  canvas.addEventListener(action, (e) => {
    if (gesture?.id === e.pointerId) {
      gesture = null;
      canvas.classList.remove('panning');
    }
  });
canvas.addEventListener('pointerleave', () => {
  $('coordinate').textContent = 'Cell —';
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      view.zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY);
    }
  },
  { passive: false },
);
$('zoomIn').onclick = () => view.zoomBy(1.4);
$('zoomOut').onclick = () => view.zoomBy(1 / 1.4);
$('fit').onclick = () => {
  $('regions').value = '';
  view.fit();
};
function guard(fn) {
  try {
    return fn();
  } catch (e) {
    message(e.message ?? String(e), true);
    return false;
  }
}
function resizeValues() {
  return { width: Number($('boardWidth').value), height: Number($('boardHeight').value) };
}
$('resize').onclick = () =>
  guard(() => {
    const dims = resizeValues();
    const next = normalizeBoard({ ...board, ...dims });
    checkpoint();
    startEdit();
    board = next;
    finishPiece();
    reindex();
    syncInputs();
    view.fit();
    message('Board resized.');
  });
$('newBoard').onclick = () =>
  guard(() => {
    if (!mayReplace()) return;
    const { width, height } = resizeValues();
    load(blank(width, height));
    message('New board ready.');
  });
function mayReplace() {
  return !dirty || window.confirm('Open a different board and discard unsaved changes?');
}
for (const h of ['boundary', 'bondMode', 'temperature', 'nativeDrain'])
  $(h).onchange = () =>
    guard(() => {
      const opts = {
        boundary: $('boundary').value,
        bondMode: $('bondMode').value,
        temperature: Number($('temperature').value),
        nativeBorderDrain: $('nativeDrain').checked,
      };
      let next;
      try {
        next = normalizeBoard({ ...board, ...opts });
      } catch (e) {
        syncInputs();
        throw e;
      }
      checkpoint();
      startEdit();
      board = next;
      finishPiece();
      reindex();
      syncInputs();
      message('Board rules updated.');
    });
$('boardName').addEventListener('input', () => {
  openRequest++;
  dirty = true;
});
function ensureSim() {
  if (!sim) {
    if (!baseline) baseline = { board: clone(board), ticks, exits, portCounts: new Map(portCounts) };
    sim = new Simulator(board);
  }
}
function perform(direction, mode) {
  ensureSim();
  let moved;
  const oldExitCount = sim.exits.length;
  if (mode === 'step') moved = Number(sim.step(direction));
  else {
    const number = ticks + 1;
    if (feed && number >= feed.firstTilt && feed.every > 0) {
      const index = (number - feed.firstTilt) / feed.every;
      if (Number.isInteger(index) && index < (feed.batches ?? 0)) sim.addPieces(feed.pieces);
    }
    moved = sim.tilt(direction);
    ticks = number;
  }
  exits += sim.exits.length - oldExitCount;
  for (let i = oldExitCount; i < sim.exits.length; i++) {
    const name = sim.exits[i].output;
    if (name) portCounts.set(name, (portCounts.get(name) ?? 0) + 1);
  }
  return moved;
}
function syncEngine() {
  if (sim) {
    board = sim.toBoard();
    reindex();
    dirty = true;
  }
  render();
}
function manual(direction) {
  stopRun(true);
  finishPiece();
  checkpoint();
  const mode = $('moveMode').value;
  try {
    const n = perform(direction, mode);
    message(
      mode === 'step'
        ? `Step ${direction} · ${n ? 'movement' : 'no movement'}.`
        : `Tilt ${direction} · ${n} movement step${n === 1 ? '' : 's'}.`,
    );
  } catch (e) {
    message(e.message, true);
  }
  syncEngine();
}
for (const b of document.querySelectorAll('[data-dir]')) b.onclick = () => manual(b.dataset.dir);
function readSequence() {
  const dirs = $('sequence')
    .value.toUpperCase()
    .replace(/[\s,;<>⟨⟩]+/g, '');
  if (!dirs || /[^URDLNESW]/.test(dirs))
    throw new Error('Enter directions U, R, D, L or compass letters N, E, S, W.');
  const repeat = Number($('repeat').value);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10000)
    throw new Error('Enter a repeat count from 1 to 10,000.');
  return { dirs, at: 0, total: dirs.length * repeat };
}
function runNext() {
  if (!running || !sequenceState) return;
  const s = sequenceState;
  try {
    const dir = s.dirs[s.at % s.dirs.length];
    perform(dir, 'tilt');
    s.at++;
    $('progress').textContent = `${s.at} / ${s.total}`;
    syncEngine();
    if (s.at === s.total) {
      stopRun();
      sequenceState = null;
      render();
      message(`Sequence complete · ${s.total} tilts.`);
    } else timer = setTimeout(runNext, s.total > 64 ? 12 : 95);
  } catch (e) {
    stopRun(true);
    syncEngine();
    message(e.message, true);
  }
}
$('run').onclick = () =>
  guard(() => {
    if (!sequenceState) {
      const pending = readSequence();
      checkpoint();
      sequenceState = pending;
    }
    finishPiece();
    running = true;
    render();
    runNext();
  });
$('pause').onclick = () => {
  stopRun();
  render();
  message('Sequence paused.');
};
for (const id of ['sequence', 'repeat'])
  $(id).addEventListener('input', () => {
    stopRun(true);
    render();
  });
$('reset').onclick = () => {
  if (!baseline) return;
  stopRun(true);
  checkpoint();
  board = clone(baseline.board);
  ticks = baseline.ticks;
  exits = baseline.exits;
  portCounts = new Map(baseline.portCounts);
  baseline = null;
  sim = null;
  dirty = true;
  finishPiece();
  reindex();
  syncInputs();
  message('Restored the board to the start of this run.');
};
$('undo').onclick = () => {
  if (!history.length) return;
  stopRun(true);
  const s = history.pop();
  board = s.board;
  baseline = s.baseline;
  ticks = s.ticks;
  exits = s.exits;
  portCounts = s.portCounts;
  sim = null;
  feed = s.feed;
  activeSave = s.save;
  dirty = true;
  $('boardName').value = s.name;
  $('sequence').value = s.sequence;
  $('repeat').value = s.repeat;
  if (!board.types.some((t) => t.id === selected)) selected = board.types[0].id;
  finishPiece();
  reindex();
  syncInputs();
  message('Last action undone.');
};
document.addEventListener('keydown', (e) => {
  if ($('typeDialog').open || e.target.closest('input,select,textarea,button,a,summary')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    $('undo').click();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const dirs = { ArrowUp: 'U', ArrowRight: 'R', ArrowDown: 'D', ArrowLeft: 'L' };
  if (dirs[e.key]) {
    e.preventDefault();
    manual(dirs[e.key]);
  }
  const shortcuts = { w: 'wall', t: 'tile', e: 'erase', h: 'pan' };
  if (shortcuts[e.key.toLowerCase()]) setTool(shortcuts[e.key.toLowerCase()]);
});
function readSaves() {
  const result = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  return result && typeof result === 'object' && !Array.isArray(result) ? result : {};
}
function populateGallery() {
  const select = $('examples');
  const previous = select.value;
  select.replaceChildren(new Option('Choose a board…', ''));
  const addGroup = (name, items) => {
    if (!items.length) return;
    const g = document.createElement('optgroup');
    g.label = name;
    for (const [label, value] of items) g.append(new Option(label, value));
    select.append(g);
  };
  addGroup(
    'Examples',
    EXAMPLES.map((e) => [e.title, `example:${e.id}`]),
  );
  addGroup(
    'Earlier papers',
    RELATED_EXAMPLES.map((e) => [e.title, `example:${e.id}`]),
  );
  addGroup('Paper factories', [
    ['2 × 2 drop-shape factory', 'factory:drop-2x2'],
    ['4 × 4 horizon factory', 'factory:horizon-4x4'],
    ['3 × 3 column assembly module', 'factory:column-3x3'],
  ]);
  try {
    addGroup(
      'Saved on this device',
      Object.entries(readSaves()).map(([id, s]) => [s.name, `saved:${id}`]),
    );
  } catch {}
  select.value = previous;
}
$('saveLocal').onclick = () =>
  guard(() => {
    const name = $('boardName').value.trim() || 'Untitled board';
    const id = activeSave ?? crypto.randomUUID?.() ?? String(Date.now());
    const saves = readSaves();
    saves[id] = {
      name,
      board,
      sequence: $('sequence').value,
      repeat: Number($('repeat').value),
      feed: remainingFeed(),
      regions,
      updated: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saves));
    activeSave = id;
    dirty = false;
    populateGallery();
    message(`Saved “${name}” on this device.`);
  });
function remainingFeed() {
  if (!feed || !ticks) return feed;
  const spent =
    ticks < feed.firstTilt
      ? 0
      : Math.min(feed.batches, 1 + Math.floor((ticks - feed.firstTilt) / feed.every));
  if (spent >= feed.batches) return null;
  return {
    ...feed,
    firstTilt: feed.firstTilt + spent * feed.every - ticks,
    batches: feed.batches - spent,
  };
}
async function getResponse(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Could not open the board (HTTP ${r.status}).`);
  return r;
}
async function galleryOpen(keyValue, check = true) {
  if (!keyValue) {
    message('Choose a board to open.', true);
    return;
  }
  if (check && !mayReplace()) return;
  const req = ++openRequest;
  const parts = keyValue.split(':'),
    prefix = parts.shift(),
    id = parts.join(':');
  let data,
    name,
    opts = {},
    description = '';
  if (prefix === 'example') {
    const ex = [...EXAMPLES, ...RELATED_EXAMPLES].find((e) => e.id === id);
    if (!ex) throw new Error('Example unavailable.');
    name = ex.title;
    description = ex.description;
    opts = ex;
    if (ex.xml) data = parseXML(await (await getResponse(ex.xml)).text());
    else data = typeof ex.board === 'function' ? ex.board() : ex.board;
  } else if (prefix === 'factory') {
    const { loadFactory } = await import('../factory-data/factories.js');
    const f = await loadFactory(id);
    data = f.board;
    name =
      f.name ?? f.title ?? (id === 'drop-2x2' ? '2 × 2 drop-shape factory' : '4 × 4 horizon factory');
    opts = f;
    description = f.feed
      ? 'Supply enters at the module’s timed input ports.'
      : 'The programmed sequence is loaded below.';
  } else if (prefix === 'saved') {
    const s = readSaves()[id];
    if (!s) throw new Error('Saved board unavailable.');
    data = s.board;
    name = s.name;
    opts = { ...s, save: id };
  } else throw new Error('Unknown board source.');
  if (req !== openRequest) return;
  load(data, name, opts);
  $('examples').value = keyValue;
  message(`Opened ${name}.${description ? ' ' + description : ''}`);
}
$('loadExample').onclick = () => galleryOpen($('examples').value).catch((e) => message(e.message, true));
$('openXml').onclick = () => {
  if (mayReplace()) $('xmlFile').click();
};
$('xmlFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const req = ++openRequest;
  try {
    const b = parseXML(await file.text());
    if (req !== openRequest) return;
    load(b, file.name.replace(/\.xml$/i, '') || 'Imported board');
    message(`Opened ${file.name}.`);
  } catch (err) {
    message(`Could not read XML. ${err.message}`, true);
  } finally {
    $('xmlFile').value = '';
  }
};
function download(format) {
  const svg = format === 'svg',
    data = svg ? exportSVG(board) : exportXML(board);
  const u = URL.createObjectURL(new Blob([data], { type: svg ? 'image/svg+xml' : 'application/xml' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = ($('boardName').value || 'tilt-board').replace(/[\\/:*?"<>|]/g, '-') + '.' + format;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
  setExport(false);
  message(`${format.toUpperCase()} exported.`);
}
function setExport(on) {
  $('exportItems').hidden = !on;
  $('exportToggle').setAttribute('aria-expanded', String(on));
}
$('exportToggle').onclick = () => setExport($('exportItems').hidden);
$('downloadXml').onclick = () => guard(() => download('xml'));
$('downloadSvg').onclick = () => guard(() => download('svg'));
document.addEventListener('click', (e) => {
  if (!e.target.closest('.export-menu')) setExport(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setExport(false);
});
if (matchMedia('(max-width:670px)').matches)
  for (const d of document.querySelectorAll('.side-card')) d.open = false;
load(blank());
populateGallery();
setTool('wall');
const query = new URLSearchParams(location.search);
async function initialBoard() {
  if (query.get('demo') === 'factory' || query.get('transfer') !== null) {
    let transfer;
    try {
      transfer = JSON.parse(sessionStorage.getItem(TRANSFER_KEY) ?? 'null');
    } catch {}
    if (transfer?.board) {
      load(transfer.board, transfer.name ?? 'Factory board', transfer);
      message(
        `Opened ${$('boardName').value}.${feed ? ' Timed inlet active for the transferred fuel supply.' : ''}`,
      );
      return;
    }
    return galleryOpen('factory:drop-2x2', false);
  }
  if (query.has('address')) {
    const address = query.get('address'),
      seq = tunnelSequence(address),
      data = makeBitTunnels();
    load(data, data.name, { sequence: seq, source: data.source });
    message('Loaded address ' + address + '. Run its nine tilts to release the matching square.');
    return;
  }
  if (query.has('gate')) {
    const kind = query.get('gate'),
      bits = query.get('inputs') ?? '10110';
    const data = makeGate(kind, bits);
    load(data, data.name, { sequence: GATE_SEQUENCE, source: data.source });
    message('Opened the Figure 23 gate with inputs ' + bits.split('').join(', ') + '.');
    return;
  }
  if (query.has('example')) return galleryOpen('example:' + query.get('example'), false);
}
initialBoard().catch((e) => message(`Could not open the requested board. ${e.message}`, true));
