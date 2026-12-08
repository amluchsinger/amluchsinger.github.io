import { baseDomain, layoutSites } from './site-layout.js';

// Each object stays in model coordinates. Projection uses a stable camera during a drag.
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
} [char]));
const colors = ['#2563a5', '#b4653c', '#8361a1', '#978040', '#2b8075', '#a64e72'];

export function cameraFor(nodes, width, height, mini = false) {
  if (!nodes.length) return {
    x: 0,
    y: 0,
    scale: 1
  };
  const xs = nodes.map(n => n.x),
    ys = nodes.map(n => n.y);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const usableWidth = width * (mini ? .78 : width < 450 ? .76 : .73);
  const usableHeight = height * (mini ? .70 : .65);
  const halfWidth = x1 / 2 - x0 / 2,
    halfHeight = y1 / 2 - y0 / 2;
  const fit = Math.min(halfWidth ? usableWidth / 2 / halfWidth : Infinity, halfHeight ? usableHeight / 2 / halfHeight : Infinity);
  return {
    x: x0 / 2 + x1 / 2,
    y: y0 / 2 + y1 / 2,
    scale: Number.isFinite(fit) && fit > 0 ? fit : 1
  };
}

export function fromPixel(x, y, w, h, camera) {
  return {
    x: (x - w / 2) / camera.scale + camera.x,
    y: (y - h / 2) / camera.scale + camera.y
  };
}

function circle(x, y, r, attrs) {
  return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" ' + attrs + '/>';
}

function path(d, attrs) {
  return '<path d="' + d + '" ' + attrs + '/>';
}

function line(p, q, attrs) {
  return '<line x1="' + p.x + '" y1="' + p.y + '" x2="' + q.x + '" y2="' + q.y + '" ' + attrs + '/>';
}
export function drawDiagram(model, width, height, camera, options = {}) {
  const {
    mini = false, move, selected, edgeSelected, edit = false, labels = true, snap, suggestion, eligible = []
  } = options;
  const scale = camera.scale;
  const points = model.nodes.map((n, i) => ({
    ...n,
    index: i,
    px: (n.x - camera.x) * scale + width / 2,
    py: (n.y - camera.y) * scale + height / 2
  }));
  const { glyphs, links, view } = layoutSites(model, points, options.groups ?? model.overlaps, mini);
  const domains = [...new Set(points.filter(n => n.domain).map(n => baseDomain(n.domain)))].sort();
  const tint = d => colors[Math.max(0, domains.indexOf(baseDomain(d))) % colors.length];
  let out = '',
    contactTag = '';
  const arms = [];
  const armHandle = (p, q) => {
    if (p.slot.nodes.length < 2 || !options.interactive || mini || edit) return;
    const hx = q.rod.x - p.rod.x, hy = q.rod.y - p.rod.y;
    const len = Math.hypot(hx, hy), end = Math.min(38, len * .4);
    if (end <= 12) return;
    const along = distance => ({ x: p.rod.x + hx * distance / len, y: p.rod.y + hy * distance / len });
    arms.push(line(along(12), along(end), 'data-arm-joint="' + p.node.index +
      '" class="graph-joint" aria-hidden="true" pointer-events="stroke" stroke="transparent" stroke-width="12"'));
  };
  model.edges.forEach((edge, i) => {
    const p = view.get(edge.a), q = view.get(edge.b);
    if (!p || !q) return;
    if (edit && !mini) out += line(p.rod, q.rod, 'stroke="transparent" stroke-width="18" data-edge="' + i + '" class="graph-edge"');
    if (edge.length === 0) return;
    out += line(p.rod, q.rod, 'pointer-events="none" stroke="' + (edgeSelected === i ? '#cb7336' : '#4e667e') +
      '" stroke-width="' + (mini ? 2.6 : 5) + '" stroke-linecap="round"');
    if (!mini) out += line(p.rod, q.rod, 'pointer-events="none" stroke="#aabac9" opacity=".7" stroke-width="1.1" stroke-linecap="round"');
    armHandle(p, q);
    armHandle(q, p);
  });
  for (const pos of view.values()) {
    if (pos.schematic) out += line(pos.rod, pos, 'pointer-events="none" stroke="#6d8e8b" stroke-width="' +
      (mini ? 1.2 : 2) + '" stroke-dasharray="3 4" stroke-linecap="round"');
  }
  for (const [a, b] of links) {
    out += line(a, b, 'data-carrier-link="" pointer-events="none" stroke="#4e667e" stroke-width="' +
      (mini ? 2.2 : 4) + '" stroke-linecap="round"');
  }
  if (move && !mini) {
    const u = view.get(move.a),
      v = view.get(move.b);
    if (u && v) {
      const dx = v.x - u.x,
        dy = v.y - u.y,
        len = Math.hypot(dx, dy);
      const bend = Math.min(len * .18, 30);
      const mx = (u.x + v.x) / 2 + dy / (len || 1) * bend,
        my = (u.y + v.y) / 2 - dx / (len || 1) * bend;
      out += path('M ' + u.x + ' ' + u.y + ' Q ' + mx + ' ' + my + ' ' + v.x + ' ' + v.y, 'pointer-events="none" fill="none" stroke="' + (
          move
          .allowed ? tint(u.node.domain) : '#ac6a4c') +
        '" stroke-width="1.8" stroke-dasharray="4 5" stroke-linecap="round" opacity=".75"');
    }
  }
  if (!mini && !edit && options.interactive) {
    const targets = new Set(eligible);
    if (suggestion) targets.add(suggestion.b);
    for (const id of targets) {
      if (snap?.b === id) continue;
      const pos = view.get(id);
      if (pos) out += circle(pos.x, pos.y, 18,
        'class="target-hint" pointer-events="none" fill="none" stroke="#6893c5" stroke-width="1.5" stroke-dasharray="3 4"');
    }
    if (suggestion) {
      const pos = view.get(suggestion.a);
      if (pos) {
        const lx = Math.min(width - 62, Math.max(4, pos.x - 28));
        const ly = Math.min(height - 40, pos.y + 21);
        out += '<g pointer-events="none" class="drag-hint"><rect x="' + lx + '" y="' + ly +
          '" width="58" height="22" rx="11" fill="#e5effb" stroke="#aec8e3"/><text x="' + (lx + 29) + '" y="' + (ly + 15) +
          '" fill="#2d578a" text-anchor="middle" font-size="11" font-weight="650">Drag me</text></g>';
      }
    }
    if (snap) {
      const pos = view.get(snap.b),
        held = view.get(snap.a);
      if (pos && held) {
        out += '<g data-contact-target="' + esc(snap.b) + '" pointer-events="none">';
        out += line(held, pos, 'stroke="#16805b" stroke-width="3" stroke-dasharray="3 4"');
        out += circle(pos.x, pos.y, 23, 'fill="#72d99f" fill-opacity=".16" stroke="#19835b" stroke-width="2.5"');
        out += circle(pos.x, pos.y, 29, 'fill="none" stroke="#51a77c" stroke-width="1.5"');
        out += '</g>';
        // Place the cue outside the two sites and their labels.
        const minX = Math.min(pos.x, held.x),
          maxX = Math.max(pos.x, held.x);
        const minY = Math.min(pos.y, held.y),
          maxY = Math.max(pos.y, held.y);
        const left = Math.max(4, Math.min(width - 105, (minX + maxX) / 2 - 50));
        const top = minY > 83 ? minY - 71 : Math.min(height - 51, maxY + 44);
        const action = options.keyboard ? 'Enter to bind' : 'Release to bind';
        contactTag = '<g pointer-events="none"><rect x="' + left + '" y="' + top +
          '" width="101" height="24" rx="12" fill="#176745"/><text x="' + (left + 50.5) + '" y="' + (top + 16) +
          '" text-anchor="middle" fill="white" font-size="11" font-weight="700">' + action + '</text></g>';
      }
    }
  }
  out += arms.join('');
  const proxies = [], dotHandles = [];
  const hitTargets = !mini && options.interactive !== false;
  // Paint the opaque interior of a free ring over a passing free dot.
  // Until the state actually binds them, their pixels must not form a bond.
  const paintOrder = [...glyphs].sort((a, b) => Number(a.kind === 'open') - Number(b.kind === 'open'));
  const neighbors = new Set(links.flat());
  for (const slot of paintOrder) {
    const x = slot.x, y = slot.y, color = slot.domain ? tint(slot.domain) : '#4e647b';
    const ringR = mini ? 4.0 : 9.3, dotR = mini ? 2.1 : 5.1;
    const stroke = mini ? 1.3 : 2.2;
    const members = slot.nodes.map(n => n.index).sort((a,b) => a-b).join(' ');
    const desc = slot.description + (slot.nodes.length > 1 ? '. Joints ' + slot.nodes.map(n => n.id).join(', ') : '');
    out += '<g data-site-symbol="' + slot.kind + '" data-members="' + members +
      '" pointer-events="none" aria-label="' + esc(desc) + '"><title>' + esc(desc) + '</title>';
    if (slot.nodes.some(n => n.pinned)) {
      out += path('M ' + (x-ringR-2) + ' ' + (y+ringR+6) + ' L ' + x + ' ' + (y+ringR-2) +
        ' L ' + (x+ringR+2) + ' ' + (y+ringR+6) + ' Z', 'fill="#b3bdb3" stroke="#647b68"');
    }
    const ring = cx => circle(cx, y, ringR, 'data-site-ring="" fill="#fbfcfd" stroke="' + color + '" stroke-width="' + stroke + '"');
    const dot = (cx, radius) => circle(cx, y, radius, 'data-site-dot="" fill="' + color + '"');
    const twoDots = slot.solid.length === 2 && slot.open.length === 1;
    const twoRings = slot.solid.length === 1 && slot.open.length === 2;
    if (twoRings) {
      out += ring(x - ringR * .3) + ring(x + ringR * .3);
    } else if (slot.kind === 'open' || slot.kind === 'bound') {
      out += ring(x);
    }
    if (twoDots) {
      const r = ringR * .34, dx = ringR * .37;
      slot.solid.forEach((node, i) => {
        const cx = x + (i ? dx : -dx);
        out += dot(cx, r);
        if (hitTargets) dotHandles.push(circle(cx, y, r, 'data-dot-joint="' + node.index + '" data-members="' +
          members + '" class="graph-joint" aria-hidden="true" fill="transparent" pointer-events="all"'));
      });
    } else if (slot.kind === 'filled' || slot.kind === 'bound') out += dot(x, twoRings ? dotR * .84 : dotR);
    if (slot.kind === 'hinge') out += circle(x, y, mini ? 2.4 : 4.4, 'fill="#677c90" stroke="#4e647b" stroke-width="1"');
    out += '</g>';
    if (!hitTargets) continue;
    const selectedSite = slot.nodes.some(n => selected === n.id || (!edit && move && (move.a === n.id || move.b === n.id)));
    // Preserve direct keyboard access to each original node while the mouse
    // and touch share a single hit target for the entire composed symbol.
    slot.nodes.forEach((node, i) => {
      const representative = i === 0;
      const hitRadius = neighbors.has(slot) ? 9.4 : 16;
      const name = 'Joint ' + node.id + (node.domain ? ', domain ' + node.domain : ', inert') +
        (node.pinned ? ', pinned' : '') + '. ' + desc;
      let proxy = '<g data-joint="' + node.index + '" tabindex="0" role="button" data-center-x="' + x +
        '" data-center-y="' + y + '" aria-label="' + esc(name) + '" class="graph-joint"><title>' + esc(name) + '</title>';
      proxy += circle(x, y, hitRadius, 'fill="transparent" ' + (representative ? 'data-members="' + members +
        '" pointer-events="all"' : 'pointer-events="none"'));
      proxy += path('M ' + (x-8) + ' ' + (y-13) + ' h -5 v 5 M ' + (x+8) + ' ' + (y-13) +
        ' h 5 v 5 M ' + (x-8) + ' ' + (y+13) + ' h -5 v -5 M ' + (x+8) + ' ' + (y+13) + ' h 5 v -5',
        'class="focus-ring" pointer-events="none" fill="none" stroke="' + color + '" stroke-opacity=".7" opacity="' +
        (selectedSite && representative ? 1 : 0) + '" stroke-width="1.5" stroke-linejoin="round"');
      proxies.push(proxy + '</g>');
    });
  }
  out += proxies.join('') + dotHandles.join('');
  if (!mini && labels) {
    const boxes = [];
    for (const p of [...glyphs].sort((a, b) => Number(!!b.domain) - Number(!!a.domain))) {
      if (!p.domain && !edit) continue;
      const text = p.label || p.nodes[0].id;
      const w = Math.max(12, Math.min(120, text.length * (p.domain ? 10 : 7)));
      const candidates = [
        [14, -13],
        [-w - 13, -13],
        [14, 23],
        [-w - 13, 23],
        [-w / 2, -20],
        [-w / 2, 34],
        [24, 4],
        [-w - 24, 4]
      ];
      const boxCost = ([dx, dy]) => {
        const l = p.x + dx,
          t = p.y + dy - 14,
          r = l + w,
          b = t + 18;
        let cost = 0;
        for (const q of glyphs)
          if (q.x > l - 9 && q.x < r + 9 && q.y > t - 9 && q.y < b + 9) cost += 60;
        for (const box of boxes)
          if (l < box.r && box.l < r && t < box.b && box.t < b) cost += 80;
        if (l < 4 || r > width - 4 || t < 3 || b > height - 3) cost += 100;
        return cost;
      };
      const [dx, dy] = candidates.reduce((best, k) => boxCost(k) < boxCost(best) ? k : best, candidates[0]);
      boxes.push({
        l: p.x + dx,
        t: p.y + dy - 14,
        r: p.x + dx + w,
        b: p.y + dy + 4
      });
      out += '<text x="' + (p.x + dx) + '" y="' + (p.y + dy) +
        '" class="graph-label" stroke="#fbfcfd" stroke-width="4" paint-order="stroke" fill="' +
        (p.domain ? tint(p.domain) : '#526658') + '" font-family="' + (p.domain ? 'Georgia, serif' : 'Arial, sans-serif') +
        '" font-style="' + (p.domain ? 'italic' : 'normal') + '" font-size="' + (p.domain ? 21 : 12) + '">' + esc(text) + '</text>';
    }
  }
  if (!points.length && !mini) {
    out +=
      '<text x="50%" y="50%" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" fill="#596b5c">Choose Add joint, then click the canvas.</text>';
  }
  return out + contactTag;
}
