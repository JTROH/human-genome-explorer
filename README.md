# Human Genome Explorer

**[Open the dashboard →](https://jtroh.github.io/human-genome-explorer/)**

Every human protein-coding gene in one filter set, read five ways: what the gene
is and where it is expressed, which diseases it is linked to and on what kind of
evidence, which signalling cascades those disease genes converge on, whether the
protein could plausibly be made in a given expression host, and whether the
target is already drugged, reachable, and safe to hit.

The point of putting these four together is the hand-off between them. Target
triage normally means a disease-genetics list in one tab, a tractability lookup in
another, and an expression feasibility call that happens much later, usually after
someone has already committed to the molecule. Here a disease's top targets can be
pushed as a gene set onto the other three pages in one click, so the question
"could we actually make this one, and in what host" arrives at the same time as
"is it genetically credible" rather than a year downstream.

## The four pages

**1 · Genome** is the catalogue: 20,162 protein-coding genes classified by organ
system, molecular function, biological process, subcellular location, secretome
status and chromosomal band, with tissue-specificity from the Human Protein Atlas.

**2 · Disease genetics** names the genes Open Targets links to a disease and sorts
them by the *kind* of evidence rather than one blended score. The distinction that
matters: a single damaging inherited variant with a large effect (BRCA1/2 in breast
cancer, curated by Genomics England PanelApp, ClinGen, Orphanet, Gene2Phenotype,
ClinVar) is a different kind of claim from a fine-mapped GWAS signal with a small
effect, which is different again from a somatic driver acquired in the tumour
(Cancer Gene Census, IntOGen, somatic ClinVar). All three get collapsed into one
association score on most platforms. Here they stay separate, because they imply
different therapeutic hypotheses. 103 diseases across ten groups — solid tumours,
haematological malignancies, monogenic and rare disease, immune and autoimmune,
cardiovascular, metabolic, neurological, neurodegenerative, psychiatric, and
infectious and respiratory.

**3 · Expression & manufacturability** is the part that does not exist elsewhere in
this form. For each protein it counts the sequence features that actually decide
whether you can make it — length, transmembrane helices, disulfide bonds,
N- and O-glycosylation sequons, signal peptide, GPI anchor, and γ-carboxyglutamate
sites — and turns them into a difficulty band, a suggested strategy, and a
suitability verdict for Sf9/BEVS, CHO, *E. coli* and yeast.

**4 · Safety & tractability** pulls Open Targets' tractability buckets (small
molecule, antibody, PROTAC, other modalities) down to one best tier per target,
alongside known safety liabilities and clinical precedent.

**5 · Pathways** is where a gene list becomes a mechanism. For the disease's top
genes it runs a hypergeometric test against every Reactome pathway — is this
cascade over-represented relative to the annotated background? — corrects across
the ~2,000 tests with Benjamini–Hochberg, and reports fold enrichment with a
q-value. Any pathway's genes can be pushed to the other pages in one click, so
"which of these six are already drugged, and could we express them" is asked of
one cascade rather than a flat list of sixty genes.

Three choices make the difference between this being useful and being noise.
Raw counts are not used: Reactome's Signal Transduction root holds 2,518 genes
and would top every disease, so only pathways of 5–600 genes are tested. Nested
pathways are collapsed — Reactome is a hierarchy, and breast cancer otherwise
fills its top six rows with the same eleven homologous-recombination genes;
where one pathway's hits are ≥75% contained in a higher-ranked one it is
absorbed and counted as "+n nested". And Reactome's Disease branch is excluded
by default, because those pathways were curated *because* these genes cause
these diseases, which makes testing a disease gene set against them circular.

The gene set itself is a control, not a fixed input, and it matters more than it
looks. Open Targets' overall association score folds in drug evidence, so
ranking by it surfaces a disease's *current therapy* targets — tubulins rank
high for breast cancer because taxanes treat it, not because tubulin genetics
cause it. Ranking by genetic evidence alone asks what drives the disease. For
type 2 diabetes the two lists share only about a fifth of their genes and return
different pathways: overall is dominated by mitochondrial Complex I, genetic by
regulation of insulin secretion and FGFR signalling. Neither is wrong; they
answer different questions.

## What the manufacturability call is, and what it is not

This is the layer to be most sceptical of, so it is worth being explicit.

Every feature count is from UniProt and is as good as UniProt. The *verdicts* built
on those counts are heuristics I wrote, encoding conventional process-development
rules of thumb, and they are not validated against titre data. They are a triage
prior, not a prediction. Specifically:

A protein needing complex sialylated N-glycans is marked unsuitable for Sf9,
because BEVS gives paucimannose structures; that is a real and well-known
limitation, but "unsuitable" here means "do not expect the human glycoform," not
"will not express." *E. coli* is marked unsuitable above two transmembrane helices
or for any GPI-anchored protein, and "aglycosyl only" where N-glycosylation is
annotated — which is a statement about the product, not the yield. Four or more
disulfide bonds routes to "workable — refold," which is how insulin is actually
made and is not a soft no. Yeast is marked unsuitable for Gla-domain proteins and
carries a standing hypermannosylation caveat.

The γ-carboxylation flag deserves its own note. Vitamin K-dependent
γ-carboxylation of Gla domains requires GGCX and VKORC1, and the capacity is
limiting even in CHO; this is the gap behind the difficulty of making Factor IX,
Factor VII, protein C and prothrombin. Two or more annotated Gla sites set the
flag. No insect, bacterial or yeast host clears it, and CHO clears it only with
co-expression and careful control. If you are looking at a Gla-positive target and
the plan does not mention GGCX, that is the finding.

Sequon counting is not naive substring matching, which gets this badly wrong. The
build drops UniProt `glycation` annotations (non-enzymatic lysine adducts, which
would give albumin 24 false N-glycosylation sites), drops `in variant` and
`in vitro` qualifiers, and counts distinct *positions* rather than annotation
records — without which IgG1 scores 28 sites instead of 1, because one position
carries 28 catalogued glycan structures.

Finally, a sequon is a site that *can* be occupied, not one that is. Occupancy is
cell-line, clone and process dependent, and nothing here measures it.

## Data, and how current it is

Gene annotation is a static build: Human Protein Atlas v26 (CC BY 4.0), UniProt
reviewed human proteome (CC BY 4.0), HGNC nomenclature, and Reactome pathway
membership (CC0). Those ship in `docs/data/` and are refreshed only when the
build scripts are re-run.

The Reactome layer keeps manually curated (TAS) annotations only, dropping
orthology-inferred rows. That leaves 10,584 of the 20,162 protein-coding genes
annotated, and that set — not all 20,162 — is the enrichment background. The
unannotated half are not "outside the pathway"; they are unknown, which is why
they are excluded from the denominator rather than counted as negatives. Worth
holding onto when reading a q-value: Open Targets associations and Reactome
annotations are both built largely from published work, so a well-studied gene
is over-represented on both sides of the test. That shared ascertainment bias
inflates significance in a way the hypergeometric assumes away. The q-values
rank hypotheses; they are not inference about a population.

Disease genetics and tractability are **not** stored here. They are queried live
from the Open Targets GraphQL API by the reader's own browser, so those two pages
always reflect the current Open Targets release. The page therefore needs network
access to work fully, and the first load of pages 2 and 4 is slower than pages 1
and 3. The query is lazy: nothing is fetched for a page until you open it.

Full provenance, licences and citations are in [DATA_LICENSES.md](DATA_LICENSES.md).
Cite the primary sources, not this repository.

## Rebuilding the data

```bash
python3 scripts/build.py        # -> out/genes.json, out/loci.json  (HGNC + HPA)
python3 scripts/build_mfg.py    # -> out/mfg.json                   (UniProt features)
python3 scripts/build_pathways.py \
    raw/ReactomePathwaysRelation.txt raw/ReactomePathways.txt \
    raw/human_e2r.tsv out/genes.json out/pathways.json
python3 scripts/build_site.py   # assembles docs/ from artifact-source/ + out/
```

`build_pathways.py` wants `Ensembl2Reactome_All_Levels.txt` pre-filtered to
human (`awk -F'\t' '$6=="Homo sapiens"'`), since the all-species file is 500 MB.
It depends on `out/genes.json`, so run `build.py` first.

Both scripts download their inputs. `build.py` needs the HGNC complete set and
`proteinatlas.tsv`; `build_mfg.py` streams the reviewed human proteome from the
UniProt REST API with the feature columns it needs. Edit the thresholds at the top
of `build_mfg.py` (`GLA_MIN`, the difficulty bands, the per-host rules) if your
house rules differ from mine — they are deliberately all in one place.

## Running it locally

The site is static and has no build step:

```bash
cd docs && python3 -m http.server 8000
```

## Repository layout

`docs/` is the deployed site, served by GitHub Pages, and it is generated —
edit `artifact-source/` and run `scripts/build_site.py`, never `docs/index.html`
directly. The artifact source has no document shell, because in its hosted form
the host supplies one; copying it across by hand produces a page with no
`<head>` and no runtime. `docs/dash-lite.js` is a
small standalone runtime — loaders, a calc cache, parameter interpolation and
redraw scheduling — that reimplements the host API the dashboard was originally
written against, so `calc.js`, `draw.js` and `nav.js` run unmodified in a plain
browser. `scripts/` holds the two data builds. `artifact-source/` is the same
dashboard as it exists in its original hosted form, kept for diffing.

Charts use a palette checked for colour-vision deficiency separation, lightness
banding and contrast in both light and dark mode; identity is never carried by
colour alone.
