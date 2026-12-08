// Each object stays in model coordinates. Projection uses a stable camera during a drag.
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
} [char]));
const colors = ['#aa5138', '#39748b', '#8270a4', '#8a6c2e', '#3c8269', '#a84e77'];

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
  const halfWidth = x1 / 2 - x0 / 2, halfHeight = y1 / 2 - y0 / 2;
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
const base = d => (d || '').replace(/\*$/, '');
const symbol = d => (d || '').replace(/'/g, '′').replace(/\*$/, '∗');
export function drawDiagram(model, width, height, camera, options = {}) {
  const {
    mini = false, move, selected, edgeSelected, edit = false, labels = true
  } = options;
  const scale = camera.scale;
  const points = model.nodes.map((n, i) => ({
    ...n,
    index: i,
    px: (n.x - camera.x) * scale + width / 2,
    py: (n.y - camera.y) * scale + height / 2
  }));
  const view = new Map(points.map(n => [n.id, {
    x: n.px,
    y: n.py,
    node: n
  }]));
  // Fan coincident symbols around the common hinge. This makes each site's polarity and edit target visible.
  const coincident = new Map();
  for (const n of points) {
    const key = Math.round(n.px * 10) + '/' + Math.round(n.py * 10);
    if (!coincident.has(key)) coincident.set(key, []);
    coincident.get(key).push(n);
  }
  const fans = [];
  for (const cluster of coincident.values()) {
    if (cluster.length < 2) continue;
    const radius = mini ? 3 : Math.min(24, 6 + cluster.length * 2.3);
    cluster.forEach((n, i) => {
      const angle = 2 * Math.PI * i / cluster.length - Math.PI / 2;
      const pos = view.get(n.id);
      pos.x += Math.cos(angle) * radius;
      pos.y += Math.sin(angle) * radius;
      fans.push(line({
        x: n.px,
        y: n.py
      }, pos, 'stroke="#85a184" stroke-width="' + (mini ? 1 : 2) + '"'));
    });
  }
  const domains = [...new Set(points.filter(n => n.domain).map(n => base(n.domain)))].sort();
  const tint = d => colors[Math.max(0, domains.indexOf(base(d))) % colors.length];
  let out = '';
  model.edges.forEach((edge, i) => {
    const p = view.get(edge.a),
      q = view.get(edge.b);
    if (!p || !q) return;
    const zero = edge.length === 0;
    const highlighted = edgeSelected === i;
    const u = {
        x: p.node.px,
        y: p.node.py
      },
      v = {
        x: q.node.px,
        y: q.node.py
      };
    if (edit && !mini) out += line(u, v, 'stroke="transparent" stroke-width="18" data-edge="' + i + '" class="graph-edge"');
    out += line(u, v, 'pointer-events="none" stroke="' + (highlighted ? '#cb7336' : zero ? '#638772' : '#4b6055') + '" stroke-width="' + (mini ? (
      zero ? 1 : 2.6) : zero ? 2 : 5.0) + '" stroke-linecap="round" ' + (zero ? 'stroke-dasharray="4 4"' : ''));
    if (!mini && !zero) out += line(u, v, 'pointer-events="none" stroke="#849688" opacity=".7" stroke-width="1.1" stroke-linecap="round"');
  });
  for (const group of (options.groups || model.overlaps || [])) {
    if (group.length < 2) continue;
    const anchor = view.get(group[0]);
    if (!anchor) continue;
    for (const id of group.slice(1)) {
      const next = view.get(id);
      if (!next || Math.hypot(next.node.px - anchor.node.px, next.node.py - anchor.node.py) < 1) continue;
      out += line(anchor, next, 'pointer-events="none" stroke="#4d8863" stroke-width="' + (mini ? 1.6 : 2.6) + '" stroke-dasharray="' + (mini ?
        '3 3' : '3 6') + '" stroke-linecap="round"');
    }
    if (!mini)
      for (const id of group) {
        const p = view.get(id);
        if (p) out += circle(p.x, p.y, 12, 'fill="none" stroke="#759770" stroke-width="1.5" opacity=".86"');
      }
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
      out += path('M ' + u.x + ' ' + u.y + ' Q ' + mx + ' ' + my + ' ' + v.x + ' ' + v.y, 'pointer-events="none" fill="none" stroke="' + (move
        .allowed ? tint(u.node.domain) : '#ac6a4c') + '" stroke-width="1.8" stroke-dasharray="4 5" stroke-linecap="round" opacity=".75"');
    }
  }
  out += fans.join('');
  for (const n of points) {
    const p = view.get(n.id),
      x = p.x,
      y = p.y,
      d = n.domain,
      star = d?.endsWith('*');
    const selectedSite = selected === n.id || (!edit && move && (move.a === n.id || move.b === n.id));
    const color = d ? tint(d) : '#53665a';
    const r = mini ? (d ? 3.6 : 2.7) : (d ? 8.8 : 6.2);
    out += '<g ' + (mini ? '' : 'data-joint="' + n.index + '" tabindex="0" role="button" aria-label="Joint ' + esc(n.id) + (d ? ', domain ' + esc(d) :
      ', inert') + '" class="graph-joint"') + '>';
    if (!mini) {
      out += '<title>' + esc(n.id) + (d ? ' · ' + esc(d) : ' · inert hinge') + (n.pinned ? ' · pinned' : '') + '</title>';
      out += circle(x, y, 16, 'fill="transparent"');
      out += circle(x, y, selectedSite ? 16 : 14, 'class="focus-ring" fill="' + (selectedSite ? color : 'none') + '" fill-opacity=".09" stroke="' +
        color + '" stroke-opacity=".34" opacity="' + (selectedSite ? '1' : '0') + '" stroke-width="1"');
    }
    if (n.pinned) out += path('M ' + (x - r - 2) + ' ' + (y + r + 6) + ' L ' + x + ' ' + (y + r - 2) + ' L ' + (x + r + 2) + ' ' + (y + r + 6) + ' Z',
      'fill="#b3bdb3" stroke="#647b68"');
    out += circle(x, y, r, 'fill="' + (d && !star ? color : '#fbfcf5') + '" stroke="' + color + '" stroke-width="' + (mini ? 1.7 : 2.8) + '"');
    if (!d) out += circle(x, y, mini ? 1 : 2, 'fill="#738778"');
    else if (!star && !mini) out += circle(x - 2, y - 2, 1.8, 'fill="#fff" opacity=".32"');
    out += '</g>';
  }
  if (!mini && labels) {
    const boxes = [];
    // Put labels in unoccupied space, with binding domains taking priority.
    for (const n of [...points].sort((a, b) => Number(!!b.domain) - Number(!!a.domain))) {
      if (!n.domain && !edit) continue;
      const p = view.get(n.id),
        text = n.domain ? symbol(n.domain) : n.id;
      const w = Math.max(12, Math.min(120, text.length * (n.domain ? 10 : 7)));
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
        for (const q of view.values())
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
      out += '<text x="' + (p.x + dx) + '" y="' + (p.y + dy) + '" class="graph-label" stroke="#fbfcf5" stroke-width="4" paint-order="stroke" fill="' +
        (n.domain ? tint(n.domain) : '#526658') + '" font-family="' + (n.domain ? 'Georgia, serif' : 'Arial, sans-serif') + '" font-style="' + (n
          .domain ? 'italic' : 'normal') + '" font-size="' + (n.domain ? 21 : 12) + '">' + esc(text) + '</text>';
    }
  }
  if (!points.length && !mini) {
    out +=
      '<text x="50%" y="50%" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" fill="#596b5c">Choose Add joint, then click the canvas.</text>';
  }
  return out;
}
