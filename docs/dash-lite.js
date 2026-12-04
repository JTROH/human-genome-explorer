/* dash-lite.js — a standalone stand-in for the dashboard runtime this page was built on.
 *
 * Inside Claude, the host supplies `dash`: it loads the datasets, runs the calcs, and
 * calls each drawing when data, filters or the width change. calc.js, draw.js and nav.js
 * are written against that interface and are byte-identical here, so this file provides
 * the same surface over plain fetch():
 *
 *   dash.loader / dash.calc / dash.data / dash.draw / dash.onData
 *   dash.params / dash.setParams / dash.resetParams / dash.colors / dash.setLink
 *
 * Two differences worth knowing. The hosted version runs the Open Targets query through
 * the viewer's own connector; here it goes straight to the public GraphQL API, which is
 * CORS-enabled, so no account is needed. And the hosted version shows provenance in a
 * Sources panel, so the data-source / data-field marks in the HTML do nothing here —
 * the links in the page header carry attribution instead.
 */
(function () {
  'use strict';

  var OT_ENDPOINT = 'https://api.platform.opentargets.org/api/v4/graphql';

  // Mirrors dash/params in the hosted version.
  var PARAM_DEFAULTS = {
    system: '', tissue: '', spec: '', pclass: '', mf: '', bp: '', loc: '', secr: '',
    disease: '', chr: '', q: '', dz: 'MONDO_0007254', drank: 'overall', dcat: '',
    genes: '', gset: '', mband: '', mstrat: '', maccess: '', mglycan: '', mhost: '',
    tcheck: '', twin: '', pset: '', pdis: '', pterm: ''};

  var DZ_QUERY = 'query($id: String!) { disease(efoId: $id) { id name overall: associatedTargets(page: {index: 0, size: 60}) { count rows { score target { id approvedSymbol approvedName } datatypeScores { id score } datasourceScores { id score } } } genetic: associatedTargets(page: {index: 0, size: 60}, orderByScore: "genetic_association") { rows { score target { id approvedSymbol approvedName } datatypeScores { id score } datasourceScores { id score } } } } }';
  var TRACT_QUERY = 'query($id: String!) { disease(efoId: $id) { id name associatedTargets(page: {index: 0, size: 25}) { count rows { score target { id approvedSymbol tractability { label modality value } safetyLiabilities { event effects { direction dosing } biosamples { tissueLabel cellLabel } } } } } } }';

  // Mirrors the datasets/* documents in the hosted version.
  var DATASETS = {
    genes: {kind: 'file', url: 'data/genes.json'},
    loci: {kind: 'file', url: 'data/loci.json'},
    mfg: {kind: 'file', url: 'data/mfg.json'},
    pathways: {kind: 'file', url: 'data/pathways.json'},
    dz_assoc: {kind: 'graphql', query: DZ_QUERY, variables: {id: '{{dz}}'}},
    tract: {kind: 'graphql', query: TRACT_QUERY, variables: {id: '{{dz}}'}}
  };

  var loaders = {}, calcs = {}, draws = {}, onDataFns = [];
  var state = {};                 // dataset id -> {status, data, columns, message}
  var params = Object.assign({}, PARAM_DEFAULTS);
  var gen = 0;                    // bumped whenever anything a calc depends on changes
  var calcCache = new Map();      // id -> {gen, value}
  var pending = false;

  var LOADING = {status: 'loading', data: [], refreshing: false, truncated: false};

  // Which params a dataset's call interpolates. The host re-runs a query when a filter it
  // names changes; without this the disease picker would redraw against a stale answer.
  var DS_PARAMS = {};
  Object.keys(DATASETS).forEach(function (id) {
    var names = {};
    JSON.stringify([DATASETS[id].query, DATASETS[id].variables, DATASETS[id].url])
      .replace(/\{\{(\w+)\}\}/g, function (_, n) { names[n] = true; return ''; });
    DS_PARAMS[id] = Object.keys(names);
  });

  // Drop any cached answer whose call depends on one of `changed`, so it refetches.
  function invalidate(changed) {
    Object.keys(DS_PARAMS).forEach(function (id) {
      var uses = DS_PARAMS[id].some(function (n) { return changed.indexOf(n) !== -1; });
      if (uses && state[id]) delete state[id];
    });
  }

  function bump() { gen++; calcCache.clear(); }

  function scheduleRedraw() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || setTimeout)(function () { pending = false; redraw(); });
  }

  function showError(msg) {
    var box = document.getElementById('hgx-error');
    if (box && msg) box.textContent = msg;
  }

  // {{name}} -> the current param value, for the one GraphQL variable these queries take
  function fill(value) {
    if (typeof value === 'string') {
      return value.replace(/\{\{(\w+)\}\}/g, function (_, n) { return params[n] == null ? '' : String(params[n]); });
    }
    if (value && typeof value === 'object') {
      var out = Array.isArray(value) ? [] : {};
      Object.keys(value).forEach(function (k) { out[k] = fill(value[k]); });
      return out;
    }
    return value;
  }

  // A loader may return rows, {columns, rows} or {data, columns} — match the host.
  function shape(result) {
    if (Array.isArray(result)) return {data: result};
    if (result && Array.isArray(result.rows)) return {data: result.rows, columns: result.columns, meta: result.meta};
    if (result && Array.isArray(result.data)) return {data: result.data, columns: result.columns, meta: result.meta};
    return {data: result};
  }

  function settle(id, patch) {
    state[id] = Object.assign({status: 'ok', data: [], refreshing: false, truncated: false}, patch);
    bump();
    scheduleRedraw();
  }

  function fail(id, err) {
    var msg = (err && err.message) || String(err);
    settle(id, {status: 'error', data: [], message: msg});
    showError('Could not load "' + id + '": ' + msg);
  }

  function startLoad(id) {
    var ds = DATASETS[id];
    state[id] = {status: 'loading', data: [], refreshing: false, truncated: false};
    if (!ds) { settle(id, {status: 'missing', message: 'no such dataset'}); return; }

    var req;
    if (ds.kind === 'file') {
      req = fetch(ds.url, {cache: 'force-cache'}).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + ds.url);
        return r.json();
      });
    } else {
      var body = {query: ds.query, variables: fill(ds.variables)};
      req = fetch(OT_ENDPOINT, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) throw new Error('Open Targets returned HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        if (j && j.errors && j.errors.length) throw new Error(j.errors[0].message || 'GraphQL error');
        return j;   // the loaders read {data: {disease: ...}}, which is this shape already
      });
    }

    req.then(function (answer) {
      var ld = loaders[id];
      settle(id, ld ? shape(ld.fn({answer: answer, items: [answer], call: null, args: ds.variables || {}, read: {}})) : shape(answer));
    }).catch(function (e) { fail(id, e); });
  }

  function calcValue(id) {
    var hit = calcCache.get(id);
    if (hit && hit.gen === gen) return hit.value;
    var spec = calcs[id];
    var inputs = (spec.inputs || []).map(function (i) { return data(i); });
    var bad = inputs.find(function (s) { return s.status !== 'ok'; });
    var value;
    if (bad) {
      value = {status: bad.status === 'ok' ? 'loading' : bad.status, data: null, refreshing: false, truncated: false, message: bad.message};
    } else {
      try {
        value = {status: 'ok', data: spec.fn.apply(null, inputs.map(function (s) { return s.data; })),
                 refreshing: false, truncated: inputs.some(function (s) { return s.truncated; })};
      } catch (e) {
        value = {status: 'error', data: null, message: (e && e.message) || String(e)};
        showError('Calculation "' + id + '" failed: ' + value.message);
      }
    }
    calcCache.set(id, {gen: gen, value: value});
    return value;
  }

  function data(id) {
    if (calcs[id]) return calcValue(id);
    if (!state[id]) { startLoad(id); return LOADING; }
    return state[id];
  }

  // The host does not draw inside a section carrying `hidden`, which is what makes the
  // Open Targets queries wait until their page is opened. Same rule here.
  function visible(el) { return !el.closest('[hidden]'); }

  function runDraw(name) {
    var fn = draws[name];
    if (!fn) return;
    var nodes = document.querySelectorAll('[data-draw="' + name + '"]');
    for (var i = 0; i < nodes.length; i++) {
      if (!visible(nodes[i])) continue;
      try { fn(nodes[i]); } catch (e) {
        showError('Drawing "' + name + '" failed: ' + ((e && e.message) || e));
        if (window.console) console.error(name, e);
      }
    }
  }

  function redraw() {
    onDataFns.forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
    Object.keys(draws).forEach(runDraw);
  }

  var normalise = function (v) {
    if (v === null || v === undefined) return '';
    return v;
  };

  window.dash = {
    loader: function (id, spec) { loaders[id] = spec; },
    calc: function (id, spec) { calcs[id] = spec; },
    data: data,
    draw: function (name, fn) {
      if (typeof fn === 'function') { draws[name] = fn; scheduleRedraw(); return; }
      if (fn && typeof fn === 'object') {   // {mount, update, unmount}; only update is needed here
        draws[name] = function (el) { if (fn.mount) fn.mount(el); if (fn.update) fn.update(el); };
        scheduleRedraw(); return;
      }
      runDraw(name);                        // dash.draw(name) with no fn reruns the drawing
    },
    onData: function (fn) { onDataFns.push(fn); },
    params: function () { return Object.assign({}, params); },
    setParams: function (next) {
      var changed = [];
      Object.keys(next || {}).forEach(function (k) {
        var v = normalise(next[k]);
        if (params[k] !== v) changed.push(k);
        params[k] = v;
      });
      if (changed.length) invalidate(changed);
      bump();
      scheduleRedraw();
    },
    resetParams: function () {
      params = Object.assign({}, PARAM_DEFAULTS);
      invalidate(Object.keys(PARAM_DEFAULTS));
      bump();
      scheduleRedraw();
    },
    colors: ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'],
    setLink: function (name) {
      if (!name || !window.history || !window.history.replaceState) return;
      window.history.replaceState(null, '', '#' + name);
    },
    refresh: function (id) { delete state[id]; bump(); scheduleRedraw(); }
  };

  // Redraw on resize: charts size themselves from clientWidth.
  var rt = null;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { calcCache.clear(); redraw(); }, 150);
  });

  // The theme toggle only restyles; var()-based fills follow it with no redraw needed.
  window.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('hgx-theme');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var root = document.documentElement;
      var now = root.getAttribute('data-theme');
      var dark = now ? now === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.setAttribute('data-theme', dark ? 'light' : 'dark');
      btn.setAttribute('aria-pressed', String(!dark));
    });
  });

  scheduleRedraw();
}());
