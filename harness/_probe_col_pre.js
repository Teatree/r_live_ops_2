// The card sim's season inputs (cardSeasonPre_) on the two sides of the Col rows, field by field, for one cell.
// With identical configs and calendars every field must match - the first field that does not is the leak.
//   node harness/_probe_col_pre.js [--data v3z3] [--seg 0-9] [--payer NONPAYER] [--fix all-base]
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z3');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
let PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const di = process.argv.indexOf('--engine-dir');
if (di >= 0){
  const ed = path.resolve(process.argv[di + 1]);
  PRELUDE = PRELUDE.replace("const ENGINE = (f) => path.join(__dirname, '..', 'engine', f);", 'const ENGINE = (f) => path.join(' + JSON.stringify(ed) + ', f);');
}
const _log = console.log; console.log = () => {}; global.__say = _log;

function PROBE(){
  const say = global.__say;
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const SEG = arg('--seg', '0-9'), PAY = arg('--payer', 'NONPAYER');
  const clone = (x) => JSON.parse(JSON.stringify(x));
  if (arg('--fix', '') === 'all-base'){
    Object.keys(data).forEach(k => { if (/_v2$/.test(k) && data[k.replace(/_v2$/, '')]) data[k] = clone(data[k.replace(/_v2$/, '')]); });
    if (data['NS_v2_weekday']) data['NS_v2_weekday'] = clone(data['NS_weekday'] || data['NS']);
  }
  resetSheetCache_mock(); _sheetValsCache = {}; Context.reset();
  const ctx = Context.get();
  const preOf = (side) => {
    const was = _baseSide; let c = ctx;
    if (side === 'cur'){ c = baseCtx_(ctx); _baseSide = true; }
    try { return cardSeasonPre_(SEG, PAY, c); } finally { _baseSide = was; }
  };
  const a = preOf('cur'), b = preOf('new');
  const norm = (x, depth) => {
    if (x == null || typeof x !== 'object') return (typeof x === 'number') ? Math.round(x * 1e9) / 1e9 : x;
    if (depth > 6) return '...';
    if (Array.isArray(x)) return x.map(y => norm(y, depth + 1));
    const o = {}; Object.keys(x).sort().forEach(k => { if (k !== 'ctx') o[k] = norm(x[k], depth + 1); }); return o;
  };
  say('engine ' + ENGINE_BUILD + '   cell ' + SEG + ' ' + PAY + '   fix ' + arg('--fix', 'none'));
  const keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).filter(k => k !== 'ctx').sort();
  keys.forEach(k => {
    const ja = JSON.stringify(norm(a[k], 0)), jb = JSON.stringify(norm(b[k], 0));
    if (ja === jb){ say('  same    ' + k); return; }
    say('  DIFFERS ' + k + '\n     cur ' + String(ja).slice(0, 600) + '\n     new ' + String(jb).slice(0, 600));
  });
  if (a.spTrack && b.spTrack) say('  spTrack.total cur ' + a.spTrack.total + ' new ' + b.spTrack.total + '   expDays ' + a.spTrack.expDays + ' / ' + b.spTrack.expDays + '   cum equal ' + (JSON.stringify(a.spTrack.cum) === JSON.stringify(b.spTrack.cum)));
  // the SPT total behind the Season Pass track, category by category, in each side's own mode
  {
    const sptBy = (side) => {
      const was = _baseSide, wasL = _cardModelLevel; let c = ctx;
      if (side === 'cur'){ c = baseCtx_(ctx); _baseSide = true; } else _cardModelLevel = true;
      const o = {};
      try { CATEGORY_ORDER.forEach(cat => { o[cat] = sptScore_(resultRow_(cat, SEG, PAY, c)); }); }
      finally { _baseSide = was; _cardModelLevel = wasL; }
      return o;
    };
    const sa = sptBy('cur'), sb = sptBy('new');
    CATEGORY_ORDER.forEach(cat => { if (Math.abs(sa[cat] - sb[cat]) > 1e-9) say('   SPT ' + cat.padEnd(22) + sa[cat].toFixed(3) + ' -> ' + sb[cat].toFixed(3)); });
  }
  // the plan entry by entry, where it differs
  if (JSON.stringify(norm(a.plan, 0)) !== JSON.stringify(norm(b.plan, 0))){
    const n = Math.max(a.plan.length, b.plan.length);
    for (let i = 0; i < n; i++){
      const x = JSON.stringify(norm(a.plan[i], 0)), y = JSON.stringify(norm(b.plan[i], 0));
      if (x !== y) say('   plan[' + i + '] cur ' + String(x).slice(0, 400) + '\n            new ' + String(y).slice(0, 400));
    }
  }
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
