// Rebuild one row object per gene from the file's columnar layout (pure reshape; no values change)
dash.loader('genes', {
  description: 'Turns the file’s column list and per-gene value lists into one row per gene.',
  fn: ({answer}) => ({columns: answer.columns, rows: answer.data.map((v) => Object.fromEntries(answer.columns.map((c, i) => [c, v[i]])))}),
});

// Same columnar layout as the gene file: column names once, then one list per protein.
dash.loader('mfg', {
  description: 'Turns the file’s column list and per-protein value lists into one row per protein.',
  fn: ({answer}) => ({columns: answer.columns, rows: answer.data.map((v) => Object.fromEntries(answer.columns.map((c, i) => [c, v[i]])))}),
});

// Shared filtering and counting used by every calc below
window.HG = (function () {
  const LISTS = ['tissues', 'systems', 'pclass', 'mf', 'bp', 'loc', 'disease', 'family'];   // '|'-separated columns
  const FIELD = {system: 'systems', tissue: 'tissues', spec: 'spec', pclass: 'pclass', mf: 'mf', bp: 'bp', loc: 'loc', secr: 'secr', disease: 'disease', chr: 'chr',
    mband: 'band', mstrat: 'strategy', maccess: 'access', mglycan: 'glycan', mhost: 'rec'};
  const memo = new WeakMap();
  // Split each gene's lists once per load, and fold in that gene's manufacturability row
  // so one filter pass covers both sources. Memoised on the pair of arrays, since either
  // can be [] while the other is still loading.
  function prep(genes, mfg) {
    let outer = memo.get(genes);
    if (!outer) { outer = new WeakMap(); memo.set(genes, outer); }
    let p = outer.get(mfg);
    if (!p) {
      const byGene = new Map((mfg || []).map((m) => [m.gene, m]));
      p = genes.map((g) => {
        const m = byGene.get(g.gene);
        const o = {g: m ? Object.assign({}, m, g) : g};   // gene columns win on the shared keys
        for (const k of LISTS) o[k] = g[k] ? String(g[k]).split('|') : [];
        return o;
      });
      outer.set(mfg, p);
    }
    return p;
  }
  const vals = (o, field) => (LISTS.includes(field) ? o[field] : (o.g[field] ? [o.g[field]] : []));
  // true when a gene passes every active filter except the one named in skip
  function passes(o, params, skip) {
    for (const [p, field] of Object.entries(FIELD)) {
      if (p === skip || !params[p]) continue;
      if (!vals(o, field).includes(params[p])) return false;
    }
    // a disease gene set sent over from the Disease genetics page
    if (Array.isArray(params.genes) && params.genes.length && !params.genes.includes(o.g.gene)) return false;
    const q = String(params.q || '').trim().toLowerCase();
    if (q) {
      const g = o.g;
      const hit = String(g.gene).toLowerCase().startsWith(q) || String(g.name).toLowerCase().includes(q) || String(g.family).toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  }
  // count genes per value of one facet among genes passing the other filters
  function facet(genes, mfg, params, param, top = Infinity, order = null) {
    const field = FIELD[param];
    const counts = new Map();
    let base = 0;
    for (const o of prep(genes, mfg)) {
      if (!passes(o, params, param)) continue;
      base++;
      for (const v of vals(o, field)) counts.set(v, (counts.get(v) || 0) + 1);
    }
    let rows = [...counts].map(([label, n]) => ({label, genes: n, pct: base ? +(100 * n / base).toFixed(1) : 0}));
    if (order) rows.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    else rows.sort((a, b) => b.genes - a.genes || d3.ascending(a.label, b.label));
    const picked = params[param];
    const kept = rows.slice(0, top);
    if (picked && !kept.some((r) => r.label === picked)) { const r = rows.find((x) => x.label === picked); if (r) kept.push(r); }
    return kept;
  }
  const matching = (genes, mfg, params) => prep(genes, mfg).filter((o) => passes(o, params, null)).map((o) => o.g);
  return {facet, matching};
})();

const CHR_ORDER = [...Array.from({length: 22}, (_, i) => String(i + 1)), 'X', 'Y', 'MT', 'Unmapped'];
const SPEC_ORDER = ['Tissue enriched', 'Group enriched', 'Tissue enhanced', 'Low tissue specificity', 'Not detected'];

dash.calc('kpis', {
  inputs: ['genes'], title: 'Genome-wide headline counts', description: 'Counts across all protein-coding genes, ignoring filters.',
  fn: (genes) => {
    const has = (g, col, v) => String(g[col] || '').split('|').includes(v);
    const elevated = genes.filter((g) => g.tissues).length;
    const sys = d3.rollups(genes.flatMap((g) => (g.systems ? g.systems.split('|') : [])), (v) => v.length, (s) => s).sort((a, b) => b[1] - a[1]);
    return [{
      genes: genes.length,
      elevated,
      elevated_pct: +(100 * elevated / genes.length).toFixed(1),
      enriched: genes.filter((g) => g.spec === 'Tissue enriched').length,
      disease_variant: genes.filter((g) => has(g, 'disease', 'Disease variant')).length,
      fda: genes.filter((g) => has(g, 'pclass', 'FDA approved drug targets')).length,
      secreted: genes.filter((g) => String(g.secr || '').startsWith('Secreted')).length,
      top_system: sys[0][0], top_system_genes: sys[0][1], second_system: sys[1][0], second_system_genes: sys[1][1],
    }];
  },
});
dash.calc('loci_totals', {
  inputs: ['loci'], title: 'HGNC loci by group', description: 'Sums of approved loci per HGNC locus group.',
  fn: (loci) => {
    const sum = (grp) => d3.sum(loci.filter((r) => !grp || r.group === grp), (r) => +r.loci);
    return [{all: sum(null), protein_coding: sum('protein-coding gene'), ncrna: sum('non-coding RNA'), pseudogene: sum('pseudogene'), other: sum('other')}];
  },
});
dash.calc('match_count', {inputs: ['genes', 'mfg'], title: 'Genes matching filters', fn: (genes, mfg) => window.HG.matching(genes, mfg, dash.params()).length});
dash.calc('f_system', {inputs: ['genes', 'mfg'], title: 'Genes by organ system', description: 'Tissue-elevated genes per organ system, among genes passing the other filters.', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'system')});
dash.calc('f_tissue', {inputs: ['genes', 'mfg'], title: 'Genes by tissue', description: 'Tissue-elevated genes per HPA tissue, among genes passing the other filters.', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'tissue')});
dash.calc('f_spec', {inputs: ['genes', 'mfg'], title: 'Genes by tissue specificity', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'spec', Infinity, SPEC_ORDER)});
dash.calc('f_pclass', {inputs: ['genes', 'mfg'], title: 'Genes by protein class', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'pclass')});
dash.calc('f_mf', {inputs: ['genes', 'mfg'], title: 'Genes by molecular function (top 25)', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'mf', 25)});
dash.calc('f_bp', {inputs: ['genes', 'mfg'], title: 'Genes by biological process (top 25)', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'bp', 25)});
dash.calc('f_loc', {inputs: ['genes', 'mfg'], title: 'Genes by subcellular location (top 20)', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'loc', 20)});
dash.calc('f_secr', {inputs: ['genes', 'mfg'], title: 'Genes by secretome location', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'secr')});
dash.calc('f_disease', {inputs: ['genes', 'mfg'], title: 'Genes by disease keyword (top 20)', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'disease', 20)});
dash.calc('f_chr', {inputs: ['genes', 'mfg'], title: 'Genes by chromosome', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'chr', Infinity, CHR_ORDER)});
dash.calc('gene_hits', {
  inputs: ['genes', 'mfg'], title: 'Genes matching filters (first 200)', description: 'Sorted by tissue specificity when an organ or tissue is picked, else by symbol.',
  fn: (genes, mfg) => {
    const p = dash.params();
    const rank = (g) => (p.system || p.tissue ? SPEC_ORDER.indexOf(g.spec) : 0);
    return window.HG.matching(genes, mfg, p).sort((a, b) => rank(a) - rank(b) || d3.ascending(a.gene, b.gene)).slice(0, 200);
  },
});

// ---------- disease genetics (live Open Targets query) ----------
dash.loader('dz_assoc', {
  description: 'Merges the two ranked lists (overall and genetic evidence) into one row per gene, with each Open Targets evidence source as a column (0 where it has none).',
  fn: ({answer}) => {
    if (answer && answer.status && answer.status !== 'success') throw new Error(answer.message || 'Open Targets query failed');
    const d = answer && answer.data && answer.data.disease;
    if (!d) throw new Error('Open Targets returned no disease for this ID');
    const SRC = ['genomics_england', 'gene2phenotype', 'orphanet', 'clingen', 'eva', 'uniprot_variants', 'uniprot_literature', 'gene_burden',
      'gwas_credible_sets', 'cancer_gene_census', 'intogen', 'eva_somatic', 'cancer_biomarkers', 'clinical_precedence', 'impc', 'europepmc'];
    const byId = new Map();
    for (const part of ['overall', 'genetic']) {
      for (const r of (d[part] && d[part].rows) || []) {
        if (byId.has(r.target.id)) continue;
        const dt = Object.fromEntries((r.datatypeScores || []).map((x) => [x.id, x.score]));
        const ds = Object.fromEntries((r.datasourceScores || []).map((x) => [x.id, x.score]));
        const row = {gene: r.target.approvedSymbol, ensembl: r.target.id, name: r.target.approvedName, disease: d.name, disease_id: d.id,
          linked_genes: d.overall ? d.overall.count : null, overall: r.score, genetic: dt.genetic_association || 0};
        for (const s of SRC) row[s] = ds[s] || 0;
        byId.set(r.target.id, row);
      }
    }
    return [...byId.values()];
  },
});

const DZ_ROUTES = ['Inherited (curated panels)', 'Inherited (rare-variant burden)', 'Common variants (GWAS)', 'Acquired in tumor (somatic)', 'Other evidence only'];
window.DZ_ROUTES = DZ_ROUTES;
dash.calc('dz_rows', {
  inputs: ['dz_assoc'], title: 'Disease genes by evidence group',
  description: 'Each group is the highest Open Targets source score in it, rounded to 2 decimals. Main route = first group scoring at least 0.5, in the order curated panels, burden, GWAS, somatic.',
  fn: (assoc) => {
    const r2 = (v) => Math.round((+v || 0) * 100) / 100;
    const rows = assoc.map((a) => {
      const g = {
        gene: a.gene, ensembl: a.ensembl, name: a.name,
        curated: r2(Math.max(a.genomics_england, a.gene2phenotype, a.orphanet, a.clingen)),
        clinvar: r2(Math.max(a.eva, a.uniprot_variants, a.uniprot_literature)),
        burden: r2(a.gene_burden),
        gwas: r2(a.gwas_credible_sets),
        somatic: r2(Math.max(a.cancer_gene_census, a.intogen, a.eva_somatic, a.cancer_biomarkers)),
        drug: r2(a.clinical_precedence), mouse: r2(a.impc), lit: r2(a.europepmc),
        overall: r2(a.overall), genetic: r2(a.genetic),
      };
      g.category = g.curated >= 0.5 ? DZ_ROUTES[0] : g.burden >= 0.5 ? DZ_ROUTES[1] : g.gwas >= 0.5 ? DZ_ROUTES[2] : g.somatic >= 0.5 ? DZ_ROUTES[3] : DZ_ROUTES[4];
      return g;
    });
    const key = dash.params().drank === 'genetic' ? 'genetic' : 'overall';
    return rows.sort((a, b) => b[key] - a[key] || d3.ascending(a.gene, b.gene));
  },
});
dash.calc('dz_cats', {
  inputs: ['dz_rows'], title: 'Disease genes per main evidence route',
  fn: (rows) => DZ_ROUTES.map((label) => ({label, genes: rows.filter((r) => r.category === label).length})).filter((r) => r.genes > 0),
});
dash.calc('dz_shown', {
  inputs: ['dz_rows'], title: 'Disease genes shown (up to 40)',
  fn: (rows) => { const c = dash.params().dcat; return rows.filter((r) => !c || r.category === c).slice(0, 40); },
});
dash.calc('dz_summary', {
  inputs: ['dz_assoc', 'dz_rows'], title: 'Disease summary',
  fn: (assoc, rows) => [{
    disease: assoc.length ? assoc[0].disease : '', linked_genes: assoc.length ? assoc[0].linked_genes : 0, examined: rows.length,
    inherited: rows.filter((r) => r.category === DZ_ROUTES[0] || r.category === DZ_ROUTES[1]).length,
    gwas: rows.filter((r) => r.category === DZ_ROUTES[2]).length,
    somatic: rows.filter((r) => r.category === DZ_ROUTES[3]).length,
  }],
});

// ---------- expression & manufacturability ----------
const HOSTS = [
  {id: 'sf9', label: 'Sf9 / BEVS'},
  {id: 'cho', label: 'CHO'},
  {id: 'ecoli', label: 'E. coli'},
  {id: 'yeast', label: 'Yeast (P. pastoris)'},
];
// best to worst; the stacked host chart and its legend both read this order
const VERDICTS = ['Good', 'Workable', 'Workable — refold', 'Aglycosyl only', 'Hard', 'Unsuitable'];
window.HOSTS = HOSTS; window.VERDICTS = VERDICTS;
const MBANDS = ['Straightforward', 'Moderate', 'Difficult', 'Very difficult'];

dash.calc('m_band', {inputs: ['genes', 'mfg'], title: 'Genes by expression difficulty', description: 'Difficulty band among genes passing the other filters.', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'mband', Infinity, MBANDS)});
dash.calc('m_strategy', {inputs: ['genes', 'mfg'], title: 'Genes by construct strategy', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'mstrat')});
dash.calc('m_access', {inputs: ['genes', 'mfg'], title: 'Genes by extracellular accessibility', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'maccess')});
dash.calc('m_glycan', {inputs: ['genes', 'mfg'], title: 'Genes by BEVS glycan risk', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'mglycan')});
dash.calc('m_host', {inputs: ['genes', 'mfg'], title: 'Genes by first-choice host', fn: (genes, mfg) => window.HG.facet(genes, mfg, dash.params(), 'mhost')});

dash.calc('m_hosts', {
  inputs: ['genes', 'mfg'], title: 'Host verdicts across the four hosts',
  description: 'For each host, how many of the genes passing the current filters fall in each verdict.',
  fn: (genes, mfg) => {
    const rows = window.HG.matching(genes, mfg, dash.params());
    return HOSTS.map(({id, label}) => {
      const r = {host: label, total: 0};
      for (const v of VERDICTS) r[v] = 0;
      for (const g of rows) { if (g[id] != null && r[g[id]] != null) { r[g[id]]++; r.total++; } }
      return r;
    });
  },
});

dash.calc('m_summary', {
  inputs: ['genes', 'mfg'], title: 'Manufacturability summary',
  fn: (genes, mfg) => {
    const rows = window.HG.matching(genes, mfg, dash.params()).filter((g) => g.band);
    const n = (f) => rows.filter(f).length;
    const accessible = n((g) => g.access === 'Secreted' || g.access === 'Cell surface');
    return [{
      scored: rows.length,
      easy: n((g) => g.band === 'Straightforward'),
      hard: n((g) => g.band === 'Very difficult'),
      accessible,
      // the antigen / biologics-target shortlist: reachable by antibody or as a subunit
      // immunogen, buildable as a soluble construct, and not glycan-critical for BEVS
      antigen: n((g) => (g.access === 'Secreted' || g.access === 'Cell surface')
        && g.tm <= 1 && g.glycan !== 'Glycan-dependent — verify in BEVS'),
      ecoli_good: n((g) => g.ecoli === 'Good'),
      sf9_good: n((g) => g.sf9 === 'Good'),
      ptm_limited: n((g) => g.ptm && g.ptm !== 'None host-limiting'),
    }];
  },
});

dash.calc('m_shown', {
  inputs: ['genes', 'mfg'], title: 'Manufacturability detail (first 60)',
  description: 'Genes passing the current filters that have a UniProt feature record, hardest first.',
  fn: (genes, mfg) => window.HG.matching(genes, mfg, dash.params()).filter((g) => g.band)
    .sort((a, b) => b.score - a.score || d3.ascending(a.gene, b.gene)).slice(0, 60),
});

// ---------- safety & tractability (live Open Targets query) ----------
dash.loader('tract', {
  description: 'One row per target: the best tractability tier Open Targets records for each modality, plus its recorded safety liabilities.',
  fn: ({answer}) => {
    if (answer && answer.status && answer.status !== 'success') throw new Error(answer.message || 'Open Targets query failed');
    const d = answer && answer.data && answer.data.disease;
    if (!d) throw new Error('Open Targets returned no disease for this ID');
    // A target carries one true/false flag per bucket per modality. Clinical precedent
    // outranks any structural prediction, so the best tier wins and the several predicted
    // buckets collapse to one "Predicted".
    const tier = (tr, mod) => {
      const on = new Set((tr || []).filter((x) => x.modality === mod && x.value).map((x) => x.label));
      if (on.has('Approved Drug')) return 'Approved drug';
      if (on.has('Advanced Clinical')) return 'Advanced clinical';
      if (on.has('Phase 1 Clinical')) return 'Phase 1';
      return on.size ? 'Predicted' : 'No evidence';
    };
    return ((d.associatedTargets && d.associatedTargets.rows) || []).map((r) => {
      const t = r.target, sl = t.safetyLiabilities || [];
      return {
        gene: t.approvedSymbol, ensembl: t.id, disease: d.name, score: Math.round(r.score * 100) / 100,
        sm: tier(t.tractability, 'SM'), ab: tier(t.tractability, 'AB'), pr: tier(t.tractability, 'PR'),
        liab: sl.length,
        events: [...new Set(sl.map((x) => x.event).filter(Boolean))].join('|'),
        organs: [...new Set(sl.flatMap((x) => (x.biosamples || []).map((b) => b.tissueLabel || b.cellLabel)).filter(Boolean))].join('|'),
      };
    });
  },
});

const TIERS = ['Approved drug', 'Advanced clinical', 'Phase 1', 'Predicted', 'No evidence'];
const MODALITIES = [{id: 'sm', label: 'Small molecule'}, {id: 'ab', label: 'Antibody'}, {id: 'pr', label: 'PROTAC / degrader'}];
// Organs where on-target activity is most likely to become dose-limiting toxicity.
const VITAL = ['heart muscle', 'brain', 'liver', 'kidney', 'bone marrow', 'lung'];
const ABCHECK = ['Agree — accessible', 'Agree — intracellular', 'HPA accessible, Open Targets not', 'Open Targets accessible, HPA not', 'No HPA localisation record'];
const WINDOWS = ['Broadly expressed — no tissue window', 'Elevated in a vital organ', 'Elevated outside vital organs', 'Not detected anywhere', 'No expression record'];
window.TIERS = TIERS; window.MODALITIES = MODALITIES; window.ABCHECK = ABCHECK; window.WINDOWS = WINDOWS;

dash.calc('tr_rows', {
  inputs: ['tract', 'genes', 'mfg'], title: 'Targets with tractability, safety and expression',
  description: 'Joins the Open Targets tractability and safety record to HPA localisation and tissue expression, and narrows to a sent gene set when one is in force.',
  fn: (tract, genes, mfg) => {
    const byGene = new Map(genes.map((g) => [g.gene, g]));
    const mByGene = new Map(mfg.map((m) => [m.gene, m]));
    const sent = dash.params().genes;
    const wanted = Array.isArray(sent) && sent.length ? new Set(sent) : null;
    return tract.filter((t) => !wanted || wanted.has(t.gene)).map((t) => {
      const g = byGene.get(t.gene);
      const m = mByGene.get(t.gene);
      // Open Targets' antibody buckets rest on predicted localisation; HPA's come from
      // immunofluorescence. Where the two disagree a biologics plan is resting on one of them.
      const otOpen = t.ab !== 'No evidence';
      const hpaOpen = !!m && (m.access === 'Cell surface' || m.access === 'Secreted');
      const abcheck = !m ? ABCHECK[4]
        : otOpen && hpaOpen ? ABCHECK[0] : !otOpen && !hpaOpen ? ABCHECK[1] : hpaOpen ? ABCHECK[2] : ABCHECK[3];
      const tissues = g ? String(g.tissues || '').split('|').filter(Boolean) : [];
      const vital = tissues.filter((x) => VITAL.includes(x));
      const win = !g ? WINDOWS[4]
        : g.spec === 'Low tissue specificity' ? WINDOWS[0]
        : vital.length ? WINDOWS[1]
        : g.spec === 'Not detected' ? WINDOWS[3] : WINDOWS[2];
      return Object.assign({}, t, {
        access: m ? m.access : '', spec: g ? g.spec : '', rec: m ? m.rec : '',
        abcheck, window: win, vital: vital.join('|'),
      });
    });
  },
});

dash.calc('tr_summary', {
  inputs: ['tr_rows'], title: 'Safety and tractability summary',
  fn: (rows) => {
    const n = (f) => rows.filter(f).length;
    return [{
      targets: rows.length,
      disease: rows.length ? rows[0].disease : '',
      approved: n((r) => r.sm === 'Approved drug' || r.ab === 'Approved drug' || r.pr === 'Approved drug'),
      ab_open: n((r) => r.ab !== 'No evidence'),
      liable: n((r) => r.liab > 0),
      broad: n((r) => r.window === WINDOWS[0]),
      vital: n((r) => r.window === WINDOWS[1]),
      disagree: n((r) => r.abcheck === ABCHECK[2] || r.abcheck === ABCHECK[3]),
      untouched: n((r) => r.sm === 'No evidence' && r.ab === 'No evidence' && r.pr === 'No evidence'),
    }];
  },
});
dash.calc('tr_mod', {
  inputs: ['tr_rows'], title: 'Targets per modality and tractability tier',
  fn: (rows) => MODALITIES.map(({id, label}) => {
    const r = {modality: label, total: rows.length};
    for (const t of TIERS) r[t] = rows.filter((x) => x[id] === t).length;
    return r;
  }),
});
// shared shape for the small facet charts on this page: {label, genes}
const trFacet = (rows, key, order) => order.map((label) => ({label, genes: rows.filter((r) => r[key] === label).length})).filter((r) => r.genes > 0);
dash.calc('tr_abcheck', {inputs: ['tr_rows'], title: 'Antibody accessibility: Open Targets vs HPA', fn: (rows) => trFacet(rows, 'abcheck', ABCHECK)});
dash.calc('tr_window', {inputs: ['tr_rows'], title: 'Targets by expression window', fn: (rows) => trFacet(rows, 'window', WINDOWS)});
dash.calc('tr_events', {
  inputs: ['tr_rows'], title: 'Most frequent safety liability events (top 15)',
  fn: (rows) => {
    const c = new Map();
    for (const r of rows) for (const e of String(r.events || '').split('|').filter(Boolean)) c.set(e, (c.get(e) || 0) + 1);
    return [...c].map(([label, genes]) => ({label, genes}))
      .sort((a, b) => b.genes - a.genes || d3.ascending(a.label, b.label)).slice(0, 15);
  },
});
dash.calc('tr_shown', {
  inputs: ['tr_rows'], title: 'Targets shown',
  description: 'Narrowed by the cross-check and expression-window picks on this page; most liabilities first.',
  fn: (rows) => {
    const p = dash.params();
    return rows.filter((r) => (!p.tcheck || r.abcheck === p.tcheck) && (!p.twin || r.window === p.twin))
      .sort((a, b) => b.liab - a.liab || b.score - a.score || d3.ascending(a.gene, b.gene));
  },
});
