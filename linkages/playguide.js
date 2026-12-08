// Short, state-dependent canvas hints. The IDs here belong to the published paper presets.
export const starterId = 'binding-sites';
const generalHint = 'Bring a filled site close to its hollow complement. Release when the pair lights up.';

export function gestureHint(model, preset) {
  if (!model.nodes.length) return 'Choose Edit to place your first joint.';
  const sites = model.nodes.filter(node => node.domain);
  if (!sites.length) return 'Drag a joint to move the linkage. In Edit, give joints complementary domains to make them bind.';
  const groups = model.overlaps || [];
  const together = (a,b) => groups.some(group => group.includes(a) && group.includes(b));
  const domains = new Map(sites.map(n=>[n.id,n.domain]));
  if (preset === starterId && domains.get('A1') === 'a' && domains.get('A2') === 'a*' && domains.get('A3') === 'a') {
    const left=together('A1','A2'), right=together('A3','A2');
    if (left && right) return 'Two dots share one ring. Pull either dot or its rod tip away to leave the other partner bound.';
    if (left || right) return 'One pair is bound. Drag the remaining filled joint onto it to exchange partners.';
    return 'Drag either filled joint toward the hollow one. Release when the pair lights up.';
  }
  if (preset === 'allostery' && domains.get('A1') === 'a*' && domains.get('B1') === 'b*') {
    if (together('A','A1')) return 'The a brace holds. Try bringing the b sites together, or undo to try b first.';
    if (together('B','B1')) return 'The b brace holds. Try bringing the a sites together, or undo to try a first.';
    return 'Choose a pair. Drag a hollow site toward the filled site with the same letter.';
  }
  if (preset === 'catalysis' && domains.get('cat1') === 'c*' && together('socket1','plug1') && !together('cat1','socket1')) {
    return 'Drag the free c∗ catalyst onto the occupied c site.';
  }
  return generalHint;
}
