import { Simulator } from './engine.js';
import { BoardView } from './board-view.js';
import { exampleBoard } from './examples.js';
const canvas = document.querySelector('#demo-board');
const view = new BoardView(canvas, { padding: 9, outer: '#e9efe3', paper: '#f2f6ec', wall: '#4d6059' });
let sim,
  count = 0,
  animation = 0,
  pending = null;
function reset() {
  cancelAnimationFrame(animation);
  pending = null;
  sim = new Simulator(exampleBoard());
  count = 0;
  document.querySelector('#hero-status').textContent = '15 × 10 grid';
  view.setBoard(sim.toBoard());
}
function tilt(dir) {
  cancelAnimationFrame(animation);
  if (pending) {
    sim.tilt(pending);
    pending = null;
  }
  count++;
  document.querySelector('#hero-status').textContent =
    'Tilt ' + count + ' · ' + { U: 'Up', R: 'Right', D: 'Down', L: 'Left' }[dir];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sim.tilt(dir);
    view.setBoard(sim.toBoard());
    return;
  }
  pending = dir;
  let last = 0;
  function frame(now) {
    if (now - last > 33) {
      last = now;
      const moved = sim.step(dir);
      view.setBoard(sim.toBoard());
      if (!moved) {
        pending = null;
        return;
      }
    }
    animation = requestAnimationFrame(frame);
  }
  animation = requestAnimationFrame(frame);
}
document.querySelectorAll('[data-dir]').forEach((b) => (b.onclick = () => tilt(b.dataset.dir)));
document.querySelector('#demo-reset').onclick = reset;
canvas.addEventListener('keydown', (e) => {
  const dir = { ArrowUp: 'U', ArrowRight: 'R', ArrowDown: 'D', ArrowLeft: 'L' }[e.key];
  if (dir) {
    e.preventDefault();
    tilt(dir);
  }
});
reset();
const art = {
  drop: [
    [[0, 2]],
    [
      [0, 2],
      [1, 2],
    ],
    [
      [0, 2],
      [1, 2],
      [1, 1],
    ],
    [
      [0, 2],
      [1, 2],
      [1, 1],
      [0, 1],
    ],
  ],
  horizon: [
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
      [3, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
      [3, 0],
    ],
  ],
  column: [
    [
      [0, 0],
      [2, 0],
      [2, 1],
      [2, 2],
      [4, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 1],
    ],
  ],
};
for (const el of document.querySelectorAll('[data-art]')) {
  const k = el.dataset.art,
    sets = art[k],
    pitch = 13,
    step = k === 'drop' ? 48 : 95;
  const g = sets
    .map((s, i) => {
      const cells = s
        .map(
          ([x, y]) =>
            '<rect x="' + x * pitch + '" y="' + y * pitch + '" width="12" height="12" rx="1.6"/>',
        )
        .join('');
      const col =
        k === 'horizon' && i === 0 ? '#c76c4e' : k === 'column' && i === 0 ? '#3c7077' : '#147b68';
      return (
        '<g fill="' +
        col +
        '" transform="translate(' +
        (10 + i * step) +
        ' ' +
        (k === 'horizon' ? 5 : 12) +
        ')">' +
        cells +
        '</g>'
      );
    })
    .join('');
  el.innerHTML =
    '<svg viewBox="0 0 ' +
    (k === 'drop' ? 190 : 165) +
    ' 66" height="74" width="' +
    (k === 'drop' ? 200 : 185) +
    '" aria-hidden="true">' +
    g +
    '</svg>';
}
