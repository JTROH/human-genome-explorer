# Build the two dashboard data files from HGNC + Human Protein Atlas (HPA v26).
# Inputs (downloaded, untrusted): data/hgnc.tsv, data/proteinatlas.tsv
# Outputs: out/genes.json (one row per protein-coding gene), out/loci.json (HGNC locus-type counts)
import json, sys, pathlib
import pandas as pd

data_dir = pathlib.Path(sys.argv[1])          # folder holding the downloads
out_dir = pathlib.Path(sys.argv[2]); out_dir.mkdir(exist_ok=True)
code = pathlib.Path(__file__).read_text()     # embed this exact script in each file's meta

hgnc = pd.read_csv(data_dir / 'hgnc.tsv', sep='\t', low_memory=False, dtype=str)
hpa = pd.read_csv(data_dir / 'proteinatlas.tsv', sep='\t', low_memory=False, dtype=str)

# ---- 37 HPA consensus tissues -> 12 organ systems (my grouping; pancreas counted as digestive) ----
SYSTEM = {
    'brain': 'Nervous', 'retina': 'Nervous', 'choroid plexus': 'Nervous',
    'pituitary gland': 'Endocrine', 'adrenal gland': 'Endocrine', 'parathyroid gland': 'Endocrine', 'thyroid gland': 'Endocrine',
    'testis': 'Male reproductive', 'epididymis': 'Male reproductive', 'prostate': 'Male reproductive', 'seminal vesicle': 'Male reproductive',
    'ovary': 'Female reproductive', 'fallopian tube': 'Female reproductive', 'cervix': 'Female reproductive', 'vagina': 'Female reproductive',
    'endometrium': 'Female reproductive', 'placenta': 'Female reproductive', 'breast': 'Female reproductive',
    'lymphoid tissue': 'Immune & blood', 'bone marrow': 'Immune & blood',
    'liver': 'Digestive', 'intestine': 'Digestive', 'stomach': 'Digestive', 'esophagus': 'Digestive', 'tongue': 'Digestive',
    'salivary gland': 'Digestive', 'pancreas': 'Digestive', 'gallbladder': 'Digestive',
    'skeletal muscle': 'Muscular', 'smooth muscle': 'Muscular',
    'heart muscle': 'Cardiovascular', 'blood vessel': 'Cardiovascular',
    'kidney': 'Urinary', 'urinary bladder': 'Urinary',
    'lung': 'Respiratory', 'skin': 'Skin', 'adipose tissue': 'Adipose',
}

# HPA protein classes that describe localisation predictions or duplicates are left out of the function facet
DROP_CLASS = {'Predicted intracellular proteins', 'Predicted membrane proteins', 'Predicted secreted proteins',
              'Human disease related genes'}  # near-duplicate of 'Disease related genes'

def split(v, sep=', '):
    # HPA multi-value cells -> clean list ('' / NaN -> [])
    if not isinstance(v, str) or not v.strip():
        return []
    return [x.strip() for x in v.split(sep) if x.strip()]

def tissues(v):
    # 'liver: 1585.8;kidney: 56' -> ['liver','kidney'] ; strip HPA's ' 1' suffix on merged tissues (skin 1, stomach 1)
    out = []
    for part in split(v, ';'):
        t = part.split(':')[0].strip()
        t = t[:-2] if t.endswith(' 1') else t
        out.append(t)
    return out

# HGNC gene groups keyed by Ensembl id, to add family membership
grp = hgnc.set_index('ensembl_gene_id')['gene_group'].dropna().to_dict()

rows = []
for r in hpa.itertuples(index=False):
    g = r._asdict()
    ts = tissues(getattr(r, '_18'))                 # 'RNA tissue specific nTPM'
    systems = sorted({SYSTEM.get(t, 'Other') for t in ts})
    rows.append({
        'gene': g['Gene'],
        'ensembl': g['Ensembl'],
        'name': g['_3'] if isinstance(g['_3'], str) else '',            # Gene description
        'chr': g['Chromosome'],
        'spec': g['_15'],                                                 # RNA tissue specificity category
        'tissues': '|'.join(ts),
        'systems': '|'.join(systems),
        'pclass': '|'.join(c for c in split(g['_7']) if c not in DROP_CLASS),
        'mf': '|'.join(split(g['_9'])),                                    # UniProt molecular-function keywords
        'bp': '|'.join(split(g['_8'])),                                    # UniProt biological-process keywords
        'loc': '|'.join(split(g['_102'])),                                 # Subcellular main location
        'secr': g['_90'] if isinstance(g['_90'], str) else '',             # Secretome location
        'disease': '|'.join(split(g['_10'])),                              # Disease involvement
        'family': '|'.join(split(grp.get(g['Ensembl'], ''), '|')),         # HGNC gene group(s)
        'evidence': g['Evidence'],
    })

# sanity: positional columns above must be the intended headers
cols = list(hpa.columns)
assert cols[3] == 'Gene description' and cols[7] == 'Protein class' and cols[8] == 'Biological process'
assert cols[9] == 'Molecular function' and cols[10] == 'Disease involvement' and cols[15] == 'RNA tissue specificity'
assert cols[18] == 'RNA tissue specific nTPM' and cols[90] == 'Secretome location' and cols[102] == 'Subcellular main location'

meta_common = [
    {'label': 'build.py', 'value': code, 'type': 'code', 'lang': 'python'},
]
genes_meta = [{'label': 'Input', 'value': 'proteinatlas.tsv — Human Protein Atlas v26 (download dated 2026-11-10), https://www.proteinatlas.org/download/proteinatlas.tsv.zip'},
              {'label': 'Input', 'value': 'hgnc_complete_set.txt — HGNC (last modified 2026-11-20), gene groups only'}] + meta_common
# columnar layout (column names once, then one list per gene) keeps the file ~40% smaller; the page's loader rebuilds row objects
columns = list(rows[0].keys())
table = [[r[c] for c in columns] for r in rows]
(out_dir / 'genes.json').write_text(json.dumps({'columns': columns, 'data': table, 'meta': genes_meta}, separators=(',', ':')))

# ---- HGNC composition: approved loci by locus group and type ----
loci = (hgnc.groupby(['locus_group', 'locus_type']).size().reset_index(name='loci')
        .sort_values('loci', ascending=False))
loci_rows = [{'group': a, 'type': b, 'loci': int(n)} for a, b, n in loci.itertuples(index=False)]
loci_meta = [{'label': 'Input', 'value': 'hgnc_complete_set.txt — HGNC complete set (last modified 2026-11-20), https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt'}] + meta_common
(out_dir / 'loci.json').write_text(json.dumps({'rows': loci_rows, 'meta': loci_meta}, separators=(',', ':')))

print(len(rows), 'genes;', len(loci_rows), 'locus types;', sum(r['loci'] for r in loci_rows), 'loci')
print('unmapped tissues:', sorted({t for r in rows for t in r['tissues'].split('|') if t and t not in SYSTEM}))
