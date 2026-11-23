// D114 gates: River Rush on the calendar (engine/RiverRush.gs rrSim_ / rrRungs_ / rrPbp_, wired from EcoGainsSim_v4.gs,
// EcoGainsSim_Daily.gs, EcoGainsSim_PBP.gs, ChangeSummary.gs), on LiveOpsCal_NS_HH_segs (9) - River Rush on cal_new only.
//   node harness/_mock_rr_lane.js [--data v3z8]
// Asserts the RULES, by hand or by fixture:
//   L1  the cal_new summary counts River Rush on cal_new and calls it 'new'
//   L2  TODAY: the trace River Rush rows of data_gains are not read while cal_curr runs no River Rush; read when it does
//   L3  one cell by hand: part(L) x reach x the mean payout of the participants who joined by day L, replayed over L days
//   L4  the length matters: a 3-day instance = days 1..3 of the measured ones (by hand), and pays more than a 1-day one
//   L5  past the pull's last day each extra day repeats that day's runs
//   L6  identical calendars (River Rush on both): DIFF 0 on every resource
//   L7  an envelope typed on Ri reaches the row, and the card sim's rungs have the row's expectation, instance by instance
//   L8  ALL = the member segments pooled per player
//   L9  RR_LANE_ON = false: the D113c path (the old collection sim, the trace read as measured)
//   L10 the change summary: the River Rush row is per player as computed (no earners conversion) and 'bottom-up'
//   L11 the daily view: the window total on the instance days only, conserved
//   L12 the play-by-play view: River Rush claims on an instance day, Expected identical across seeds
//   L18 (D117) the bundle-pick note on every Ri block's Bundle header and on 'Bundle chosen by'
//   L13-L16 (D115) the local sim is a menu run (values + formats at AI6 / AI16, inputs read, stale content cleared,
//           no custom function left); Ri_v2 is the redesign's config (TODAY stays on Ri; no AS RAN there -> Ri's)
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z8');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
const PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT)) +
  "\neval(fs.readFileSync(ENGINE('ChangeSummary.gs'), 'utf8'));\neval(fs.readFileSync(ENGINE('CalStats.gs'), 'utf8'));\n" +
  "eval(fs.readFileSync(ENGINE('EcoGainsSim_PBP.gs'), 'utf8'));\n";
const _log = console.log; global.__say = _log; console.log = () => {};

function GATES(){
  const say = global.__say;
  let pass = 0, fail = 0;
  const gate = (name, ok, detail) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
  const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b));
  const reset = () => { resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); rrReset_(); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const f2 = (x) => Math.round(x * 100) / 100;
  const CAT = 'River Rush';
  if (!SpreadsheetApp.BorderStyle) SpreadsheetApp.BorderStyle = { SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM', SOLID_THICK: 'SOLID_THICK' };
  if (!data['Ri'] || !data['data_rr_runs']){ say('FAIL the dump has no Ri / data_rr_runs'); process.exitCode = 1; return; }
  const cp0 = clone(data['cal_parsed']);
  // cal_parsed edits: rows of one calendar's River Rush replaced by [start, dur] (GRID days)
  const setRR = (cal, list) => {
    const v = data['cal_parsed'].values;
    data['cal_parsed'].values = v.filter((r, i) => i === 0 || !(r[0] === cal && r[1] === CAT))
      .concat(list.map(x => [cal, CAT, x[0], x[1]]));
  };
  const restore = () => { data['cal_parsed'] = clone(cp0); reset(); };
  reset();
  const ctx0 = Context.get(), off = ctx0.window ? ctx0.window.offset || 0 : 0;
  const nIn = (ctx0.calNew[CAT] || []).length;
  gate('L0 the dump runs River Rush on cal_new and not on cal_curr', nIn > 0 && !(ctx0.calCurFull[CAT] || []).length,
       'cal_new ' + JSON.stringify((ctx0.calNew[CAT] || []).map(x => [x.start, x.dur])));

  // ---- L1 the cal_new summary
  const cc = ECOGAINS_CAL_COUNTS(), row = cc[CATEGORY_ORDER.indexOf(CAT)];
  gate('L1 cal_new summary: River Rush 0 -> ' + nIn + ' instances, "new"', row[0] === 0 && row[3] === nIn && row[6] === 'new', JSON.stringify(row));

  // ---- L2 TODAY and the trace
  const cells = [];
  segMembers_(ctx0.ds).concat(['ALL']).forEach(s => ['NONPAYER', 'PAYER'].forEach(p => cells.push([s, p])));
  const g = data['data_gains'].values, gh = g[0], hasTrace = g.some(r => r[gh.indexOf('category')] === CAT);
  gate('L2 the dump carries River Rush trace rows in data_gains', hasTrace);
  const meas0 = cells.every(([s, p]) => !anyAmount_(measuredRow_(CAT, s, p, ctx0.ds)));
  gate('L2 TODAY = 0 in every cell (cal_curr runs no River Rush; the trace is not read)', meas0 &&
       ctx0.ds.ignore[CAT] === 1 && !ctx0.ds.hasGain('0-9', 'NONPAYER', CAT, 'HC'));

  // ---- L3 one cell by hand
  const seg = '40-99', pay = 'NONPAYER';
  const runs = data['data_rr_runs'].values, rh = runs[0], ix = k => rh.indexOf(k);
  const daysV = data['data_rr_days'].values, dh = daysV[0];
  const partBy = (s, p, d) => { const r = daysV.find(x => segCanon_(x[dh.indexOf('segment')]) === s && String(x[dh.indexOf('payer_flag')]).toUpperCase() === p &&
                                 +x[dh.indexOf('instance_day')] === Math.min(d, 7)); return r ? +r[dh.indexOf('participation_cum')] : null; };
  const lad = rrLadder_(seg), cyc = rrCfg_().cycle;
  const E = lad.rounds.map((R, i) => rrRoundE_(seg, pay, lad, i));
  const recs = rrRuns_().cells[seg][pay];
  // an independent replay: every run of wins climbs the ladder, a loss sends the player back to the start of the round
  const byHand = (L) => {
    let W = 0, hc = 0;
    recs.forEach(rec => {
      if (!(rec.join <= Math.min(L, 7))) return;
      W += rec.w;
      let i = 0, prog = 0, stop = false;
      for (let d = 1; d <= L && !stop; d++){
        const toks = rec.days[Math.min(d, 7)] || [];
        toks.forEach(t => {
          let w = t.r;
          while (w > 0 && !stop){
            const need = lad.rounds[i].req - prog;
            if (w >= need){ w -= need; prog = 0; hc += rec.w * (E[i] ? +(E[i].e.HC || 0) : 0); i++;
              if (i >= lad.rounds.length){ if (cyc) i = lad.lb >= 0 ? lad.lb : 0; else stop = true; } }
            else { prog += w; w = 0; }
          }
          if (!t.open) prog = 0;
        });
      }
    });
    return hc / W;
  };
  const b = ctx0.ds.beh(seg, pay), insts = ctx0.calNew[CAT];
  let hand = 0;
  insts.forEach(x => { const q = 1 - x.days.reduce((a, d) => a * (1 - (isWeekend_(d) ? +b.weekend_active_rate : +b.weekday_active_rate)), 1);
                       hand += partBy(seg, pay, x.days.length) * q * byHand(x.days.length); });
  const res0 = resultRow_(CAT, seg, pay, ctx0);
  gate('L3 ' + seg + ' ' + pay + ' coins by hand = the row', close(res0.HC, hand, 1e-9), f2(res0.HC) + ' vs ' + f2(hand));

  // ---- L4 the length: a 3-day instance
  const o1 = rrLenOut_(seg, pay, 1), o3 = rrLenOut_(seg, pay, 3), o7 = rrLenOut_(seg, pay, 7);
  gate('L4 a 3-day instance = days 1..3 of the measured ones, by hand', close(o3.e.HC, byHand(3), 1e-9), f2(o3.e.HC) + ' vs ' + f2(byHand(3)));
  gate('L4 per player online: 1-day < 3-day < 7-day', o1.part * o1.value < o3.part * o3.value && o3.part * o3.value < o7.part * o7.value,
       [o1, o3, o7].map(o => f2(o.part * o.value)).join(' < '));
  setRR('cal_new', [[1 + off, 3]]);   // one 3-day instance on window days 1..3 (cal_parsed holds GRID days)
  reset();
  const c3 = Context.get(), x3 = c3.calNew[CAT][0];
  const r3 = resultRow_(CAT, seg, pay, c3);
  const q3 = 1 - x3.days.reduce((a, d) => a * (1 - (isWeekend_(d) ? +b.weekend_active_rate : +b.weekday_active_rate)), 1);
  gate('L4 a 3-day calendar instance is priced on 3 days', x3.days.length === 3 && close(r3.HC, partBy(seg, pay, 3) * q3 * byHand(3), 1e-9),
       'days ' + JSON.stringify(x3.days) + ' coins ' + f2(r3.HC));
  restore();

  // ---- L5 past day 7
  const o8 = rrLenOut_(seg, pay, 8);
  gate('L5 an 8-day instance pays more per participant than a 7-day one', o8.e.HC > o7.e.HC && o8.ext, f2(o7.e.HC) + ' -> ' + f2(o8.e.HC));
  gate('L5 day 8 replays day 7\'s runs (by hand)', close(o8.e.HC, byHand(8), 1e-9), f2(o8.e.HC) + ' vs ' + f2(byHand(8)));

  // ---- L6 identical calendars
  const newRows = cp0.values.filter(r => r[0] === 'cal_new' && r[1] === CAT).map(r => [r[2], r[3]]);
  setRR('cal_curr', newRows); reset();
  const c6 = Context.get();
  let worst6 = 0, readTrace = false;
  cells.forEach(([s, p]) => {
    const m = measuredRow_(CAT, s, p, c6.ds), n = resultRow_(CAT, s, p, c6);
    if (anyAmount_(c6.ds.dataRow(CAT, s, p))) readTrace = true;
    RESOURCES.forEach(r => { worst6 = Math.max(worst6, Math.abs(num(n[r]) - num(m[r])) / Math.max(1, Math.abs(num(m[r])))); });
  });
  gate('L2 with River Rush on cal_curr the export rows are read again', readTrace && !c6.ds.ignore[CAT]);
  gate('L6 identical calendars: River Rush DIFF 0 on every resource and cell', worst6 < 1e-9, 'worst rel ' + worst6);
  restore();

  // ---- L7 an envelope on Ri, the card sim's rungs
  const ri0 = clone(data['Ri']), rv = data['Ri'].values;
  let hdrRow = -1, blk = -1;
  for (let r = 0; r < rv.length; r++){ if (String(rv[r][0]).trim() === seg){ blk = r; hdrRow = r + 1; break; } }
  const col2 = rv[hdrRow].findIndex(h => String(h).trim() === '2-star Dly');
  for (let r = hdrRow + 1; r < rv.length && rv[r][0] !== '' && rv[r][0] != null; r++) if (+rv[r][1] === 1) rv[r][col2] = 1;   // bundle 1 of every round
  reset();
  const c7 = Context.get(), r7 = resultRow_(CAT, seg, pay, c7);
  const plan = packGrantPlan_(seg, pay, c7).filter(pl => pl.cat === CAT);
  let expPlan = 0;
  plan.forEach(pl => pl.groups.forEach(gp => gp.rungs.forEach(rg => { expPlan += pl.participation * pl.reach * rg.p * num((rg.packs || {})['2-star Pack']); })));
  gate('L7 a 2-star envelope on every bundle 1 of the ' + seg + ' block reaches the row', r7['2-star Pack'] > 0, f2(r7['2-star Pack']));
  gate('L7 the card sim\'s rungs: SUM part x reach x P(n) x envelopes(n) = the row', close(expPlan, r7['2-star Pack'], 1e-9) && plan.length === nIn &&
       plan.every(pl => pl.groups.length === 1 && pl.groups[0].exclusive), f2(expPlan) + ' vs ' + f2(r7['2-star Pack']));
  const other = resultRow_(CAT, '20-39', pay, c7);
  gate('L7 the edit is read for that segment only', !(other['2-star Pack'] > 0));
  data['Ri'] = ri0; reset();

  // ---- L8 ALL
  const c8 = Context.get();
  ['NONPAYER', 'PAYER'].forEach(p => {
    let nu = 0, nA = c8.ds.players('ALL', p);
    segMembers_(c8.ds).forEach(s => { nu += c8.ds.players(s, p) * resultRow_(CAT, s, p, c8).HC; });
    gate('L8 ALL ' + p + ' = the members pooled per player', close(resultRow_(CAT, 'ALL', p, c8).HC, nu / nA, 1e-9));
  });

  // ---- L10 the change summary
  const pop = csPopulation_(c8), anyHas = Object.keys(pop.cells).some(k => Object.keys(pop.cells[k].has).some(h => h.indexOf(CAT + '|') === 0));
  gate('L10 the change summary does not take the trace as the measured level (no earners conversion)', !anyHas);
  const rowsCs = csCellRows_(c8, [], pop), cell = rowsCs.find(x => segCanon_(x.seg) === seg && x.payer === pay);
  gate('L10 its River Rush row = the engine\'s per player', cell && close(cell.rows[CAT].nw.HC, resultRow_(CAT, seg, pay, c8).HC, 1e-12) &&
       !Object.keys(cell.rows[CAT].anc).some(r => cell.rows[CAT].anc[r]));
  gate('L10 Model = bottom-up', csModelOf_(CAT, 1) === 'bottom-up');

  // ---- L11 the daily view
  const ser = dailySeries_(CAT, seg, pay, c8, true), tot = resultRow_(CAT, seg, pay, c8);
  const onDays = {}; c8.calNew[CAT].forEach(x => x.days.forEach(d => onDays[d] = 1));
  let sum = 0, offMass = 0;
  ser.forEach((o, d) => { sum += o.HC; if (!onDays[d + 1]) offMass += Math.abs(o.HC); });
  gate('L11 daily view: the coins sit on the instance days and add up to the window total', close(sum, tot.HC, 1e-9) && offMass < 1e-9,
       f2(sum) + ' vs ' + f2(tot.HC));

  // ---- L12 play-by-play
  const day = c8.calNew[CAT][0].start;
  const led = ECOGAINS_PBP('cal_new', day, seg, pay, 'Expected', 'p50', 1), led2 = ECOGAINS_PBP('cal_new', day, seg, pay, 'Expected', 'p50', 999);
  const rrRows = led.filter(r => r.some(c => /River Rush/.test(String(c))));
  gate('L12 play-by-play: River Rush claims on day ' + day, rrRows.length > 0, rrRows.length + ' rows');
  gate('L12 Expected mode does not depend on the seed', JSON.stringify(led) === JSON.stringify(led2));
  const ledS = ECOGAINS_PBP('cal_new', day, seg, pay, 'Sampled', 'p50', 7);
  gate('L12 Sampled mode runs', Array.isArray(ledS) && !/error/i.test(String(ledS[0][0])), String(ledS[0][0]).slice(0, 60));
  const noDay = ECOGAINS_PBP('cal_new', day + 1, seg, pay, 'Expected', 'p50', 1);
  gate('L12 no River Rush claim on a day without an instance', !noDay.some(r => r.some(c => /River Rush/.test(String(c)))) || c8.calNew[CAT].some(x => x.days.indexOf(day + 1) >= 0));

  // ---- L13-L16 (D115) the local sim as a menu run, and Ri_v2
  {
    const riSnap = clone(data['Ri']);
    const at = (sh, r, c) => ((data[sh].values[r - 1] || [])[c - 1]);
    // plant a stale formula where the old custom function sat, and a longer old table under it
    data['Ri'].values[5][34] = '=ECOGAINS_RR($AJ$2, $AJ$3, sim_refresh!$A$1)';
    for (let r = 13; r < 14; r++){ while (data['Ri'].values[r].length < 40) data['Ri'].values[r].push(''); data['Ri'].values[r][34] = 'stale row'; }
    data['Ri'].values[1][35] = 'NONPAYER'; data['Ri'].values[2][35] = 'p75'; data['Ri'].values[3][35] = '20-39';
    reset();
    const msg = fillRiverRushLocalSim();
    reset();
    const segT = rrLocalTable_('NONPAYER', 'p75'), rndT = rrRoundsTable_('NONPAYER', '20-39');
    let same = true;
    segT.forEach((row, i) => row.forEach((x, j) => { const y = at('Ri', 6 + i, 35 + j);
      if (typeof x === 'number' ? !close(+y, x, 1e-12) : String(y) !== String(x)) same = false; }));
    gate('L13 the fill writes the segment table at AI6 off the input cells (NONPAYER, p75)', same && at('Ri', 6, 35) === 'Segment' &&
         segT[0].some((h, j) => /p75/.test(String(h)) && String(at('Ri', 6, 35 + j)) === String(h)), msg);
    let rb = -1; for (let r = 1; r <= data['Ri'].values.length; r++) if (/^Rounds of the segment/.test(String(at('Ri', r, 35)))){ rb = r; break; }
    let sameR = rb > 0;
    rndT.forEach((row, i) => row.forEach((x, j) => { const y = at('Ri', rb + 1 + i, 35 + j);
      if (typeof x === 'number' ? !close(+y, x, 1e-12) : String(y) !== String(x)) sameR = false; }));
    gate('L13 the rounds table of "Rounds of" (20-39) under its bar', sameR, 'bar row ' + rb);
    const anyF = data['Ri'].values.some(r => r.some(c => /ECOGAINS_RR/.test(String(c))));
    gate('L14 no ECOGAINS_RR formula is left and the stale rows are gone', !anyF && !data['Ri'].values.some(r => r.some(c => c === 'stale row')));
    // D117: the pick-probability note on every block's 'Bundle' header and on 'Bundle chosen by'
    const notes = data['Ri'].notes || {}, want = rrPickNote_(5, 5), bl = rrOn_('Ri', () => rrBlocks_());
    const onBlocks = Object.keys(bl).every(l => notes[(bl[l].row + 2) + ',2'] === want);
    const chosenC = rndT[0].indexOf('Bundle chosen by') + 35;
    gate('L18 the pick note sits on the Bundle header of every block (' + Object.keys(bl).length + ') and on "Bundle chosen by"',
         onBlocks && notes[(rb + 1) + ',' + chosenC] === want && /\d+ headers/.test(msg), Object.keys(notes).length + ' notes');
    gate('L14 the custom functions are gone (a leftover formula cannot re-run)', typeof ECOGAINS_RR === 'undefined' && typeof ECOGAINS_RR_ROUNDS === 'undefined');
    gate('L14 a stamp says when and on which inputs', data['Ri'].values.some(r => r.some(c => /^Filled .*NONPAYER, p75, rounds of 20-39/.test(String(c)))));
    // Ri_v2: a copy reads the same; the redesign side reads it, the current side keeps Ri
    data['Ri'] = clone(riSnap); data['Ri_v2'] = clone(riSnap); reset();
    const cA = Context.get(), base = resultRow_(CAT, seg, pay, cA);
    const asRanGone = () => { const v = data['Ri_v2'].values, i0 = v.findIndex(r => String(r[0]).trim() === 'AS RAN');
                              for (let r = i0; r < v.length && r < i0 + 80; r++) v[r][0] = (r === i0) ? 'gone' : v[r][0]; };
    gate('L15 Ri_v2 = Ri: the River Rush row is unchanged', close(base.HC, res0.HC, 1e-12));
    // a requirement edit keeps every bundle as ran (measured picks stay), so the clears - and the coins - can only rise
    const v2 = data['Ri_v2'].values, hdr = v2.findIndex(r => String(r[0]).trim() === seg) + 1, cq = v2[hdr].findIndex(h => String(h).trim() === 'Levels Req');
    for (let r = hdr + 1; r < v2.length && v2[r][0] !== '' && v2[r][0] != null; r++) if (+v2[r][cq] > 0) v2[r][cq] = Math.max(1, Math.round(+v2[r][cq] / 2));
    reset();
    const cB = Context.get(), up = resultRow_(CAT, seg, pay, cB);
    gate('L15 Ri_v2 requirements halved on the ' + seg + ' block: the redesign side moves', up.HC > base.HC * 1.05, f2(base.HC) + ' -> ' + f2(up.HC));
    gate('L15 ... and only on the redesign side (Ri is TODAY)', rrSideSheet_(true) === 'Ri' && rrSideSheet_(false) === 'Ri_v2' &&
         RESOURCES.every(r => num(rrAnchor_(seg, pay)[r]) === 0));
    const f2msg = fillRiverRushLocalSim(); reset();
    gate('L15 the fill writes Ri_v2 too, on its own ladder', /Ri_v2:/.test(f2msg) &&
         +data['Ri_v2'].values[9][47] !== +data['Ri'].values[9][47], f2msg);
    const keep = up.HC; asRanGone(); reset();
    gate('L16 a Ri_v2 with no AS RAN block reads the AS RAN of Ri', close(resultRow_(CAT, seg, pay, Context.get()).HC, keep, 1e-12));
    delete data['Ri_v2']; data['Ri'] = clone(riSnap); reset();
  }

  // ---- L17 (D116) Precompute calendars refreshes the cal_new summary block (it holds values)
  {
    const cn = data['cal_new'].values, snapCn = clone(data['cal_new']);
    let hr = -1, src = -1, ins = -1;
    cn.forEach((r, i) => { if (hr < 0 && r.some(x => String(x).trim() === 'source') && r.some(x => String(x).trim() === 'instances')){
      hr = i; src = r.findIndex(x => String(x).trim() === 'source'); ins = r.findIndex(x => String(x).trim() === 'instances'); } });
    const rrRow = cn.findIndex((r, i) => i > hr && String(r[src]).trim() === CAT);
    for (let c = ins; c < ins + 7; c++) cn[rrRow][c] = 0;                       // what (9) showed
    reset();
    const note = calSummaryRefresh_();
    const got = cn[rrRow].slice(ins, ins + 7);
    gate('L17 the cal_new summary refresh writes River Rush 0 -> ' + nIn + ' instances, "new"', got[0] === 0 && got[3] === nIn && got[4] === nIn && got[6] === 'new',
         JSON.stringify(got) + ' / ' + note);
    const redRow = cn.findIndex((r, i) => i > hr && String(r[src]).trim() === 'Red Challenge');
    gate('L17 every other source row equals the engine counts', JSON.stringify(cn[redRow].slice(ins, ins + 7)) ===
         JSON.stringify(ECOGAINS_CAL_COUNTS()[CATEGORY_ORDER.indexOf('Red Challenge')]));
    gate('L17 precomputeCalendars calls it after writing cal_parsed', /calSummaryRefresh_\(\)/.test(precomputeCalendars.toString()) &&
         precomputeCalendars.toString().indexOf('calSummaryRefresh_') > precomputeCalendars.toString().indexOf('setValues(rows)'));
    data['cal_new'] = snapCn; reset();
  }

  // ---- L9 the switch
  RR_LANE_ON = false; reset();
  const c9 = Context.get();
  const m9 = measuredRow_(CAT, seg, pay, c9.ds), raw9 = c9.ds.dataRow(CAT, seg, pay);
  gate('L9 RR_LANE_ON = false: the trace is read as measured again and nothing is ignored', !Object.keys(c9.ds.ignore).length &&
       RESOURCES.every(r => num(m9[r]) === num(raw9[r])));
  RR_LANE_ON = true; reset();

  say('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
}
eval(PRELUDE + '\n(' + GATES.toString() + ')();\n');
