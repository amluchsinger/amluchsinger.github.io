import { BoardView } from '../js/board-view.js';
import { Simulator } from '../js/engine.js';
import { makeGate, GATE_SEQUENCE, tunnelSequence } from '../js/related-examples.js';

const byId = (id) => document.getElementById(id);
const titles = { and: 'AND', or: 'OR', majority: 'Majority' };
const rules = {
  and: 'All five inputs must be true.',
  or: 'One or more inputs must be true.',
  majority: 'Three or more inputs must be true.',
};
const arrows = { U: '↑', R: '→', D: '↓', L: '←' };
const dirs = { U: 'up', R: 'right', D: 'down', L: 'left' };
const query = new URLSearchParams(location.search);
let kind = Object.hasOwn(titles, query.get('gate')) ? query.get('gate') : 'majority';
let bits = /^[01]{5}$/.test(query.get('inputs') ?? '')
  ? [...query.get('inputs')].map(Number)
  : [1, 0, 1, 1, 0];
let sim,
  inputBoard,
  index = 0,
  timer = null,
  running = false;
const canvas = byId('gateCanvas'),
  camera = new BoardView(canvas, { padding: 24, outer: '#eaf0e9' });
const rails = byId('portLabels');
const bitButtons = bits.map((_, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  const label = document.createElement('small');
  label.textContent = 'x' + (i + 1);
  const value = document.createElement('span');
  b.append(label, value);
  b.onclick = () => {
    bits[i] = 1 - bits[i];
    resetBoard();
  };
  byId('bitInputs').append(b);
  return { b, value };
});
const clock = [...GATE_SEQUENCE].map((direction) => {
  const item = document.createElement('li');
  item.textContent = arrows[direction];
  item.setAttribute('aria-label', dirs[direction]);
  byId('clock').append(item);
  return item;
});
function stop() {
  clearTimeout(timer);
  timer = null;
  running = false;
}
function prediction() {
  const n = bits.reduce((a, b) => a + b, 0);
  return kind === 'and' ? n === 5 : kind === 'or' ? n > 0 : n >= 3;
}
function renderRails() {
  if (!inputBoard || !camera.scale) return;
  rails.replaceChildren();
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    s = camera.scale;
  const seen = sim.exits.filter((e) => e.output === 'True' || e.output === 'False');
  for (const port of inputBoard.outputs.filter((p) => p.name === 'True' || p.name === 'False')) {
    const label = document.createElement('span');
    label.className = 'port-tag';
    label.textContent = port.name[0];
    label.title = port.name + ' exit';
    label.style.left = w / 2 + ((port.min + port.max + 1) / 2 - camera.cx) * s + 'px';
    label.style.top = Math.max(10, h / 2 - camera.cy * s - 10) + 'px';
    if (seen.some((e) => e.output === port.name)) label.classList.add('selected');
    rails.append(label);
  }
}
function refresh() {
  camera.setBoard(sim.toBoard());
  renderRails();
  for (const btn of document.querySelectorAll('[data-kind]'))
    btn.setAttribute('aria-pressed', String(btn.dataset.kind === kind));
  bitButtons.forEach(({ b, value }, i) => {
    b.setAttribute('aria-pressed', String(!!bits[i]));
    b.setAttribute('aria-label', `Input ${i + 1}: ${bits[i] ? 'true' : 'false'}. Toggle input.`);
    value.textContent = bits[i] ? '1' : '0';
  });
  for (const [i, label] of clock.entries()) {
    label.classList.toggle('done', i < index);
    if (index > 0 && i === index - 1) label.setAttribute('aria-current', 'step');
    else label.removeAttribute('aria-current');
  }
  byId('gateName').textContent = titles[kind] + ' gate';
  byId('stepInfo').textContent = index + ' / ' + GATE_SEQUENCE.length + ' tilts';
  byId('predicted').textContent = prediction() ? 'True' : 'False';
  const contacts = sim.exits.filter((e) => e.output === 'True' || e.output === 'False');
  const actual = contacts.length === 1 ? contacts[0].output : null;
  byId('observed').textContent =
    contacts.length > 1
      ? 'Multiple exits'
      : (actual ?? (index === GATE_SEQUENCE.length ? 'No signal' : 'Pending'));
  byId('observed').dataset.complete = String(!!actual);
  if (index === GATE_SEQUENCE.length) {
    const correct = actual === (prediction() ? 'True' : 'False');
    byId('gateMessage').textContent = correct
      ? 'The output tile exited through the predicted rail.'
      : 'The observed output differs from the prediction.';
  } else byId('gateMessage').textContent = rules[kind];
  byId('runGate').textContent = running
    ? 'Pause'
    : index === GATE_SEQUENCE.length
      ? 'Run again'
      : index
        ? 'Continue'
        : 'Run gate';
  byId('stepGate').disabled = running || index === GATE_SEQUENCE.length;
  byId('resetGate').disabled = !index && !running;
  byId('editGate').href = '../editor/?gate=' + kind + '&inputs=' + bits.join('');
}
function resetBoard() {
  stop();
  inputBoard = makeGate(kind, bits);
  sim = new Simulator(inputBoard);
  index = 0;
  refresh();
}
function advance() {
  if (index === GATE_SEQUENCE.length) return;
  sim.tilt(GATE_SEQUENCE[index]);
  index++;
  if (index === GATE_SEQUENCE.length) stop();
  refresh();
}
function tick() {
  advance();
  if (running) timer = setTimeout(tick, 550);
}
byId('stepGate').onclick = advance;
byId('resetGate').onclick = resetBoard;
byId('runGate').onclick = () => {
  if (running) {
    stop();
    refresh();
    return;
  }
  if (index === GATE_SEQUENCE.length) resetBoard();
  running = true;
  tick();
};
for (const b of document.querySelectorAll('[data-kind]'))
  b.onclick = () => {
    kind = b.dataset.kind;
    resetBoard();
  };
new ResizeObserver(() => {
  requestAnimationFrame(renderRails);
}).observe(canvas);
resetBoard();

function setAddress() {
  const address = byId('address').value;
  byId('addressProgram').textContent = tunnelSequence(address);
  byId('editTunnels').href = '../editor/?address=' + address;
}
byId('address').onchange = setAddress;
setAddress();
