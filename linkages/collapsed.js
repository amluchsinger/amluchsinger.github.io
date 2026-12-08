import { topology } from './engine.js';
import { esc } from './diagram.js';

// Project each overlap block to its members' centroid, then choose the nearest
// unoccupied grid position. Released joints at identical original coordinates
// always get distinct vertices here. Grid spacing does not encode rod length.
export function collapsedDrawing(model, requested) {
  const { groups } = topology(model, requested);
  const at = new Map(model.nodes.map((n, i) => [n.id, { n, i }]));
  const points = groups.map(ids => {
    const x = ids.reduce((sum, id) => sum + at.get(id).n.x / ids.length, 0);
    const y = ids.reduce((sum, id) => sum + at.get(id).n.y / ids.length, 0);
    return {ids, x, y, label: 'V' + (at.get(ids[0]).i + 1)};
  });
  const bars = model.edges.filter(e => e.length !== 0);
  const width = 600, height = 235;
  const innerWidth = width - 60, innerHeight = height - 56;
  const spacing = Math.min(35, Math.sqrt(innerWidth * innerHeight / Math.max(points.length * 1.3, 1)));
  const cols = 1 + Math.floor(innerWidth / spacing), rows = 1 + Math.floor(innerHeight / spacing);
  const vacant = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      vacant.push({x: width / 2 + (col - (cols - 1) / 2) * spacing,
        y: height / 2 + (row - (rows - 1) / 2) * spacing});
    }
  }
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const xmin = Math.min(...xs), ymin = Math.min(...ys);
  const xspan = Math.max(...xs) - xmin, yspan = Math.max(...ys) - ymin;
  const scale = Math.min(innerWidth / Math.max(xspan, 1), innerHeight / Math.max(yspan, 1));
  const owner = new Map();
  for (const p of points) {
    const x = width / 2 + (p.x - xmin - xspan / 2) * scale;
    const y = height / 2 + (p.y - ymin - yspan / 2) * scale;
    let best = 0, distance = Infinity;
    for (let i = 0; i < vacant.length; i++) {
      const d = Math.hypot(x - vacant[i].x, y - vacant[i].y);
      if (d < distance) {best = i; distance = d;}
    }
    Object.assign(p, vacant.splice(best, 1)[0]);
    for (const id of p.ids) owner.set(id, p);
  }
  const edges = bars.map(({a, b}) => {
    const u = owner.get(a), v = owner.get(b);
    return '<line class="xp-bar" x1="'+u.x+'" y1="'+u.y+'" x2="'+v.x+'" y2="'+v.y+'"/>';
  }).join('');
  const r = spacing * .40;
  const joints = points.map(p => {
    const desc = p.label + ' · ' + p.ids.join(' + ');
    const font = Math.min(r * .98, r * 2.5 / p.label.length);
    return '<g class="xp-vertex'+(p.ids.length > 1 ? ' shared' : '')+'" transform="translate('+p.x+' '+p.y+')">'+
      '<title>'+esc(desc)+'</title><circle r="'+r+'"/><text text-anchor="middle" dominant-baseline="central" font-size="'+font+'">'+p.label+'</text></g>';
  }).join('');
  const count = points.length + (points.length === 1 ? ' vertex' : ' vertices') +
    ' · ' + bars.length + (bars.length === 1 ? ' positive rod' : ' positive rods');
  const svg = '<svg role="img" aria-label="Collapsed graph, '+count+'" viewBox="0 0 600 235" class="xp-drawing xp-graph">'+
    edges+joints+'</svg>';
  const key = '<details class="xp-vertex-key"><summary>Vertex key · '+count+'</summary><dl>'+
    points.map(p => '<div><dt>'+p.label+'</dt><dd>'+esc(p.ids.join(' + '))+'</dd></div>').join('')+'</dl></details>';
  return {svg, key};
}
