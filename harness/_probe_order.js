// Order dependence: every row of one cell priced in a fresh execution, (A) before and (B) after the card sim
// (the Col rows) has run for that cell. Any row that differs carries a value cached under the card sim's mode.
//   node harness/_probe_order.js [--data v3z3] [--seg 0-9] [--payer NONPAYER]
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
  const fresh = () => { resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); return Context.get(); };
  const COL = { 'Col - Sets': 1, 'Col - Albums': 1 };
  const rows = (colFirst) => {
    const c = fresh(), o = {};
    if (colFirst) Object.keys(COL).forEach(k => { o[k] = resultRow_(k, SEG, PAY, c); });
    CATEGORY_ORDER.forEach(k => { if (!COL[k]) { o[k] = { nw: resultRow_(k, SEG, PAY, c), cur: measuredRow_(k, SEG, PAY, c.ds) }; } });
    if (!colFirst) Object.keys(COL).forEach(k => { o[k] = resultRow_(k, SEG, PAY, c); });
    return o;
  };
  const A = rows(false), B = rows(true);
  let n = 0;
  CATEGORY_ORDER.forEach(k => {
    const a = COL[k] ? { nw: A[k] } : A[k], b = COL[k] ? { nw: B[k] } : B[k];
    ['nw', 'cur'].forEach(side => {
      if (!a[side]) return;
      const d = RESOURCES.filter(r => Math.abs(num(a[side][r]) - num(b[side][r])) > 1e-9 * Math.max(1, Math.abs(num(a[side][r]))));
      if (d.length){ n++; say('  ' + k.padEnd(22) + (side === 'nw' ? 'NEW ' : 'CUR ') + d.map(r => r + ' ' + num(a[side][r]).toFixed(3) + ' vs ' + num(b[side][r]).toFixed(3)).join('; ')); }
    });
  });
  ['ToF', 'Season Pass (Free)', 'Season Pass (Paid)', 'Core'].forEach(k => say('  ' + k.padEnd(20) + ' HC / SPT  CUR ' + num(A[k].cur.HC).toFixed(3) + ' / ' + num(A[k].cur.SPT).toFixed(3) +
    '   NEW (card sim after) ' + num(A[k].nw.HC).toFixed(3) + ' / ' + num(A[k].nw.SPT).toFixed(3) + '   NEW (card sim first) ' + num(B[k].nw.HC).toFixed(3) + ' / ' + num(B[k].nw.SPT).toFixed(3)));
  say(SEG + ' ' + PAY + ': ' + (n ? n + ' row(s) depend on whether the card sim ran first' : 'no row depends on the order'));
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
