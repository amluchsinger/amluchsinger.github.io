// Paper examples have offline-fitted coordinates for each topological state.
// Preserve custom rod lengths and pins when a visitor edits a construction.
import {tourCoordinates} from './tour-coordinates.js';
import {tours} from './tours.js';

function metricMatches(model, original) {
  if (model.nodes.length !== original.nodes.length || model.edges.length !== original.edges.length) return false;
  if (model.nodes.some(n=>n.pinned) || model.angles?.length) return false;
  const edgeKey = e => JSON.stringify([e.a,e.b].sort());
  const lengths = new Map(original.edges.map(e=>[edgeKey(e),e.length]));
  return model.edges.every(e => {
    const reference = lengths.get(edgeKey(e));
    return reference !== undefined && Math.abs(e.length-reference) <= 1e-10 * Math.max(1,reference);
  });
}

export function paperFrame(fixture, step, model = fixture.model) {
  const original = fixture.model;
  const overlaps = structuredClone(step ? tours[fixture.id][step-1].groups : original.overlaps);
  const coords = step ? tourCoordinates[fixture.id]?.[step-1] : original.nodes.map(n=>[n.x,n.y]);
  const fitted = Boolean(coords) && metricMatches(model,original);
  const positions = fitted ? new Map(original.nodes.map((n,i)=>[n.id,coords[i]])) : null;
  const nodes = model.nodes.map(n=>{
    const pos = positions?.get(n.id);
    return pos ? {...n,x:pos[0],y:pos[1]} : {...n};
  });
  return {model:{...model,nodes,overlaps},fitted};
}
