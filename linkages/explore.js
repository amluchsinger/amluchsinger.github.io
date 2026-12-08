import {topology} from './engine.js';
import {metricInfo} from './metric.js';
import {constructions} from './library.js';
import {tours} from './tours.js';
import {paperFrame} from './walkthrough.js';
import {cameraFor,drawDiagram,esc} from './diagram.js';
import {parseLinkage} from './io.js';
import {collapsedDrawing} from './collapsed.js';

const stylesheet = document.createElement('link');
stylesheet.rel = 'stylesheet';
stylesheet.href = new URL('./explore.css',import.meta.url);
document.head.append(stylesheet);

const compact = groups => groups.filter(g => g.length > 1);
const list = groups => compact(groups).map(g => g.join(' + ')).join('  ·  ') || 'All joints separate';
function signature(model) {
  return JSON.stringify([
    model.nodes.map(n=>JSON.stringify([n.id,n.domain||''])).sort(),
    model.edges.map(e=>JSON.stringify([[e.a,e.b].sort(), e.length === 0])).sort()
  ]);
}
function showDrawing(model,groups) {
  const data = {...model,overlaps:compact(groups)};
  const drawing = drawDiagram(data,600,235,cameraFor(data.nodes,600,235),{groups:data.overlaps})
    .replaceAll('tabindex="0" role="button"','');
  return '<svg aria-hidden="true" viewBox="0 0 600 235" class="xp-drawing">'+drawing+'</svg>';
}

export function openExplorer(model,onLoad,initialTab) {
  const parentState = topology(model);
  const key = signature(model);
  const fixture = constructions.find(c=>signature(c.model)===key);
  const prepared = fixture && tours[fixture.id];
  const paperPath = prepared ? [{label:'Initial state',groups:fixture.model.overlaps},...prepared] : [];
  let tab = initialTab || (paperPath.length?'paper':'target');
  if (!paperPath.length) tab = 'target';
  let step = Math.max(0,paperPath.findIndex(state=>JSON.stringify(topology(model,state.groups).groups)===JSON.stringify(parentState.groups)));
  let graphView = false;
  let target = compact(parentState.groups), result=null, resultStep=0, worker=null, timer, notice='';
  const dialog = document.createElement('dialog');
  dialog.className = 'xp-dialog';
  dialog.setAttribute('aria-labelledby','xp-heading');
  document.body.append(dialog);
  function stop() {if(worker) worker.terminate();worker=null;clearTimeout(timer);}
  dialog.addEventListener('close',()=>{stop();dialog.remove();});
  dialog.addEventListener('click',e=>{if(e.target===dialog) dialog.close();});
  function button(label,action,mode='',disabled=false) {
    return '<button type="button" class="button '+mode+'" data-cmd="'+action+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
  }
  function preview(groups,caption,frame) {
    const source = frame?.model || model;
    const graph = graphView ? collapsedDrawing(source, groups) : null;
    const buttons = '<div class="xp-view-tools" role="group" aria-label="Preview drawing">'+
      '<button type="button" data-cmd="schematic" aria-pressed="'+!graphView+'">'+(frame?.fitted?'Linkage':'Schematic')+'</button>'+
      '<button type="button" data-cmd="collapsed" aria-pressed="'+graphView+'">Collapsed graph</button></div>';
    const note = graphView ? 'Each vertex represents one overlap group or one separate joint. Lines are positive-length rods.' :
      frame?.fitted ? 'Open this pose in the workspace to drag its joints.' :
      'Schematic · Joints keep their drawing positions. Green rings and dotted bridges mark current overlap groups.';
    return '<div class="xp-preview">'+buttons+(graph ? graph.svg : showDrawing(source,groups))+
      '<div class="xp-view-note">'+note+'</div><div class="xp-caption">'+esc(caption)+'</div>'+(graph ? graph.key : '')+'</div>';
  }
  function paper() {
    const entry=paperPath[step];
    return '<div class="xp-subheading"><strong>'+esc(fixture.title)+'</strong><span>'+esc(fixture.figure)+'</span></div>'+
      '<p>'+esc(fixture.description)+'</p>'+preview(entry.groups,entry.label,paperFrame(fixture,step,model))+
      '<div class="xp-row xp-step">'+button('← Previous','prev','subtle',!step)+'<span>Step '+step+' of '+(paperPath.length-1)+'</span>'+
      button('Next →','next','subtle',step===paperPath.length-1)+'</div>'+
      '<details><summary>Overlap groups at this step</summary><p>'+esc(list(entry.groups))+'</p></details>'+
      '<div class="xp-end">'+button('Open this state in workspace','load-paper','xp-primary')+'</div>';
  }
  function options(selected) {
    return model.nodes.map((n,i)=>'<option value="'+i+'" '+(i===selected?'selected':'')+'>'+esc(n.id)+(n.domain?' · '+esc(n.domain):' · inert')+'</option>').join('');
  }
  function targetForm() {
    const base=topology(model,[]).groups, permanent=base.map(g=>JSON.stringify(g));
    const parts=compact(topology(model,target).groups);
    const chips=parts.map((g,i)=>'<span class="xp-chip">'+esc(g.join(' + '))+
      (permanent.includes(JSON.stringify(g))?'<small>fixed</small>':'<button type="button" data-clear="'+i+'" aria-label="Separate group '+esc(g.join(', '))+'">×</button>')+'</span>').join('');
    const first=Math.max(0,model.nodes.findIndex(n=>n.domain));
    const domain=model.nodes[first]?.domain;
    let other=model.nodes.findIndex((n,i)=>i!==first && domain && (n.domain===domain+'*'||n.domain+'*'===domain));
    if (other<0) other=first===0?1:0;
    return '<p>Choose which joints should overlap in the target. Every unlisted joint is separate. The test starts from the current workspace state.</p>'+
      '<div class="xp-edit"><div class="xp-label">Target overlap groups</div><div class="xp-chips">'+(chips||'<span class="xp-muted">All joints separate</span>')+'</div>'+
      '<div class="xp-inputs"><label>First joint<select id="xp-a">'+options(first)+'</select></label>'+
      '<label>Second joint<select id="xp-b">'+options(other)+'</select></label>'+
      button('Group joints','join','subtle',model.nodes.length<2)+'</div></div>'+
      '<div class="xp-links">'+button('Use current groups','reset','subtle')+button('Clear optional groups','clear','subtle')+
      button('Use target file…','file','subtle')+'<input type="file" id="xp-file" accept=".json,.linkage,.txt,application/json,text/plain" hidden></div>'+
      (notice?'<p class="xp-notice" role="status">'+esc(notice)+'</p>':'')+
      '<div class="xp-row">'+button(worker?'Searching…':'Test reachability','test','xp-primary',!!worker)+
      (worker?button('Cancel','cancel','subtle'):'')+'</div>'+showResult();
  }
  const resultPoses = new Map();
  function resultFrame(groups) {
    const full = topology(model,groups).groups;
    const key = JSON.stringify(full);
    if (resultPoses.has(key)) return resultPoses.get(key);
    const plain = {...model,overlaps:compact(full)};
    let frame = {model:plain,fitted:metricInfo(plain,full).metricRealized};
    if (!frame.fitted && fixture) {
      const i = paperPath.findIndex(entry=>JSON.stringify(topology(model,entry.groups).groups)===key);
      if (i>=0) frame=paperFrame(fixture,i,model);
    }
    resultPoses.set(key,frame);
    return frame;
  }
  function showResult(){
    if (!result) return '';
    const labels={found:'Reachable',invalid:'Invalid overlap',unreachable:'Unreachable',inconclusive:'Search incomplete'};
    let html='<section class="xp-result" data-status="'+result.status+'" aria-live="polite"><h3>'+esc(labels[result.status])+'</h3><p>'+esc(result.message)+'</p>';
    if (result.path) {
      const groups=result.path[resultStep];
      html+=preview(groups,'Overlap groups · '+list(groups),resultFrame(groups))+
        '<div class="xp-row xp-step">'+button('← Previous','res-prev','subtle',!resultStep)+'<span>Step '+resultStep+' of '+(result.path.length-1)+'</span>'+
        button('Next →','res-next','subtle',resultStep===result.path.length-1)+'</div>'+
        '<div class="xp-end">'+button('Open this state in workspace','load-result','xp-primary')+'</div>';
    }
    return html+'</section>';
  }
  function draw() {
    const focused=dialog.contains(document.activeElement)?document.activeElement?.dataset.cmd:null;
    dialog.innerHTML='<header class="xp-head"><div><div class="xp-label">Transformation explorer</div><h2 id="xp-heading">'+esc(model.name)+'</h2></div>'+
      '<button type="button" data-cmd="close" aria-label="Close explorer" class="xp-close">×</button></header>'+
      (paperPath.length?'<div class="xp-tabs">'+button('Paper walkthrough','paper',tab==='paper'?'selected':'')+button('Test a target','target',tab==='target'?'selected':'')+'</div>':'')+
      '<div class="xp-body">'+(tab==='paper'?paper():targetForm())+'</div>';
    if (focused) dialog.querySelector('[data-cmd="'+focused+'"]:not(:disabled)')?.focus({preventScroll:true});
  }
  function change(groups) { stop();target=compact(topology(model,groups).groups);result=null;notice='';draw(); }
  function run() {
    stop(); result=null;notice='';
    worker=new Worker(new URL('./search-worker.js',import.meta.url),{type:'module'});
    const done=(res)=>{stop();result=res;resultStep=res.path?res.path.length-1:0;draw();dialog.querySelector('.xp-result')?.scrollIntoView({block:'nearest'});};
    worker.onmessage=e=>done(e.data);
    worker.onerror=()=>done({status:'inconclusive',message:'The search worker could not complete. Reload the page and try again.'});
    timer=setTimeout(()=>done({status:'inconclusive',message:'The search reached its time limit. Reachability remains open.'}),11000);
    worker.postMessage({model,target});draw();
  }
  async function readFile(file) {
    if(!file) return;
    try {
      const other=parseLinkage(await file.text());
      if(signature(other)!==key) throw new Error('The target must have the same joint IDs, domains, and permanent links as the workspace construction.');
      change(other.overlaps);
    } catch(e) {notice=e.message;draw();}
  }
  dialog.addEventListener('change',e=>{if(e.target.id==='xp-file')readFile(e.target.files[0]);});
  dialog.addEventListener('click',e=>{
    const pressed=e.target.closest('button');
    if(!pressed) return;
    if(pressed.hasAttribute('data-clear')){
      const groups=compact(topology(model,target).groups);
      groups.splice(Number(pressed.dataset.clear),1);
      change(groups);return;
    }
    const cmd=pressed.dataset.cmd;
    if(cmd==='close') {dialog.close();return;}
    if(cmd==='schematic'||cmd==='collapsed') {graphView=cmd==='collapsed';draw();return;}
    if(cmd==='paper'||cmd==='target') {stop();tab=cmd;draw();return;}
    if(cmd==='prev'||cmd==='next'){step+=cmd==='prev'?-1:1;draw();return;}
    if(cmd==='res-prev'||cmd==='res-next'){resultStep+=cmd==='res-prev'?-1:1;draw();return;}
    if(cmd==='load-paper'||cmd==='load-result'){
      const groups=cmd==='load-paper'?paperPath[step].groups:result.path[resultStep];
      const next=cmd==='load-paper' ? paperFrame(fixture,step,model).model : resultFrame(groups).model;
      dialog.close();onLoad(next);return;
    }
    if(cmd==='file'){dialog.querySelector('#xp-file').click();return;}
    if(cmd==='reset') {change(parentState.groups);return;}
    if(cmd==='clear') {change([]);return;}
    if(cmd==='join'){
      const a=model.nodes[dialog.querySelector('#xp-a').value].id,b=model.nodes[dialog.querySelector('#xp-b').value].id;
      const groups=topology(model,target).groups, first=groups.find(g=>g.includes(a)),second=groups.find(g=>g.includes(b));
      if(first===second){notice='Those joints already belong to the same group.';draw();return;}
      change(groups.filter(g=>g!==first&&g!==second).concat([[...first,...second]]));return;
    }
    if(cmd==='test') {run();return;}
    if(cmd==='cancel') {stop();notice='Search canceled.';draw();}
  });
  draw();dialog.showModal();
}
