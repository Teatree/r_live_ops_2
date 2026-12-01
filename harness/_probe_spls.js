// SPLS probe: the Season Pass local sim's tables on a dump, as text, or as JSON for builders/_build_sp_localsim.py.
//   node harness/_probe_spls.js [--data v3z13] [--payer All|NONPAYER|PAYER] [--detail 20-39] [--n 2000] [--seed 1]
//                               [--rows 40] [--out analysis/out/spls_tables.json]
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z13');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
const PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const _log = console.log; global.__say = _log; console.log = () => {};
function GO(){
  const say = global.__say;
  eval(fs.readFileSync(ENGINE('ChangeSummary.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('SeasonPassSim.gs'), 'utf8'));
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const inp = { payer: arg('--payer', 'All'), detail: arg('--detail', '20-39'), n: +arg('--n', 2000), seed: +arg('--seed', 1), share: null };
  const t0 = Date.now();
  const res = splsCompute_(Context.get(), inp);
  say('data: ' + (data._meta ? data._meta.source : '?') + '  ' + SPLS_BUILD + '  ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s  ' + (res.err || res.summary));
  res.status.forEach(s => say('STATUS ' + s));
  const out = arg('--out', null);
  if (out){
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ source: data._meta ? data._meta.source : '', build: SPLS_BUILD, engine: ENGINE_BUILD,
      inputs: inp, status: res.status, detailLabel: res.detailLabel, tablesOffset: SPLS_TABLES_OFFSET,
      tables: res.tables.map(t => ({ title: t.title, rows: t.rows, nf: t.nf || null, text: !!t.text, note: t.note || '' })) }, null, 1));
    say('written ' + out);
    return;
  }
  const f = (x) => typeof x === 'number' ? (Math.abs(x) < 2 && x % 1 ? x.toFixed(3) : x.toFixed(0)) : String(x);
  res.tables.forEach(t => { say('\n== ' + t.title); t.rows.slice(0, +arg('--rows', 40)).forEach(r => say(r.map(f).join(' | '))); });
}
eval(PRELUDE + '\n(' + GO.toString() + ')();\n');
