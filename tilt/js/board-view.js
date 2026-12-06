/** A device-pixel-aware camera for a lattice board. Camera positions use cell units. */
export class BoardView {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.options = options;
    this.scale = 16;
    this.cx = 0;
    this.cy = 0;
    this.fitting = true;
    this.lastW = 0;
    this.lastH = 0;
    this.grid = options.grid !== false;
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(canvas);
    if (options.onCell)
      canvas.addEventListener('click', (e) => {
        const p = this.cellAt(e.clientX, e.clientY);
        if (p) options.onCell(p, e);
      });
  }
  setBoard(board) {
    const isNew = !this.board || board.width !== this.board.width || board.height !== this.board.height;
    this.board = board;
    if (isNew) {
      this.fitting = true;
      this.region = null;
    }
    this.draw();
  }
  fit() {
    this.region = null;
    this.fitting = true;
    this.draw();
  }
  setRegion(x, y, width, height) {
    if (typeof x === 'object') ({ x, y, width, height } = x);
    this.region = { x, y, width, height };
    this.fitting = true;
    this.draw();
  }
  zoomBy(factor, pointX, pointY) {
    if (!this.board || !Number.isFinite(factor) || factor <= 0) return;
    const old = this.scale;
    this.scale = Math.max(0.2, Math.min(150, old * factor));
    this.fitting = false;
    if (Number.isFinite(pointX) && Number.isFinite(pointY)) {
      const r = this.canvas.getBoundingClientRect();
      this.cx += (pointX - r.left - r.width / 2) * (1 / old - 1 / this.scale);
      this.cy += (pointY - r.top - r.height / 2) * (1 / old - 1 / this.scale);
    }
    this.draw();
  }
  panBy(dx, dy) {
    this.fitting = false;
    this.cx -= dx / this.scale;
    this.cy -= dy / this.scale;
    this.draw();
  }
  cellAt(x, y) {
    const r = this.canvas.getBoundingClientRect();
    const pos = {
      x: Math.floor(this.cx + (x - r.left - r.width / 2) / this.scale),
      y: Math.floor(this.cy + (y - r.top - r.height / 2) / this.scale),
    };
    return this.board && pos.x >= 0 && pos.y >= 0 && pos.x < this.board.width && pos.y < this.board.height
      ? pos
      : null;
  }
  draw() {
    const c = this.ctx,
      b = this.board,
      canvas = this.canvas,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = this.options.outer || '#e9efed';
    c.fillRect(0, 0, w, h);
    if (!b) return;
    if (this.fitting) {
      const r = this.region || { x: 0, y: 0, width: b.width, height: b.height },
        pad = this.options.padding ?? 16;
      this.scale = Math.max(0.1, Math.min((w - 2 * pad) / r.width, (h - 2 * pad) / r.height));
      this.cx = r.x + r.width / 2;
      this.cy = r.y + r.height / 2;
    }
    const s = this.scale,
      ox = w / 2 - this.cx * s,
      oy = h / 2 - this.cy * s;
    const x0 = Math.max(0, Math.floor(-ox / s) - 1),
      x1 = Math.min(b.width, Math.ceil((w - ox) / s) + 1);
    const y0 = Math.max(0, Math.floor(-oy / s) - 1),
      y1 = Math.min(b.height, Math.ceil((h - oy) / s) + 1);
    c.fillStyle = this.options.paper || '#f7faf7';
    c.fillRect(ox, oy, b.width * s, b.height * s);
    if (this.grid && s >= 4.5) {
      c.strokeStyle = s > 16 ? '#d7e0dc' : '#e0e7e3';
      c.lineWidth = 0.7;
      c.beginPath();
      for (let x = x0; x <= x1; x++) {
        const px = ox + x * s;
        c.moveTo(px, oy + y0 * s);
        c.lineTo(px, oy + y1 * s);
      }
      for (let y = y0; y <= y1; y++) {
        const py = oy + y * s;
        c.moveTo(ox + x0 * s, py);
        c.lineTo(ox + x1 * s, py);
      }
      c.stroke();
    }
    const visible = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    c.fillStyle = this.options.wall || '#475964';
    const gap = s >= 13 ? Math.min(0.65, s * 0.023) : 0;
    for (const [x, y] of b.walls)
      if (visible(x, y))
        c.fillRect(
          ox + x * s + gap,
          oy + y * s + gap,
          Math.max(1, s - 2 * gap),
          Math.max(1, s - 2 * gap),
        );
    const colors = new Map(b.types.map((t) => [t.id, t.color]));
    for (const p of b.pieces)
      for (const tile of p.cells) {
        let { x, y, type } = tile;
        if (!visible(x, y)) continue;
        const left = ox + x * s,
          top = oy + y * s;
        c.fillStyle = colors.get(type) || '#138776';
        if (s >= 14) {
          const m = s * 0.06;
          c.beginPath();
          c.roundRect(left + m, top + m, s - 2 * m, s - 2 * m, Math.min(s * 0.11, 5));
          c.fill();
          c.fillStyle = 'rgba(255,255,255,.25)';
          c.fillRect(left + 2 * m, top + 1.8 * m, s - 4 * m, Math.max(0.8, s * 0.035));
        } else c.fillRect(left, top, Math.max(1, s), Math.max(1, s));
      }
    c.lineWidth = 1;
    c.strokeStyle = '#a8b7b3';
    c.strokeRect(ox, oy, b.width * s, b.height * s);
    if (this.options.showPorts) {
      c.lineWidth = 3;
      c.strokeStyle = '#116b51';
      for (const port of b.outputs || []) {
        const vertical = port.side === 'E' || port.side === 'W';
        const edge = vertical
          ? ox + (port.side === 'E' ? b.width * s : 0)
          : oy + (port.side === 'S' ? b.height * s : 0);
        const start = (vertical ? oy : ox) + s * port.min;
        const end = (vertical ? oy : ox) + s * (port.max + 1);
        c.beginPath();
        c.moveTo(vertical ? edge : start, vertical ? start : edge);
        c.lineTo(vertical ? edge : end, vertical ? end : edge);
        c.stroke();
      }
    }
  }
  destroy() {
    this.observer.disconnect();
  }
}
export function navigableCanvas(view) {
  const canvas = view.canvas;
  let last = null;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    last = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (last) {
      view.panBy(e.clientX - last[0], e.clientY - last[1]);
      last = [e.clientX, e.clientY];
    }
  });
  canvas.addEventListener('pointerup', () => (last = null));
  canvas.addEventListener('pointercancel', () => (last = null));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      view.zoomBy(Math.exp(-e.deltaY * 0.0018), e.clientX, e.clientY);
    },
    { passive: false },
  );
}
