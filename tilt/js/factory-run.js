import { Simulator } from './engine.js';
function canonical(cells) {
  if (!cells.length) return '';
  const points = cells.map((c) => (Array.isArray(c) ? c : [c.x, c.y]));
  const x0 = Math.min(...points.map((c) => c[0])),
    y0 = Math.min(...points.map((c) => c[1]));
  return points
    .map(([x, y]) => [x - x0, y - y0])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .map((c) => c.join(','))
    .join(';');
}
export class FactoryRun {
  constructor(definition) {
    this.def = definition;
    this.key = canonical(definition.target.cells);
    this.snapshots = new Map();
    this.restart();
  }
  restart() {
    this.sim = new Simulator(this.def.board);
    this.t = 0;
    this.products = [];
    this.exitIndex = 0;
  }
  board() {
    return { ...this.def.board, pieces: this.sim.pieces };
  }
  advance() {
    const def = this.def;
    if (this.t >= def.sequence.length) return false;
    const tilt = this.t + 1,
      feed = def.feed;
    if (
      feed &&
      tilt >= feed.firstTilt &&
      (tilt - feed.firstTilt) % feed.every === 0 &&
      (tilt - feed.firstTilt) / feed.every < feed.batches
    )
      this.sim.addPieces(structuredClone(feed.pieces));
    this.sim.tilt(def.sequence[this.t]);
    this.t = tilt;
    for (; this.exitIndex < this.sim.exits.length; this.exitIndex++) {
      const exit = this.sim.exits[this.exitIndex];
      if (exit.output !== 'Product') continue;
      const key = canonical(exit.cells);
      this.products.push({
        tilt,
        key,
        match: key === this.key,
        side: exit.side,
        size: exit.cells.length,
      });
    }
    if (tilt % 24 === 0 && !this.snapshots.has(tilt))
      this.snapshots.set(tilt, {
        pieces: structuredClone(this.sim.pieces),
        products: this.products.slice(),
      });
    return true;
  }
  seekBack(target) {
    if (target >= this.t) return;
    const at = Math.floor(target / 24) * 24,
      s = this.snapshots.get(at);
    if (!s) {
      this.restart();
      return;
    }
    this.sim = new Simulator({ ...this.def.board, pieces: s.pieces, activateOnLoad: false });
    this.t = at;
    this.products = s.products.slice();
    this.exitIndex = 0;
  }
  result() {
    const e = this.def.expected;
    return (
      this.t === this.def.sequence.length &&
      this.products.length === e.count &&
      this.products.every((o, i) => o.match && o.tilt === e.firstTilt + i * e.interval)
    );
  }
}
