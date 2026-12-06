const base = new URL('../', import.meta.url);
const header = document.querySelector('header[data-nav]');
if (header) {
  const page = header.dataset.nav;
  const target = (p) => new URL(p, base).href;
  header.className = 'main-nav';
  header.innerHTML =
    '<div class="nav-inner"><a class="brand" aria-label="Tilt Lab home"><span class="brand-icon" aria-hidden="true"><i></i><i></i><i></i><i></i></span>Tilt Lab</a><nav aria-label="Main navigation"></nav><a class="lab-link" href="https://asarg.hackresearch.com/main/" target="_blank" rel="noopener">ASARG <span aria-hidden="true">↗</span></a></div>';
  header.querySelector('.brand').href = target('./');
  for (const [key, label, path] of [
    ['home', 'Overview', './'],
    ['factories', 'Factory verifier', 'factories/'],
    ['editor', 'Board editor', 'editor/'],
    ['papers', 'Papers', 'papers/'],
  ]) {
    const a = document.createElement('a');
    a.href = target(path);
    a.textContent = label;
    if (key === page) a.setAttribute('aria-current', 'page');
    header.querySelector('nav').append(a);
  }
}
