# Data provenance and licences

The code here is MIT (see LICENSE). The data is not mine to relicense, and each
source below keeps its own terms. All three redistributed files are derived
works: columns were selected, renamed, recoded and joined, so a discrepancy with
the upstream record is my doing, not theirs.

## Human Protein Atlas — `docs/data/genes.json`

Source: <https://www.proteinatlas.org/about/download>, `proteinatlas.tsv`,
version 26 (Ensembl 109).
Licence: Creative Commons Attribution 4.0 International (CC BY 4.0).
Attribution: Human Protein Atlas, <https://www.proteinatlas.org>.

Derived fields: gene symbol, Ensembl ID, chromosome and band, protein class,
subcellular location, secretome annotation, molecular function and biological
process, and the tissue-specificity call. The 37 HPA tissue labels are collapsed
into 12 organ systems by a hand-written map in `scripts/build.py` — that mapping
is an editorial judgement of mine and is not an HPA classification.

## UniProt — `docs/data/mfg.json`

Source: UniProt REST (`rest.uniprot.org/uniprotkb/stream`), reviewed human
proteome.
Licence: Creative Commons Attribution 4.0 International (CC BY 4.0).
Attribution: The UniProt Consortium, <https://www.uniprot.org>.

Derived fields: sequence length, transmembrane-helix count, disulfide-bond
count, N- and O-glycosylation sequon counts, signal peptide, GPI anchor, and
γ-carboxyglutamate (Gla) site count. The difficulty score, host-suitability
verdicts and strategy labels built on top of those counts are my own heuristics;
see the caveats in README.md.

## HGNC — `docs/data/genes.json`, `docs/data/loci.json`

Source: HGNC complete set, <https://www.genenames.org/download/>.
HGNC data are provided without restriction; attribution:
HUGO Gene Nomenclature Committee at the European Bioinformatics Institute.

Derived fields: approved symbol, approved name, locus group, locus type.

## Reactome — `docs/data/pathways.json`

Source: Reactome current release, `Ensembl2Reactome_All_Levels.txt`,
`ReactomePathways.txt` and `ReactomePathwaysRelation.txt`,
<https://reactome.org/download-data>.
Licence: Reactome releases its pathway data under CC0 1.0 (public domain
dedication). Attribution is encouraged but not required; it is given here
anyway. Note that Reactome's pathway *illustrations and artwork* are licensed
separately under CC BY 4.0 — none of that artwork is used or redistributed here,
only the membership data.
Attribution: Reactome, <https://reactome.org>.

Derived content: human rows only; manually curated (TAS) annotations only, with
orthology-inferred (IEA) rows dropped; Ensembl gene IDs mapped to HGNC symbols
through the gene build above; the top-level terms derived by walking the pathway
hierarchy to its roots; and membership restricted to pathways holding 5 to 600
protein-coding genes. The resulting background is 10,584 of 20,162
protein-coding genes.

The size band, the TAS-only choice, the 75% containment rule that collapses
nested pathways, and the decision to exclude Reactome's Disease branch by
default are all mine, not Reactome's. The enrichment statistics (hypergeometric
upper tail, Benjamini-Hochberg) are computed in the browser and are not part of
any upstream dataset.

## Open Targets — queried live, not redistributed

Source: Open Targets Platform GraphQL API,
<https://api.platform.opentargets.org/api/v4/graphql>.
Licence: Open Targets Platform data are CC0 1.0; the underlying evidence
datasources keep their own terms, listed at
<https://platform-docs.opentargets.org/licence>.
Attribution: Open Targets Platform, <https://platform.opentargets.org>.

Nothing from Open Targets is stored in this repository. The disease-genetics and
safety/tractability panels query the public API from the reader's own browser at
the moment they open the page, so those panels always show the current release
and no copy of it is redistributed here. Two consequences worth knowing: the
page needs network access to those panels, and Open Targets' own availability
governs them.

## Citing the upstream sources

If this dashboard leads you to something you publish, cite the primary sources,
not this repository:

- Uhlén M, et al. Tissue-based map of the human proteome. *Science* 2015;347:1260419.
- The UniProt Consortium. UniProt: the Universal Protein Knowledgebase in 2025. *Nucleic Acids Res* 2025;53:D609–D617.
- Seal RL, et al. Genenames.org: the HGNC resources in 2023. *Nucleic Acids Res* 2023;51:D1003–D1009.
- Buniello A, et al. Open Targets Platform: new developments and updates. *Nucleic Acids Res* 2025;53:D1467–D1475.
- Milacic M, et al. The Reactome Pathway Knowledgebase 2024. *Nucleic Acids Res* 2024;52:D672–D678.
