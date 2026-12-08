import {constructions} from './library.js';
import {tours} from './tours.js';
import {normalizeLinkage,parseLinkage} from './io.js';
import {topology} from './engine.js';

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
  const step=Number(rawStep), model=structuredClone(fixture.model);
  if(step) model.overlaps=structuredClone(tours[id][step-1].groups);
  return {model,preset:id,modified:step!==0};
}

export function urlForState(model,urlString) {
  const url=new URL(urlString);
  url.hash='';url.search='';
  const norm=normalizeLinkage(model), graph=JSON.stringify({...norm,overlaps:[]});
  for (const c of constructions) {
    const prepared=normalizeLinkage(c.model);
    if (JSON.stringify({...prepared,overlaps:[]})!==graph) continue;
    const options=[c.model.overlaps,...tours[c.id].map(s=>s.groups)];
    const wanted=groupsKey(norm,norm.overlaps);
    const step=options.findIndex(g=>groupsKey(norm,g)===wanted);
    if(step>=0) {
      url.searchParams.set('example',c.id);
      if(step)url.searchParams.set('step',String(step));
      return url.href;
    }
  }
  url.hash='model='+encodeURIComponent(JSON.stringify(norm));
  if(url.hash.length>28000) throw new Error('This construction is too large for a share link. Use Export to share the JSON file.');
  return url.href;
}
