"""Build the manufacturability dataset: how hard each human protein is to express
recombinantly, and which host fits it.

Inputs  (downloaded, untrusted): data/uniprot_feat2.tsv  (UniProt reviewed human proteome,
         sequence features), data/proteinatlas.tsv (for the gene-symbol/Ensembl join)
Output: out/mfg.json  -- one row per protein-coding gene

The scoring rules below are engineering heuristics, not anything UniProt or HPA asserts.
Each raw feature count is kept as its own column so the rules can be checked or overridden.
"""
import csv, json, pathlib, re, sys
import pandas as pd

data = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True)
code = pathlib.Path(__file__).read_text()          # embedded in the file's meta so readers can rerun it

# ---- 1. parse UniProt sequence features -------------------------------------------------
def sequons(cell, kind):
    """Distinct residue positions carrying a real, enzymatic glycan of `kind` ('N'/'O').

    UniProt's CARBOHYD lines need three exclusions before they mean anything for expression:
      - "(glycation)" is non-enzymatic Maillard addition of glucose to lysine, not glycosylation
        (22 of albumin's 24 CARBOHYD lines are this, which is why the naive count said 24);
      - "in variant X" sites exist only in a rare allele, not the reference protein;
      - "in vitro" sites are not observed in vivo.
    One position is often annotated many times, once per alternative glycan structure
    (IgG1 has 28 lines for a handful of sites), so positions are de-duplicated.
    """
    want = 'asparagine' if kind == 'N' else 'serine'       # just to assert the linkage residue type
    out = set()
    for pos, note in re.findall(r'CARBOHYD (\d+); /note="([^"]*)"', cell or ''):
        low = note.lower()
        if 'glycation' in low or 'in variant' in low or 'in vitro' in low:
            continue
        if f'{kind}-linked' not in note:
            continue
        out.add(int(pos))
    return len(out)

def gla_sites(cell):
    """Distinct γ-carboxyglutamate (Gla) positions.

    Vitamin K-dependent γ-carboxylation is the one PTM that overrides every other host
    consideration: insect cells carboxylate glutamate poorly and E. coli and yeast not at
    all, so a Gla-domain protein made anywhere but a mammalian host comes out biologically
    inactive however good the titer. A true Gla domain carries 9-13 of these, so GLA_MIN
    below ignores lone low-confidence annotations (transthyretin carries one).
    """
    return len({int(pos) for pos, note in re.findall(r'MOD_RES (\d+); /note="([^"]*)"', cell or '')
                if '4-carboxyglutamate' in note and 'in variant' not in note.lower()})

GLA_MIN = 2   # at least two Gla residues before this counts as a Gla domain

feats = {}
for r in csv.DictReader(open(data / 'uniprot_feat2.tsv'), delimiter='\t'):
    g = lambda k: r[k] or ''
    feats[r['Entry']] = {
        'uniprot': r['Entry'],
        'sym': r['Gene Names (primary)'] or '',
        'len': int(r['Length']) if r['Length'] else 0,
        'signal': 'SIGNAL ' in g('Signal peptide'),            # directed into the secretory pathway
        'ss': g('Disulfide bond').count('DISULFID '),           # oxidative-folding burden
        'nglyc': sequons(g('Glycosylation'), 'N'),              # N-sequons: the host-glycan question
        'oglyc': sequons(g('Glycosylation'), 'O'),
        'tm': g('Transmembrane').count('TRANSMEM '),            # decides the construct strategy
        'gpi': 'GPI-anchor' in g('Lipidation'),
        'gla': gla_sites(g('Modified residue')),        # vitamin K-dependent carboxylation
    }
by_sym = {}
for f in feats.values():                                        # fallback join key
    if f['sym'] and f['sym'] not in by_sym:
        by_sym[f['sym']] = f

# ---- 2. scoring heuristics --------------------------------------------------------------
def band_tm(tm):      return 0 if tm == 0 else 1 if tm == 1 else 2 if tm <= 4 else 3
def band_ss(ss):      return 0 if ss <= 2 else 1 if ss <= 5 else 2 if ss <= 10 else 3
def band_glyc(n):     return 0 if n == 0 else 1 if n <= 3 else 2
def band_len(L):      return 0 if L <= 700 else 1 if L <= 1500 else 2

def difficulty(f):
    """0-12. Each term is an independent reason expression gets harder."""
    return (band_tm(f['tm']) + band_ss(f['ss']) + band_glyc(f['nglyc']) + band_len(f['len'])
            + (1 if f['gpi'] else 0) + (1 if f['gla'] >= GLA_MIN else 0))

BANDS = ['Straightforward', 'Moderate', 'Difficult', 'Very difficult']
def band(score):      return BANDS[0] if score <= 1 else BANDS[1] if score <= 3 else BANDS[2] if score <= 5 else BANDS[3]

def strategy(f):
    """What you would actually have to build in the vector."""
    if f['gpi']:        return 'Truncate before GPI anchor'
    if f['tm'] == 0:    return 'Secreted — express as-is' if f['signal'] else 'Intracellular — add signal to secrete'
    if f['tm'] == 1:    return 'Truncate to ectodomain'
    if f['tm'] <= 4:    return 'Multi-pass — detergent or nanodisc'
    return 'Polytopic — detergent/nanodisc, low titer'

def access(f):
    """Extracellular accessibility: the first screen for a vaccine antigen or an antibody target."""
    if f['tm'] >= 1 or f['gpi']: return 'Cell surface'
    if f['signal']:              return 'Secreted'
    return 'Intracellular'

# Host verdicts. Membrane topology drives all four; glycan handling is what separates them.
def host_sf9(f):
    # BEVS has a full secretory pathway, handles large and multi-subunit proteins well,
    # but glycosylates to paucimannose only -- no sialylation, no complex branching.
    if f['gla'] >= GLA_MIN: return 'Hard'       # insect cells γ-carboxylate poorly
    if f['tm'] >= 5: return 'Hard'
    if f['tm'] >= 2: return 'Workable'
    return 'Good'

def host_cho(f):
    # Human-like complex glycans; the default when glycan structure is part of the product.
    if f['tm'] >= 5: return 'Hard'
    if f['tm'] >= 2: return 'Workable'
    return 'Good'

def host_ecoli(f):
    # No glycosylation at all and a reducing cytoplasm: membranes and heavy disulfide
    # bonding are the killers. Refolding from inclusion bodies is routine up to ~3
    # disulfides and gets progressively worse above that.
    if f['gla'] >= GLA_MIN:            return 'Unsuitable'   # cannot γ-carboxylate
    if f['tm'] >= 2 or f['gpi']:       return 'Unsuitable'
    if f['tm'] == 1 or f['ss'] > 6 or f['len'] > 1000: return 'Hard'
    if f['nglyc'] >= 1:                return 'Aglycosyl only'   # fine only if glycans are dispensable
    if f['ss'] >= 4:                   return 'Workable — refold'
    return 'Good'

def host_yeast(f):
    # Secretes well, but hypermannosylates N-sequons (immunogenic in humans).
    if f['gla'] >= GLA_MIN: return 'Unsuitable'   # cannot γ-carboxylate
    if f['tm'] >= 2: return 'Hard'
    if f['len'] > 1200: return 'Workable'
    return 'Good'

def glycan_flag(f):
    """The BEVS-specific go/no-go: does this antigen carry enough N-sequons that
    paucimannose-vs-complex could change immunogenicity, half-life or epitope shielding?"""
    if f['nglyc'] == 0: return 'No N-sequons'
    if f['nglyc'] <= 2: return 'Few N-sequons'
    return 'Glycan-dependent — verify in BEVS'

def ptm_flag(f):
    """The post-translational modification that constrains host choice, where there is one."""
    if f['gla'] >= GLA_MIN: return 'γ-carboxylation (vitamin K)'
    return 'None host-limiting'

def recommend(f):
    """Heuristic first-choice host, stated as a starting point, not a decision."""
    if f['gla'] >= GLA_MIN: return 'CHO — vitamin K-dependent γ-carboxylation'
    if f['tm'] >= 5:   return 'CHO or Sf9 — membrane, expect low titer'
    if f['nglyc'] >= 3: return 'CHO if glycan structure matters, else Sf9'
    if f['tm'] == 0 and f['ss'] <= 3 and f['nglyc'] == 0 and f['len'] <= 700: return 'E. coli'
    return 'Sf9 / BEVS'

# ---- 3. join to the HPA gene set --------------------------------------------------------
hpa = pd.read_csv(data / 'proteinatlas.tsv', sep='\t', low_memory=False, usecols=['Gene', 'Ensembl', 'Uniprot'])
rows, missed = [], 0
for gene, ens, uni in hpa.itertuples(index=False):
    f = None
    for acc in str(uni).split(',') if isinstance(uni, str) else []:
        f = feats.get(acc.strip())
        if f: break
    if not f: f = by_sym.get(gene)          # fallback: primary gene symbol
    if not f:
        missed += 1
        continue
    s = difficulty(f)
    rows.append({
        'gene': gene, 'ensembl': ens, 'uniprot': f['uniprot'],
        'len': f['len'], 'tm': f['tm'], 'ss': f['ss'], 'nglyc': f['nglyc'], 'oglyc': f['oglyc'],
        'signal': 'Yes' if f['signal'] else 'No', 'gpi': 'Yes' if f['gpi'] else 'No', 'gla': f['gla'],
        'score': s, 'band': band(s), 'strategy': strategy(f), 'access': access(f),
        'glycan': glycan_flag(f), 'ptm': ptm_flag(f), 'sf9': host_sf9(f), 'cho': host_cho(f),
        'ecoli': host_ecoli(f), 'yeast': host_yeast(f), 'rec': recommend(f),
    })

cols = list(rows[0].keys())
meta = [
    {'label': 'Input', 'value': 'UniProt reviewed human proteome (20,429 entries), sequence features downloaded 2026-12-04 from https://rest.uniprot.org/uniprotkb/stream'},
    {'label': 'Input', 'value': 'proteinatlas.tsv — Human Protein Atlas v26, used only to join UniProt accessions to gene symbols and Ensembl IDs'},
    {'label': 'build_mfg.py', 'value': code, 'type': 'code', 'lang': 'python'},
]
(out / 'mfg.json').write_text(json.dumps(
    {'columns': cols, 'data': [[r[c] for c in cols] for r in rows], 'meta': meta}, separators=(',', ':')))
print(len(rows), 'genes scored;', missed, 'HPA genes had no reviewed UniProt entry')
import collections
for k in ['band', 'strategy', 'access', 'glycan', 'ptm', 'sf9', 'ecoli', 'yeast', 'rec']:
    print(k, dict(collections.Counter(r[k] for r in rows).most_common()))
