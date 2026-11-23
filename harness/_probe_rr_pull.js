// D113c probe: a River Rush pull (data_rr_*) checked against itself and against the engine's replay.
//   node harness/_probe_rr_pull.js [--data v3z7] [--day 7]
// Prints, per segment x payer: participation; the replay of the AS RAN ladder against data_rr_days
// (rounds_cum mean / p50 / p90 at the day); the model's payout per participant against data_rr_gains per
// resource; finishes vs picks; place shares; the share of first finishers who took bundle 1 ("Top"); the engine's
// 3x rule's place-1 chance of the most valuable bundle (D117) beside the measured one.
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z7');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const _log = console.log; global.__say = _log; console.log = () => {};
function PROBE(){
  const say = global.__say, arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  eval(fs.readFileSync(ENGINE('RiverRush.gs'), 'utf8'));
  const D = +arg('--day', 7), A = rrAsRan_(), RN = rrRuns_(), cfg = rrCfg_();
  if (!RN){ say('no data_rr_runs'); return; }
  const g = data['data_rr_gains'] ? data['data_rr_gains'].values : [], gh = {};
  (g[0] || []).forEach((x, i) => gh[x] = i);
  const RES_N = { 'HC': 'HC', 'Coins': 'HC' };
  const gainsOf = (seg, pay) => { const o = {}; g.slice(1).forEach(r => {
    if (segCanon_(r[gh.segment]) !== seg || String(r[gh.payer_flag]).toUpperCase() !== pay) return;
    o[RES_N[r[gh.resource]] || r[gh.resource]] = num(r[gh.amount_per_participant]); }); return o; };
  const q = (pairs, p) => rrQuant_(pairs, p);
  say('day ' + D + ' | data repairs: ' + (rrSkipNote_() || 'none'));
  say('\ncell                part   replay mean/p50/p90   measured mean/p50/p90   value model  | per-participant model vs data: HC  SPT  SPTx2  UL+unl  boosters');
  Object.keys(RN.cells).forEach(seg => Object.keys(RN.cells[seg]).forEach(pay => {
    const rows = RN.cells[seg][pay], lad = rrLadder_(seg); let W = 0; const cl = [], e = {}; let val = 0;
    rows.forEach(rc => {
      const seqA = rrReplay_(rc, A, D, cfg.cycle); cl.push([seqA.length, rc.w]); W += rc.w;
      seqA.forEach(i => { const E = rrRoundE_(seg, pay, A, i); if (!E) return; val += rc.w * E.value;
        for (const r in E.e) e[r] = (e[r] || 0) + rc.w * E.e[r]; });
    });
    const mean = cl.reduce((a, x) => a + x[0] * x[1], 0) / W;
    const m = k => rrDayVal_(seg, pay, D, k), gd = gainsOf(seg, pay);
    const md = r => (e[r] || 0) / W, grp = (list, src) => list.reduce((a, r) => a + (src(r) || 0), 0);
    const UL = ['Unlimited Lives', 'UL Red', 'UL Chuck', 'UL Bomb'], BO = ['Red', 'Chuck', 'Bomb', 'Slingshot', 'Shuffle', 'Comet'];
    const f = x => (x == null ? '-' : (+x).toFixed(2));
    say((seg + ' ' + pay).padEnd(19) + f(m('participation_cum')).padStart(5) + '   ' +
        [mean, q(cl, .5), q(cl, .9)].map(f).join(' / ').padEnd(20) + '  ' +
        [m('rounds_cum_mean'), m('rounds_cum_p50'), m('rounds_cum_p90')].map(f).join(' / ').padEnd(22) + '  ' +
        f(val / W).padStart(9) + '  | ' +
        ['HC', 'SPT', 'SPTx2'].map(r => f(md(r)) + ' vs ' + f(gd[r])).join('  ') + '  ' +
        f(grp(UL, md)) + ' vs ' + f(grp(UL, r => gd[r])) + '  ' + f(grp(BO, md)) + ' vs ' + f(grp(BO, r => gd[r])));
  }));
  // finishes vs picks, and what the first finisher takes
  // the measured picks, read here only (D117: the engine no longer reads data_rr_picks)
  const P = rrPlaces_(), K = (() => {
    const v = (data['data_rr_picks'] || {}).values || [], h = {}; (v[0] || []).forEach((x, i) => h[String(x).trim().toLowerCase()] = i);
    if (h.round == null || h.slot == null) return {};
    const hasAll = h.segment != null && v.some((r, i) => i && segCanon_(r[h.segment]) === 'ALL');
    const base0 = v.some((r, i) => i && +r[h.slot] === 0), M = {};
    v.forEach((r, i) => { if (!i || (hasAll && segCanon_(r[h.segment]) !== 'ALL')) return;
      const k = Math.round(+r[h.round]), pl = Math.round(+r[h.place]), sl = Math.round(+r[h.slot]) + (base0 ? 1 : 0), n = +r[h.picks];
      if (!(n > 0) || !(sl >= 1 && sl <= 20) || !(pl >= 1 && pl <= 5)) return;
      const a = (M[k + '|' + pl] = M[k + '|' + pl] || []); while (a.length < sl) a.push(0); a[sl - 1] += n; });
    return M;
  })();
  say('\n(D117: the engine prices each pick with the 3x rule; these are the measured picks for comparison)');
  say('\nround  finishes(all cells)  picks(ALL)  place-1 share  first finisher took bundle 1 / most valuable (item_vals)');
  for (let k = 1; k <= 15; k++){
    const a = P['*|ALL|' + k] || [], fin = a.reduce((x, y) => x + y, 0);
    let pk = 0; for (let p = 1; p <= 5; p++) (K[k + '|' + p] || []).forEach(x => pk += x);
    const p1 = K[k + '|1'] || [], t1 = p1.reduce((x, y) => x + y, 0);
    const R = A.rounds[k - 1], vals = R.bundles.map(b => micValue_(b)), best = vals.indexOf(Math.max(...vals));
    say(String(k).padStart(5) + String(Math.round(fin)).padStart(20) + String(Math.round(pk)).padStart(12) +
        ((a[0] || 0) / fin).toFixed(3).padStart(14) + '   ' + (t1 ? (p1[0] / t1).toFixed(2) : '-') + ' / ' +
        (t1 ? ((p1[best] || 0) / t1).toFixed(2) : '-') + '  (most valuable = bundle ' + (best + 1) + ')');
  }
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
