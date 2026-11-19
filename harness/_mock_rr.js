// D113 gates: River Rush (engine/RiverRush.gs) on the Ri sheet of display/Ri_v1.xlsx, with a SYNTHETIC pull
// (data_rr_runs / data_rr_days / data_rr_places / data_rr_picks of PROMPT_rr_data.md) - the real one has not landed.
//   node harness/_mock_rr.js [--data v3z6]
// Asserts the RULES, by hand or by fixture - never the synthetic numbers:
//   R1  every block (0-9 .. 100+ and AS RAN) reads as the server JSON ladder; 250+ reads 100+; ALL reads none
//   R2  an edit to one block is read for that segment only; an edited round loses its 'as ran' status
//   R3  the replay by hand: no checkpoint inside a round, runs open across days, the loop, cycleRounds off, the day cut
//   R4  take chances: measured picks on an as-ran round, the most valuable bundle left on an edited one; sum = 1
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
  gate('R2 the edited round is no longer as ran; the others are', !rrAsRanRound_(l10, l10.rounds[2]) &&
       rrAsRanRound_(l10, l10.rounds[3]) && rrAsRanRound_(l20, l20.rounds[2]));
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
  for (let p = 1; p <= 5; p++){ const pref = ((1 + p) % 5) + 1; for (let s = 1; s <= 5; s++) w1[s - 1] += PL[p - 1] * (s === pref ? 70 : 7.5) / 100; }
  gate('R4 as-ran round: take chance = SUM P(place) x measured pick share', E1.w.every((x, i) => close(x, w1[i], 1e-9)) &&
       E1.how === 'measured picks', E1.w.map(x => x.toFixed(4)).join(' ') + '  (' + E1.how + ')');
  gate('R4 take chances sum to 1', close(E1.w.reduce((a, b) => a + b, 0), 1, 1e-12));
  const val = (b) => micValue_(b), b1 = L2.rounds[0].bundles;
  const e1 = {}; b1.forEach((b, s) => { for (const r in b) e1[r] = (e1[r] || 0) + w1[s] * b[r]; });
  gate('R5 reward of a clear = SUM take chance x bundle (round 1)', Object.keys(e1).every(r => close(E1.e[r], e1[r], 1e-9)) &&
       close(E1.value, b1.reduce((a, b, s) => a + w1[s] * val(b), 0), 1e-9), 'value ' + E1.value.toFixed(2));
  // an edited round: greedy
  const V2 = data['Ri'].values, hdr2 = rrBlocks_()[ '20-39'].row + 1;
  for (let r = hdr2 + 1; r < V2.length; r++) if (+V2[r][0] === 1 && +V2[r][1] === 4){ V2[r][V2[hdr2].indexOf('Coins')] = 500; break; }
  reset();
  const L2e = rrLadder_(SEG), E1e = rrRoundE_(SEG, PAY, L2e, 0), vals = L2e.rounds[0].bundles.map(val);
  const ord = vals.map((v, s) => s).sort((a, b) => (vals[b] - vals[a]) || (a - b)), wg = [0, 0, 0, 0, 0];
  ord.forEach((s, p) => { wg[s] += PL[p]; });
  gate('R4 edited round: place p takes the p-th most valuable bundle', E1e.how === 'most valuable left (item_vals)' &&
       E1e.w.every((x, i) => close(x, wg[i], 1e-12)), 'order ' + ord.map(s => s + 1).join(' > '));
  data['Ri'] = clone(ri0); reset();

  // ---- R6 ECOGAINS_RR = the cell by hand
  const out = ECOGAINS_RR(PAY, 'p50', 0), H = out[0], row = out.find(r => segCanon_(String(r[0])) === SEG);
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
  gate('R6 the as-ran replay = the replay while the block is the server ladder', col('As ran: replay (p50)') === col('Rounds completed (p50)'));
  gate('R6 measured columns read data_rr_days at day 7', col('As ran: measured (p50)') === 999 && col('Levels played (p50)') === 70);
  gate('R6 ladder facts: 15 rounds, 185 levels first pass, 87 per loop',
       col('Rounds in the ladder') === 15 && col('Levels to finish the first pass') === 185 && col('Levels per loop') === 87);

  // ---- R7 rounds table
  const rt = ECOGAINS_RR_ROUNDS(PAY, SEG, 0), rh = rt[0], rr = rt.slice(1).filter(r => typeof r[0] === 'number');
  const sh = rr.map(r => r[rh.indexOf('Share of participants who clear it')]);
  gate('R7 one row per round', rr.length === 15);
  gate('R7 first-pass clear shares never rise', sh.slice(0, 15).every((x, i) => i === 0 || x <= sh[i - 1] + 1e-12), sh.map(x => x.toFixed(2)).join(' '));
  gate('R7 clears per participant add up to the mean rounds', close(rr.reduce((a, r) => a + r[rh.indexOf('Clears per participant (mean)')], 0), clears / W));

  // ---- R8 250+ and ALL
  const r250 = out.find(r => String(r[0]) === '250+'), rAll = out.find(r => String(r[0]) === 'ALL');
  gate('R8 250+ plays the 100+ block', r250 && r250[1] === '100+' && r250[H.indexOf('Participants replayed')] === N);
  const memW = SEGS.reduce((a, s) => a + rrRuns_().cells[s][PAY].length, 0);
  gate('R8 ALL pools the member segments', !rAll || rAll[H.indexOf('Participants replayed')] === memW,
       rAll ? rAll[H.indexOf('Participants replayed')] + ' of ' + memW : 'no ALL in this dump');

  // ---- R11 (D113b) an index column holding an id / epoch value must not take the local sim down
  const pk2 = picks.concat([['ALL', 1, 1, 1793664000000, 3], ['ALL', 3e9, 1, 1, 2]]);
  const pl2 = places.concat([['20-39', 'PAYER', 1, 4294967296, 5]]);
  data['data_rr_picks'] = { values: pk2, merges: [] }; data['data_rr_places'] = { values: pl2, merges: [] }; reset();
  const o11 = ECOGAINS_RR(PAY, 'p50', 0), r11 = o11.find(r => segCanon_(String(r[0])) === SEG);
  gate('R11 huge slot / round / place values are skipped, not grown into an array', !!r11 && !/error/i.test(String(o11[0][0])) &&
       /rows skipped/.test(String(r11[r11.length - 1])) && close(r11[H.indexOf('VALUE per participant (mean)')], value / W),
       r11 ? String(r11[r11.length - 1]).slice(0, 140) : String(o11[0][0]));
  const pk0 = picks.slice(0, 1).concat(picks.slice(1).map(r => [r[0], r[1], r[2], r[3] - 1, r[4]]));
  data['data_rr_picks'] = { values: pk0, merges: [] }; data['data_rr_places'] = { values: places, merges: [] }; reset();
  const E0 = rrRoundE_(SEG, PAY, rrLadder_(SEG), 0);
  gate('R11 a 0-based slot column (m_item as logged) is read 1-based', E0.w.every((x, i) => close(x, w1[i], 1e-9)));
  put();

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
  const o0 = ECOGAINS_RR('NONPAYER', 'p50', 0), r0 = o0.find(r => String(r[0]) === '0-9');
  gate('R9 no pull: the ladder columns and a waiting status', r0 && r0[2] === 15 && /waiting for data_rr_runs/.test(r0[r0.length - 1]) &&
       !o0.some(r => /error/i.test(String(r[0]))), r0 ? r0[r0.length - 1] : '');
  const t0 = ECOGAINS_RR_ROUNDS('NONPAYER', '0-9', 0);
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
