import {
  loadFactory,
  listFactories,
  URF_TARGETS,
  HORIZON_DEFAULT,
  XMONOTONE_DEFAULT,
  validColumns,
} from '../factory-data/factories.js';
import { makeStagedUrfCase, stageTargets } from '../factory-data/drop-stages.js';
import { FactoryRun } from './factory-run.js';
import { BoardView, navigableCanvas } from './board-view.js';
const $ = (id) => document.getElementById(id),
  create = (tag, cls) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    return el;
  };
const addOpt = (sel, value, label) => {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  sel.append(o);
};
const text = (id, value) => {
  $(id).textContent = value;
};
const registry = listFactories(),
  known = registry.map((f) => f.id),
  params = new URLSearchParams(location.search);
let selection = known.includes(params.get('factory')) ? params.get('factory') : known[0];
let word = URF_TARGETS.some((t) => t.word === params.get('target')) ? params.get('target') : '1112';
let stages = /^[1-4]$/.test(params.get('stages') || '') ? Number(params.get('stages')) : 4;
if (!stageTargets(stages).some((t) => t.word === word)) word = stageTargets(stages).at(-1).word;
let heights = [...HORIZON_DEFAULT],
  columns = structuredClone(XMONOTONE_DEFAULT);
if (/^[1-4](?:,[1-4]){0,3}$/.test(params.get('heights') || ''))
  heights = params.get('heights').split(',').map(Number);
if (/^[0-2][0-2](?:,[0-2][0-2]){2}$/.test(params.get('columns') || '')) {
  const q = params
    .get('columns')
    .split(',')
    .map((s) => Array.from(s, Number));
  if (validColumns(q)) columns = q;
}
let hoppers = params.get('supply') === 'hoppers',
  def,
  run,
  version = 0,
  work = 0,
  playing = false,
  busy = true,
  timer = 0,
  regions = [],
  cellMask = null;
const view = new BoardView($('factory-canvas'), { padding: 9, showPorts: true });
navigableCanvas(view);
function shapeGlyph(points, px = 8, box = null) {
  const wrap = create('span', 'glyph');
  wrap.setAttribute('aria-hidden', 'true');
  const w = box?.[0] || Math.max(...points.map((x) => x[0])) + 1,
    h = box?.[1] || Math.max(...points.map((x) => x[1])) + 1;
  wrap.style.setProperty('--cell', px + 'px');
  wrap.style.gridTemplateColumns = 'repeat(' + w + ',' + px + 'px)';
  const hits = new Set(points.map((p) => p.join(',')));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) wrap.append(create('i', hits.has(x + ',' + y) ? 'on' : ''));
  return wrap;
}
function label(t) {
  const p = create('p', 'field-title');
  p.textContent = t;
  return p;
}
function note(t) {
  const p = create('p', 'field-note');
  p.textContent = t;
  return p;
}
function selectField(parent, title, val, opts, change) {
  const l = create('label');
  l.textContent = title;
  const s = create('select');
  s.setAttribute('aria-label', title);
  opts.forEach(([v, t]) => addOpt(s, v, t));
  s.value = val;
  s.onchange = () => change(s.value);
  l.append(s);
  parent.append(l);
  return s;
}
function makeControls() {
  const host = $('target-controls');
  host.replaceChildren();
  if (selection === known[0]) {
    selectField(
      host,
      'Constructor stages',
      String(stages),
      [1, 2, 3, 4].map((i) => [
        i,
        i + ' ' + (i === 1 ? 'stage' : 'stages') + ' · ' + (136 * i + 4) + ' columns',
      ]),
      (v) => {
        stages = Number(v);
        const allowed = stageTargets(stages);
        if (!allowed.some((t) => t.word === word)) word = allowed.at(-1).word;
        reload();
      },
    );
    host.append(label('Program a target'));
    const grid = create('div', 'options-grid');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Target shape');
    stageTargets(stages).forEach((t) => {
      const b = create('button', 'shape-choice tiny-grid');
      b.type = 'button';
      b.title = t.label;
      b.setAttribute('aria-label', t.label);
      b.setAttribute('aria-pressed', String(t.word === word));
      b.append(shapeGlyph(t.cells, 7, [2, 2]));
      b.onclick = () => {
        word = t.word;
        reload();
      };
      grid.append(b);
    });
    host.append(grid);
  } else if (selection === known[1]) {
    selectField(
      host,
      'Template width',
      String(heights.length),
      [1, 2, 3, 4].map((i) => [i, i + (i === 1 ? ' column' : ' columns')]),
      (v) => {
        heights = Array.from({ length: Number(v) }, (_, i) => heights[i] ?? 2);
        reload();
      },
    );
    host.append(label('Column heights'));
    const row = create('div', 'height-row');
    heights.forEach((v, i) =>
      selectField(
        row,
        'C' + (i + 1),
        String(v),
        [1, 2, 3, 4].map((j) => [j, j]),
        (s) => {
          heights[i] = Number(s);
          reload();
        },
      ),
    );
    host.append(row);
  } else {
    host.append(
      label('Template cells'),
      note('Toggle cells, then apply a connected three-column template that spans all three rows.'),
    );
    cellMask = new Set(
      columns.flatMap(([lo, hi], x) =>
        Array.from({ length: hi - lo + 1 }, (_, j) => x + ',' + (2 - lo - j)),
      ),
    );
    const grid = create('div', 'xpaint');
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 3; x++) {
        const key = x + ',' + y,
          b = create('button', 'shape-cell');
        b.setAttribute('aria-label', 'Column ' + (x + 1) + ', row ' + (y + 1) + ' from top');
        b.setAttribute('aria-pressed', String(cellMask.has(key)));
        b.onclick = () => {
          if (cellMask.has(key)) cellMask.delete(key);
          else cellMask.add(key);
          b.setAttribute('aria-pressed', String(cellMask.has(key)));
        };
        grid.append(b);
      }
    const msg = note('');
    msg.setAttribute('role', 'status');
    const apply = create('button', 'btn');
    apply.textContent = 'Apply template';
    apply.onclick = () => {
      const cs = [0, 1, 2].map((x) => {
        const a = [0, 1, 2].filter((j) => cellMask.has(x + ',' + (2 - j)));
        return [Math.min(...a), Math.max(...a)];
      });
      if (!validColumns(cs) || cs.reduce((n, [lo, hi]) => n + hi - lo + 1, 0) !== cellMask.size) {
        msg.textContent =
          'Each column needs a contiguous interval. Neighbors must overlap, and the template must touch the top and bottom.';
        msg.classList.add('invalid');
        return;
      }
      columns = cs;
      reload();
    };
    host.append(grid, msg, apply);
    const p = create('div');
    p.style.marginTop = '12px';
    selectField(
      p,
      'Upstream supply',
      hoppers ? 'hoppers' : 'ports',
      [
        ['ports', 'Timed input ports'],
        ['hoppers', 'Preloaded column hoppers'],
      ],
      (v) => {
        hoppers = v === 'hoppers';
        reload();
      },
    );
    host.append(p);
  }
}
function setUrl(time = null) {
  const p = new URLSearchParams();
  p.set('factory', selection);
  if (selection === known[0]) {
    p.set('stages', String(stages));
    p.set('target', word);
  }
  if (selection === known[1]) p.set('heights', heights.join(','));
  if (selection === known[2]) {
    p.set('columns', columns.map((c) => c.join('')).join(','));
    if (hoppers) p.set('supply', 'hoppers');
  }
  if (time !== null) p.set('tilt', String(time));
  return location.pathname + '?' + p;
}
function stop() {
  clearTimeout(timer);
  playing = false;
  text('play', run && run.t === def.sequence.length ? 'Replay' : 'Play');
}
function setButtons() {
  for (const id of [
    'step',
    'back',
    'next',
    'verify',
    'play',
    'edit',
    'export-log',
    'reset',
    'restart-top',
    'scrub',
    'share',
  ])
    $(id).disabled = busy || !run;
  if (!busy && run) {
    text('play', run.t === def.sequence.length ? 'Replay' : playing ? 'Pause' : 'Play');
    $('back').disabled = run.t === 0;
    $('step').disabled = run.t === def.sequence.length;
    $('next').disabled = run.t === def.sequence.length;
  }
}
function useRegion() {
  const choice = Number($('region').value);
  if (choice < 0) view.fit();
  else view.setRegion(regions[choice]);
}
function configureBoard() {
  $('legend').replaceChildren();
  for (const t of [
    { name: 'Fixed wall', color: '#475964' },
    ...def.board.types,
    { name: 'Product port', color: '#116b51' },
  ]) {
    const s = create('span', 'legend-item'),
      i = create('i');
    i.style.backgroundColor = t.color;
    s.append(i, document.createTextNode(t.name));
    $('legend').append(s);
  }
  $('region').replaceChildren();
  regions = [...def.regions];
  if (selection === known[0])
    regions.unshift({ name: 'Output close-up', x: def.board.width - 29, y: 78, width: 31, height: 25 });
  if (selection === known[1])
    regions.unshift({ name: 'Product exit', x: 0, y: def.board.height - 36, width: 77, height: 36 });
  addOpt($('region'), '-1', 'Whole board');
  regions.forEach((r, i) => addOpt($('region'), i, r.name));
  $('region').value = selection === known[1] ? '1' : '0';
  view.setBoard(run.board());
  useRegion();
  text('source', def.source);
  text('scene-title', def.name);
  text('fig-label', def.board.width + ' × ' + def.board.height + ' grid');
  $('target-image').replaceChildren(
    shapeGlyph(
      def.target.cells,
      Math.min(12, Math.floor(37 / Math.max(...def.target.cells.map(([x, y]) => Math.max(x, y) + 1)))),
    ),
  );
  text('target-name', def.target.label);
  const scopes = [
    'The executable Figure 8 uses the Figure 7 selector connections, the Figure 3b address bend, and deeper exit pockets. Delayed fuel and a spent-marker trap provide clean startup on the common 2 × 2 board.',
    'The Figure 17 board has open product and waste exits. Its finite Figure 4b hoppers dispense the fuel physically. The input template and reader probes are part of the starting state.',
    'Figure 13c begins with seated, pre-bonded columns. The spacers return in four rotations. This module covers the downstream output stage; the upstream shape reader and intersection stage are separate.',
  ];
  text(
    'scope',
    selection === known[0] && stages < 4
      ? 'This shortened Figure 8 instance has ' +
          stages +
          ' constructor ' +
          (stages === 1 ? 'stage' : 'stages') +
          ' and its outlet immediately follows the final stage. ' +
          scopes[0].replace(' on the common 2 × 2 board', '')
      : scopes[known.indexOf(selection)],
  );
  text(
    'adapter',
    def.adapter
      ? 'The gray registration tab aligns the narrow template. It belongs to the input fixture.'
      : '',
  );
  $('scrub').max = def.sequence.length;
  text('interval', def.expected.interval + ' tilts');
  text(
    'program',
    def.programLength ? def.sequence.slice(0, def.programLength) : def.sequence.slice(0, 4) + ' (repeat)',
  );
  text(
    'program-note',
    def.programLength
      ? 'The first ' +
          def.programLength +
          ' tilts program the selectors. The remaining ' +
          (def.sequence.length - def.programLength) +
          ' tilts repeat URDL.'
      : 'The preloaded board runs the fixed sequence. ' +
          (def.feed
            ? 'The inlet supplies ' +
              def.feed.batches +
              ' prepared column batches, one every ' +
              def.feed.every +
              ' tilts.'
            : 'All moving pieces and fuel start on the board.'),
  );
  text(
    'play-hint',
    'This finite test expects ' +
      def.expected.count +
      ' copies, first at tilt ' +
      def.expected.firstTilt +
      ' and last at tilt ' +
      def.expected.lastTilt +
      '. The preview opens just before the first product. Use Reset to see the initial layout and program.',
  );
}
function render() {
  if (!run) return;
  view.setBoard(run.board());
  const good = run.products.filter((p) => p.match).length,
    latest = run.products.at(-1);
  text('matched', String(good));
  text('wrong', String(run.products.length - good));
  text('last', latest ? 'Tilt ' + latest.tilt : '—');
  const dir = def.sequence[run.t - 1];
  text('counter', run.t + ' / ' + def.sequence.length + ' tilts' + (dir ? ' · ' + dir : ''));
  $('scrub').value = run.t;
  const ph = def.phases.filter((x) => x.at <= run.t).at(-1) || def.phases[0];
  text('phase', ph.title);
  text('phase-desc', ph.description);
  $('recent').replaceChildren(
    ...run.products.slice(-7).map((p) => {
      const s = create('span', p.match ? '' : 'bad');
      s.append(
        shapeGlyph(
          p.key.split(';').map((a) => a.split(',').map(Number)),
          3,
        ),
        document.createTextNode('t' + p.tilt),
      );
      return s;
    }),
  );
  if (run.t === def.sequence.length) {
    text(
      'verdict',
      run.result()
        ? 'Verified. All ' + good + ' exits matched the target cells and expected tilt numbers.'
        : 'Run complete. The observed exit shapes or timings differ from the reference.',
    );
  } else
    text(
      'verdict',
      run.products.length
        ? 'Shapes are compared up to translation at the product port.'
        : 'Waiting for the first product at tilt ' + def.expected.firstTilt + '.',
    );
  setButtons();
}
const yieldFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
async function seek(target, untilProduct = false) {
  const mine = ++work,
    rv = version;
  stop();
  busy = true;
  setButtons();
  target = Math.max(0, Math.min(def.sequence.length, Math.floor(target)));
  run.seekBack(target);
  const count = run.products.length;
  let start = performance.now();
  try {
    while (run.t < target) {
      run.advance();
      if (untilProduct && run.products.length > count) break;
      if (performance.now() - start > 30) {
        $('scrub').value = run.t;
        text('counter', 'Simulating tilt ' + run.t + ' of ' + target);
        await yieldFrame();
        if (mine !== work || rv !== version) return false;
        start = performance.now();
      }
    }
  } catch (e) {
    text('message', 'Run stopped. ' + e.message);
    return false;
  } finally {
    if (mine === work && rv === version) {
      busy = false;
      render();
    }
  }
  return true;
}
function play() {
  if (!run || busy) return;
  if (playing) {
    stop();
    return;
  }
  if (run.t >= def.sequence.length) {
    seek(0).then((ok) => {
      if (ok) play();
    });
    return;
  }
  playing = true;
  text('play', 'Pause');
  function tick() {
    if (!playing || busy) return;
    try {
      run.advance();
      render();
    } catch (e) {
      stop();
      text('message', e.message);
      return;
    }
    if (run.t >= def.sequence.length) {
      stop();
      return;
    }
    timer = setTimeout(tick, 1000 / Number($('speed').value));
  }
  timer = setTimeout(tick, 1000 / Number($('speed').value));
}
async function reload(first = false) {
  const rv = ++version;
  work++;
  stop();
  busy = true;
  setButtons();
  makeControls();
  text('message', 'Loading construction…');
  const opts =
    selection === known[0]
      ? { word }
      : selection === known[1]
        ? { heights: [...heights] }
        : { columns: structuredClone(columns), supply: hoppers ? 'hoppers' : 'ports' };
  try {
    const data =
      selection === known[0] ? await makeStagedUrfCase(stages, word) : await loadFactory(selection, opts);
    if (rv !== version) return;
    def = data;
    run = new FactoryRun(def);
    configureBoard();
    render();
    const supplied = first && params.has('tilt') ? Number(params.get('tilt')) : null;
    const requested =
      supplied !== null && Number.isSafeInteger(supplied)
        ? supplied
        : Math.max(0, def.expected.firstTilt - 5);
    text('message', '');
    const ok = await seek(requested);
    if (!ok || rv !== version) return;
    history.replaceState(null, '', setUrl(supplied !== null ? run.t : null));
    if (supplied === null && !matchMedia('(prefers-reduced-motion: reduce)').matches) play();
  } catch (e) {
    if (rv === version) {
      run = null;
      busy = false;
      setButtons();
      text('scene-title', 'Unable to load this construction');
      text('message', e.message);
    }
  }
}
registry.forEach((f) => addOpt($('which'), f.id, f.name));
$('which').value = selection;
$('which').onchange = (e) => {
  selection = e.target.value;
  reload();
};
$('region').onchange = useRegion;
$('fit').onclick = useRegion;
$('zoom-out').onclick = () => view.zoomBy(0.75);
$('zoom-in').onclick = () => view.zoomBy(1.33);
$('restart-top').onclick = () => seek(0);
$('play').onclick = play;
$('back').onclick = () => seek(run.t - 1);
$('step').onclick = () => seek(run.t + 1);
$('next').onclick = () => seek(def.sequence.length, true);
$('verify').onclick = () => seek(def.sequence.length);
$('reset').onclick = () => {
  seek(0);
  text('message', 'At initialization. Use Play or Step to run the program.');
};
$('scrub').oninput = (e) => seek(Number(e.target.value));
$('share').onclick = async () => {
  stop();
  const url = new URL(setUrl(run.t), location.href).href;
  history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
    text('message', 'Run link copied at tilt ' + run.t + '.');
  } catch {
    text('message', 'Copy the current address to share this exact configuration and tilt.');
  }
};
$('edit').onclick = () => {
  stop();
  try {
    sessionStorage.setItem(
      'tilt.editor.transfer.v1',
      JSON.stringify({
        board: def.board,
        name: def.name,
        sequence: def.sequence,
        programLength: def.programLength,
        feed: def.feed,
        regions: def.regions,
      }),
    );
    location.assign('../editor/?transfer=1');
  } catch (e) {
    text('message', 'Unable to transfer the board. ' + e.message);
  }
};
$('export-log').onclick = () => {
  stop();
  const payload = {
    construction: selection,
    source: def.source,
    options: def.options,
    executedTilts: run.t,
    commands: def.sequence.slice(0, run.t),
    target: def.target,
    expected: def.expected,
    passed: run.t === def.sequence.length ? run.result() : null,
    products: run.products,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = selection + '-run.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
reload(true);
