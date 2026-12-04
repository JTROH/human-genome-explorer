// ---------- drawing helpers ----------
const fmt = d3.format(',');
const reduceMotion = !window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

// common status handling; returns rows when ready, else null after drawing the placeholder
function ready(el, id) {
  const ds = dash.data(id);
  if (ds.status === 'loading') { el.classList.add('dash-skeleton'); el.replaceChildren(); return null; }
  el.classList.remove('dash-skeleton');
  if (ds.status === 'error' || ds.status === 'missing') { const p = document.createElement('p'); p.className = 'hg-fail'; p.textContent = 'This chart couldn’t load its data.'; el.replaceChildren(p); return null; }
  if (ds.status !== 'ok') { el.replaceChildren('—'); return null; }
  return ds.data || [];
}

function tipFor(el) {
  const tip = document.createElement('div');
  tip.className = 'hg-tip'; tip.hidden = true; el.append(tip);
  return {
    show(ev, title, line) {
      const t = document.createElement('b'); t.textContent = title;
      const s = document.createElement('span'); s.textContent = line;
      tip.replaceChildren(t, s); tip.hidden = false;
      const [mx, my] = d3.pointer(ev, el);
      const w = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(el.clientWidth - w, mx + 12)) + 'px';
      tip.style.top = (my + 14) + 'px';
    },
    hide() { tip.hidden = true; },
  };
}

function toggle(param, label) {
  const cur = dash.params()[param] || '';
  dash.setParams({[param]: cur === label ? '' : label});
}

// horizontal bar chart of {label, genes, pct}; param = the filter a click sets
function hbar(el, id, param, aria, colorOf) {
  const rows = ready(el, id);
  if (!rows) return;
  el.replaceChildren();
  if (!rows.length) { const p = document.createElement('p'); p.className = 'hg-empty'; p.textContent = 'No genes match the current filters.'; el.append(p); return; }
  const picked = param ? (dash.params()[param] || '') : '';
  const W = Math.max(240, el.clientWidth);
  const rowH = 22;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', rows.length * rowH + 4)
    .attr('role', 'img').attr('aria-label', aria);
  // measure the widest label and value so nothing is clipped
  const probe = svg.append('g');
  const textW = (s) => { const t = probe.append('text').text(s); const w = t.node().getComputedTextLength(); t.remove(); return w; };
  const maxLbl = Math.min(W * 0.45, d3.max(rows, (r) => textW(r.label)) || 0);
  const maxVal = textW(fmt(d3.max(rows, (r) => r.genes)));
  probe.remove();
  const lw = maxLbl + 10;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.genes) || 1]).range([0, Math.max(20, W - lw - maxVal - 8)]);
  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-row').data(rows).join('g')
    .attr('class', (d) => 'hg-row' + (d.label === picked ? ' is-picked' : ''))
    .attr('transform', (d, i) => `translate(0,${i * rowH})`)
    .style('cursor', param ? 'pointer' : 'default');
  if (param) {
    g.attr('tabindex', 0).attr('role', 'button').attr('aria-label', (d) => `${d.label}: ${fmt(d.genes)} genes. Filter by this.`)
      .on('click', (ev, d) => toggle(param, d.label))
      .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(param, d.label); } });
  }
  g.on('pointermove', (ev, d) => tip.show(ev, d.label, `${fmt(d.genes)} genes` + (d.pct != null ? ` · ${d.pct}% of genes passing other filters` : '')))
    .on('pointerleave', () => tip.hide());
  g.append('rect').attr('class', 'hg-hit').attr('width', W).attr('height', rowH).attr('fill', 'transparent');
  g.append('text').attr('class', 'hg-lbl').attr('x', lw - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
    .each(function (d) {
      // shorten labels that exceed the label column
      const t = d3.select(this).text(d.label);
      let s = d.label;
      while (s.length > 4 && this.getComputedTextLength() > maxLbl) { s = s.slice(0, -2); t.text(s + '…'); }
    });
  const bars = g.append('rect').attr('x', lw).attr('y', 4).attr('height', rowH - 8).attr('rx', 2)
    .style('fill', (d) => (picked && d.label !== picked ? 'var(--cds-chart-muted)' : (colorOf ? colorOf(d) : dash.colors[0])));
  g.append('text').attr('class', 'hg-val').attr('x', (d) => lw + x(d.genes) + 4).attr('y', rowH / 2).attr('dy', '0.35em').text((d) => fmt(d.genes));
  if (!reduceMotion && !el.dataset.played) {
    el.dataset.played = '1';
    bars.attr('width', 0).transition().duration(500).attr('width', (d) => Math.max(1, x(d.genes)));
  } else bars.attr('width', (d) => Math.max(1, x(d.genes)));
}

// vertical bars for chromosomes
function vbar(el, id, param, aria) {
  const rows = ready(el, id);
  if (!rows) return;
  el.replaceChildren();
  if (!rows.length) { const p = document.createElement('p'); p.className = 'hg-empty'; p.textContent = 'No genes match the current filters.'; el.append(p); return; }
  const picked = dash.params()[param] || '';
  const W = Math.max(240, el.clientWidth), H = 200, m = {t: 18, r: 4, b: 34, l: 40};
  const x = d3.scaleBand().domain(rows.map((r) => r.label)).range([m.l, W - m.r]).padding(0.18);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.genes) || 1]).nice().range([H - m.b, m.t]);
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', aria);
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(d3.format('~s')))
    .call((a) => a.select('.domain').remove());
  const xa = svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSizeOuter(0));
  xa.selectAll('text').text((d) => (d === 'Unmapped' ? 'Un' : d));
  if (x.bandwidth() < 14) xa.selectAll('text').attr('transform', 'rotate(-60)').attr('text-anchor', 'end').attr('dx', '-0.4em').attr('dy', '0.2em');
  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-row').data(rows).join('g').attr('class', 'hg-row').style('cursor', 'pointer')
    .attr('tabindex', 0).attr('role', 'button').attr('aria-label', (d) => `Chromosome ${d.label}: ${fmt(d.genes)} genes. Filter by this.`)
    .on('click', (ev, d) => toggle(param, d.label))
    .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(param, d.label); } })
    .on('pointermove', (ev, d) => tip.show(ev, `Chromosome ${d.label}`, `${fmt(d.genes)} genes · ${d.pct}%`))
    .on('pointerleave', () => tip.hide());
  g.append('rect').attr('class', 'hg-hit').attr('x', (d) => x(d.label)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.b - m.t).attr('fill', 'transparent');
  g.append('rect').attr('x', (d) => x(d.label)).attr('width', x.bandwidth()).attr('y', (d) => y(d.genes)).attr('height', (d) => y(0) - y(d.genes)).attr('rx', 2)
    .style('fill', (d) => (picked && d.label !== picked ? 'var(--cds-chart-muted)' : dash.colors[0]));
  if (x.bandwidth() >= 24) g.append('text').attr('class', 'hg-val').attr('x', (d) => x(d.label) + x.bandwidth() / 2).attr('y', (d) => y(d.genes) - 4).attr('text-anchor', 'middle').text((d) => fmt(d.genes));
}

// ---------- headline numbers ----------
function num(field, src, plain) {
  return (el) => {
    const ds = dash.data(src);
    if (ds.status === 'loading') { el.classList.add('dash-skeleton'); el.textContent = ''; return; }
    el.classList.remove('dash-skeleton');
    const v = ds.status === 'ok' && ds.data && ds.data[0] ? ds.data[0][field] : null;
    el.textContent = v == null ? '—' : (plain ? String(v) : fmt(v));
  };
}
[['k_genes', 'genes'], ['k_elev', 'elevated'], ['k_top1n', 'top_system_genes'], ['k_top2n', 'second_system_genes'],
 ['kv_genes', 'genes'], ['kv_enriched', 'enriched'], ['kv_disease', 'disease_variant'], ['kv_fda', 'fda'], ['kv_secreted', 'secreted']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'kpis')));
[['k_elev_pct', 'elevated_pct'], ['k_top1', 'top_system'], ['k_top2', 'second_system']].forEach(([d, f]) => dash.draw(d, num(f, 'kpis', true)));
[['kv_loci', 'all'], ['kv_pc_hgnc', 'protein_coding'], ['kv_ncrna', 'ncrna'], ['kv_pseudo', 'pseudogene']].forEach(([d, f]) => dash.draw(d, num(f, 'loci_totals')));

dash.draw('matches', (el) => {
  const ds = dash.data('match_count');
  el.textContent = ds.status === 'ok' && ds.data != null ? fmt(ds.data) : '—';
});

// ---------- charts ----------
dash.draw('c_system', (el) => hbar(el, 'f_system', 'system', 'Bar chart of tissue-elevated genes per organ system'));
dash.draw('c_spec', (el) => hbar(el, 'f_spec', 'spec', 'Bar chart of genes per tissue specificity category'));
dash.draw('c_tissue', (el) => hbar(el, 'f_tissue', 'tissue', 'Bar chart of tissue-elevated genes per tissue'));
dash.draw('c_pclass', (el) => hbar(el, 'f_pclass', 'pclass', 'Bar chart of genes per protein class'));
dash.draw('c_mf', (el) => hbar(el, 'f_mf', 'mf', 'Bar chart of genes per molecular function keyword'));
dash.draw('c_bp', (el) => hbar(el, 'f_bp', 'bp', 'Bar chart of genes per biological process keyword'));
dash.draw('c_loc', (el) => hbar(el, 'f_loc', 'loc', 'Bar chart of genes per main subcellular location'));
dash.draw('c_secr', (el) => hbar(el, 'f_secr', 'secr', 'Bar chart of secreted proteins per destination'));
dash.draw('c_disease', (el) => hbar(el, 'f_disease', 'disease', 'Bar chart of genes per disease keyword'));
dash.draw('c_chr', (el) => vbar(el, 'f_chr', 'chr', 'Column chart of protein-coding genes per chromosome'));
dash.draw('c_loci', (el) => {
  // loci file rows are {group, type, loci}: twelve largest types
  const data = ready(el, 'loci');
  if (!data) return;
  const rows = data.slice().sort((a, b) => b.loci - a.loci).slice(0, 12).map((r) => ({label: r.type, genes: +r.loci}));
  hbarRows(el, rows, 'Bar chart of HGNC approved loci per locus type');
});

// variant of hbar that takes rows directly (no filter)
function hbarRows(el, rows, aria) {
  el.replaceChildren();
  const W = Math.max(240, el.clientWidth), rowH = 22;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', rows.length * rowH + 4).attr('role', 'img').attr('aria-label', aria);
  const probe = svg.append('g');
  const textW = (s) => { const t = probe.append('text').text(s); const w = t.node().getComputedTextLength(); t.remove(); return w; };
  const maxLbl = Math.min(W * 0.45, d3.max(rows, (r) => textW(r.label)) || 0);
  const maxVal = textW(fmt(d3.max(rows, (r) => r.genes)));
  probe.remove();
  const lw = maxLbl + 10;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.genes) || 1]).range([0, Math.max(20, W - lw - maxVal - 8)]);
  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-row').data(rows).join('g').attr('class', 'hg-row').attr('transform', (d, i) => `translate(0,${i * rowH})`)
    .on('pointermove', (ev, d) => tip.show(ev, d.label, `${fmt(d.genes)} approved loci`)).on('pointerleave', () => tip.hide());
  g.append('rect').attr('class', 'hg-hit').attr('width', W).attr('height', rowH).attr('fill', 'transparent');
  g.append('text').attr('class', 'hg-lbl').attr('x', lw - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => d.label);
  g.append('rect').attr('x', lw).attr('y', 4).attr('height', rowH - 8).attr('rx', 2).attr('width', (d) => Math.max(1, x(d.genes))).style('fill', dash.colors[0]);
  g.append('text').attr('class', 'hg-val').attr('x', (d) => lw + x(d.genes) + 4).attr('y', rowH / 2).attr('dy', '0.35em').text((d) => fmt(d.genes));
}

// ---------- gene table ----------
dash.draw('table', (tbody) => {
  const ds = dash.data('gene_hits');
  tbody.replaceChildren();
  const msg = (text, cls) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 8; td.className = cls; td.textContent = text; tr.append(td); tbody.append(tr); };
  if (ds.status === 'loading') return msg('Loading genes…', 'hg-empty');
  if (ds.status === 'error' || ds.status === 'missing') return msg('The gene table couldn’t load its data.', 'hg-fail');
  if (ds.status !== 'ok') return msg('—', 'hg-empty');
  if (!ds.data.length) return msg('No genes match the current filters.', 'hg-empty');
  const list = (v) => String(v || '').split('|').filter(Boolean).join(', ');
  for (const g of ds.data) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(g.gene);
    const td0 = document.createElement('td');
    if (/^ENSG\d+$/.test(String(g.ensembl))) {
      const a = document.createElement('a');
      a.href = 'https://www.proteinatlas.org/' + g.ensembl; a.target = '_blank'; a.rel = 'noopener'; a.textContent = g.gene;
      td0.append(a);
    } else td0.textContent = g.gene;
    tr.append(td0);
    for (const v of [g.name, g.chr, g.spec, list(g.tissues), list(g.pclass), list(g.loc), list(g.disease)]) {
      const td = document.createElement('td'); td.textContent = v || ''; tr.append(td);
    }
    tbody.append(tr);
  }
});

// ---------- filter chips and search ----------
const LABELS = {system: 'Organ system', tissue: 'Tissue', spec: 'Specificity', pclass: 'Protein class', mf: 'Molecular function', bp: 'Biological process', loc: 'Location', secr: 'Secretome', disease: 'Disease', chr: 'Chromosome',
  pterm: 'Reactome term', mband: 'Difficulty', mstrat: 'Construct strategy', maccess: 'Access', mglycan: 'Glycan risk', mhost: 'First-choice host', q: 'Search'};
dash.draw('chips', (el) => {
  const p = dash.params();
  el.replaceChildren();
  if (Array.isArray(p.genes) && p.genes.length) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-chip';
    b.textContent = `Disease genes: ${p.gset || 'selected set'} (${p.genes.length}) ✕`;
    b.setAttribute('aria-label', 'Remove disease gene filter');
    b.addEventListener('click', () => dash.setParams({genes: '', gset: ''}));
    el.append(b);
  }
  for (const [k, label] of Object.entries(LABELS)) {
    if (!p[k]) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-chip';
    b.textContent = `${label}: ${p[k]} ✕`;
    b.setAttribute('aria-label', `Remove filter ${label}: ${p[k]}`);
    b.addEventListener('click', () => {
      dash.setParams({[k]: ''});
      if (k === 'q') document.querySelectorAll('#hg-search').forEach((i) => { i.value = ''; });
    });
    el.append(b);
  }
});

dash.onData(() => {
  const p = dash.params();
  const any = Object.keys(LABELS).some((k) => p[k]) || (Array.isArray(p.genes) && p.genes.length > 0);
  document.querySelectorAll('#hg-clear').forEach((b) => { b.hidden = !any; });
  document.querySelectorAll('#hg-search').forEach((i) => { if (document.activeElement !== i && i.value !== (p.q || '')) i.value = p.q || ''; });
});

let searchTimer = null;
document.querySelectorAll('#hg-search').forEach((input) => {
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => dash.setParams({q: input.value.trim()}), 300);
  });
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { input.value = ''; dash.setParams({q: ''}); } });
});
document.querySelectorAll('#hg-clear').forEach((b) => b.addEventListener('click', () => {
  // clears the shared filters and the sent gene set; the disease picked on page 2 stays
  dash.setParams(Object.fromEntries([...Object.keys(LABELS), 'genes', 'gset'].map((k) => [k, ''])));
  document.querySelectorAll('#hg-search').forEach((i) => { i.value = ''; });
}));

// ---------- disease genetics drawings ----------
const routeColor = (label) => {
  const i = window.DZ_ROUTES.indexOf(label);
  return i === window.DZ_ROUTES.length - 1 ? 'var(--cds-chart-muted)' : dash.colors[i % dash.colors.length];
};
[['dz_linked', 'linked_genes'], ['dz_examined', 'examined'], ['dz_curated', 'inherited'], ['dz_gwas', 'gwas'], ['dz_somatic', 'somatic']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'dz_summary')));
dash.draw('dz_name', num('disease', 'dz_summary', true));
dash.draw('c_dzcat', (el) => hbar(el, 'dz_cats', 'dcat', 'Bar chart of disease genes per main evidence route', (d) => routeColor(d.label)));

dash.draw('dz_table', (tbody) => {
  const ds = dash.data('dz_shown');
  tbody.replaceChildren();
  const msg = (text, cls) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 11; td.className = cls; td.textContent = text; tr.append(td); tbody.append(tr); };
  if (ds.status === 'loading') return msg('Loading Open Targets evidence…', 'hg-empty');
  if (ds.status === 'error' || ds.status === 'missing') return msg('The Open Targets query for this disease didn’t load.', 'hg-fail');
  if (ds.status !== 'ok') return msg('—', 'hg-empty');
  if (!ds.data.length) return msg('No genes for this disease and route.', 'hg-empty');
  const SCORES = ['curated', 'clinvar', 'burden', 'gwas', 'somatic', 'drug', 'mouse', 'lit', 'overall'];
  for (const g of ds.data) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(g.gene);
    // gene name: click to look it up in the gene explorer on the Genome page
    const td0 = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-genebtn'; b.textContent = g.gene; b.title = g.name || '';
    b.addEventListener('click', () => {
      dash.setParams({q: g.gene});
      document.querySelectorAll('#hg-search').forEach((i) => { i.value = g.gene; });
      if (window.openPage) window.openPage('page-genome');   // the explorer lives there
      document.querySelectorAll('#explorer').forEach((s) => s.scrollIntoView({behavior: 'smooth', block: 'start'}));
    });
    td0.append(b);
    const td1 = document.createElement('td');
    const cat = document.createElement('span'); cat.className = 'hg-cat';
    const dot = document.createElement('i'); dot.style.background = routeColor(g.category);
    cat.append(dot, document.createTextNode(g.category));
    td1.append(cat);
    tr.append(td0, td1);
    for (const k of SCORES) {
      const v = +g[k] || 0;
      const td = document.createElement('td');
      td.className = 'hg-score';
      td.textContent = v > 0 ? v.toFixed(2) : '';
      if (v > 0) {
        // shade by score: stronger evidence = more saturated
        td.style.background = `color-mix(in srgb, ${dash.colors[0]} ${Math.round(v * 85)}%, transparent)`;
        if (v >= 0.6) td.style.color = 'var(--color-bg)';
      }
      tr.append(td);
    }
    tbody.append(tr);
  }
});

// disease + ranking pickers
document.querySelectorAll('#dz-disease').forEach((sel) => sel.addEventListener('change', () => dash.setParams({dz: sel.value, dcat: ''})));
document.querySelectorAll('#dz-rank').forEach((sel) => sel.addEventListener('change', () => dash.setParams({drank: sel.value})));
dash.onData(() => {
  const p = dash.params();
  document.querySelectorAll('#dz-disease').forEach((s) => { if (p.dz && s.value !== p.dz) s.value = p.dz; });
  document.querySelectorAll('#dz-rank').forEach((s) => { const v = p.drank || 'overall'; if (s.value !== v) s.value = v; });
});

// ---------- manufacturability drawings ----------
[['m_scored', 'scored'], ['m_easy', 'easy'], ['m_hard', 'hard'], ['m_access', 'accessible'], ['m_antigen', 'antigen'], ['m_ptm', 'ptm_limited']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'm_summary')));

dash.draw('c_mband', (el) => hbar(el, 'm_band', 'mband', 'Bar chart of genes by expression difficulty',
  (d) => (d.label === 'Straightforward' ? 'var(--color-ok)' : d.label === 'Very difficult' ? 'var(--color-bad)' : dash.colors[0])));
dash.draw('c_mstrat', (el) => hbar(el, 'm_strategy', 'mstrat', 'Bar chart of genes by construct strategy'));
dash.draw('c_maccess', (el) => hbar(el, 'm_access', 'maccess', 'Bar chart of genes by extracellular accessibility'));
dash.draw('c_mglycan', (el) => hbar(el, 'm_glycan', 'mglycan', 'Bar chart of genes by BEVS glycan risk',
  (d) => (d.label === 'No N-sequons' ? 'var(--color-ok)' : d.label.startsWith('Glycan-dependent') ? 'var(--color-warn)' : dash.colors[0])));
dash.draw('c_mhost', (el) => hbar(el, 'm_host', 'mhost', 'Bar chart of genes by first-choice expression host'));

// verdict colours run best -> worst, so the stacked bars read left to right as "gets worse"
const VERDICT_FILL = {
  'Good': 'var(--color-ok)',
  'Workable': dash.colors[0],
  'Workable — refold': dash.colors[2 % dash.colors.length],
  'Aglycosyl only': 'var(--color-warn)',
  'Hard': 'var(--cds-chart-muted)',
  'Unsuitable': 'var(--color-bad)',
};

// stacked horizontal bars: one row per host, segments in verdict order
dash.draw('c_mhosts', (el) => {
  const rows = ready(el, 'm_hosts');
  if (!rows) return;
  el.replaceChildren();
  const total = d3.max(rows, (r) => r.total) || 0;
  if (!total) { const p = document.createElement('p'); p.className = 'hg-empty'; p.textContent = 'No genes with a UniProt feature record match the current filters.'; el.append(p); return; }
  const used = window.VERDICTS.filter((v) => rows.some((r) => r[v] > 0));
  const W = Math.max(240, el.clientWidth), rowH = 30;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', rows.length * rowH + 6)
    .attr('role', 'img').attr('aria-label', 'Stacked bar chart of expression host verdicts for Sf9, CHO, E. coli and yeast');
  const probe = svg.append('g');
  const textW = (t) => { const n = probe.append('text').text(t); const w = n.node().getComputedTextLength(); n.remove(); return w; };
  const lw = Math.min(W * 0.4, d3.max(rows, (r) => textW(r.host)) || 0) + 10;
  probe.remove();
  const x = d3.scaleLinear().domain([0, total]).range([0, Math.max(20, W - lw - 8)]);
  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-hostrow').data(rows).join('g').attr('class', 'hg-hostrow')
    .attr('transform', (d, i) => `translate(0,${i * rowH})`);
  g.append('text').attr('class', 'hg-lbl').attr('x', lw - 8).attr('y', rowH / 2).attr('dy', '0.35em')
    .attr('text-anchor', 'end').style('fill', 'var(--color-fg)').text((d) => d.host);
  g.each(function (d) {
    let acc = 0;
    const row = d3.select(this);
    for (const v of used) {
      const n = d[v];
      if (!n) continue;
      const x0 = acc; acc += n;
      row.append('rect').attr('x', lw + x(x0)).attr('width', Math.max(1, x(n) - 2))
        .attr('y', 5).attr('height', rowH - 12).style('fill', VERDICT_FILL[v] || dash.colors[0])
        .on('pointermove', (ev) => tip.show(ev, `${d.host} — ${v}`, `${fmt(n)} genes · ${Math.round(100 * n / d.total)}%`))
        .on('pointerleave', () => tip.hide());
    }
  });
  // legend sits outside the svg so it wraps with the card
  const legend = document.createElement('div');
  legend.className = 'hg-legend';
  for (const v of used) {
    const sp = document.createElement('span');
    const sw = document.createElement('i'); sw.style.background = VERDICT_FILL[v] || dash.colors[0];
    sp.append(sw, document.createTextNode(v));
    legend.append(sp);
  }
  el.append(legend);
});

dash.draw('m_table', (tbody) => {
  const ds = dash.data('m_shown');
  tbody.replaceChildren();
  const msg = (text, cls) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 19; td.className = cls; td.textContent = text; tr.append(td); tbody.append(tr); };
  if (ds.status === 'loading') return msg('Loading UniProt features…', 'hg-empty');
  if (ds.status === 'error' || ds.status === 'missing') return msg('The manufacturability table couldn’t load its data.', 'hg-fail');
  if (ds.status !== 'ok') return msg('—', 'hg-empty');
  if (!ds.data.length) return msg('No genes with a UniProt feature record match the current filters.', 'hg-empty');
  const NUMS = ['len', 'tm', 'ss', 'nglyc', 'oglyc'];
  const WORDS = ['signal', 'gpi'];
  const GLA = ['gla'];
  const VERD = ['sf9', 'cho', 'ecoli', 'yeast', 'rec'];
  for (const g of ds.data) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(g.gene);
    const td0 = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-genebtn'; b.textContent = g.gene; b.title = g.name || '';
    b.addEventListener('click', () => {
      dash.setParams({q: g.gene});
      document.querySelectorAll('#hg-search').forEach((i) => { i.value = g.gene; });
      if (window.openPage) window.openPage('page-genome');   // the explorer lives there
      document.querySelectorAll('#explorer').forEach((x) => x.scrollIntoView({behavior: 'smooth', block: 'start'}));
    });
    td0.append(b); tr.append(td0);
    for (const k of NUMS) { const td = document.createElement('td'); td.className = 'hg-n'; td.textContent = g[k] != null ? fmt(g[k]) : ''; tr.append(td); }
    for (const k of WORDS) { const td = document.createElement('td'); td.textContent = g[k] || ''; tr.append(td); }
    for (const k of GLA) {
      const td = document.createElement('td'); td.className = 'hg-n';
      td.textContent = g[k] ? fmt(g[k]) : '';
      if (g[k] >= 2) td.style.color = 'var(--color-warn)';
      tr.append(td);
    }
    const tds = document.createElement('td'); tds.className = 'hg-n'; tds.textContent = g.score != null ? String(g.score) : ''; tr.append(tds);
    const tdb = document.createElement('td');
    tdb.textContent = g.band || '';
    if (g.band === 'Straightforward') tdb.style.color = 'var(--color-ok)';
    if (g.band === 'Very difficult') tdb.style.color = 'var(--color-bad)';
    tr.append(tdb);
    for (const k of ['strategy', 'access']) { const td = document.createElement('td'); td.textContent = g[k] || ''; tr.append(td); }
    const tdp = document.createElement('td');
    tdp.textContent = g.ptm === 'None host-limiting' ? '' : (g.ptm || '');
    if (tdp.textContent) tdp.style.color = 'var(--color-warn)';
    tr.append(tdp);
    for (const k of VERD) {
      const td = document.createElement('td');
      td.className = 'hg-verdict'; td.textContent = g[k] || '';
      if (g[k] === 'Good') td.style.color = 'var(--color-ok)';
      if (g[k] === 'Unsuitable') td.style.color = 'var(--color-bad)';
      tr.append(td);
    }
    tbody.append(tr);
  }
});

// ---------- safety & tractability drawings ----------
// Reusable stacked horizontal bars: one row per entry, segments in `cats` order.
function stackBars(el, rows, labelKey, cats, fillOf, aria) {
  el.replaceChildren();
  const total = d3.max(rows, (r) => r.total) || 0;
  if (!total) { const p = document.createElement('p'); p.className = 'hg-empty'; p.textContent = 'Nothing to show for the current filters.'; el.append(p); return; }
  const used = cats.filter((c) => rows.some((r) => r[c] > 0));
  const W = Math.max(240, el.clientWidth), rowH = 30;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', rows.length * rowH + 6)
    .attr('role', 'img').attr('aria-label', aria);
  const probe = svg.append('g');
  const textW = (t) => { const n = probe.append('text').text(t); const w = n.node().getComputedTextLength(); n.remove(); return w; };
  const lw = Math.min(W * 0.4, d3.max(rows, (r) => textW(r[labelKey])) || 0) + 10;
  probe.remove();
  const x = d3.scaleLinear().domain([0, total]).range([0, Math.max(20, W - lw - 8)]);
  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-hostrow').data(rows).join('g').attr('class', 'hg-hostrow')
    .attr('transform', (d, i) => `translate(0,${i * rowH})`);
  g.append('text').attr('class', 'hg-lbl').attr('x', lw - 8).attr('y', rowH / 2).attr('dy', '0.35em')
    .attr('text-anchor', 'end').style('fill', 'var(--color-fg)').text((d) => d[labelKey]);
  g.each(function (d) {
    let acc = 0;
    const row = d3.select(this);
    for (const c of used) {
      const n = d[c];
      if (!n) continue;
      const x0 = acc; acc += n;
      row.append('rect').attr('x', lw + x(x0)).attr('width', Math.max(1, x(n) - 2))
        .attr('y', 5).attr('height', rowH - 12).style('fill', fillOf(c))
        .on('pointermove', (ev) => tip.show(ev, `${d[labelKey]} — ${c}`, `${fmt(n)} targets · ${Math.round(100 * n / d.total)}%`))
        .on('pointerleave', () => tip.hide());
    }
  });
  const legend = document.createElement('div');
  legend.className = 'hg-legend';
  for (const c of used) {
    const sp = document.createElement('span');
    const sw = document.createElement('i'); sw.style.background = fillOf(c);
    sp.append(sw, document.createTextNode(c));
    legend.append(sp);
  }
  el.append(legend);
}

// clinical precedent is good news, a bare prediction is a caveat, nothing is a blank
const TIER_FILL = {
  'Approved drug': 'var(--color-ok)',
  'Advanced clinical': dash.colors[0],
  'Phase 1': dash.colors[2 % dash.colors.length],
  'Predicted': 'var(--color-warn)',
  'No evidence': 'var(--cds-chart-muted)',
};

[['tr_targets', 'targets'], ['tr_approved', 'approved'], ['tr_abopen', 'ab_open'], ['tr_liable', 'liable'],
 ['tr_broad', 'broad'], ['tr_disagree', 'disagree'], ['tr_untouched', 'untouched']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'tr_summary')));
dash.draw('tr_disease', num('disease', 'tr_summary', true));

dash.draw('c_trmod', (el) => {
  const rows = ready(el, 'tr_mod');
  if (!rows) return;
  stackBars(el, rows, 'modality', window.TIERS, (c) => TIER_FILL[c] || dash.colors[0],
    'Stacked bar chart of how many targets reach each tractability tier for small molecules, antibodies and degraders');
});
dash.draw('c_trabcheck', (el) => hbar(el, 'tr_abcheck', 'tcheck',
  'Bar chart comparing Open Targets antibody accessibility with HPA localisation',
  (d) => (d.label.startsWith('Agree') ? 'var(--color-ok)' : d.label.startsWith('No HPA') ? 'var(--cds-chart-muted)' : 'var(--color-warn)')));
dash.draw('c_trwindow', (el) => hbar(el, 'tr_window', 'twin',
  'Bar chart of targets by how narrow their tissue expression is',
  (d) => (d.label === window.WINDOWS[0] ? 'var(--color-bad)' : d.label === window.WINDOWS[1] ? 'var(--color-warn)' : dash.colors[0])));
dash.draw('c_trevents', (el) => hbar(el, 'tr_events', null,
  'Bar chart of the most frequently recorded safety liability events across these targets'));

dash.draw('tr_table', (tbody) => {
  const ds = dash.data('tr_shown');
  tbody.replaceChildren();
  const msg = (text, cls) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 10; td.className = cls; td.textContent = text; tr.append(td); tbody.append(tr); };
  if (ds.status === 'loading') return msg('Loading Open Targets tractability and safety…', 'hg-empty');
  if (ds.status === 'error' || ds.status === 'missing') return msg('The Open Targets query for this disease didn’t load.', 'hg-fail');
  if (ds.status !== 'ok') return msg('—', 'hg-empty');
  if (!ds.data.length) return msg('No targets match the current picks.', 'hg-empty');
  const list = (v) => String(v || '').split('|').filter(Boolean).join(', ');
  // the glucocorticoid receptor alone carries 42 events; the count column has the total
  const capped = (v, n) => {
    const a = String(v || '').split('|').filter(Boolean);
    return a.length > n ? `${a.slice(0, n).join(', ')} … and ${a.length - n} more` : a.join(', ');
  };
  for (const r of ds.data) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(r.gene);
    const td0 = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-genebtn'; b.textContent = r.gene;
    b.addEventListener('click', () => {
      dash.setParams({q: r.gene});
      document.querySelectorAll('#hg-search').forEach((i) => { i.value = r.gene; });
      if (window.openPage) window.openPage('page-genome');   // the explorer lives there
      document.querySelectorAll('#explorer').forEach((x) => x.scrollIntoView({behavior: 'smooth', block: 'start'}));
    });
    td0.append(b); tr.append(td0);
    for (const k of ['sm', 'ab', 'pr']) {
      const td = document.createElement('td');
      td.className = 'hg-verdict'; td.textContent = r[k] || '';
      if (r[k] === 'Approved drug') td.style.color = 'var(--color-ok)';
      if (r[k] === 'No evidence') td.style.color = 'var(--color-fg-muted)';
      tr.append(td);
    }
    const tda = document.createElement('td'); tda.textContent = r.access || 'no record'; tr.append(tda);
    const tdc = document.createElement('td');
    tdc.textContent = r.abcheck || '';
    if (r.abcheck && !r.abcheck.startsWith('Agree') && !r.abcheck.startsWith('No HPA')) tdc.style.color = 'var(--color-warn)';
    tr.append(tdc);
    const tdl = document.createElement('td'); tdl.className = 'hg-n';
    tdl.textContent = r.liab != null ? fmt(r.liab) : '';
    if (r.liab > 0) tdl.style.color = 'var(--color-bad)';
    tr.append(tdl);
    for (const v of [capped(r.events, 6), r.window || '', list(r.vital)]) {
      const td = document.createElement('td'); td.textContent = v; tr.append(td);
    }
    tbody.append(tr);
  }
});

// ---------- pathway drawings ----------
[['p_tested', 'tested'], ['p_annotated', 'annotated'], ['p_background', 'background'], ['p_significant', 'significant']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'p_summary')));
[['p_disease', 'disease'], ['p_topname', 'topname'], ['p_topfold', 'topfold']]
  .forEach(([d, f]) => dash.draw(d, num(f, 'p_summary', true)));

dash.draw('c_pterms', (el) => hbar(el, 'p_terms', 'pterm',
  'Bar chart of how many of the disease’s genes sit under each top-level Reactome term'));

// Enrichment dot plot. Fold enrichment spans roughly 5x to 100x within one disease,
// so the x axis is logarithmic: on a linear scale a single D-loop-repair bar at 102x
// flattens everything else to nothing. Dot area carries the hit count, because a
// 100-fold enrichment resting on three genes is a different claim from one resting
// on twelve, and fold alone hides that.
dash.draw('c_penrich', (el) => {
  const rows = ready(el, 'p_shown');
  if (!rows) return;
  el.replaceChildren();
  if (!rows.length) {
    const p = document.createElement('p'); p.className = 'hg-empty';
    p.textContent = 'No pathway holds at least three of these genes. Try ranking by overall association, or a disease with more annotated genes.';
    el.append(p); return;
  }
  const W = Math.max(280, el.clientWidth), rowH = 26, padR = 14, axisH = 24;
  const H = rows.length * rowH + axisH + 8;
  const svg = d3.select(el).append('svg').attr('width', W).attr('height', H)
    .attr('role', 'img').attr('aria-label', 'Dot plot of pathway fold enrichment on a logarithmic scale, dot size showing how many disease genes each pathway holds');
  const probe = svg.append('g');
  const textW = (t) => { const n = probe.append('text').text(t); const w = n.node().getComputedTextLength(); n.remove(); return w; };
  const maxLbl = Math.min(W * 0.42, d3.max(rows, (r) => textW(r.name)) || 0);
  probe.remove();
  const lw = maxLbl + 10;
  const lo = d3.min(rows, (r) => r.fold), hi = d3.max(rows, (r) => r.fold);
  const x = d3.scaleLog().domain([Math.max(1, lo / 1.4), hi * 1.4]).range([lw, W - padR]);
  const rad = d3.scaleSqrt().domain([0, d3.max(rows, (r) => r.k) || 1]).range([0, 11]);
  const plotH = rows.length * rowH;

  // log ticks at readable round numbers only; d3's default log ticks crowd badly
  const ticks = [1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 500].filter((t) => t >= x.domain()[0] && t <= x.domain()[1]);
  const ax = svg.append('g').attr('transform', `translate(0,${plotH})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat((t) => t + '×').tickSize(-plotH));
  ax.select('.domain').remove();
  ax.selectAll('line').attr('stroke', 'var(--cds-chart-grid, var(--color-border))');
  svg.append('text').attr('x', (lw + W - padR) / 2).attr('y', H - 2).attr('text-anchor', 'middle')
    .attr('class', 'hg-lbl').style('fill', 'var(--color-fg-muted)').text('fold enrichment over the annotated background');

  const tip = tipFor(el);
  const g = svg.selectAll('g.hg-row').data(rows).join('g')
    .attr('class', 'hg-row')
    .attr('transform', (d, i) => `translate(0,${i * rowH})`)
    .on('pointermove', (ev, d) => tip.show(ev, d.name,
      `${d.k} of this pathway’s ${d.K} genes · ${d.fold.toFixed(1)}× enriched · q = ${fmtQ(d.q)}${d.nested ? ` · absorbs ${d.nested} nested pathway${d.nested > 1 ? 's' : ''}` : ''}`))
    .on('pointerleave', () => tip.hide());
  g.append('rect').attr('class', 'hg-hit').attr('width', W).attr('height', rowH).attr('fill', 'transparent');
  g.append('text').attr('class', 'hg-lbl').attr('x', lw - 8).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
    .each(function (d) {
      const t = d3.select(this).text(d.name);
      let s = d.name;
      while (s.length > 4 && this.getComputedTextLength() > maxLbl) { s = s.slice(0, -2); t.text(s + '…'); }
    });
  // significance is carried by fill AND by the 2px ring, never by colour alone
  g.append('circle')
    .attr('cx', (d) => x(d.fold)).attr('cy', rowH / 2)
    .attr('r', (d) => Math.max(4, rad(d.k)))
    .style('fill', (d) => (d.q < 0.05 ? dash.colors[0] : 'var(--color-bg)'))
    .style('stroke', (d) => (d.q < 0.05 ? 'var(--color-bg)' : dash.colors[0]))
    .style('stroke-width', 2);

  const legend = document.createElement('div');
  legend.className = 'hg-legend';
  for (const [label, filled] of [['q < 0.05', true], ['not significant', false]]) {
    const sp = document.createElement('span');
    const sw = document.createElement('i');
    sw.style.borderRadius = '50%';
    sw.style.background = filled ? 'var(--cds-series-1, ' + dash.colors[0] + ')' : 'transparent';
    sw.style.boxShadow = filled ? 'none' : 'inset 0 0 0 2px ' + dash.colors[0];
    sp.append(sw, document.createTextNode(label));
    legend.append(sp);
  }
  el.append(legend);
});

// q-values run from about 1e-85 to 1, so a fixed number of decimals is useless at
// one end and noise at the other
function fmtQ(q) {
  if (q == null) return '';
  if (q === 0) return '<1e-300';
  return q < 0.001 ? q.toExponential(1) : q.toFixed(3);
}

dash.draw('p_table', (tbody) => {
  const ds = dash.data('p_shown');
  tbody.replaceChildren();
  const msg = (text, cls) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 8; td.className = cls; td.textContent = text; tr.append(td); tbody.append(tr); };
  if (ds.status === 'loading') return msg('Testing pathways…', 'hg-empty');
  if (ds.status === 'error' || ds.status === 'missing') return msg('The pathway table couldn’t load its data.', 'hg-fail');
  if (ds.status !== 'ok') return msg('—', 'hg-empty');
  if (!ds.data.length) return msg('No pathway holds at least three of these genes.', 'hg-empty');
  for (const r of ds.data) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(r.id);

    const tdn = document.createElement('td');
    const a = document.createElement('a');
    a.href = 'https://reactome.org/PathwayBrowser/#/' + r.id;
    a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.name;
    tdn.append(a);
    if (r.nested) {
      const sm = document.createElement('span'); sm.className = 'hg-note';
      sm.textContent = ` +${r.nested} nested`;
      tdn.append(sm);
    }
    tr.append(tdn);

    const tdt = document.createElement('td'); tdt.textContent = r.top; tr.append(tdt);
    const tdk = document.createElement('td'); tdk.className = 'hg-n'; tdk.textContent = `${r.k} / ${r.K}`; tr.append(tdk);
    const tdf = document.createElement('td'); tdf.className = 'hg-n'; tdf.textContent = r.fold.toFixed(1) + '×'; tr.append(tdf);
    const tdq = document.createElement('td'); tdq.className = 'hg-n'; tdq.textContent = fmtQ(r.q);
    if (r.q >= 0.05) tdq.style.color = 'var(--color-fg-muted)';
    tr.append(tdq);

    const tdm = document.createElement('td'); tdm.className = 'hg-n';
    tdm.textContent = r.scored ? `${r.makeable} / ${r.scored}` : '';
    tdm.title = 'Genes in this pathway that look straightforward or moderate to express, of those with a UniProt feature record';
    if (r.scored && r.makeable === 0) tdm.style.color = 'var(--color-warn)';
    tr.append(tdm);

    const tdg = document.createElement('td');
    tdg.textContent = r.hits.length > 12 ? r.hits.slice(0, 12).join(', ') + ` … and ${r.hits.length - 12} more` : r.hits.join(', ');
    tr.append(tdg);

    const tds = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'hg-btn';
    b.textContent = `Send ${r.hits.length} →`;
    b.setAttribute('aria-label', `Put the ${r.hits.length} genes of ${r.name} in force on every page`);
    b.addEventListener('click', () => {
      const sum = dash.data('p_summary');
      const dz = sum.status === 'ok' && sum.data[0] ? sum.data[0].disease : 'disease';
      dash.setParams({genes: r.hits, gset: `${dz} · ${r.name}`});
      if (window.openPage) window.openPage('page-tract');
    });
    tds.append(b); tr.append(tds);
    tbody.append(tr);
  }
});

// pathway page controls
// The 103-disease list is markup, and it lives once — on page 2. Page 5's picker
// clones it rather than repeating it, so the two can never drift apart. Built on
// the first draw only; later draws just set the value, which leaves an open
// dropdown and the caret alone.
dash.draw('pw_picker', (el) => {
  let sel = el.querySelector('select');
  if (!sel) {
    const src = document.querySelector('#dz-disease');
    if (!src) return;
    sel = document.createElement('select');
    sel.className = 'dash-select';
    sel.id = 'pw-disease';
    sel.setAttribute('aria-label', 'Disease');
    for (const node of src.children) sel.append(node.cloneNode(true));
    sel.addEventListener('change', () => dash.setParams({dz: sel.value, dcat: '', pterm: ''}));
    el.replaceChildren(sel);
  }
  const cur = dash.params().dz;
  if (cur && sel.value !== cur) sel.value = cur;
});
document.querySelectorAll('#pw-set').forEach((sel) => sel.addEventListener('change', () => dash.setParams({pset: sel.value, pterm: ''})));
document.querySelectorAll('#pw-dis').forEach((sel) => sel.addEventListener('change', () => dash.setParams({pdis: sel.value, pterm: ''})));
dash.onData(() => {
  const p = dash.params();
  document.querySelectorAll('#pw-set').forEach((s) => { const v = p.pset || 'overall'; if (s.value !== v) s.value = v; });
  document.querySelectorAll('#pw-dis').forEach((s) => { const v = p.pdis || ''; if (s.value !== v) s.value = v; });
});
