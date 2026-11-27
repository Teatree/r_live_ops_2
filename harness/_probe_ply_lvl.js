// Player Level (D122) on a real pull: what the row rests on and what it would read.
//   node harness/_probe_ply_lvl.js [--data v3z12] [--fix gains] [--res HC] [--past repeat|stop|<as the sheet>]
// --fix gains  the fixture: data_gains' Core rows of every resource except SPT / SPTx2 renamed 'Player Level'
//              (what data_econ_daily_by_source of (5) already did) - shows the row once the export has the category
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z12');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const FIX = arg('--fix', ''), RES = arg('--res', 'HC');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const ENG = f => fs.readFileSync(path.join(__dirname, '..', 'engine', f), 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log; global.__FIX = FIX; global.__RES = RES;

function TEST(){
  const say = global.__say, FIX = global.__FIX, RES = global.__RES;
  const fresh = () => { _sheetValsCache = {}; Context.reset(); return Context.get(); };
  say(`data ${data._meta ? data._meta.source : '?'} | ${ENGINE_BUILD}`);
  const g = data['data_gains'].values, gh = g[0].map(x => String(x).trim()), G = k => gh.indexOf(k);
  const cats = {}; g.slice(1).forEach(r => { cats[r[G('category')]] = 1; });
  say('data_gains has the "Player Level" category: ' + (cats[PLY_CAT] ? 'YES' : 'NO'));
  const bs = data['data_econ_daily_by_source'];
  if (bs){ const h = bs.values[0].map(x => String(x).trim()), i = h.indexOf('source'); let n = 0; bs.values.forEach(r => { if (r[i] === PLY_CAT) n++; }); say('data_econ_daily_by_source rows with source "Player Level": ' + n); }
  if (FIX === 'gains'){
    let n = 0;
    g.slice(1).forEach(r => { if (r[G('category')] === 'Core' && !/^SPT/i.test(String(r[G('resource')]))){ r[G('category')] = PLY_CAT; n++; } });
    say('FIXTURE: ' + n + ' data_gains Core rows (every resource bar SPT / SPTx2) renamed "' + PLY_CAT + '"');
  }
  let ctx = fresh();
  say('\nTHE PULL (dataNotes_)'); { const dn = dataNotes_(); (dn.length ? dn : ['(nothing)']).forEach(t => say('  - ' + t)); }
  say('\nPLAYER LEVEL waiting: ' + (plyWaiting_() || '(no - the row is priced)'));
  say('\nNOTES'); plyNotes_().forEach(t => say('  - ' + t));
  const f = (x, d) => (x == null ? '' : (Math.round(x * Math.pow(10, d == null ? 1 : d)) / Math.pow(10, d == null ? 1 : d)).toString());
  say('\ncell                      players  rows  past%  ups replay(base)  ups replay(v2)  ups measured   TODAY ' + RES + '   NEW ' + RES + '   Core TODAY ' + RES);
  segMembers_(ctx.ds).concat([SEG_ALL]).forEach(sg => ['NONPAYER', 'PAYER'].forEach(p => {
    const E = plyE_(sg, p), m = measuredRow_(PLY_CAT, sg, p, ctx.ds), s = resultRow_(PLY_CAT, sg, p, ctx), core = measuredRow_('Core', sg, p, ctx.ds);
    say((sg + ' ' + p).padEnd(24) + (E ? [f(E.players, 0).padStart(9), String(E.rows).padStart(5), f(E.pastShare * 100, 0).padStart(6), f(E.upsBase, 2).padStart(17), f(E.upsV2, 2).padStart(15), f(E.upsMeasured, 2).padStart(13)].join(' ') : ' (no sample)'.padEnd(70)) +
        f(m[RES], 2).padStart(12) + f(s[RES], 2).padStart(10) + f(core[RES], 2).padStart(14));
  }));
  say('\nPlayer Level row, ' + (segMembers_(ctx.ds)[3]) + ' NONPAYER, every resource (TODAY -> NEW):');
  { const sg = segMembers_(ctx.ds)[3], m = measuredRow_(PLY_CAT, sg, 'NONPAYER', ctx.ds), s = resultRow_(PLY_CAT, sg, 'NONPAYER', ctx), E = plyE_(sg, 'NONPAYER');
    RESOURCES.forEach(r => { if (num(m[r]) || num(s[r]) || (E && (E.base[r] || E.v2[r]))) say('  ' + r.padEnd(18) + f(m[r], 3).padStart(10) + ' -> ' + f(s[r], 3).padStart(10) + (E ? '   replay base ' + f(E.base[r], 3) + ' / v2 ' + f(E.v2[r], 3) : '')); }); }
}
eval(PRELUDE + '\n(' + TEST.toString() + ')();\n');
