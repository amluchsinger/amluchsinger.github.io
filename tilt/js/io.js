// The native TileConfiguration layout follows TumbleTiles' BoardSize,
// GlueFunction, PreviewTiles, TileData, Commands ordering. Unknown extension
// elements are ignored by the desktop reader. Workbench adds exact group,
// type and dynamics information that the original format cannot represent.
import { normalizeBoard, safeColor, glueLabel } from './engine.js';

const FACES = ['NorthGlue', 'EastGlue', 'SouthGlue', 'WestGlue'];
const SIDES = ['N', 'E', 'S', 'W'];
const MAX_XML = 32 * 1024 * 1024;
const xmlError = (msg) => {
  throw new Error('XML: ' + msg);
};
const escapeXML = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  );

function decode(value) {
  if (!value.includes('&')) return value;
  return value.replace(/&(?:amp;|lt;|gt;|quot;|apos;|#(?:\d+|x[0-9a-fA-F]+);|)/g, (token) => {
    const named = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
    if (Object.hasOwn(named, token)) return named[token];
    if (token === '&') xmlError('Unsupported or malformed entity.');
    const hex = token.startsWith('&#x');
    const code = Number.parseInt(token.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
      xmlError('Invalid character reference.');
    return String.fromCodePoint(code);
  });
}
// Non-resolving, depth-limited XML reader. It runs identically in browsers
// and Node; no entities, includes, scripts or network resources are loaded.
function tree(xml) {
  if (typeof xml !== 'string' || !xml.trim()) xmlError('The file is empty.');
  if (xml.length > MAX_XML) xmlError('File exceeds the 32 MiB import limit.');
  xml = xml.replace(/^\uFEFF/, '');
  const virtual = { tag: '', a: {}, k: [], t: '' },
    stack = [virtual];
  let p = 0,
    nodes = 0;
  const start = /([\w:.-]+)/y;
  const attribute = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  while (p < xml.length) {
    const top = stack[stack.length - 1];
    if (xml[p] !== '<') {
      let end = xml.indexOf('<', p);
      if (end === -1) end = xml.length;
      top.t += decode(xml.slice(p, end));
      p = end;
      continue;
    }
    if (xml.startsWith('<!--', p)) {
      const end = xml.indexOf('-->', p + 4);
      if (end < 0) xmlError('Unclosed comment.');
      p = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', p)) {
      const end = xml.indexOf(']]>', p + 9);
      if (end < 0) xmlError('Unclosed CDATA.');
      top.t += xml.slice(p + 9, end);
      p = end + 3;
      continue;
    }
    if (xml.startsWith('<?', p)) {
      const end = xml.indexOf('?>', p + 2);
      if (end < 0 || !/^<\?xml(?:\s|\?)/i.test(xml.slice(p, p + 8)))
        xmlError('Unsupported processing instruction.');
      p = end + 2;
      continue;
    }
    if (xml.startsWith('<!', p)) xmlError('Document types and external declarations are unsupported.');
    if (xml.startsWith('</', p)) {
      const end = xml.indexOf('>', p + 2);
      if (end < 0 || stack.length < 2 || top.tag !== xml.slice(p + 2, end).trim())
        xmlError('Mismatched closing element.');
      stack.pop();
      p = end + 1;
      continue;
    }
    start.lastIndex = ++p;
    const tag = start.exec(xml);
    if (!tag) xmlError('Invalid element name.');
    p = start.lastIndex;
    const node = { tag: tag[1], a: Object.create(null), k: [], t: '' };
    while (true) {
      attribute.lastIndex = p;
      const match = attribute.exec(xml);
      if (!match) break;
      if (Object.hasOwn(node.a, match[1])) xmlError('Duplicate attribute.');
      node.a[match[1]] = decode(match[2] ?? match[3]);
      p = attribute.lastIndex;
    }
    while (p < xml.length && /\s/.test(xml[p])) p++;
    const single = xml[p] === '/';
    if (single) p++;
    if (xml[p++] !== '>') xmlError('Malformed opening element.');
    top.k.push(node);
    if (++nodes > 1200000 || stack.length > 64) xmlError('File exceeds parser limits.');
    if (!single) stack.push(node);
  }
  if (stack.length !== 1 || virtual.k.length !== 1 || virtual.t.trim())
    xmlError('Expected a single complete XML document.');
  return virtual.k[0];
}
const child = (n, tag) => n?.k.find((c) => c.tag === tag);
const textOf = (n, tag) => child(n, tag)?.t.trim() ?? '';
const prop = (n, k) => n?.a[k];
const logical = (v) => /^(true|1|yes)$/i.test(String(v ?? '').trim());
function num(raw, name) {
  if (raw == null || !/^-?\d+$/.test(String(raw).trim())) xmlError('Missing or invalid ' + name + '.');
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) xmlError('Invalid ' + name + '.');
  return n;
}
function readJSON(n, tag, fallback) {
  const raw = textOf(n, tag);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw, (key, val) =>
      ['__proto__', 'constructor', 'prototype'].includes(key) ? undefined : val,
    );
  } catch {
    xmlError('Invalid ' + tag + ' metadata.');
  }
}

export function parseXML(xml) {
  const root = tree(xml);
  const modern = root.tag === 'TileConfiguration';
  const size = modern ? child(root, 'BoardSize') : root.tag === 'board' ? root : child(root, 'board');
  const data = modern ? child(root, 'TileData') : (child(root, 'tiles') ?? child(size, 'tiles'));
  if (!size || !data) xmlError('Expected a TumbleTiles board with BoardSize and TileData.');
  const width = num(prop(size, 'width'), 'board width'),
    height = num(prop(size, 'height'), 'board height');
  const extension = child(root, 'Workbench');
  const meta = readJSON(extension, 'Metadata', {});
  const groupMeta = readJSON(extension, 'Groups', []);
  const cellMeta = readJSON(extension, 'CellMetadata', {});
  if (!meta || typeof meta !== 'object' || Array.isArray(meta) || !Array.isArray(groupMeta))
    xmlError('Malformed workspace metadata.');
  const types = [],
    ids = new Map(),
    profiles = new Map();
  const strengths = Object.create(null);
  const glueTable = child(root, 'GlueFunction');
  for (const f of glueTable?.k ?? []) {
    const label = prop(child(f, 'Labels'), 'L1');
    if (label) strengths[label] = num(textOf(f, 'Strength'), 'glue strength');
  }
  function appearance(n) {
    const native = n.tag !== 'tile';
    let glues = native ? FACES.map((face) => glueLabel(textOf(n, face))) : ['', '', '', ''];
    if (!native)
      for (const g of n.k.filter((t) => t.tag === 'glue')) {
        const i = SIDES.indexOf(String(g.a.direction ?? '').toUpperCase());
        if (i >= 0) glues[i] = glueLabel(g.a.label);
      }
    const color = safeColor(native ? textOf(n, 'Color') : n.a.color);
    const label = native ? textOf(n, 'Label') : (n.a.name ?? '');
    const concrete = logical(native ? textOf(n, 'Concrete') : n.a.concrete);
    return { color, glues, label, concrete };
  }
  function register(n, look) {
    const explicit = n.a.workbenchType;
    if (explicit && ids.has(explicit)) return explicit;
    const key = JSON.stringify([look.color, look.glues, look.label]);
    if (!explicit && profiles.has(key)) return profiles.get(key);
    let id = explicit ?? 'type-' + (types.length + 1);
    while (ids.has(id)) id += '-';
    const name =
      n.a.workbenchName ?? (look.label && look.label !== '0' ? look.label : 'Tile ' + (types.length + 1));
    const item = { id, name, color: look.color, glues: look.glues };
    types.push(item);
    ids.set(id, item);
    profiles.set(key, id);
    return id;
  }
  const storedTypes = readJSON(extension, 'Types', []);
  if (!Array.isArray(storedTypes)) xmlError('Invalid type palette.');
  for (const t of storedTypes) {
    if (!t || typeof t.id !== 'string' || ids.has(t.id)) xmlError('Invalid or duplicate workspace type.');
    ids.set(t.id, t);
    types.push(t);
  }
  for (const tile of child(root, 'PreviewTiles')?.k ?? []) {
    const look = appearance(tile);
    if (!look.concrete) register(tile, look);
  }
  const walls = [],
    wallTiles = Object.create(null),
    pieces = [],
    groups = new Map();
  for (const t of data.k) {
    if (t.tag !== (modern ? 'Tile' : 'tile')) continue;
    const loc = modern ? child(t, 'Location') : t;
    const x = num(prop(loc, 'x'), 'tile x'),
      y = num(prop(loc, 'y'), 'tile y');
    const look = appearance(t);
    const uid = textOf(t, 'uid'),
      rawName = textOf(t, 'name');
    const extra = {};
    if (uid) extra.uid = uid;
    if (rawName) extra.nativeName = rawName;
    if ((!look.concrete && (child(t, 'Label') || t.a.name != null)) || (look.label && look.label !== '0'))
      extra.nativeLabel = look.label;
    if (look.concrete) {
      walls.push([x, y]);
      if (look.color !== '#686868') extra.color = look.color;
      if (Object.keys(extra).length) wallTiles[x + ',' + y] = extra;
      continue;
    }
    const type = register(t, look);
    const c = { ...(extension ? (cellMeta?.[x + ',' + y] ?? {}) : extra), x, y, type };
    const key = t.a.workbenchPiece;
    if (key == null) {
      pieces.push({ cells: [c] });
      continue;
    }
    const g = num(key, 'piece number');
    if (g < 0 || g > 4194304) xmlError('Piece number out of range.');
    if (!groups.has(g)) {
      const piece = { ...(groupMeta[g] ?? {}), cells: [] };
      pieces.push(piece);
      groups.set(g, piece);
    }
    groups.get(g).cells.push(c);
  }
  // The native XML does not specify runtime toggles. The defaults below
  // match the linked web companion (classic end-of-tilt glue is selectable).
  const commands = root.k
    .filter((n) => n.tag === 'Commands')
    .flatMap((n) =>
      n.k.map((command) => ({
        name: command.a.name ?? '',
        filename: command.a.filename ?? '',
      })),
    );
  return normalizeBoard({
    boundary: 'closed',
    nativeBorderDrain: true,
    bondMode: 'step',
    activateOnLoad: true,
    ...meta,
    width,
    height,
    walls,
    types,
    pieces,
    glueStrengths: strengths,
    ...(Object.keys(wallTiles).length ? { wallTiles } : {}),
    ...(commands.length ? { commands } : {}),
  });
}

export function exportXML(input) {
  const b = normalizeBoard(input),
    types = new Map(b.types.map((t) => [t.id, t]));
  const sections = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<TileConfiguration>',
    `<BoardSize width="${b.width}" height="${b.height}" />`,
    '<GlueFunction>',
  ];
  for (const [g, v] of Object.entries(b.glueStrengths))
    sections.push(`<Function><Labels L1="${escapeXML(g)}" /><Strength>${v}</Strength></Function>`);
  sections.push('</GlueFunction>', '<PreviewTiles>');
  function nativeTile(tag, t, c, solid, group) {
    const attr =
      (solid ? '' : ` workbenchType="${escapeXML(t.id)}" workbenchName="${escapeXML(t.name)}"`) +
      (group == null ? '' : ` workbenchPiece="${group}"`);
    const loc = c ? `<Location x="${c.x}" y="${c.y}" />` : '';
    const faces = FACES.map(
      (name, i) => `<${name}>${escapeXML(t.glues[i] || (solid ? '0' : 'None'))}</${name}>`,
    ).join('');
    const extra =
      (c?.uid ? `<uid>${escapeXML(c.uid)}</uid>` : '') +
      (c?.nativeName ? `<name>${escapeXML(c.nativeName)}</name>` : '');
    const label = c?.nativeLabel ?? (solid ? '0' : t.name);
    return `<${tag}${attr}>${loc}<Color>${t.color.slice(1)}</Color>${faces}<Concrete>${solid ? 'True' : 'False'}</Concrete>${extra}<Label>${escapeXML(label)}</Label></${tag}>`;
  }
  const wall = { color: '#686868', glues: ['', '', '', ''] };
  sections.push(nativeTile('PrevTile', wall, null, true));
  for (const t of b.types) sections.push(nativeTile('PrevTile', t, null, false));
  sections.push('</PreviewTiles>', '<TileData>');
  for (const [x, y] of b.walls) {
    const info = b.wallTiles?.[x + ',' + y] ?? {};
    sections.push(
      nativeTile(
        'Tile',
        { ...wall, color: safeColor(info.color ?? wall.color) },
        { ...info, x, y },
        true,
      ),
    );
  }
  const groups = [],
    cellMetadata = Object.create(null);
  for (let i = 0; i < b.pieces.length; i++) {
    const { cells, ...group } = b.pieces[i];
    groups.push(group);
    for (const c of cells) {
      sections.push(nativeTile('Tile', types.get(c.type), c, false, i));
      const { x, y, type, ...extra } = c;
      if (Object.keys(extra).length) cellMetadata[x + ',' + y] = extra;
    }
  }
  sections.push('</TileData>', '<Commands>');
  for (const cmd of b.commands ?? [])
    sections.push(`<Command name="${escapeXML(cmd.name)}" filename="${escapeXML(cmd.filename)}" />`);
  const { width, height, walls, pieces, types: palette, commands, wallTiles, glueStrengths, ...meta } = b;
  sections.push(
    '</Commands>',
    '<Workbench version="1">',
    `<Metadata>${escapeXML(JSON.stringify(meta))}</Metadata>`,
    `<Types>${escapeXML(JSON.stringify(palette))}</Types>`,
    `<Groups>${escapeXML(JSON.stringify(groups))}</Groups>`,
    `<CellMetadata>${escapeXML(JSON.stringify(cellMetadata))}</CellMetadata>`,
    '</Workbench>',
    '</TileConfiguration>',
  );
  return sections.join('\n');
}

/** Standalone SVG in board-cell coordinates. Explicit fill colors and unit
 * squares preserve the exact geometry at arbitrary vector rendering sizes. */
export function exportSVG(input, { grid = true } = {}) {
  const b = normalizeBoard(input),
    types = new Map(b.types.map((t) => [t.id, t]));
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.width} ${b.height}" width="${b.width * 10}" height="${b.height * 10}" shape-rendering="crispEdges">`,
    '<title>' + escapeXML(b.name ?? 'TumbleTiles board') + '</title>',
    '<rect width="100%" height="100%" fill="#ffffff"/>',
  ];
  if (grid)
    out.push(
      '<defs><pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#d4d7db" stroke-width=".06"/></pattern></defs>',
      '<rect width="100%" height="100%" fill="url(#grid)"/>',
    );
  for (const [x, y] of b.walls)
    out.push(
      `<rect x="${x}" y="${y}" width="1" height="1" fill="${safeColor(b.wallTiles?.[x + ',' + y]?.color ?? '#686868')}"/>`,
    );
  for (let i = 0; i < b.pieces.length; i++) {
    out.push(`<g id="piece-${i}">`);
    for (const c of b.pieces[i].cells)
      out.push(`<rect x="${c.x}" y="${c.y}" width="1" height="1" fill="${types.get(c.type).color}"/>`);
    out.push('</g>');
  }
  out.push('</svg>');
  return out.join('\n');
}
