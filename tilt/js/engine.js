// Integer lattice, top-left origin, positive y down. Glues are in N,E,S,W order.
const DIRECTIONS = { U: [0, -1, 'N'], R: [1, 0, 'E'], D: [0, 1, 'S'], L: [-1, 0, 'W'] };
const ALIASES = { N: 'U', E: 'R', S: 'D', W: 'L' };
const copy = (value) => structuredClone(value);
const fail = (text) => {
  throw new Error(text);
};

function integer(value, min, max, name) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    fail(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}
export function safeColor(value) {
  let color = String(value ?? '#5487bc')
    .trim()
    .replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(color)) color = [...color].map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(color) ? '#' + color.toLowerCase() : '#5487bc';
}
export function glueLabel(value) {
  const label = String(value ?? '').trim();
  return !label || label === '0' || label.toLowerCase() === 'none' ? '' : label;
}
function uniqueText(value, name) {
  if (typeof value !== 'string' && typeof value !== 'number') fail(`Invalid ${name}.`);
  const str = String(value);
  if (!str.trim() || str.length > 1024) fail(`Invalid ${name}.`);
  return str;
}
function normPieces(pieces, board, ids, occupied) {
  if (!Array.isArray(pieces)) fail('Expected an array of pieces.');
  return pieces.map((piece) => {
    if (!Array.isArray(piece?.cells) || !piece.cells.length) fail('An empty piece cannot be loaded.');
    const cells = piece.cells.map((cell) => {
      if (!cell || typeof cell !== 'object') fail('Invalid tile.');
      const x = integer(cell.x, 0, board.width - 1, 'Tile x');
      const y = integer(cell.y, 0, board.height - 1, 'Tile y');
      const type = String(cell.type ?? '');
      if (!ids.has(type)) fail(`Unknown tile type "${type}".`);
      const loc = y * board.width + x;
      if (occupied.has(loc)) fail(`Two cells overlap at (${x}, ${y}).`);
      occupied.add(loc);
      return { ...cell, x, y, type };
    });
    // Native factory draining can leave disjoint rigid remainders. Preserve the
    // explicit grouping of all inputs, including those legacy states.
    return { ...piece, cells };
  });
}

/** Validate and deep-copy a board. All calls leave the argument untouched. */
export function normalizeBoard(input) {
  if (!input || typeof input !== 'object') fail('Expected a board.');
  const b = copy(input);
  const width = integer(b.width, 1, 65536, 'Width');
  const height = integer(b.height, 1, 65536, 'Height');
  if (width * height > 4194304) fail('Board exceeds the 4,194,304-cell workspace limit.');
  const ids = new Set(),
    occupied = new Set();
  const types = (b.types ?? []).map((type) => {
    const id = uniqueText(type.id, 'tile type identifier');
    if (ids.has(id)) fail(`Duplicate tile type ${id}.`);
    ids.add(id);
    if (type.glues != null && (!Array.isArray(type.glues) || type.glues.length !== 4))
      fail(`Type "${id}" must have four glue faces.`);
    return {
      ...type,
      id,
      name: String(type.name ?? id),
      color: safeColor(type.color),
      glues: Array.from({ length: 4 }, (_, i) => glueLabel(type.glues?.[i])),
    };
  });
  const walls = (b.walls ?? []).map((w) => {
    if (!Array.isArray(w) || w.length !== 2) fail('Invalid wall coordinates.');
    const x = integer(w[0], 0, width - 1, 'Wall x'),
      y = integer(w[1], 0, height - 1, 'Wall y');
    if (occupied.has(y * width + x)) fail(`Duplicate wall at (${x}, ${y}).`);
    occupied.add(y * width + x);
    return [x, y];
  });
  const outputs = (b.outputs ?? []).map((o, i) => {
    const side = String(o.side ?? '').toUpperCase();
    if (!['N', 'E', 'S', 'W'].includes(side)) fail('Output side must be N, E, S, or W.');
    const limit = (side === 'N' || side === 'S' ? width : height) - 1;
    const min = integer(o.min ?? 0, 0, limit, 'Output start');
    const max = integer(o.max ?? limit, min, limit, 'Output end');
    return { ...o, side, min, max, name: String(o.name ?? `Output ${i + 1}`) };
  });
  const glueStrengths = Object.create(null);
  for (const [k, v] of Object.entries(b.glueStrengths ?? {}))
    glueStrengths[k] = integer(v, 0, 1000000, 'Glue strength');
  for (const t of types)
    for (const g of t.glues) if (g && !Object.hasOwn(glueStrengths, g)) glueStrengths[g] = 1;
  const pieces = normPieces(b.pieces ?? [], { width, height }, ids, occupied);
  const boundary = b.boundary ?? 'closed',
    bondMode = b.bondMode ?? 'step';
  if (!['open', 'closed'].includes(boundary)) fail('Unknown boundary behavior.');
  if (!['tilt', 'step'].includes(bondMode)) fail('Unknown glue timing.');
  return {
    ...b,
    width,
    height,
    walls,
    types,
    pieces,
    outputs,
    glueStrengths,
    temperature: integer(b.temperature ?? 1, 1, 1000000, 'Temperature'),
    boundary,
    bondMode,
    nativeBorderDrain: Boolean(b.nativeBorderDrain),
    activateOnLoad: b.activateOnLoad !== false,
  };
}

/** A deterministic synchronous full-tilt simulation. Read .pieces and .exits
 * without modifying them. Use toBoard() for editing; addPieces() for an inlet.
 * step(d) returns whether anything moved (including an exit). tilt(d) returns
 * the number of unit steps on which something moved. Directions: U/R/D/L or
 * N/E/S/W. Exit cell coordinates record the first outside position, except in
 * native border-drain mode, where they record removed in-bounds border cells.
 */
export class Simulator {
  constructor(board) {
    this.board = normalizeBoard(board);
    this.pieces = this.board.pieces;
    this.exits = [];
    this.pendingTerminalBonds = false;
    this.types = new Map(this.board.types.map((t) => [t.id, t]));
    this.width = this.board.width;
    this.height = this.board.height;
    this.stride = this.width + 2;
    // One padded row/column around the board allows a neighbor lookup on any cell.
    this.owner = new Int32Array(this.stride * (this.height + 2));
    this.at = new Array(this.owner.length);
    this.openings = new Map(
      ['N', 'E', 'S', 'W'].map((s) => [s, this.board.outputs.filter((o) => o.side === s)]),
    );
    this.anyGlue = this.board.types.some((t) =>
      t.glues.some((g) => g && this.board.glueStrengths[g] > 0),
    );
    for (const [x, y] of this.board.walls) this.owner[this._key(x, y)] = -1;
    this._index();
    if (this.board.activateOnLoad) this.activateGlues();
  }
  _key(x, y) {
    return (y + 1) * this.stride + x + 1;
  }
  _index() {
    for (let i = 0; i < this.pieces.length; i++)
      for (const c of this.pieces[i].cells) {
        const pos = this._key(c.x, c.y);
        this.owner[pos] = i + 1;
        this.at[pos] = c;
      }
  }
  _erase(c) {
    const pos = this._key(c.x, c.y);
    this.owner[pos] = 0;
    this.at[pos] = undefined;
  }
  _edge(x, y) {
    return x < 0 ? 'W' : x >= this.width ? 'E' : y < 0 ? 'N' : y >= this.height ? 'S' : null;
  }
  _port(side, x, y) {
    const v = side === 'N' || side === 'S' ? x : y;
    return this.openings.get(side).find((o) => o.min <= v && v <= o.max);
  }
  toBoard() {
    const b = { ...this.board, pieces: this.pieces };
    if (this.pendingTerminalBonds) b.activateOnLoad = false;
    return copy(b);
  }
  /** Atomically append validated pieces at an input interface. Full mergers
   * occur immediately in step-bonding mode. Returns the number supplied. */
  addPieces(pieces) {
    const used = new Set();
    for (const p of pieces)
      for (const c of p?.cells ?? []) {
        if (
          c.x >= 0 &&
          c.x < this.width &&
          c.y >= 0 &&
          c.y < this.height &&
          this.owner[this._key(c.x, c.y)] !== 0
        )
          fail(`Inlet occupied at (${c.x}, ${c.y}).`);
      }
    const more = normPieces(copy(pieces), this, this.types, used);
    for (const p of more) this.pieces.push(p);
    this._index();
    if (this.board.bondMode === 'step') this.activateGlues();
    return more.length;
  }
  /** Merge all qualifying contacts to a fixed point. A pair's face strengths
   * add across its entire interface. New components can gain threshold bonds. */
  activateGlues() {
    if (!this.anyGlue || this.pieces.length < 2) return false;
    let changed = false;
    while (this.pieces.length > 1) {
      const n = this.pieces.length,
        temp = this.board.temperature;
      const parent = Int32Array.from({ length: n }, (_, i) => i);
      const totals = temp > 1 ? new Map() : null;
      const root = (i) => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      let joins = 0;
      for (let i = 0; i < n; i++)
        for (const c of this.pieces[i].cells) {
          const sides = this.types.get(c.type).glues,
            pos = this._key(c.x, c.y);
          for (let face = 1; face <= 2; face++) {
            const g = sides[face];
            if (!g) continue;
            const loc = pos + (face === 1 ? 1 : this.stride),
              j = this.owner[loc] - 1;
            if (j < 0 || j === i || this.types.get(this.at[loc].type).glues[(face + 2) % 4] !== g)
              continue;
            let weight = this.board.glueStrengths[g];
            if (!weight) continue;
            if (totals) {
              const key = Math.min(i, j) * n + Math.max(i, j);
              weight += totals.get(key) ?? 0;
              totals.set(key, weight);
            }
            if (weight < temp) continue;
            const a = root(i),
              b = root(j);
            if (a !== b) {
              parent[b] = a;
              joins++;
            }
          }
        }
      if (!joins) return changed;
      changed = true;
      const grouped = new Map();
      for (let i = 0; i < n; i++) {
        const k = root(i),
          p = this.pieces[i];
        if (grouped.has(k)) {
          const base = grouped.get(k);
          for (const c of p.cells) base.cells.push(c);
        } else grouped.set(k, p);
      }
      this.pieces = Array.from(grouped.values());
      this._index();
      if (temp === 1) break;
    }
    return changed;
  }
  _direction(d) {
    const key = String(d).toUpperCase();
    const dir = DIRECTIONS[ALIASES[key] ?? key];
    if (!Array.isArray(dir)) fail('Direction must be U, R, D, or L.');
    return dir;
  }
  _move([dx, dy, side]) {
    const count = this.pieces.length,
      stride = this.stride;
    const stuck = new Uint8Array(count),
      queue = [],
      behind = new Array(count),
      exiting = new Map();
    for (let i = 0; i < count; i++) {
      for (const c of this.pieces[i].cells) {
        const x = c.x + dx,
          y = c.y + dy;
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
          const port = this._port(side, x, y);
          if (this.board.boundary === 'open' || port) {
            if (!exiting.has(i) || port) exiting.set(i, port?.name ?? null);
          } else stuck[i] = 1;
          continue;
        }
        const next = this.owner[this._key(c.x, c.y) + dx + dy * stride];
        if (next === -1) stuck[i] = 1;
        else if (next > 0 && next !== i + 1) (behind[next - 1] ??= []).push(i);
      }
      if (stuck[i]) queue.push(i);
    }
    // Every unmarked piece can translate with all the other unmarked pieces.
    for (let k = 0; k < queue.length; k++)
      for (const i of behind[queue[k]] ?? [])
        if (!stuck[i]) {
          stuck[i] = 1;
          queue.push(i);
        }
    if (queue.length === count) return false;
    for (let i = 0; i < count; i++) if (!stuck[i]) for (const c of this.pieces[i].cells) this._erase(c);
    const kept = [];
    for (let i = 0; i < count; i++) {
      const p = this.pieces[i];
      if (!stuck[i]) {
        for (const c of p.cells) {
          c.x += dx;
          c.y += dy;
        }
        if (exiting.has(i)) {
          this.exits.push({ side, cells: p.cells, output: exiting.get(i) });
          continue;
        }
      }
      kept.push(p);
    }
    this.pieces = kept;
    this._index();
    return true;
  }
  step(d) {
    const moved = this._move(this._direction(d));
    if (this.board.bondMode === 'step') this.activateGlues();
    else if (moved) this.pendingTerminalBonds = true;
    return moved;
  }
  _drainNativeBorders() {
    const survivors = [];
    for (const p of this.pieces) {
      const removed = new Map(),
        remaining = [];
      for (const c of p.cells) {
        const side =
          c.x === 0
            ? 'W'
            : c.x === this.width - 1
              ? 'E'
              : c.y === 0
                ? 'N'
                : c.y === this.height - 1
                  ? 'S'
                  : null;
        if (!side) {
          remaining.push(c);
          continue;
        }
        this._erase(c);
        const name = this._port(side, c.x, c.y)?.name ?? null;
        const id = JSON.stringify([side, name]);
        if (!removed.has(id)) removed.set(id, { side, cells: [], output: name });
        removed.get(id).cells.push(c);
      }
      for (const event of removed.values()) this.exits.push(event);
      if (remaining.length) {
        p.cells = remaining;
        survivors.push(p);
      }
    }
    this.pieces = survivors;
    this._index();
  }
  tilt(d) {
    const dir = this._direction(d);
    let steps = 0;
    while (this._move(dir)) {
      steps++;
      if (this.board.bondMode === 'step') this.activateGlues();
    }
    if (this.board.nativeBorderDrain) this._drainNativeBorders();
    this.activateGlues();
    this.pendingTerminalBonds = false;
    return steps;
  }
}
