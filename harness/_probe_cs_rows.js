// change_summary's own per-source rows (CURRENT vs NEW, per player) on a dump, printing only the sources
// that MOVE - the tool for "this row changes and nothing that feeds it did".
//   node harness/_probe_cs_rows.js [--data v3z3] [--seg ALL] [--payer All] [--fix ns-base|all-base] [--tol 1e-6]
//     --fix ns-base   NS_v2 := NS and NS_v2_weekday := NS_weekday (Night Sky identical on both sides)
//     --fix all-base  every X_v2 := X (and the two weekday twins): no config differs anywhere
//     --fix hh-cur    base HH := HH_v2's 0-9 block (Tiles + its cumulative token column + header) in EVERY block:
//                     today's game as one board sequence for everyone, on the corrected tile counts
//     --asis          keep the dump's export_scale (default: rebuilt from its feed, as Fill change summary does)
const fs = require('fs');
const path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z3');
const di = process.argv.indexOf('--engine-dir');
const engineDir = di >= 0 ? path.resolve(process.argv[di + 1]) : path.join(__dirname, '..', 'engine');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
let PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
PRELUDE = PRELUDE.replace("const ENGINE = (f) => path.join(__dirname, '..', 'engine', f);",
                          'const ENGINE = (f) => path.join(' + JSON.stringify(engineDir) + ', f);');
const _log = console.log; console.log = () => {}; global.__say = _log;

function PROBE(){
  const say = global.__say;
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const fix = arg('--fix', ''), tol = parseFloat(arg('--tol', '1e-6'));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  if (fix === 'ns-base' || fix === 'all-base'){
    data['NS_v2'] = clone(data['NS']);
    if (data['NS_v2_weekday']) data['NS_v2_weekday'] = clone(data['NS_weekday'] || data['NS']);
  }
  if (fix === 'ns-r123'){
    // every round the base ladder has: requirement AND rewards copied from the base block (NS_v2 <- NS,
    // NS_v2_weekday <- NS_weekday); the redesign's extra rounds stay as authored
    const segRow = (v, lab) => v.findIndex(r => String((r || [])[0]).trim() === lab);
    const isRd = (r) => /^\s*\d+(\.\d+)?\s*$/.test(String((r || [])[0] == null ? '' : r[0]));
    [['NS_v2', 'NS'], ['NS_v2_weekday', data['NS_weekday'] ? 'NS_weekday' : 'NS']].forEach(([vs, bs]) => {
      if (!data[vs] || !data[bs]) return;
      const V = data[vs].values, B = data[bs].values;
      ['0-9', '10-19', '20-39', '40-99', '100+'].forEach(lab => {
        const rv = segRow(V, lab), rb = segRow(B, lab);
        if (rv < 0 || rb < 0) return;
        const rowsOf = (M, r0) => { const o = []; let q = r0 + 1; while (q < M.length && !isRd(M[q]) && q < r0 + 4) q++;
          while (q < M.length && isRd(M[q])) o.push(q++); return o; };
        const kv = rowsOf(V, rv), kb = rowsOf(B, rb);
        kb.forEach((br, i) => { if (kv[i] != null) for (let c = 3; c < B[br].length; c++) V[kv[i]][c] = B[br][c]; });
      });
    });
  }
  if (fix === 'hh-cur' && data['HH'] && data['HH_v2']){
    const B = data['HH'].values, V = data['HH_v2'].values;
    const lab = (r) => String((r || [])[0] == null ? '' : r[0]).trim();
    const gates = (M, seg) => { const r0 = M.findIndex(r => lab(r) === seg), o = [];
      if (r0 < 0) return o; for (let q = r0 + 1; q < M.length && q < r0 + 12; q++){ if (/^Gate\s*\d+/i.test(lab(M[q]))) o.push(q); else if (o.length) break; } return o; };
    const hdrV = V.findIndex(r => (r || []).some(x => String(x || '').trim() === 'Gate number'));
    const cols = []; (V[hdrV] || []).forEach((x, c) => { const t = String(x || '').trim().toLowerCase();
      if (/^tiles/.test(t) || COLL_CUM_RE.test(t)) cols.push(c); });
    const src = gates(V, '0-9');
    const hdrB = B.findIndex(r => (r || []).some(x => String(x || '').trim() === 'Gate number'));
    cols.forEach(c => { B[hdrB][c] = V[hdrV][c]; });
    ['0-9', '10-19', '20-39', '40-99', '100+'].forEach(seg => gates(B, seg).forEach((r, i) => {
      if (src[i] != null) cols.forEach(c => { B[r][c] = V[src[i]][c]; }); }));
  }
  if (fix === 'all-base'){
    Object.keys(data).forEach(k => {
      if (!/_v2$/.test(k)) return;
      const b = k.replace(/_v2$/, '');
      if (data[b]) data[k] = clone(data[b]);
    });
  }
  resetSheetCache_mock(); _sheetValsCache = {}; Context.reset();
  eval(fs.readFileSync(ENGINE('SimPerSegmentFill.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('ChangeSummary.gs'), 'utf8'));
  if (process.argv.indexOf('--asis') < 0 && typeof exportScaleGrid_ === 'function'){
    const g = exportScaleGrid_(Context.get());
    if (g){ data['export_scale'] = { values: g, merges: [] }; resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); }
  }
  const ctx = Context.get();
  const prices = csPrices_(), extras = csExportOnlyCats_(), cats = CATEGORY_ORDER.concat(extras);
  const popInfo = csPopulation_(ctx);
  const cells = csCellRows_(ctx, extras, popInfo);
  const blocks = csBlocks_(cells, cats, prices, ctx);
  const segF = arg('--seg', null), payF = arg('--payer', null);
  say('engine ' + ENGINE_BUILD + '   fix ' + (fix || 'none') + '   album_gains used: ' +
      (typeof albumGainsFor_ === 'function' && albumGainsFor_('0-9', 'NONPAYER', 'new') ? 'yes' : 'no (Col rows on the 50-season batch)'));
  blocks.forEach(b => {
    if (segF && String(b.seg) !== segF) return;
    if (payF && String(b.payer) !== payF) return;
    const lines = [];
    let tc = 0, tn = 0;
    cats.forEach(cat => {
      const row = b.rows[cat]; if (!row) return;
      const vc = csValue_(row.cur, prices), vn = csValue_(row.nw, prices);
      tc += vc; tn += vn;
      const mv = RESOURCES.filter(r => Math.abs(num(row.nw[r]) - num(row.cur[r])) > tol * Math.max(1, Math.abs(num(row.cur[r]))));
      if (!mv.length && Math.abs(vn - vc) <= tol * Math.max(1, Math.abs(vc))) return;
      lines.push('   ' + cat.padEnd(24) + ' VALUE ' + vc.toFixed(2) + ' -> ' + vn.toFixed(2) + '   ' +
                 mv.map(r => r + ' ' + num(row.cur[r]).toFixed(3) + '->' + num(row.nw[r]).toFixed(3)).join('; '));
    });
    say(b.seg + ' | ' + b.payer + '   TOTAL VALUE ' + tc.toFixed(2) + ' -> ' + tn.toFixed(2) + (lines.length ? '' : '   (nothing moves)'));
    lines.forEach(l => say(l));
  });
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
