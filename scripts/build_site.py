"""Assemble the standalone GitHub Pages site from the artifact source.

artifact-source/ holds the dashboard exactly as it exists in its hosted form,
where the host supplies the document shell, d3 and the `dash` runtime. This
script wraps that markup in a real HTML document, points it at the CDN copy of
d3 and at dash-lite.js, and copies the scripts and data into docs/.

Run it after any change to artifact-source/; copying index.html across by hand
drops the shell and the page loads with no runtime at all.
"""
import re, shutil, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC  = ROOT / 'artifact-source'
DOCS = ROOT / 'docs'
DATA = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'out'

art = (SRC / 'index.html').read_text()
style = re.search(r'<style>.*?</style>', art, re.S).group(0)
body  = re.search(r'<div class="hg">.*?\n</div>', art, re.S).group(0)

HEAD = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Human Genome Explorer</title>
<meta name="description" content="Every human protein-coding gene classified by organ, function and cellular location, with disease genetics and pathway enrichment from Open Targets and Reactome, and an expression/manufacturability read from UniProt sequence features.">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="theme.css">
'''
CHROME = '''</head>
<body>
<div id="dash-root">
  <div class="hgx-bar">
    <p>Standalone build. Gene annotation from the <a href="https://www.proteinatlas.org" rel="noopener">Human Protein Atlas</a> v26 (CC BY 4.0) and <a href="https://www.uniprot.org" rel="noopener">UniProt</a> (CC BY 4.0); gene names from <a href="https://www.genenames.org" rel="noopener">HGNC</a>; pathways from <a href="https://reactome.org" rel="noopener">Reactome</a> (CC0); disease and target evidence queried live from <a href="https://platform.opentargets.org" rel="noopener">Open Targets</a>. <a href="https://github.com/JTROH/human-genome-explorer" rel="noopener">Source, method and caveats on GitHub</a>.</p>
    <button class="hg-btn" id="hgx-theme" type="button" aria-pressed="false">Light / dark</button>
  </div>
  <div class="hgx-err" id="hgx-error" role="alert"></div>
'''
TAIL = '''</div>
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="dash-lite.js"></script>
<script src="calc.js"></script>
<script src="draw.js"></script>
<script src="nav.js"></script>
</body>
</html>
'''

(DOCS / 'index.html').write_text(HEAD + style + '\n' + CHROME + body + '\n' + TAIL)
for f in ('calc.js', 'draw.js', 'nav.js'):
    shutil.copy(SRC / f, DOCS / f)
for f in ('genes.json', 'loci.json', 'mfg.json', 'pathways.json'):
    src = DATA / f
    if src.exists():
        shutil.copy(src, DOCS / 'data' / f)
    elif not (DOCS / 'data' / f).exists():
        sys.exit(f'missing data file: {src}')
(DOCS / '.nojekyll').touch()

doc = (DOCS / 'index.html').read_text()
# the shell is the whole point of this script; fail loudly if it did not land
for need in ('d3.min.js', 'dash-lite.js', '<!DOCTYPE html>'):
    assert need in doc, need
print('docs/index.html', len(doc), 'bytes ·', doc.count('class="hg-page"'), 'pages ·',
      doc.count('class="hg-tab"'), 'tabs')
