// Mechanical drag uses Harold Cooper's rigidity-matrix method (x.st/linkages;
// amluchsinger/chemical-linkages, web/linkage.js). For each rod i--j, the
// velocity rows enforce (p_i-p_j)·(v_i-v_j)=0. The orthogonal complement of
// their row space is precisely the upstream solver's velocity nullspace.
// We eliminate coincident vertices, work on the selected component, and
// correct the finite-step length drift after each integration step.

const RANK_EPS = 1e-10;
const GEOM_EPS = 1e-8;

function dot(a,b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]*b[i];
  return sum;
}

function subtract(out,b,factor) {
  for (let i = 0; i < out.length; i++) out[i] -= factor * b[i];
}

// Two passes of modified Gram-Schmidt keep near-redundant rows stable.
// Alongside the row-space basis, solve the linearized equations for a
// minimum-norm drift correction. Exactly redundant bars need no extra row.
function factor(rows, size) {
  const basis = [], correction = new Float64Array(size);
  let maxError = 0;
  for (const {row,residual} of rows) {
    const norm = Math.sqrt(dot(row,row));
    if (norm === 0) continue;
    for (let i = 0; i < size; i++) row[i] /= norm;
    const rhs = residual / norm;
    maxError = Math.max(maxError, Math.abs(rhs));
    const error = rhs - dot(row,correction);
    for (let pass = 0; pass < 2; pass++) {
      for (const q of basis) subtract(row,q,dot(row,q));
    }
    const remainder = Math.sqrt(dot(row,row));
    if (remainder < RANK_EPS) continue;
    for (let i = 0; i < size; i++) row[i] /= remainder;
    subtract(correction,row,-error/remainder);
    basis.push(row);
  }
  return {basis,correction,maxError};
}

function setup(model,groups,touchingPair) {
  const byId = new Map(model.nodes.map(node => [node.id,node]));
  const groupAt = new Map(), points = [], rules = [];
  // Users can work in pixels, nanometers, or meters. Derive coincidence
  // and integration tolerances from the shortest positive bar (or span
  // for a collection of isolated points), independent of drawing units.
  let unit = Infinity;
  for (const edge of model.edges) {
    const a = byId.get(edge.a), b = byId.get(edge.b);
    if (!a || !b) continue;
    const length = edge.length ?? Math.hypot(a.x-b.x,a.y-b.y);
    if (length > 0) unit = Math.min(unit,length);
  }
  if (!Number.isFinite(unit)) {
    const first = model.nodes[0];
    let span = 0;
    for (const n of model.nodes) span = Math.max(span,Math.hypot(n.x-first.x,n.y-first.y));
    unit = span || 1;
  }
  const coincidenceTolerance = GEOM_EPS * unit;
  let reason = '';
  groups.forEach((group,g) => {
    const fixedSite = group.map(id=>byId.get(id)).find(node=>node.pinned);
    const first = fixedSite || byId.get(group[0]);
    points.push([first.x,first.y]);
    for (const id of group) {
      groupAt.set(id,g);
      const n = byId.get(id);
      if (n.pinned && (n.x !== first.x || n.y !== first.y)) reason ||= 'Pinned sites in one overlap occupy different positions.';
      if (Math.hypot(n.x-first.x,n.y-first.y) > coincidenceTolerance) reason ||= 'An overlap is drawn at separate positions.';
    }
    if (fixedSite) rules.push({kind:'pin',indices:[g],x:first.x,y:first.y});
  });

  // A split directly after a topological merge may still be drawn at the
  // old coordinates. It is a diagram until its distinct joints are placed.
  const touching = touchingPair?.map(id => groupAt.get(id));
  for (let i = 0; i < points.length && !reason; i++) {
    for (let j = 0; j < i; j++) {
      // At contact or on the first instant of a displacement, the named
      // groups can coincide while the binding partition is being changed.
      if (touching && ((touching[0] === i && touching[1] === j) || (touching[1] === i && touching[0] === j))) continue;
      if (Math.hypot(points[i][0]-points[j][0],points[i][1]-points[j][1]) < coincidenceTolerance) {
        reason = 'Two distinct overlap groups are drawn at the same position.';
        break;
      }
    }
  }
  for (const e of model.edges) {
    if (e.length === 0) continue;
    const i = groupAt.get(e.a), j = groupAt.get(e.b);
    if (i === undefined || j === undefined) { reason ||= 'A rod refers to a missing joint.'; continue; }
    const actual = Math.hypot(points[i][0]-points[j][0],points[i][1]-points[j][1]);
    const length = e.length ?? actual;
    if (actual === 0 || Math.abs(actual-length) > GEOM_EPS * length) {
      reason ||= 'The drawing does not realize its specified rod lengths.';
    }
    rules.push({kind:'rod',indices:[i,j],length});
  }
  for (const angle of model.angles || []) {
    const ids = [angle.i,angle.j,angle.k].map(id => groupAt.get(id));
    if (ids.some(id => id === undefined)) { reason ||= 'A fixed angle refers to a missing joint.'; continue; }
    const [c,a,b] = ids.map(id => points[id]);
    if (Math.hypot(a[0]-c[0],a[1]-c[1]) < coincidenceTolerance || Math.hypot(b[0]-c[0],b[1]-c[1]) < coincidenceTolerance) {
      reason ||= 'A fixed angle has a zero-length arm.';
    }
    const phase = Math.atan2(b[1]-c[1],b[0]-c[0])-Math.atan2(a[1]-c[1],a[0]-c[0]);
    rules.push({kind:'angle',indices:ids,phase});
  }
  return {points,rules,groupAt,reason,unit};
}

function equations(p,rules, sparse = false) {
  const rows = [];
  function add(entries,residual) {
    if (sparse) {
      // Rows have at most six scalar entries. The metric setup rules out
      // zero-length arms and contracted positive rods.
      const slots = [], coeffs = [];
      for (const [i,x,y] of entries) {
        if (x) { slots.push(2*i); coeffs.push(x); }
        if (y) { slots.push(2*i+1); coeffs.push(y); }
      }
      const norm = Math.sqrt(dot(coeffs,coeffs));
      if (norm) rows.push({slots,coeffs:coeffs.map(v => v/norm),rhs:residual/norm});
    } else {
      const row = new Float64Array(p.length);
      for (const [i,x,y] of entries) {
        row[2*i] += x;
        row[2*i+1] += y;
      }
      rows.push({row,residual});
    }
  }
  for (const rule of rules) {
    const [i,j,k] = rule.indices;
    const x = p[2*i], y = p[2*i+1];
    if (rule.kind === 'pin') {
      add([[i,1,0]],rule.x-x);
      add([[i,0,1]],rule.y-y);
    } else if (rule.kind === 'rod') {
      const dx = x-p[2*j], dy = y-p[2*j+1];
      const length = Math.hypot(dx,dy);
      if (length === 0) continue;
      add([[i,dx/length,dy/length],[j,-dx/length,-dy/length]],rule.length-length);
    } else {
      // Differentiate the signed angle rather than its cosine, so a straight
      // fixed joint retains its constraint even at exactly 180 degrees.
      const ax = p[2*j]-x, ay = p[2*j+1]-y, bx = p[2*k]-x, by = p[2*k+1]-y;
      const al = ax*ax+ay*ay, bl = bx*bx+by*by;
      if (!al || !bl) continue;
      const jx = ay/al, jy = -ax/al, kx = -by/bl, ky = bx/bl;
      const error = rule.phase - (Math.atan2(by,bx)-Math.atan2(ay,ax));
      add([[j,jx,jy],[k,kx,ky],[i,-jx-kx,-jy-ky]],Math.atan2(Math.sin(error),Math.cos(error)));
    }
  }
  return rows;
}

// Rank alone does not require constructing an orthogonal projector. Mechanical
// rows initially have at most six entries. Keep sparse supports through forward
// elimination, choosing the largest surviving coefficient as the next pivot.
function matrixRank(rows) {
  const pivots = [];
  for (const {row} of rows) {
    let originalMax = 0;
    for (const value of row) originalMax = Math.max(originalMax,Math.abs(value));
    if (!originalMax) continue;
    for (const {column,entries} of pivots) {
      const scale = row[column];
      if (scale === 0) continue;
      row[column] = 0;
      for (const [i,x] of entries) row[i] -= scale*x;
    }
    let column = 0, max = 0;
    for (let i = 0; i < row.length; i++) {
      if (Math.abs(row[i]) > max) { max = Math.abs(row[i]); column = i; }
    }
    if (max <= RANK_EPS * originalMax) continue;
    const pivot = row[column], entries = [];
    for (let i = 0; i < row.length; i++) {
      if (i !== column && row[i] !== 0) entries.push([i,row[i]/pivot]);
    }
    pivots.push({column,entries});
  }
  return pivots.length;
}

export function metricInfo(model,groups) {
  const {points,rules,reason} = setup(model,groups);
  if (reason) return {metricRealized:false,metricReason:reason,metricRank:null,dof:null};
  const p = points.flat(), rank = matrixRank(equations(p,rules));
  return {metricRealized:true,metricReason:'',metricRank:rank,dof:p.length-rank};
}

function localComponent(world,selected,partner) {
  const adjacency = world.points.map(() => new Set());
  for (const {indices} of world.rules) {
    for (const g of indices) {
      adjacency[indices[0]].add(g);
      adjacency[g].add(indices[0]);
    }
  }
  const vertices = partner === undefined || partner === selected ? [selected] : [selected,partner];
  const map = new Map(vertices.map((value,i) => [value,i]));
  for (let i = 0; i < vertices.length; i++) {
    for (const neighbor of adjacency[vertices[i]]) {
      if (map.has(neighbor)) continue;
      map.set(neighbor,vertices.length);
      vertices.push(neighbor);
    }
  }
  return {
    vertices,
    p:vertices.flatMap(g => world.points[g]),
    rules:world.rules.filter(r => map.has(r.indices[0]))
                    .map(r => ({...r,indices:r.indices.map(g => map.get(g))}))
  };
}

// For a large connected component, use matrix-vector products with the same
// rigidity matrix. CG on R^T R with a right-hand side in range(R^T) and a
// zero initial iterate produces the minimum-norm solution in that range.
// This lets us project just the two cursor axes without forming a dense basis.
function normalProduct(rows,v,out) {
  out.fill(0);
  for (const {slots,coeffs} of rows) {
    let s = 0;
    for (let i = 0; i < slots.length; i++) s += coeffs[i]*v[slots[i]];
    if (s) for (let i = 0; i < slots.length; i++) out[slots[i]] += s*coeffs[i];
  }
}

function minimumNorm(rows,rhs) {
  const x = new Float64Array(rhs.length), r = rhs.slice(), dir = rhs.slice();
  const product = new Float64Array(rhs.length);
  let residual = dot(r,r);
  const tolerance = Math.max(Number.MIN_VALUE,residual*1e-22);
  for (let step = 0; step < Math.min(rhs.length*2,600) && residual > tolerance; step++) {
    normalProduct(rows,dir,product);
    const curvature = dot(dir,product);
    if (!(curvature > 0)) break;
    const alpha = residual/curvature;
    subtract(x,dir,-alpha);
    subtract(r,product,alpha);
    const next = dot(r,r), beta = next/residual;
    for (let i = 0; i < dir.length; i++) dir[i] = r[i]+beta*dir[i];
    residual = next;
  }
  return x;
}

function cursorAxes(p,rules,relative = false) {
  const ex = new Float64Array(p.length), ey = new Float64Array(p.length);
  ex[0] = ey[1] = 1;
  if (relative) ex[2] = ey[3] = -1;
  if (p.length < 96) {
    const {basis} = factor(equations(p,rules),p.length);
    for (const q of basis) {
      subtract(ex,q,q[0] - (relative ? q[2] : 0));
      subtract(ey,q,q[1] - (relative ? q[3] : 0));
    }
  } else {
    const rows = equations(p,rules,true), rhs = new Float64Array(p.length);
    for (const axis of [ex,ey]) {
      normalProduct(rows,axis,rhs);
      subtract(axis,minimumNorm(rows,rhs),1);
    }
  }
  return [ex,ey];
}

// Restrict the cursor velocity to the attainable tangent directions at the
// selected joint (the first coordinate pair of this local component).
function cursorVelocity(ex,ey,dx,dy,relative = false) {
  // Pseudoinverse of the 2x2 block E P E^T, with P the nullspace projector.
  const a = ex[0] - (relative ? ex[2] : 0), c = ey[1] - (relative ? ey[3] : 0);
  const b = (ex[1]+ey[0] - (relative ? ex[3]+ey[2] : 0))/2;
  const phase = Math.atan2(2*b,a-c)/2;
  const u = Math.cos(phase), v = Math.sin(phase);
  const spread = Math.hypot(a-c,2*b);
  const major = (a+c+spread)/2, minor = (a+c-spread)/2;
  const s = major > RANK_EPS ? (u*dx+v*dy)/major : 0;
  const t = minor > RANK_EPS ? (-v*dx+u*dy)/minor : 0;
  const vx = u*s-v*t, vy = v*s+u*t;
  return ex.map((entry,i) => entry*vx + ey[i]*vy);
}

function correctedTrial(p,delta,scale,rules,tolerance) {
  const trial = p.map((value,i) => value + scale*delta[i]);
  for (let i = 0; i < 10; i++) {
    const rows = equations(trial,rules,true);
    let maxError = 0;
    for (const {rhs} of rows) maxError = Math.max(maxError,Math.abs(rhs));
    if (!Number.isFinite(maxError)) return null;
    if (maxError <= tolerance) return trial;
    let correction;
    if (trial.length < 96) {
      correction = factor(equations(trial,rules),trial.length).correction;
    } else {
      const right = new Float64Array(trial.length);
      for (const {slots,coeffs,rhs} of rows) {
        for (let j = 0; j < slots.length; j++) right[slots[j]] += coeffs[j]*rhs;
      }
      correction = minimumNorm(rows,right);
    }
    for (let j = 0; j < trial.length; j++) trial[j] += correction[j];
    if (trial.some(value => !Number.isFinite(value))) return null;
  }
  return null;
}

function writePoints(model,groups,vertices,p) {
  const byId = new Map(model.nodes.map(n => [n.id,n]));
  vertices.forEach((g,local) => {
    for (const id of groups[g]) {
      const node = byId.get(id);
      if (!node.pinned) { node.x = p[2*local]; node.y = p[2*local+1]; }
    }
  });
}

// A mechanical drag may pass through other sites. Its saved endpoint still has
// to realize the current partition. Check candidate endpoints during stepping,
// so an unbound exact collision cannot leave the handle stuck on pointer-up.
function hasUnassignedCoincidence(world,vertices) {
  const local = new Map(vertices.map((v,i) => [v,i]));
  const tolerance = GEOM_EPS*world.unit;
  const positions = world.points.map(p=>[...p]);
  return trial => {
    for (const [index,i] of local) {
      positions[index][0]=trial[2*i];
      positions[index][1]=trial[2*i+1];
    }
    for (const i of vertices) {
      const [x,y]=positions[i];
      for (let j=0;j<positions.length;j++) {
        if (i === j || (j>i && local.has(j))) continue;
        const dx=positions[j][0]-x, dy=positions[j][1]-y;
        if (Math.abs(dx)<tolerance && Math.abs(dy)<tolerance && Math.hypot(dx,dy)<tolerance) return true;
      }
    }
    return false;
  };
}

export function moveMetricJoint(model,groups,id,x,y,options={}) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const world = setup(model,groups,options.touchingPair), selected = world.groupAt.get(id);
  if (world.reason || selected === undefined) return false;
  const anchor = world.groupAt.get(options.anchor);
  if (anchor !== undefined && anchor !== selected && !world.rules.some(r => r.kind === 'pin' && r.indices[0] === anchor)) {
    world.rules.push({kind:'pin',indices:[anchor],x:world.points[anchor][0],y:world.points[anchor][1]});
  }
  const {p,rules,vertices} = localComponent(world,selected);
  const collides = hasUnassignedCoincidence(world,vertices);
  if (rules.some(r => r.kind === 'pin' && r.indices[0] === 0)) return false;

  let smallestRod = Infinity;
  for (const r of rules) if (r.kind === 'rod') smallestRod = Math.min(smallestRod,r.length);
  const maxStep = Number.isFinite(smallestRod) ? smallestRod * 0.08 : Infinity;
  const tolerance = 1e-10 * (Number.isFinite(smallestRod) ? smallestRod : world.unit);
  let moved = false;
  for (let step = 0; step < 10; step++) {
    const dx = x-p[0], dy = y-p[1], oldDistance = Math.hypot(dx,dy);
    if (oldDistance <= tolerance) break;
    const [ex,ey] = cursorAxes(p,rules);
    const delta = cursorVelocity(ex,ey,dx,dy);
    let largest = 0;
    for (let i = 0; i < p.length; i += 2) largest = Math.max(largest,Math.hypot(delta[i],delta[i+1]));
    if (largest < tolerance) break;
    let scale = Math.min(1,maxStep/largest);
    let next = null;
    for (let attempt = 0; attempt < 5; attempt++,scale /= 2) {
      let trial = correctedTrial(p,delta,scale,rules,tolerance);
      if (trial && collides(trial)) {
        // Landing a little short keeps incompatible joints distinct even if
        // the pointer is centered exactly on the other joint.
        trial = correctedTrial(p,delta,scale*(1-1e-5),rules,tolerance);
        if (trial && collides(trial)) trial = null;
      }
      if (trial && Math.hypot(x-trial[0],y-trial[1])+tolerance < oldDistance) { next = trial; break; }
    }
    if (!next) break;
    for (let i = 0; i < p.length; i++) p[i] = next[i];
    moved = true;
  }
  if (!moved) return false;
  writePoints(model,groups,vertices,p);
  return true;
}

function concise(value) {
  return value === 0 ? '0' : value.toPrecision(3);
}

// Close a pair using their *relative* velocity, so neither endpoint must be
// artificially pinned. Finite steps approximate a path through one branch of
// the constraint manifold, but only the endpoint is checked. No reachability
// or impossibility claim in the metric model follows from this local fit.
export function fitMetricPair(model,current,target,a,b,options={}) {
  const world = setup(model,current,[a,b]), i = world.groupAt.get(a), j = world.groupAt.get(b);
  if (world.reason || i === undefined || j === undefined || i === j) {
    return {status:'unavailable',residual:null,message:world.reason || 'Choose two distinct overlap groups.'};
  }
  const pinned = world.rules.filter(r=>r.kind === 'pin');
  const firstPin = pinned.find(r=>r.indices[0]===i);
  const secondPin = pinned.find(r=>r.indices[0]===j);
  if (firstPin && secondPin && (firstPin.x !== secondPin.x || firstPin.y !== secondPin.y)) {
    return {status:'inconclusive',residual:Math.hypot(firstPin.x-secondPin.x,firstPin.y-secondPin.y),
      message:'Both contact sites are pinned at different positions.'};
  }
  if (options.keepTarget && !pinned.length) {
    world.rules.push({kind:'pin',indices:[j],x:world.points[j][0],y:world.points[j][1]});
  }
  const {p,rules,vertices} = localComponent(world,i,j);
  const initial = p.slice();
  let minRod = Infinity;
  for (const rule of rules) if (rule.kind === 'rod') minRod = Math.min(minRod,rule.length);
  const tolerance = 1e-11 * (Number.isFinite(minRod) ? minRod : world.unit);
  const maxStep = minRod*0.10;
  const deadline = performance.now()+(options.budgetMs ?? 450);
  const maxTravel = options.maxTravel ?? Infinity;
  const gap = arr => Math.hypot(arr[2]-arr[0],arr[3]-arr[1]);
  let separation = gap(p);
  for (let step = 0; separation > tolerance && step < 120 && performance.now() < deadline; step++) {
    const axes = cursorAxes(p,rules,true);
    const delta = cursorVelocity(...axes,p[2]-p[0],p[3]-p[1],true);
    let magnitude = 0;
    for (let k = 0; k < p.length; k += 2) magnitude = Math.max(magnitude,Math.hypot(delta[k],delta[k+1]));
    if (magnitude < tolerance || !Number.isFinite(magnitude)) break;
    let scale = Math.min(1,maxStep/magnitude), accepted = false;
    for (let attempt = 0; attempt < 6; attempt++,scale /= 2) {
      const trial = correctedTrial(p,delta,scale,rules,tolerance*.1);
      if (trial && gap(trial) < separation - tolerance*0.001) {
        if (Number.isFinite(maxTravel)) {
          let local = true;
          for (let k = 0; k < trial.length; k += 2) {
            if (Math.hypot(trial[k]-initial[k],trial[k+1]-initial[k+1]) > maxTravel) { local = false; break; }
          }
          if (!local) continue;
        }
        for (let k = 0; k < p.length; k++) p[k] = trial[k];
        separation = gap(p);
        accepted = true;
        break;
      }
    }
    if (!accepted) break;
  }
  const fail = () => ({status:'inconclusive',residual:separation,
    message:'No metric contact found in this local fit. Closest gap: '+concise(separation)+' coordinate units. Other motions may exist.'});
  if (separation > tolerance) return fail();

  // Snap only after both centers are within tolerance, preferring an exactly
  // pinned endpoint. Check all original length, position, and angle constraints.
  const localPins = rules.filter(r => r.kind === 'pin');
  const atContact = localPins.find(r => r.indices[0] === 0 || r.indices[0] === 1);
  p[0] = p[2] = atContact ? atContact.x : (p[0]+p[2])/2;
  p[1] = p[3] = atContact ? atContact.y : (p[1]+p[3])/2;
  for (const r of localPins) {
    const k = r.indices[0];
    p[2*k] = initial[2*k]; p[2*k+1] = initial[2*k+1];
  }
  const residuals = equations(p,rules,true);
  if (residuals.some(r => !(Math.abs(r.rhs) <= tolerance*3))) return fail();
  const original = new Map(model.nodes.map(n => [n.id,n]));
  const distance = (u,v) => Math.hypot(u.x-v.x,u.y-v.y);
  const fitted = {...model,nodes:model.nodes.map(n => ({...n})),overlaps:target.filter(g => g.length > 1)};
  writePoints(fitted,current,vertices,p);
  if (setup(fitted,target).reason) return fail();
  let lengthError = 0;
  const final = new Map(fitted.nodes.map(n => [n.id,n]));
  for (const {a,b,length} of model.edges) {
    const rest = length ?? distance(original.get(a),original.get(b));
    lengthError = Math.max(lengthError,Math.abs(distance(final.get(a),final.get(b))-rest));
  }
  return {status:'found',residual:lengthError,model:fitted,
    message:'Fitted a numerical contact pose. Maximum rod-length error: '+concise(lengthError)+' coordinate units. This checks the endpoint only.'};
}
