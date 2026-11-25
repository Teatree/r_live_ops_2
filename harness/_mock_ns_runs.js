// D111 gates: Night Sky rounds priced by REPLAYING the real days on the ladder (data_ns_runs, PROMPT_ns_runs.md).
//   node harness/_mock_ns_runs.js [--data v3z3 | <dump.json>] [--engine-dir <dir>]
// A cleared round is a checkpoint: a loss drops the progress back to the last cleared round's Cum Streak Req.
// data_ns_runs has not landed, so every gate builds a SYNTHETIC sheet here (seeded runs of consecutive wins per ladder,
// payer and day type, or a hand-made one) and asserts a RULE (snapshot -> mutate -> assert -> restore).
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z3');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
let PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const di = process.argv.indexOf('--engine-dir');
if (di >= 0){
  const ed = path.resolve(process.argv[di + 1]);
  PRELUDE = PRELUDE.replace("const ENGINE = (f) => path.join(__dirname, '..', 'engine', f);", 'const ENGINE = (f) => path.join(' + JSON.stringify(ed) + ', f);');
  if (PRELUDE.indexOf(JSON.stringify(ed)) < 0) throw new Error('_mock_cards.js ENGINE line moved - fix the harness');
}
const _log = console.log; global.__say = _log; console.log = () => {};

function GATES(){
  const say = global.__say;
  let pass = 0, fail = 0;
  const gate = (name, ok, detail) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
  const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b));
  const fresh = () => { resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); return Context.get(); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const CAT = 'Daily Night Sky Prize';
  eval(fs.readFileSync(ENGINE('EcoGainsSim_PBP.gs'), 'utf8'));
  const NSS = ['NS', 'NS_weekday', 'NS_v2', 'NS_v2_weekday', 'data_ns_per_day_reach', 'data_ns_streak_dist', 'data_ns_runs'];
  const snapAll = () => { const o = {}; NSS.forEach(n => { o[n] = data[n] ? JSON.stringify(data[n]) : null; }); return o; };
  const restore = (o) => { NSS.forEach(n => { if (o[n] == null) delete data[n]; else data[n] = JSON.parse(o[n]); }); fresh(); };
  const SNAP0 = snapAll();
  let ctx = fresh();
  if (typeof nsReplayP_ !== 'function'){ say('FAIL this engine has no ladder replay (D111)'); process.exitCode = 1; return; }
  const cells = []; segMembers_(ctx.ds).forEach(s => ['NONPAYER', 'PAYER'].forEach(p => cells.push([s, p])));
  const rowsOf = () => { const c = fresh(), o = {}; cells.forEach(([s, p]) => { o[s + '|' + p] = resultRow_(CAT, s, p, c); }); return o; };
  const sameRow = (a, b) => RESOURCES.every(r => Math.abs(num(a[r]) - num(b[r])) <= 1e-9 * Math.max(1, Math.abs(num(b[r]))));
  say('data: ' + (data._meta ? data._meta.source : '?') + '   engine ' + ENGINE_BUILD);
  if (!data['data_ns_per_day_reach']) say('   (no data_ns_per_day_reach in this dump: the measured-claims gates read the replay instead)');

  // ---- a synthetic data_ns_runs: per (ladder, payer, day type) 300 player-days, levels and win rate by ladder
  let seed = 20261119;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const LADS = ['0-9', '10-19', '20-39', '40-99', '100+'];
  const LV = { '0-9': 8, '10-19': 15, '20-39': 30, '40-99': 70, '100+': 160 };
  const runsSheet = (opts) => {
    opts = opts || {};
    const rows = [['config_arm', 'day_type', 'ladder', 'payer_flag', 'player_days', 'levels', 'wins', 'runs']];
    LADS.forEach(lad => ['NONPAYER', 'PAYER'].forEach(py => ['weekday', 'weekend'].forEach(dt => {
      for (let i = 0; i < 300; i++){
        const n = Math.max(0, Math.round(LV[lad] * (py === 'PAYER' ? 1.3 : 1) * (dt === 'weekend' ? 1.1 : 1) * (0.2 + 1.6 * rnd())));
        const q = 0.85 + 0.14 * rnd();
        const runs = []; let cur = 0, wins = 0;
        for (let l = 0; l < n; l++){ if (rnd() < q){ cur++; wins++; } else { runs.push(cur); cur = 0; } }
        runs.push(cur);
        rows.push(['Variant A (Dream Album)', dt, lad, py, 1, n, wins, runs.join(',')]);
      }
    })));
    if (opts.other) rows.push(['Control', 'weekend', '40-99', 'PAYER', 1e6, 1, 1, '9999']);
    return { values: rows, merges: [] };
  };
  // the 'no sheet' reference: on a dump that carries a real data_ns_runs (LiveOpsCal_INITIATIVE (3)) it has to be
  // taken with that sheet REMOVED - it was read with the real sheet present and R0 then compared two different things
  const R0 = (() => { const s0 = snapAll(); delete data['data_ns_runs']; const o = rowsOf(); restore(s0); return o; })();

  // R0: NS_RUNS_READ = false with the sheet = no sheet (D110 bit for bit); true moves the rows
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    NS_RUNS_READ = false; const Roff = rowsOf();
    NS_RUNS_READ = true; const Ron = rowsOf();
    restore(snap);
    const moved = cells.filter(([s, p]) => !sameRow(Ron[s + '|' + p], R0[s + '|' + p])).length;
    gate('R0: NS_RUNS_READ = false with data_ns_runs present = no sheet (every NS row as D110); true moves the rows',
      cells.every(([s, p]) => sameRow(Roff[s + '|' + p], R0[s + '|' + p])) && moved > 0, moved + ' cells move');
  }
  // R1: the checkpoint replay by hand (the user's example: round 1 at 10, round 2 at 25)
  {
    const snap = snapAll();
    const seqs = [['10,15', 1], ['25', 1], ['9,16', 1], ['24', 1], ['12,5,13', 2], ['0,10,0,0,15', 1]];
    const rows = [['config_arm', 'day_type', 'ladder', 'payer_flag', 'player_days', 'runs']]
      .concat(seqs.map(([r, w]) => ['Variant A (Dream Album)', 'weekend', '40-99', 'PAYER', w, r]));
    data['data_ns_runs'] = { values: rows, merges: [] };
    fresh();
    const RN = nsRunsFor_('40-99', 'PAYER', 'weekend');
    const sh = RN ? nsReplayP_(RN, [{ req: 10 }, { req: 25 }]) : [NaN, NaN];
    // cleared: 10,15 -> 2; 25 -> 2; 9,16 -> 1 (the 16 clears 10, reaches 16 < 25); 24 -> 1; 12,5,13 -> 1 (13 from 10 = 23 < 25), x2; 0,10,0,0,15 -> 2
    const want = [1, 3 / 7];
    restore(snap);
    gate('R1: a loss drops back to the last cleared round, never to 0 (10 then 15 clears a round at 25; 9 then 16 clears round 1 only; weighted)',
      close(sh[0], want[0], 1e-12) && close(sh[1], want[1], 1e-12), sh.map(x => x.toFixed(4)).join(' / ') + ' vs ' + want.map(x => x.toFixed(4)).join(' / '));
  }
  // R2: identical configs -> DIFF 0 with the replay read
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    data['NS_v2'] = clone(data['NS']); data['NS_v2_weekday'] = clone(data['NS_weekday'] || data['NS']);
    const c = fresh();
    let bad = 0;
    cells.forEach(([s, p]) => { const a = resultRow_(CAT, s, p, c), m = measuredRow_(CAT, s, p, c.ds);
      if (!sameRow(a, m)) bad++; });
    restore(snap);
    gate('R2: with the replay read, NS_v2 == NS (and the weekday pair) gives a Night Sky DIFF of 0 on every cell', bad === 0, bad + ' cells differ');
  }
  // R3 / R4 / R5: base = measured claims (else replay); rounds added on top keep rounds 1..n; a NEW round = the replay;
  // a changed requirement = measured x replay(new) / replay(base)
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    const c0 = fresh();
    const seg = '40-99', p = 'PAYER';
    const base = nsLadderOn_('NS', seg), RN = nsRunsFor_(seg, p, 'weekend');
    const M = nsMeasRates_(seg, p, 'weekend', base);
    const pb = nsRoundP_(seg, p, c0.ds, base, null, 'weekend', 'base').p;
    const rB = nsReplayP_(RN, base);
    const ok3 = base.every((ms, k) => close(pb[k], (M && M.rates[k] != null) ? M.rates[k] : rB[k], 1e-12));
    gate('R3: a base round = its measured claim rate (data_ns_per_day_reach, read with the replay), else the replay of the base ladder',
      ok3, pb.map(x => x.toFixed(4)).join(' ') + (M ? ' (measured)' : ' (replay)'));
    const top = base[base.length - 1].req;
    const lad = base.concat([{ req: top + 10, rew: {} }, { req: top + 30, rew: {} }]);
    const pv = nsRoundP_(seg, p, c0.ds, lad, base, 'weekend', 'v2').p, rv = nsReplayP_(RN, lad);
    const ok4 = base.every((ms, k) => pv[k] === pb[k]) && close(pv[base.length], rv[base.length], 1e-12) && close(pv[base.length + 1], rv[base.length + 1], 1e-12)
              && rv[base.length] > 0;
    gate('R4: rounds added on top leave rounds 1..n exactly as measured; a NEW round = the replay of the new ladder (no claim factor)',
      ok4, 'new rounds ' + pv.slice(base.length).map(x => (100 * x).toFixed(2) + '%').join(' / '));
    const lad2 = base.map((ms, k) => ({ req: (k === 0) ? Math.max(1, Math.round(ms.req * 0.5)) : ms.req, rew: ms.rew }));
    const pv2 = nsRoundP_(seg, p, c0.ds, lad2, base, 'weekend', 'v2').p, rv2 = nsReplayP_(RN, lad2);
    const ok5 = lad2.every((ms, k) => close(pv2[k], (rv2[k] === rB[k]) ? pb[k] : Math.min(1, pb[k] * rv2[k] / rB[k]), 1e-12)) && pv2[1] !== pb[1];
    gate('R5: halving round 1 moves round 2 too (its checkpoint moved): each round = measured x replay(new) / replay(base)',
      ok5, 'round 2 ' + (100 * pb[1]).toFixed(2) + '% -> ' + (100 * pv2[1]).toFixed(2) + '%');
    restore(snap);
  }
  // R6: more checkpoints make the same total easier; one round of X = one unbroken run of X
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    fresh();
    const RN = nsRunsFor_('100+', 'PAYER', 'weekend');
    const one = nsReplayP_(RN, [{ req: 120 }])[0], two = nsReplayP_(RN, [{ req: 60 }, { req: 120 }])[1];
    const four = nsReplayP_(RN, [{ req: 30 }, { req: 60 }, { req: 90 }, { req: 120 }])[3];
    let longest = 0, W = 0; RN.list.forEach(s => { W += s.w; if (Math.max(0, ...s.runs) >= 120) longest += s.w; });
    restore(snap);
    gate('R6: a total of 120 in one round = a run of 120; split into 2 or 4 rounds it clears more often (checkpoints)',
      close(one, longest / W, 1e-12) && two >= one && four >= two && four > one,
      (100 * one).toFixed(2) + '% / ' + (100 * two).toFixed(2) + '% / ' + (100 * four).toFixed(2) + '%');
  }
  // R7: another arm's rows are skipped; 250+ reads the 100+ ladder's rows; no payer split -> pooled
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet({ other: true });
    fresh();
    const a = nsReplayP_(nsRunsFor_('40-99', 'PAYER', 'weekend'), [{ req: 9999 }])[0];
    const k250 = nsRunsFor_('250+', 'PAYER', 'weekend'), k100 = nsRunsFor_('100-249', 'PAYER', 'weekend');
    const all = nsRunsFor_('40-99', 'ALL', 'weekend');
    restore(snap);
    gate('R7: rows of another arm are skipped; 250+ replays the 100+ ladder; payer ALL pools both payers',
      a === 0 && k250 && k100 && k250.list === k100.list && all && all.list.length === 600, 'ALL rows ' + (all ? all.list.length : 0));
  }
  // R8: the card sim's rungs and the play-by-play read the same chances as the window row
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    const c = fresh();
    const E = nsE_('40-99', 'PAYER', c.ds, c);
    let we = 1; while (!isWeekend_(we)) we++;
    let wd = 1; while (isWeekend_(wd)) wd++;
    const dWe = nsDayRounds_('40-99', 'PAYER', c.ds, we, false).p, dWd = nsDayRounds_('40-99', 'PAYER', c.ds, wd, false).p;
    restore(snap);
    gate('R8: nsDayRounds_ (card sim, play-by-play) = the window row\'s round chances, both day types',
      E && dWe.every((x, k) => x === E.ladders.pvWe[k]) && dWd.every((x, k) => x === E.ladders.pvWd[k]) && E.source === 'runs');
  }
  // R9: ECOGAINS_NS_REPLAY = nsRoundP_ for the sheet's blocks
  {
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet();
    const c = fresh();
    const t = ECOGAINS_NS_REPLAY('NS_v2', 'weekend', 0);
    const h = t[0], iP = h.indexOf('Round % (new) PAYER');
    const rows40 = t.filter(r => r[0] === '40-99');
    const lad = nsLadderOn_('NS_v2', '40-99'), want = nsRoundP_('40-99', 'PAYER', c.ds, lad, nsLadderOn_('NS', '40-99'), 'weekend', 'v2').p;
    const none = (() => { delete data['data_ns_runs']; fresh(); return ECOGAINS_NS_REPLAY('NS_v2', 'weekend', 0); })();
    restore(snap);
    gate('R9: ECOGAINS_NS_REPLAY lists every round of the sheet\'s 40-99 block at the engine\'s own chances; without the sheet it says so',
      rows40.length === lad.length && rows40.every((r, k) => r[iP] === want[k]) && none.length === 1 && /No data_ns_runs/.test(none[0][0]),
      t.length - 1 + ' rounds on NS_v2');
  }
  {
    // R10 (D121): a ladder label Sheets turned into a DATE ('10-19' -> 19 October) is read back as 10-19
    const snap = snapAll();
    data['data_ns_runs'] = runsSheet(); const ref = rowsOf(), n0 = (nsRunsFor_('10-19', 'NONPAYER', 'weekday') || { list: [] }).list.length;
    const asText = clone(data['data_ns_runs']); asText.values.forEach(r => { if (r[2] === '10-19') r[2] = '2026-10-19 00:00:00'; });
    data['data_ns_runs'] = asText; const got = rowsOf(), n1 = (nsRunsFor_('10-19', 'NONPAYER', 'weekday') || { list: [] }).list.length;
    const asDate = segCanon_(new Date(2026, 9, 19)), other = [segCanon_('2026-10-19'), segCanon_('20-39'), segCanon_('B. 1-9'), segCanon_('100+'), segCanon_('2026-13-45 00:00:00 x')];
    SEG_DATE_LABELS = false; fresh(); const off = nsRunsFor_('10-19', 'NONPAYER', 'weekday'); SEG_DATE_LABELS = true;
    restore(snap);
    gate('R10: a 10-19 ladder that arrived as the date 2026-10-19 (text or Date) is the 10-19 ladder: same rows, same Night Sky; other labels untouched; flag off = no rows',
      n0 > 0 && n1 === n0 && cells.every(([sg, py]) => sameRow(got[sg + '|' + py], ref[sg + '|' + py])) && asDate === '10-19' &&
      JSON.stringify(other) === JSON.stringify(['10-19', '20-39', '0-9', '100-249', '2026-13-45 00:00:00 x']) && !off, n0 + ' / ' + n1 + ' rows, ' + asDate + ', ' + other.join(' '));
  }
  {
    // R11 (D121): a runs cell Sheets merged into one number ('1,100' -> 1100) is split back when it then adds up to wins
    const snap = snapAll();
    const hand = (runsCell, wins) => ({ values: [['config_arm', 'day_type', 'ladder', 'payer_flag', 'player_days', 'levels', 'wins', 'runs'],
      ['Variant A (Dream Album)', 'weekday', '40-99', 'NONPAYER', 1, wins + 5, wins, runsCell]], merges: [] });
    const read = (runsCell, wins) => { data['data_ns_runs'] = hand(runsCell, wins); fresh(); const RN = nsRunsFor_('40-99', 'NONPAYER', 'weekday'); return RN ? RN.list[0] : null; };
    const a = read(1100, 101), b = read(12100101, 213), c = read(1100, 1100), d = read(1100, 500), e = read('1,100', 101);
    NS_RUNS_FIX_MERGED = false; const f = read(1100, 101); NS_RUNS_FIX_MERGED = true;
    restore(snap);
    gate('R11: runs 1100 with wins 101 = runs [1, 100]; 12100101 with 213 = [12, 100, 101]; a real run of 1100 and a number that does not add up stay; the day\'s levels and wins are kept; flag off = as read',
      a && JSON.stringify(a.runs) === '[1,100]' && JSON.stringify(b.runs) === '[12,100,101]' && JSON.stringify(c.runs) === '[1100]' &&
      JSON.stringify(d.runs) === '[1100]' && JSON.stringify(e.runs) === '[1,100]' && a.levels === 106 && a.wins === 101 && JSON.stringify(f.runs) === '[1100]',
      [a, b, c, d, e, f].map(x => x && JSON.stringify(x.runs)).join(' '));
  }
  restore(SNAP0);
  say('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
eval(PRELUDE + '\n(' + GATES.toString() + ')();\n');
