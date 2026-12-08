import {constructions} from './library.js';
import {tours} from './tours.js';
import {normalizeLinkage,parseLinkage} from './io.js';
import {topology} from './engine.js';
import {paperFrame} from './walkthrough.js';

function groupsKey(model,groups) {
  return JSON.stringify(topology(model,groups).groups);
}

export function readLaunchState(urlString) {
  const url = new URL(urlString);
  if (url.hash.startsWith('#model=')) {
    if (url.hash.length > 28000) throw new Error('This shared linkage exceeds the URL limit. Import its JSON file instead.');
    try {
      const model = parseLinkage(decodeURIComponent(url.hash.slice(7)));
      return {model,preset:null,modified:false};
    } catch(e){throw new Error('Could not open the shared linkage. '+e.message);}
  }
  const id = url.searchParams.get('example');
  if (!id) return null;
  const fixture = constructions.find(c=>c.id === id);
  if (!fixture) throw new Error('This example is not in the construction library.');
  const rawStep = url.searchParams.get('step') || '0';
  if (!/^\d+$/.test(rawStep) || Number(rawStep)>tours[id].length)
    throw new Error('This walkthrough step is outside the example.');
  const step=Number(rawStep), model=paperFrame(fixture,step).model;
  return {model,preset:id,modified:step!==0};
}

export function urlForState(model,urlString) {
  const url=new URL(urlString);
  url.hash='';url.search='';
  const norm = normalizeLinkage(model);
  const sameDrawing = frame => JSON.stringify({...normalizeLinkage(frame),overlaps:[]}) === JSON.stringify({...norm,overlaps:[]});
  for (const fixture of constructions) {
    if (fixture.model.name !== norm.name || fixture.model.nodes.length !== norm.nodes.length) continue;
    const wanted = groupsKey(norm,norm.overlaps);
    const steps = [fixture.model.overlaps,...tours[fixture.id].map(s=>s.groups)];
    for (let i=0; i<steps.length; i++) {
      if (groupsKey(fixture.model,steps[i])!==wanted || !sameDrawing(paperFrame(fixture,i).model)) continue;
      url.searchParams.set('example',fixture.id);
      if (i) url.searchParams.set('step',String(i));
      return url.href;
    }
  }
  url.hash='model='+encodeURIComponent(JSON.stringify(norm));
  if(url.hash.length>28000) throw new Error('This construction is too large for a share link. Use Export to share the JSON file.');
  return url.href;
}
