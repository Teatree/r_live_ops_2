// D128 gates: a ToF ticket / envelope the redesign's config pays nowhere is 0 on the redesign side.
//   node harness/_mock_zero_cfg.js [--data v3z14]
// The rule is asserted on mutated config sheets, never on the dump's own numbers.
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z14');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const _log = console.log; console.log = () => {}; global.__say = _log;
function GATES(){
  const say = global.__say; let bad = 0;
  const check = (n, ok, d) => { if (!ok) bad++; say((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  - ' + d : '')); };
  const T = TOF_TICKET, RM = 'Rainbow Maker';
  const HALF = ['RM_1st', 'RM_2nd'], V2 = ['RM_1st_v2', 'RM_2nd_v2'];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const ctxNew = () => { Context.reset(); return Context.get(); };
  // the ladder's own ticket cells of a sheet: header row = the one naming ToF_Ticket after three reward names
  const tick = (name) => { const v = data[name].values, h = v.findIndex(r => (r || []).indexOf('ToF_Ticket') >= 0);
    return { v, h, c: v[h].indexOf('ToF_Ticket'), rows: v.map((r, i) => i).filter(i => i > h && Number(v[i] && v[i][0]) > 0) }; };
  const setAll = (name, x) => { const t = tick(name); t.rows.forEach(i => { t.v[i][t.c] = 0; }); if (x) x.forEach(k => { t.v[t.rows[k]][t.c] = 1; }); };
  const cell = ['20-39', 'PAYER'];
  const row = (cat, c) => { const x = ctxNew(); return { m: num(measuredRow_(cat, c[0], c[1], x.ds)[T]), n: num(resultRow_(cat, c[0], c[1], x)[T]) }; };
  const snap = {}; HALF.concat(V2, ['HH', 'HH_v2']).forEach(n => { snap[n] = clone(data[n]); });
  const restore = () => Object.keys(snap).forEach(n => { data[n] = clone(snap[n]); });

  HALF.concat(V2).forEach(n => setAll(n, null));
  let r = row(RM, cell);
  check('Z1 no ticket on RM_v2 nor on the base RM: NEW 0, CURRENT stays what was measured', r.m > 0 && r.n === 0, r.m.toFixed(3) + ' -> ' + r.n);
  check('Z2 the base sheet without the measured tickets is named', zeroCfgNotes_().some(x => /^Rainbow Maker/.test(x) && /RM_1st/.test(x)));
  let c0 = ctxNew();
  const daily = dailySeries_(RM, cell[0], cell[1], c0, true);
  const dsum = daily ? Object.keys(daily).reduce((a, d) => a + num((daily[d] || {})[T]), 0) : null;
  check('Z3 the daily view of the redesign carries none either', dsum !== null && Math.abs(dsum) < 1e-9, String(dsum));
  ZERO_CFG_IS_ZERO = false; r = row(RM, cell);
  check('Z4 the switch off carries the export (the reported defect)', r.n > 0 && Math.abs(r.n - r.m) < 1e-9, r.n.toFixed(3));
  ZERO_CFG_IS_ZERO = true;
  HALF.forEach(n => setAll(n, [2, 5]));
  r = row(RM, cell);
  check('Z5 base tickets put back, redesign none: NEW 0 and no note', r.m > 0 && r.n === 0 && !zeroCfgNotes_().some(x => /^Rainbow Maker/.test(x)));
  HALF.forEach(n => { data[n + '_v2'] = clone(data[n]); });
  r = row(RM, cell); { const x = Context.get(), nI = rmSortedInsts_(x.calNew).length;
    check('Z6 tickets on both sheets: NEW is a change on the export, not 0', nI > 0 && r.n > 0, r.m.toFixed(3) + ' -> ' + r.n.toFixed(3)); }
  restore(); HALF.forEach(n => setAll(n, null)); V2.forEach(n => setAll(n, [2]));
  r = row(RM, cell);
  check('Z7 a ticket typed on one RM_v2 rung only: NEW is not 0', r.n > 0, r.n.toFixed(3));
  restore();
  // Hatchling: per-segment blocks. A segment whose OWN block pays none is 0 although another block pays
  if (collHasBlocks_('HH_v2')){
    const segs = segMembers_(ctxNew().ds), hv = data['HH_v2'].values, hh = hv.findIndex(r => (r || []).indexOf('ToF_Ticket') >= 0), tc = hv[hh].indexOf('ToF_Ticket');
    const lab = hv.map(r => String((r || [])[0] == null ? '' : r[0]).trim());
    const b0 = lab.indexOf('0-9'), b1 = lab.indexOf('20-39');
    for (let i = hh + 1; i < hv.length; i++) if (/^Gate\s*\d/i.test(lab[i])) hv[i][tc] = 0;
    for (let i = b1 + 1; i < hv.length; i++) if (/^Gate\s*\d/i.test(lab[i])){ hv[i][tc] = 1; break; }
    const x = ctxNew();
    check('Z8 Hatchling reads the segment\'s own block: 0-9 pays none, 20-39 does',
          cfgPays_('Hatchling Hideaway', T, false, '0-9', x) === false && cfgPays_('Hatchling Hideaway', T, false, '20-39', x) === true && b0 >= 0 && segs.length > 0);
    restore();
    data['HH_v2'].values.forEach((q, i) => { if (/^Gate\s*\d/i.test(String((q || [])[0]))) q[tc] = 0; });
    const h = row('Hatchling Hideaway', ['0-9', 'NONPAYER']);
    check('Z9 Hatchling 0-9, no ticket on HH_v2, the base gate out of reach: NEW 0', h.m > 0 && h.n === 0, h.m.toFixed(3) + ' -> ' + h.n);
    restore();
  }
  // D128b: ToF rewards the walk never pays follow the runs
  {
    const walk = () => { const x = ctxNew(), m = measuredRow_('ToF', cell[0], cell[1], x.ds), n = resultRow_('ToF', cell[0], cell[1], x), a = tofSynth_(cell[0], cell[1]);
      return { m, n, rest: RESOURCES.filter(r => num(m[r]) > 0 && !(num(a[r]) > 1e-9)) }; };
    HALF.concat(V2).forEach(n => setAll(n, null));
    const w = walk(), q = w.rest.map(r => num(w.n[r]) / num(w.m[r]));
    check('Z12 ToF rewards past the modelled cash-out shrink with the runs, all by one factor', w.rest.length > 0 && q[0] < 0.5 && q.every(x => Math.abs(x - q[0]) < 1e-9), w.rest.length + ' resources x ' + (q[0] || 0).toFixed(4));
    TOF_REST_BY_RUNS = false; const o = walk(); TOF_REST_BY_RUNS = true;
    check('Z13 the switch off carries them whole', o.rest.every(r => Math.abs(num(o.n[r]) - num(o.m[r])) < 1e-9));
    restore();
  }
  // an envelope neither sheet pays is carried, as before
  {
    const x = ctxNew();
    check('Z10 an envelope neither sheet pays is NOT zeroed (the base sheet cannot explain it)',
          !redesignPaysNone_(RM, '6-star Pack', cell[0], x) && cfgPays_(RM, '6-star Pack', false, cell[0], x) === false);
    check('Z11 a source with no config sheet is unknown -> the old rule', cfgPays_('Other', T, false, cell[0], x) === null && !redesignPaysNone_('Other', T, cell[0], x));
  }
  say('\n' + (bad ? bad + ' FAILED' : 'ALL D128 CHECKS PASSED')); if (bad) process.exitCode = 1;
}
eval(PRELUDE + '\n(' + GATES.toString() + ')();\n');
