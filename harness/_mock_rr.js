// D113 gates: River Rush (engine/RiverRush.gs) on the Ri sheet of display/Ri_v1.xlsx, with a SYNTHETIC pull
// (data_rr_runs / data_rr_days / data_rr_places / data_rr_picks of PROMPT_rr_data.md) - the real one has not landed.
//   node harness/_mock_rr.js [--data v3z6]
// Asserts the RULES, by hand or by fixture - never the synthetic numbers:
//   R1  every block (0-9 .. 100+ and AS RAN) reads as the server JSON ladder; 250+ reads 100+; ALL reads none
//   R2  an edit to one block is read for that segment only
//   R3  the replay by hand: no checkpoint inside a round, runs open across days, the loop, cycleRounds off, the day cut
//   R4  take chances (D117): SUM P(place) x the 3x pick matrix over the value order; data_rr_picks changes nothing; sum = 1
//   R13 (D117) the pick matrix by hand (3x ratio, depletion, rows and columns sum to 1, fewer bundles than places), the note
//   R5  the reward of a clear = SUM take chance x bundle
//   R6  ECOGAINS_RR = the cell computed by hand from the same replay (rounds, value, per player online)
//   R7  ECOGAINS_RR_ROUNDS: first-pass clear shares never rise; clears per participant add up to the mean rounds
//   R8  250+ plays the 100+ block; ALL pools the member segments
//   R9  no pull -> the ladder columns and a waiting status, no error
//   R10 namespace hygiene: RiverRush.gs declares no global another engine file declares
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z6');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
const PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const _log = console.log; global.__say = _log; console.log = () => {};

function GATES(){
  const say = global.__say;
  let pass = 0, fail = 0;
  const gate = (name, ok, detail) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
  const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b));
  eval(fs.readFileSync(ENGINE('RiverRush.gs'), 'utf8'));
  const reset = () => { resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); rrReset_(); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  if (!data['Ri']){ say('FAIL no Ri sheet in the dump (overlay display/Ri_v1.xlsx)'); process.exitCode = 1; return; }
  ['data_rr_runs', 'data_rr_days', 'data_rr_places', 'data_rr_picks'].forEach(k => delete data[k]);
  reset();

  // ---- R1 the reader against the server JSON
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'builders', 'ri_server_config.json'), 'utf8'));
  const IM = { HardCoin: 'HC', SeasonPassToken: 'SPT', SeasonPassMultiplier2x: 'SPTx2', 'Pre-Red': 'Red', 'Pre-Chuck': 'Chuck',
               'Pre-Bomb': 'Bomb', CherryBomb: 'Comet', Shuffle: 'Shuffle', Slingshot: 'Slingshot', UnlimitedLives: 'Unlimited Lives',
               UnlimitedBooster1: 'UL Red', UnlimitedBooster2: 'UL Chuck', UnlimitedBooster3: 'UL Bomb' };
  const jsonLad = cfg.rounds.map((rd, i) => ({ k: i + 1, req: rd.levels, loop: rd.loopbackPoint ? 1 : 0,
    bundles: rd.rewardCandidates.map(c => { const o = {}; c.forEach(it => { o[IM[it.item]] = (o[IM[it.item]] || 0) + it.amount; }); return o; }) }));
  const sameLad = (lad) => lad && lad.rounds.length === jsonLad.length && lad.rounds.every((R, i) =>
    R.k === jsonLad[i].k && R.req === jsonLad[i].req && R.loop === jsonLad[i].loop &&
    R.bundles.length === jsonLad[i].bundles.length && R.bundles.every((b, s) => rrBundleKey_(b) === rrBundleKey_(jsonLad[i].bundles[s])));
  const B = rrBlocks_();
  ['0-9', '10-19', '20-39', '40-99', '100+', 'AS RAN'].forEach(l => gate('R1 block ' + l + ' = the server JSON ladder', sameLad(B[l]),
    B[l] ? B[l].rounds.length + ' rounds, loop from round ' + (B[l].lb + 1) : 'missing'));
  gate('R1 250+ and 100-249 read the 100+ block; ALL reads none',
       rrLadder_('250+') === B['100+'] && rrLadder_('100-249') === B['100+'] && rrLadder_('ALL') === null);
  const c0 = rrCfg_();
  gate('R1 config panel: EventDuration 7, cycleRounds on, no participation override', c0.dur === 7 && c0.cycle && c0.part === null,
       JSON.stringify(c0));

  // ---- R2 a block edit
  const ri0 = clone(data['Ri']), V = data['Ri'].values;
  const hdr = B['10-19'].row + 1, h = V[hdr].map(x => String(x).trim());
  const rowOf = (k, s) => { for (let r = hdr + 1; r < V.length; r++) if (+V[r][0] === k && +V[r][1] === s) return r; return -1; };
  V[rowOf(3, 1)][h.indexOf('Levels Req')] = 7; V[rowOf(3, 2)][h.indexOf('Coins')] = 99;
  reset();
  const l10 = rrLadder_('10-19'), l20 = rrLadder_('20-39');
  gate('R2 the edit is read for 10-19 only', l10.rounds[2].req === 7 && l10.rounds[2].bundles[1].HC === 99 &&
       l20.rounds[2].req === 10 && !l20.rounds[2].bundles[1].HC);
  data['Ri'] = clone(ri0); reset();

  // ---- R3 the replay by hand
  const lad = rrLadder_('0-9');                         // 5, 6, 10, 15 | 8, 10, 12, 15, 17 | 8 (loop) .. 25
  const rec = (...days) => ({ w: 1, days: [null].concat(days.map(d => d == null ? null : rrTokens_(d))) });
  const cases = [
    ['a loss resets inside a round', rec('4,4,4'), 7, true, []],
    ['the second run clears round 1', rec('4,5'), 7, true, [0]],
    ['one run clears rounds 1 and 2 (5 + 6)', rec('11'), 7, true, [0, 1]],
    ['a run open at day end continues (3+ then 2)', rec('3+', '2,6'), 7, true, [0, 1]],
    ['an open run ended by a loss at the next day start', rec('3+', '0,4'), 7, true, []],
    ['a day not played keeps the open run', rec('3+', null, '2'), 7, true, [0]],
    ['the day cut: day 2 not counted at D = 1', rec('5', '6'), 1, true, [0]],
    ['185 + 8 wins: the first pass, then round 10 again', rec('193'), 7, true, [...Array(15).keys(), 9]],
    ['cycleRounds off: the first pass only', rec('193'), 7, false, [...Array(15).keys()]],
  ];
  cases.forEach(([name, r, D, cy, want]) => {
    const got = rrReplay_(r, lad, D, cy);
    gate('R3 ' + name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
  });

  // ---- synthetic pull (deterministic): places, picks, runs, days
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const SEGS = ['0-9', '10-19', '20-39', '40-99', '100-249', '250+'], PAYS = ['NONPAYER', 'PAYER'];
  const PL = [0.4, 0.25, 0.15, 0.12, 0.08];
  const places = [['segment', 'payer_flag', 'round', 'place', 'finishes']];
  SEGS.forEach(s => PAYS.forEach(p => { for (let k = 1; k <= 15; k++) PL.forEach((x, i) => places.push([s, p, k, i + 1, Math.round(1000 * x)])); }));
  const picks = [['segment', 'round', 'place', 'slot', 'picks']];
  for (let k = 1; k <= 15; k++) for (let p = 1; p <= 5; p++){
    const pref = ((k + p) % 5) + 1;                         // a measured preference, deliberately not value order
    for (let s = 1; s <= 5; s++) picks.push(['ALL', k, p, s, s === pref ? 70 : 7.5]);
  }
  const N = 60, runsHdr = ['segment', 'payer_flag', 'instance_length_days', 'join_day', 'participant_instances', 'levels', 'wins',
                           'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];
  const runs = [runsHdr];
  SEGS.forEach((s, si) => PAYS.forEach((p, pi) => {
    const pw = 0.6 + 0.05 * si + 0.03 * pi;
    for (let n = 0; n < N; n++){
      const row = [s, p, 7, 1, 1, 0, 0]; let open = false;
      for (let d = 1; d <= 7; d++){
        if (rnd() < 0.3){ row.push(''); continue; }
        const L = 3 + Math.floor(rnd() * (6 + 8 * si)), toks = []; let cur = 0; const first = open;
        for (let l = 0; l < L; l++){ row[5]++; if (rnd() < pw){ cur++; row[6]++; } else { toks.push(cur); cur = 0; } }
        let t = toks.filter((x, i) => x > 0 || (i === 0 && first)).map(String);
        if (cur > 0){ t.push(cur + '+'); open = true; } else open = false;
        row.push(t.length ? t.join(',') : '0');
      }
      runs.push(row);
    }
  }));
  const daysHdr = ['segment', 'payer_flag', 'instance_day', 'players_active_cum', 'participants_cum', 'participation_cum',
                   'levels_cum_p50', 'rounds_cum_p50'];
  const days = [daysHdr];
  SEGS.forEach((s, si) => PAYS.forEach(p => { for (let d = 1; d <= 7; d++) days.push([s, p, d, 1000, 300 + 20 * si, (300 + 20 * si) / 1000, 10 * d, 999]); }));
  const put = () => {
    data['data_rr_places'] = { values: places, merges: [] }; data['data_rr_picks'] = { values: picks, merges: [] };
    data['data_rr_runs'] = { values: runs, merges: [] }; data['data_rr_days'] = { values: days, merges: [] }; reset();
  };
  put();

  // ---- R4 / R5 take chances and the reward of a clear
  const SEG = '20-39', PAY = 'PAYER', L2 = rrLadder_(SEG);
  const E1 = rrRoundE_(SEG, PAY, L2, 0), w1 = [0, 0, 0, 0, 0];
  const val = (b) => micValue_(b), b1 = L2.rounds[0].bundles;
  // D117 by hand: each place picks from what is left, weight 3^-(rank among the bundles left), enumerated over orders
  const byHand = (vals) => {
    const n = vals.length, ord = vals.map((v, s) => s).sort((a, b) => (vals[b] - vals[a]) || (a - b)), w = new Array(n).fill(0);
    const walk = (left, p, pr) => {
      if (p >= 5 || !left.length) return;
      const W = left.reduce((a, x, j) => a + Math.pow(3, -j), 0);
      left.forEach((s, j) => { const q = pr * Math.pow(3, -j) / W; w[s] += PL[p] * (q / pr) * pr; walk(left.filter(x => x !== s), p + 1, q); });
    };
    walk(ord, 0, 1);
    return w;
  };
  const wh = byHand(b1.map(val)); wh.forEach((x, i) => { w1[i] = x; });
  gate('R4 take chance = SUM P(place) x the 3x pick over the bundles left (enumerated by hand)', E1.w.every((x, i) => close(x, w1[i], 1e-9)) &&
       /3x the next/.test(E1.how), E1.w.map(x => x.toFixed(4)).join(' ') + '  (' + E1.how + ')');
  const pk9 = picks.map((r, i) => i ? [r[0], r[1], r[2], r[3], i % 7 ? 1 : 999] : r);
  data['data_rr_picks'] = { values: pk9, merges: [] }; reset();
  const E1p = rrRoundE_(SEG, PAY, rrLadder_(SEG), 0);
  gate('R4 data_rr_picks is not read (changing it moves nothing)', E1p.w.every((x, i) => close(x, E1.w[i], 1e-12)));
  data['data_rr_picks'] = { values: picks, merges: [] }; reset();
  gate('R4 take chances sum to 1', close(E1.w.reduce((a, b) => a + b, 0), 1, 1e-12));
  const e1 = {}; b1.forEach((b, s) => { for (const r in b) e1[r] = (e1[r] || 0) + w1[s] * b[r]; });
  gate('R5 reward of a clear = SUM take chance x bundle (round 1)', Object.keys(e1).every(r => close(E1.e[r], e1[r], 1e-9)) &&
       close(E1.value, b1.reduce((a, b, s) => a + w1[s] * val(b), 0), 1e-9), 'value ' + E1.value.toFixed(2));
  // an edited round: greedy
  const V2 = data['Ri'].values, hdr2 = rrBlocks_()[ '20-39'].row + 1;
  for (let r = hdr2 + 1; r < V2.length; r++) if (+V2[r][0] === 1 && +V2[r][1] === 4){ V2[r][V2[hdr2].indexOf('Coins')] = 500; break; }
  reset();
  const L2e = rrLadder_(SEG), E1e = rrRoundE_(SEG, PAY, L2e, 0), vals = L2e.rounds[0].bundles.map(val);
  const ord = vals.map((v, s) => s).sort((a, b) => (vals[b] - vals[a]) || (a - b)), wg = byHand(vals);
  gate('R4 a bundle made the most valuable takes the most valuable share', ord[0] === 3 &&
       E1e.w.every((x, i) => close(x, wg[i], 1e-9)) && E1e.w[3] > E1.w[3] + 0.1,
       'order ' + ord.map(s => s + 1).join(' > ') + ', bundle 4 ' + E1.w[3].toFixed(3) + ' -> ' + E1e.w[3].toFixed(3));
  data['Ri'] = clone(ri0); reset();

  // ---- R6 ECOGAINS_RR = the cell by hand
  const out = rrLocalTable_(PAY, 'p50', 0), H = out[0], row = out.find(r => segCanon_(String(r[0])) === SEG);
  const col = (n) => row[H.indexOf(n)];
  const L3 = rrLadder_(SEG), recs = rrRuns_().cells[SEG][PAY];
  let W = 0, clears = 0, value = 0, coins = 0; const vq = [], cq = [];
  recs.forEach(rc => {
    const seq = rrReplay_(rc, L3, 7, true); let v = 0;
    seq.forEach(i => { const E = rrRoundE_(SEG, PAY, L3, i); v += E.value; coins += rc.w * (E.e.HC || 0); });
    W += rc.w; clears += rc.w * seq.length; value += rc.w * v; vq.push([v, rc.w]); cq.push([seq.length, rc.w]);
  });
  gate('R6 rounds completed (mean) by hand', close(col('Rounds completed (mean)'), clears / W), (clears / W).toFixed(3));
  gate('R6 rounds completed (p50) by hand', col('Rounds completed (p50)') === rrQuant_(cq, 0.5));
  gate('R6 VALUE per participant (mean) and coins by hand', close(col('VALUE per participant (mean)'), value / W) &&
       close(col('Coins (mean)'), coins / W), (value / W).toFixed(2) + ' value, ' + (coins / W).toFixed(2) + ' coins');
  gate('R6 VALUE per player online = mean x participation', close(col('VALUE per player online'), value / W * col('Participation (share of active)')));
  gate('R6 levels played reads data_rr_days at day 7', col('Levels played (p50)') === 70);
  gate('R6 ladder facts: 185 levels first pass', col('Levels to finish the first pass') === 185);
  const gone = ['Rounds in the ladder', 'Levels per loop', 'Participants replayed', 'As ran: replay (p50)', 'As ran: measured (p50)',
                'SPT x2 minutes (mean)', 'Boosters (mean)', 'Unlimited minutes (mean)'];
  gate('R6 (D118) the removed columns are gone, 14 columns left', gone.every(n => H.indexOf(n) < 0) && H.length === 14, H.join(' | '));

  // ---- R7 rounds table
  const rt = rrRoundsTable_(PAY, SEG, 0), rh = rt[0], rr = rt.slice(1).filter(r => typeof r[0] === 'number');
  const sh = rr.map(r => r[rh.indexOf('Share of participants who clear it')]);
  gate('R7 one row per round', rr.length === 15);
  gate('R7 first-pass clear shares never rise', sh.slice(0, 15).every((x, i) => i === 0 || x <= sh[i - 1] + 1e-12), sh.map(x => x.toFixed(2)).join(' '));
  gate('R7 clears per participant add up to the mean rounds', close(rr.reduce((a, r) => a + r[rh.indexOf('Clears per participant (mean)')], 0), clears / W));
  gate('R7 (D118) no SPT per clear column', rh.indexOf('SPT per clear') < 0 && rh.length === 18);
  const ob = rr.map((r, i) => { const v = L3.rounds[i].bundles.map(b => micValue_(b)), o = rrValueOrder_(v);
    return String(r[rh.indexOf('Bundle chosen by')]).indexOf('3x rule: ' + o.map(x => (x + 1) + ' (' + Math.round(v[x]) + ')').join(' > ')) >= 0; });
  gate('R7 (D118) Bundle chosen by lists the bundles in item_vals order, never measured picks',
       ob.every(x => x) && rr.every(r => !/measured/.test(String(r[rh.indexOf('Bundle chosen by')]))), String(rr[0][rh.indexOf('Bundle chosen by')]));
  gate('R7 (D118) the most valuable bundle of round 1 is the one taken most often (5 places, 5 bundles)', (() => {
    const v = L3.rounds[0].bundles.map(b => micValue_(b)), o = rrValueOrder_(v), tk = [1, 2, 3, 4, 5].map(k => rr[0][rh.indexOf('Takes bundle ' + k)]);
    return v.length < 5 || tk[o[0]] === Math.max(...tk) || tk.every(x => close(x, 0.2, 1e-9)); })());

  // ---- R8 250+ and ALL
  const r250 = out.find(r => String(r[0]) === '250+'), rAll = out.find(r => String(r[0]) === 'ALL');
  gate('R8 250+ plays the 100+ block', r250 && r250[1] === '100+' && r250[H.indexOf('Levels to finish the first pass')] === 185);
  const iM = H.indexOf('Rounds completed (mean)');
  let aW = 0, aS = 0;
  SEGS.forEach(s => { const r = out.find(x => segCanon_(String(x[0])) === s), w = rrRuns_().cells[s][PAY].reduce((a, x) => a + x.w, 0);
    if (r && typeof r[iM] === 'number'){ aW += w; aS += w * r[iM]; } });
  gate('R8 ALL pools the member segments (rounds mean = the members weighted by participants)', !rAll || close(rAll[iM], aS / aW),
       rAll ? rAll[iM] + ' vs ' + (aS / aW) : 'no ALL in this dump');

  // ---- R11 (D113b) an index column holding an id / epoch value must not take the local sim down
  const pk2 = picks.concat([['ALL', 1, 1, 1793664000000, 3], ['ALL', 3e9, 1, 1, 2]]);
  const pl2 = places.concat([['20-39', 'PAYER', 1, 4294967296, 5]]);
  data['data_rr_picks'] = { values: pk2, merges: [] }; data['data_rr_places'] = { values: pl2, merges: [] }; reset();
  const o11 = rrLocalTable_(PAY, 'p50', 0), r11 = o11.find(r => segCanon_(String(r[0])) === SEG);
  gate('R11 huge slot / round / place values are skipped, not grown into an array', !!r11 && !/error/i.test(String(o11[0][0])) &&
       /rows skipped/.test(String(r11[r11.length - 1])) && close(r11[H.indexOf('VALUE per participant (mean)')], value / W),
       r11 ? String(r11[r11.length - 1]).slice(0, 140) : String(o11[0][0]));
  put();

  // ---- R13 (D117) the pick matrix
  const M = rrPickMatrix_(5, 5);
  gate('R13 place 1 takes each bundle 3x as often as the next less valuable', M[0].every((x, r) => r === 0 || close(M[0][r - 1] / x, 3, 1e-12)) &&
       close(M[0][0], 81 / 121, 1e-12), M[0].map(x => (100 * x).toFixed(1) + '%').join(' '));
  gate('R13 every place takes exactly one bundle; every bundle is taken once (rows and columns sum to 1)',
       M.every(r => close(r.reduce((a, b) => a + b, 0), 1, 1e-12)) &&
       [0, 1, 2, 3, 4].every(c => close(M.reduce((a, r) => a + r[c], 0), 1, 1e-12)));
  const M2 = rrPickMatrix_(2, 3);
  gate('R13 two bundles, three places: place 2 takes what place 1 left, place 3 gets nothing',
       close(M2[0][0], 0.75) && close(M2[1][1], 0.75) && M2[2].every(x => x === 0));
  const note = rrPickNote_(5, 5);
  gate('R13 the note carries the table', /Place 1\s+66\.9%\s+22\.3%\s+7\.4%\s+2\.5%\s+0\.8%/.test(note) && /3x as often/.test(note), note.split('\n')[6]);

  // ---- R12 (D113c) the first real pull: 'n/a' = not played; Sheets turns '9,101' into 9101 -> split back by 'wins'
  const runs2 = runs.concat([['0-9', 'PAYER', 7, 1, 1, 200, 110, 9101, 'n/a', '', 'n/a', 'n/a', 'n/a', 'n/a'],
                             ['0-9', 'PAYER', 7, 1, 1, 200, 3000, 3000, 'n/a', '', '', '', '', '']]);
  data['data_rr_runs'] = { values: runs2, merges: [] }; reset();
  const recs2 = rrRuns_().cells['0-9']['PAYER'], a1 = recs2[recs2.length - 2], a2 = recs2[recs2.length - 1];
  gate('R12 a day cell Sheets read as 9101 (wins 110) is the runs 9 and 101', JSON.stringify(a1.days[1].map(z => z.r)) === '[9,101]' &&
       a1.days[2] === null, JSON.stringify(a1.days[1]));
  gate('R12 a run over 2000 that the wins confirm is cut to 2000 and named', a2.days[1][0].r === 2000 && /cut to 2000/.test(rrSkipNote_()));
  put();

  // ---- R9 no pull
  ['data_rr_runs', 'data_rr_days', 'data_rr_places', 'data_rr_picks'].forEach(k => delete data[k]); reset();
  const o0 = rrLocalTable_('NONPAYER', 'p50', 0), r0 = o0.find(r => String(r[0]) === '0-9');
  gate('R9 no pull: the ladder columns and a waiting status', r0 && r0[2] === 185 && /waiting for data_rr_runs/.test(r0[r0.length - 1]) &&
       !o0.some(r => /error/i.test(String(r[0]))), r0 ? r0[r0.length - 1] : '');
  const t0 = rrRoundsTable_('NONPAYER', '0-9', 0);
  gate('R9 no pull: the rounds table lists the ladder and says what it waits for', t0.length >= 16 && /Waiting for data_rr_runs/.test(String(t0[t0.length - 1][0])));

  // ---- R10 namespace hygiene
  const decl = (src) => { const s = new Set(); (src.match(/^(?:function\s+([A-Za-z_$][\w$]*)|var\s+([A-Za-z_$][\w$]*))/gm) || [])
    .forEach(m => s.add(m.replace(/^(function|var)\s+/, ''))); return s; };
  const mine = decl(fs.readFileSync(ENGINE('RiverRush.gs'), 'utf8'));
  const clash = [];
  fs.readdirSync(path.join(__dirname, '..', 'engine')).filter(f => /\.gs$/.test(f) && f !== 'RiverRush.gs').forEach(f => {
    const o = decl(fs.readFileSync(ENGINE(f), 'utf8')); mine.forEach(n => { if (o.has(n)) clash.push(n + ' (' + f + ')'); }); });
  gate('R10 no global of RiverRush.gs is declared in another engine file', !clash.length, clash.join(', '));

  say('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
}
eval(PRELUDE + '\n(' + GATES.toString() + ')();\n');
