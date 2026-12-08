import {drawDiagram} from './diagram.js';

// Use the workspace renderer so the legend also demonstrates the gap between
// the outline and the center dot at the actual on-screen joint size.
function keyDiagram(nodes, edges, overlaps, caption) {
  const model = {name:caption, nodes, edges, overlaps};
  const graphic = drawDiagram(model, 116, 48, {x:0,y:0,scale:1}, {labels:false, interactive:false});
  return '<figure class="notation-example"><div inert aria-hidden="true"><svg focusable="false" viewBox="0 0 116 48">'+
    graphic+'</svg></div><figcaption>'+caption+'</figcaption></figure>';
}

function site(id,domain,x=0) {
  return {id,domain,x,y:0};
}

export function renderNotationKey() {
  const pair = [site('a','a'),site('a-star','a*')];
  const separate = [site('a','a',-17),site('a-star','a*',17)];
  const carrier = [site('a','a'),site('a-star','a*'),site('b-star','b*'),site('b','b')];
  const permanent = [{a:'a',b:'b-star',length:0}];
  return '<div class="notation-key">'+
    keyDiagram(separate,[],[],'Separate sites')+
    keyDiagram(pair,[],[['a','a-star']],'One bound pair')+
    keyDiagram(carrier.slice(0,3),permanent,[['a','a-star','b-star']],'Multi-site joint · one bound')+
    keyDiagram(carrier,permanent,[['a','a-star','b','b-star']],'Multi-site joint · both bound')+
    '</div>';
}
