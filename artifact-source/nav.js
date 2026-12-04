// Page navigation. The three pages are sections of this one document: all but the open
// one carry `hidden`, and nothing inside a hidden section loads or draws. So opening a
// page is what makes its data load -- the Open Targets query on page 2 does not run until
// someone goes there.
const PAGES = ['page-genome', 'page-disease', 'page-mfg', 'page-tract', 'page-pathway'];

// Rerun every drawing inside a section. A section that was hidden never drew, and the
// section itself is the one thing a drawing cannot unhide, so this runs from the outside.
function redrawPage(id) {
  document.querySelectorAll('#' + id + ' [data-draw]').forEach((el) => {
    const name = el.getAttribute('data-draw');
    if (name) dash.draw(name);
  });
}

function openPage(id, {link = true} = {}) {
  if (!PAGES.includes(id)) return;
  for (const p of PAGES) document.querySelectorAll('#' + p).forEach((s) => { s.hidden = p !== id; });
  document.querySelectorAll('.hg-tab').forEach((b) => {
    b.setAttribute('aria-selected', String(b.getAttribute('data-page') === id));
  });
  redrawPage(id);
  dash.draw('setbanner');            // its jump buttons depend on which page is open
  if (link) dash.setLink(id);
}

document.querySelectorAll('.hg-tab').forEach((b) => {
  b.addEventListener('click', () => openPage(b.getAttribute('data-page')));
});
window.openPage = openPage;   // the gene-explorer jumps on pages 2 and 3 need it

// A copied link carries the page, so open there. Accept the bare name too (#disease).
(function fromHash() {
  const h = (window.location.hash || '').replace(/^#/, '');
  if (!h) return;
  const id = PAGES.includes(h) ? h : PAGES.includes('page-' + h) ? 'page-' + h : null;
  if (id) openPage(id, {link: false});
})();

// ---------- the shared gene set, and the hand-offs that create it ----------
const PAGE_NAME = {'page-genome': 'Genome', 'page-disease': 'Disease genetics', 'page-mfg': 'Expression & manufacturability', 'page-tract': 'Safety & tractability', 'page-pathway': 'Pathways'};

function sendGenes(target) {
  const shown = dash.data('dz_shown');
  if (shown.status !== 'ok' || !shown.data.length) return;
  const sum = dash.data('dz_summary');
  const name = sum.status === 'ok' && sum.data[0] ? sum.data[0].disease : 'disease';
  const route = dash.params().dcat;
  dash.setParams({genes: shown.data.map((r) => r.gene), gset: route ? `${name} · ${route}` : name});
  openPage(target);
}
document.querySelectorAll('#dz-send-mfg').forEach((b) => b.addEventListener('click', () => sendGenes('page-mfg')));
document.querySelectorAll('#dz-send-genome').forEach((b) => b.addEventListener('click', () => sendGenes('page-genome')));
document.querySelectorAll('#dz-send-tract').forEach((b) => b.addEventListener('click', () => sendGenes('page-tract')));
document.querySelectorAll('#m-send-genome').forEach((b) => b.addEventListener('click', () => openPage('page-genome')));
document.querySelectorAll('#m-send-tract').forEach((b) => b.addEventListener('click', () => openPage('page-tract')));
document.querySelectorAll('#tr-send-mfg').forEach((b) => b.addEventListener('click', () => openPage('page-mfg')));

// Names the gene set that is in force across all three pages, and offers the jumps to
// wherever the reader is not. Reads params only, so it never pulls in the disease query.
dash.draw('setbanner', (el) => {
  const p = dash.params();
  el.replaceChildren();
  if (!Array.isArray(p.genes) || !p.genes.length) return;
  const open = PAGES.find((id) => document.querySelector('#' + id + ':not([hidden])')) || 'page-genome';
  const txt = document.createElement('span');
  txt.textContent = `Every page is showing the ${p.genes.length} genes sent from ${p.gset || 'a disease'}.`;
  el.append(txt);
  for (const id of PAGES) {
    if (id === open) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-chip';
    b.textContent = `View on ${PAGE_NAME[id]} →`;
    b.addEventListener('click', () => openPage(id));
    el.append(b);
  }
  const clear = document.createElement('button');
  clear.type = 'button'; clear.className = 'hg-chip';
  clear.textContent = 'Clear this set ✕';
  clear.addEventListener('click', () => dash.setParams({genes: '', gset: ''}));
  el.append(clear);
});

// ---------- printing ----------
// Export prints one long page with the CSS below, so every tab has to be unhidden and
// redrawn first, then put back. Either event can fire twice, hence the guard.
let printing = false;
const wasHidden = new Map();
window.addEventListener('beforeprint', () => {
  if (printing) return;
  printing = true;
  for (const id of PAGES) {
    document.querySelectorAll('#' + id).forEach((s) => { wasHidden.set(id, s.hidden); s.hidden = false; });
    redrawPage(id);
  }
});
window.addEventListener('afterprint', () => {
  if (!printing) return;
  printing = false;
  for (const id of PAGES) {
    document.querySelectorAll('#' + id).forEach((s) => { s.hidden = wasHidden.get(id) === true; });
  }
});
