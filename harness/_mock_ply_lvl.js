// D122 gates: PLAYER LEVEL - the level-up rewards as their own source (ply_lvl / ply_lvl_v2, PROMPT_player_level.md).
//   node harness/_mock_ply_lvl.js [--data v3z11]
// The pull has not landed: data_gains has no 'Player Level' category and there is no data_ply_lvl. Every gate that
// needs them builds them here (a seeded sample of players per cell; 'Player Level' rows cloned from the Core rows)
// and asserts a RULE: snapshot -> mutate -> assert -> restore. Expected values come from a replay written out in
// this file off the raw sheet cells, not from the engine's reader.
//   L  the ladder reader (by header) and the replay by hand
//   D  the gains model: nothing counted twice, identical sheets = DIFF 0, reward / requirement / XP-per-level
//      edits, an addition the base never paid, the parent's sample, groups, notes, the daily view
//   F  Fill all sims gives the source its row on the grid sheets (a row inserted where no blank one is left)
//   P  the play-by-play goal
//   S  D123: a pull that does not measure the XP inside the starting level - each player replayed from evenly spaced points
//   W  D122b: why a row reads 0 is said where it is looked for (the Model key, the head of the notes row); the pull's own
//      defects (data_gains rows listed twice, segments split differently in data_gains and data_seg_beh) are named
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z11');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const ENG = f => fs.readFileSync(path.join(__dirname, '..', 'engine', f), 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log;

function TEST(){
  const say = global.__say;
  let pass = 0, fail = 0;
  const gate = (name, ok, extra) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + ((extra && !ok) ? '  ' + String(extra).slice(0, 420) : '')); };
  const clone = x => JSON.parse(JSON.stringify(x));
  const fresh = () => { _sheetValsCache = {}; Context.reset(); if (typeof PBPData !== 'undefined') PBPData.reset(); return Context.get(); };
  const KEEP = ['ply_lvl', 'ply_lvl_v2', 'data_ply_lvl', 'data_ply_lvl_table', 'data_gains'];
  const snapAll = () => { const o = {}; KEEP.forEach(n => { o[n] = data[n] ? JSON.stringify(data[n]) : null; }); return o; };
  const restore = (o) => { KEEP.forEach(n => { if (o[n] == null) delete data[n]; else data[n] = JSON.parse(o[n]); }); return fresh(); };
  const SNAP0 = snapAll();
  const CAT = PLY_CAT;
  say(`data ${data._meta ? data._meta.source : '?'} | ${ENGINE_BUILD}`);
  if (!data['ply_lvl']){ say('no ply_lvl sheet in this dump'); process.exit(1); }
  let ctx = fresh();
  const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(a), Math.abs(b));

  // ---- the ladder off the raw cells (this file's own reader: header row 7, levels from row 8) ----
  const raw = (name) => {
    const v = data[name].values, hr = v.findIndex(r => String((r || [])[0]).trim().toLowerCase() === 'player level' && (r || []).some(x => /^xp\s*req/i.test(String(x).trim()))), h = v[hr], rows = [];
    const cX = h.findIndex(x => /^xp\s*req/i.test(String(x).trim()));
    for (let r = hr + 1; r < v.length; r++){
      if (v[r][0] === '' || v[r][0] == null || isNaN(+v[r][0])) break;
      const rew = {}; h.forEach((name2, c) => { const res = RES_MAP[String(name2).trim()]; if (res && +v[r][c]) rew[res] = +v[r][c]; });
      rows.push({ lvl: +v[r][0], req: +v[r][cX], rew });
    }
    const xr = v.findIndex(r => String((r || [])[0]).trim().toLowerCase() === 'xp per level');
    return { rows, xpPer: xr >= 0 ? +v[xr][1] : 0, hr, cX };
  };
  // this file's own replay: the last row repeats past the table unless stop
  const replay = (lad, L, x0, X, stop) => {
    let xp = x0 + X, lvl = L, ups = 0; const rew = {}, by = {}; lad.rows.forEach(r => { by[r.lvl] = r; });
    const last = lad.rows[lad.rows.length - 1];
    for (;;){ const row = by[lvl] || (lvl > last.lvl ? (stop ? null : last) : null); if (!row || xp + 1e-9 < row.req) break; xp -= row.req; for (const k in row.rew) rew[k] = (rew[k] || 0) + row.rew[k]; ups++; lvl++; }
    return { rew, ups, lvl, xp };
  };
  const R0 = raw('ply_lvl'), R2 = raw('ply_lvl_v2');

  // ================================================================ L: reader + replay
  {
    const lb = plyLadder_('ply_lvl'), lv = plyLadder_('ply_lvl_v2');
    gate('L1 ply_lvl is read by its header: ' + R0.rows.length + ' levels, the XP req as typed, the reward columns, Xp per Level',
         lb && lb.rows.length === R0.rows.length && lb.rows.every((r, i) => r.lvl === R0.rows[i].lvl && r.req === R0.rows[i].req && JSON.stringify(r.rew) === JSON.stringify(R0.rows[i].rew)) &&
         lb.xpPer === R0.xpPer && lb.xpPer > 0 && lb.past === 'repeat' && !lb.pastAuthored && lv && lv.rows.length === R2.rows.length, JSON.stringify(lb && lb.rows[3]));
    const snap = snapAll();
    data['ply_lvl'].values = data['ply_lvl'].values.map(r => [''].concat(r)); fresh();           // every cell one column right
    const moved = plyLadder_('ply_lvl');
    restore(snap);
    data['ply_lvl'].values[3][0] = 'Levels past the table'; data['ply_lvl'].values[3][1] = 'stop'; fresh();
    const stopL = plyLadder_('ply_lvl');
    restore(snap);
    gate('L2 the reader follows its labels (the sheet moved one column right reads the same) and "Levels past the table | stop" is honoured',
         moved && JSON.stringify(moved.rows) === JSON.stringify(plyLadder_('ply_lvl').rows) && moved.xpPer === R0.xpPer && stopL.past === 'stop' && stopL.pastAuthored);
    const lad = plyLadder_('ply_lvl'), r3 = R0.rows.find(r => r.lvl === 3), last = R0.rows[R0.rows.length - 1], prev = R0.rows[R0.rows.length - 2];
    const a = plyReplay_(lad, 3, 100, r3.req - 101), b = plyReplay_(lad, 3, 100, r3.req - 92), c = plyReplay_(lad, prev.lvl, 0, prev.req + 2 * last.req + 50);
    const snap2 = snapAll(); data['ply_lvl'].values[3][0] = 'Levels past the table'; data['ply_lvl'].values[3][1] = 'stop'; fresh();
    const d = plyReplay_(plyLadder_('ply_lvl'), prev.lvl, 0, prev.req + 2 * last.req + 50); restore(snap2);
    gate('L3 the replay by hand: 1 XP short = no level-up; over the requirement = the row\'s reward and the XP above it carried; past the last level the last row repeats (stop: nothing more)',
         a.ups === 0 && a.lvl === 3 && b.ups === 1 && b.lvl === 4 && close(b.xp, 8) && JSON.stringify(b.rew) === JSON.stringify(r3.rew) &&
         c.ups === 3 && c.lvl === last.lvl + 2 && close(c.xp, 50) && c.rew.HC === (prev.rew.HC || 0) + 2 * (last.rew.HC || 0) &&
         d.ups === 2 && d.lvl === last.lvl + 1 && close(d.xp, last.req + 50), JSON.stringify([a, b, c, d]).slice(0, 300));
  }

  // ---- fixtures ----------------------------------------------------------------------------------------------
  let seed = 20261126;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const segs = segMembers_(ctx.ds).concat([SEG_ALL]), cells = [];
  segs.forEach(s => ['NONPAYER', 'PAYER'].forEach(p => cells.push([s, p])));
  // a sample of players per cell: levels 1..60 (some past the table), XP by the cell's own levels completed
  const sampleSheet = (opts) => {
    opts = opts || {};
    const rows = [['ab_variant', 'segment', 'payer_flag', 'start_level', 'start_xp', 'xp_earned', 'xp_from_levels', 'levels_completed', 'level_ups', 'players',
                   'players_in_cell', 'window_start_date', 'data_through_date', 'days_available', 'status']];
    cells.forEach(([sg, py]) => {
      if (opts.skip && opts.skip[sg]) return;
      const b = ctx.ds.beh(sg, py) || {}, perWin = num(b.levels_completed_per_active_day) * Math.max(1, num(b.active_days_mean));
      for (let i = 0; i < 160; i++){
        const L = 1 + Math.floor(rnd() * 60), req = (R0.rows.find(r => r.lvl === L) || R0.rows[R0.rows.length - 1]).req;
        const x0 = opts.zeroStart ? 0 : Math.floor(rnd() * req), lv = Math.round(perWin * (0.1 + 1.8 * rnd())), X = lv * R0.xpPer;
        const ups = replay(R0, L, x0, X).ups * (opts.upsMult || 1);
        rows.push(['Variant A', segLabel_(sg, ctx.ds), py, L, x0, X, X, lv, ups, 1 + Math.floor(rnd() * 3), 1000, '', '', 22, 'MEASURED']);
      }
    });
    rows.push(['Control', '40-99', 'PAYER', 1, 777, 9e9, 9e9, 9e7, 9e5, 1e6, 1000, '', '', 22, 'MEASURED']);   // the other arm: never read (its start_xp neither)
    if (opts.noStartCol){ const ci = rows[0].indexOf('start_xp'); rows.forEach(r => r.splice(ci, 1)); }
    return { values: rows, merges: [] };
  };
  // 'Player Level' rows in data_gains: the Core rows of the resources the ladder pays, half their amount
  const PAID = {}; R0.rows.forEach(r => { for (const k in r.rew) PAID[k] = true; });
  const gainsWith = () => {
    const g = clone(data['data_gains']), h = {}; g.values[0].forEach((x, i) => { h[x] = i; });
    const add = [];
    g.values.slice(1).forEach(r => {
      if (r[h.category] !== 'Core' || !PAID[r[h.resource]]) return;
      const n = r.slice(); n[h.category] = CAT; n[h.amount_per_earner] = num(r[h.amount_per_earner]) / 2; add.push(n);
    });
    g.values = g.values.concat(add);
    return g;
  };
  const rowsOf = (c) => { const o = {}; cells.forEach(([s, p]) => { o[s + '|' + p] = { m: measuredRow_(CAT, s, p, c.ds), n: resultRow_(CAT, s, p, c) }; }); return o; };
  // the sample as this file reads it (the anchor arm), per cell
  const sampleOf = (sg, py) => { const v = data['data_ply_lvl'].values, H = k => v[0].indexOf(k); return v.slice(1).filter(r => r[0] === 'Variant A' && segCanon_(r[1]) === segCanon_(sg) && r[2] === py)
    .map(r => ({ L: r[H('start_level')], x0: H('start_xp') >= 0 ? r[H('start_xp')] : 0, X: r[H('xp_earned')], w: r[H('players')] })); };
  const meanE = (lad, list, xMult, stop) => { const E = {}; let W = 0; list.forEach(p => { const rp = replay(lad, p.L, p.x0, p.X * (xMult || 1), stop); W += p.w; for (const k in rp.rew) E[k] = (E[k] || 0) + p.w * rp.rew[k]; }); for (const k in E) E[k] /= W; return E; };

  // ================================================================ D: the gains model
  {
    // D1: nothing is counted twice - without the category in data_gains the row is 0 on both sides, sample or not
    const before = rowsOf(ctx);
    const snap = snapAll(); data['data_ply_lvl'] = sampleSheet(); const c2 = fresh(), mid = rowsOf(c2);
    const zero = (o) => cells.every(([s, p]) => RESOURCES.every(r => num(o[s + '|' + p].m[r]) === 0 && num(o[s + '|' + p].n[r]) === 0));
    const note = plyNotes_().join(' | ');
    restore(snap);
    gate('D1 until data_gains has the Player Level category the row is 0 on both sides, with or without the players\' sample, and the notes say the rewards are still inside Core / Other',
         zero(before) && zero(mid) && /still inside (Core \/ Other|another category)/.test(note), note);
    gate('D1b Player Level is the last category, a simulated source, CORE on Sim per Segment and the change summary',
         CATEGORY_ORDER[CATEGORY_ORDER.length - 1] === CAT && SOURCES[CAT] === simPlayerLevel &&
         (typeof spsGroupOf_ !== 'function' || (spsGroupOf_().map[CAT] === 'CORE' && spsGroupOf_().unlisted.indexOf(CAT) < 0)));
  }
  // the pull as it will land: the category in data_gains + the sample
  const withPull = (mut) => { data['data_gains'] = gainsWith(); data['data_ply_lvl'] = sampleSheet(); if (mut) mut(); return fresh(); };
  {
    const snap = snapAll();
    // D2: identical sheets
    const c = withPull(() => { data['ply_lvl_v2'] = clone(data['ply_lvl']); }), o = rowsOf(c);
    let bad = '', some = 0;
    cells.forEach(([s, p]) => RESOURCES.forEach(r => { const x = o[s + '|' + p]; if (num(x.m[r]) > 0) some++; if (!close(num(x.m[r]), num(x.n[r]), 1e-12)) bad = bad || `${s} ${p} ${r}: ${x.m[r]} vs ${x.n[r]}`; }));
    const exp = c.ds.dataRow(CAT, '40-99', 'PAYER'), m = o['40-99|PAYER'].m;
    gate('D2 ply_lvl_v2 = ply_lvl: TODAY is the export and the redesign equals it, every cell and resource (' + some + ' amounts)', !bad && some > 50 && RESOURCES.every(r => num(m[r]) === num(exp[r])), bad);
    restore(snap);
  }
  {
    // D3: the workbook's own redesign - every coin taken off the level-ups, nothing else changed
    const snap = snapAll(), c = withPull(), o = rowsOf(c);
    const coinsGone = R2.rows.every(r => !r.rew.HC) && R0.rows.some(r => r.rew.HC > 0), sameReq = R2.rows.every((r, i) => r.req === R0.rows[i].req);
    let bad = '', coins = 0;
    cells.forEach(([s, p]) => { const x = o[s + '|' + p]; coins += num(x.m.HC);
      RESOURCES.forEach(r => { const want = (r === 'HC') ? 0 : num(x.m[r]); if (!close(num(x.n[r]), want, 1e-9)) bad = bad || `${s} ${p} ${r}: ${x.n[r]} vs ${want}`; }); });
    gate('D3 the workbook\'s ply_lvl_v2 (the coins removed, the same requirements): the redesign pays 0 coins and every other resource as today',
         !coinsGone || !sameReq || (!bad && coins > 0), bad || 'the sheets no longer differ by the coins only');
    if (!(coinsGone && sameReq)) say('     (D3 skipped as a rule: ply_lvl_v2 is no longer "ply_lvl without the coins")');
    restore(snap);
  }
  {
    // D4 / D5: requirements x2, and XP per level 100 -> 150, against this file's own replay of the same players
    const snap = snapAll();
    let c = withPull(() => { const v2 = clone(data['ply_lvl']); v2.values.forEach((r, i) => { if (i > R0.hr && r[0] !== '' && !isNaN(+r[0])) r[R0.cX] = (+r[R0.cX]) * 2; }); data['ply_lvl_v2'] = v2; });
    let bad = '', less = 0;
    const dbl = { rows: R0.rows.map(r => ({ lvl: r.lvl, req: r.req * 2, rew: r.rew })), xpPer: R0.xpPer };
    cells.forEach(([s, p]) => { const list = sampleOf(s, p), eb = meanE(R0, list), ev = meanE(dbl, list), m = measuredRow_(CAT, s, p, c.ds), n = resultRow_(CAT, s, p, c);
      RESOURCES.forEach(r => { if (!(num(m[r]) > 0) || !(eb[r] > 0)) return; const want = num(m[r]) * (ev[r] || 0) / eb[r]; if (!close(num(n[r]), want, 1e-9)) bad = bad || `${s} ${p} ${r}: ${n[r]} vs ${want}`; if (num(n[r]) < num(m[r]) - 1e-9) less++; }); });
    gate('D4 every requirement doubled: each resource = today x (the replay on the new ladder / on the old one) for the cell\'s own players, and it pays less', !bad && less > 20, bad || less + ' amounts fell');
    restore(snap);
    c = withPull(() => { const v2 = clone(data['ply_lvl']); const xr = v2.values.findIndex(r => String(r[0]).trim().toLowerCase() === 'xp per level'); v2.values[xr][1] = R0.xpPer * 1.5; data['ply_lvl_v2'] = v2; });
    bad = ''; let more = 0;
    cells.forEach(([s, p]) => { const list = sampleOf(s, p), eb = meanE(R0, list), ev = meanE(R0, list, 1.5), m = measuredRow_(CAT, s, p, c.ds), n = resultRow_(CAT, s, p, c);
      RESOURCES.forEach(r => { if (!(num(m[r]) > 0) || !(eb[r] > 0)) return; const want = num(m[r]) * (ev[r] || 0) / eb[r]; if (!close(num(n[r]), want, 1e-9)) bad = bad || `${s} ${p} ${r}: ${n[r]} vs ${want}`; if (num(n[r]) > num(m[r]) + 1e-9) more++; }); });
    gate('D5 Xp per Level 100 -> 150 on the redesign: the same players earn 1.5x the XP from levels and the rewards follow the replay', !bad && more > 20, bad || more + ' amounts rose');
    restore(snap);
  }
  {
    // D6: a reward the base never paid (an envelope and SPT on every level): priced bottom-up, reaches the card sim and the Season Pass total
    const snap = snapAll();
    const c0 = withPull(), spt0 = sptTotals_('40-99', 'PAYER', c0).sim;
    restore(snap);
    const c = withPull(() => { const v = data['ply_lvl_v2'].values, h = v[R0.hr], cE = h.findIndex(x => String(x).trim() === '2-star Dly'), cS = h.findIndex(x => String(x).trim() === 'SPT');
      v.forEach((r, i) => { if (i > R0.hr && r[0] !== '' && !isNaN(+r[0])){ r[cE] = 1; r[cS] = 40; } }); });
    const list = sampleOf('40-99', 'PAYER'), ev = meanE(raw('ply_lvl_v2'), list), sc = c.dataSpan ? spanScale_('40-99', 'PAYER', c) : 1;
    const n = resultRow_(CAT, '40-99', 'PAYER', c), m = measuredRow_(CAT, '40-99', 'PAYER', c.ds);
    const b = c.ds.beh('40-99', 'PAYER'), ao = alwaysOnPacks_('40-99', 'PAYER', c, num(b.weekday_active_rate), num(b.weekend_active_rate)).filter(x => x.cat === CAT)[0];
    const spt1 = sptTotals_('40-99', 'PAYER', c).sim;
    gate('D6 an envelope and SPT typed on every level of ply_lvl_v2: today 0, the redesign = the replay\'s mean per player x the span-to-window scale; the card sim opens the envelope and the Season Pass total rises by the SPT',
         num(m['2-star Pack']) === 0 && close(num(n['2-star Pack']), ev['2-star Pack'] * sc, 1e-9) && ev['2-star Pack'] > 0 && close(num(n.SPT), ev.SPT * sc, 1e-9) &&
         ao && ao.perDay['2-star Pack'] > 0 && close(spt1 - spt0, num(n.SPT), 1e-6), `2-star ${n['2-star Pack']} vs ${ev['2-star Pack'] * sc}; SPT total ${spt0} -> ${spt1}`);
    restore(snap);
  }
  {
    // D7: 250+ without rows of its own plays its parent's sample; a cell with no sample at all is carried and named
    const snap = snapAll();
    const kid = segs.filter(s => SEG_PARENT[s])[0];
    if (kid){
      const c = withPull(() => { const v = data['data_ply_lvl'].values; data['data_ply_lvl'].values = v.filter((r, i) => i === 0 || segCanon_(r[1]) !== kid); });
      const E = plyE_(kid, 'PAYER'), Ep = plyE_(SEG_PARENT[kid], 'PAYER');
      gate('D7 ' + kid + ' with no rows of its own replays its parent\'s players (' + SEG_PARENT[kid] + ')', E && Ep && !E.own && JSON.stringify(E.base) === JSON.stringify(Ep.base));
      restore(snap);
    }
    const c = withPull(() => { const v = data['data_ply_lvl'].values; data['data_ply_lvl'].values = v.filter((r, i) => i === 0 || segCanon_(r[1]) !== '0-9'); });
    const n = resultRow_(CAT, '0-9', 'NONPAYER', c), ex = c.ds.dataRow(CAT, '0-9', 'NONPAYER'), note = plyNotes_().join(' | ');
    gate('D7b a cell with no sample is the export carried (the redesign\'s edits do not reach it) and is named', RESOURCES.every(r => num(n[r]) === num(ex[r])) && /no data_ply_lvl rows for 0-9 NONPAYER/.test(note), note.slice(0, 300));
    restore(snap);
  }
  {
    // D8: the notes - the past-the-table assumption, the replay against the measured level-ups, the table check
    const snap = snapAll();
    let c = withPull(); const n1 = plyNotes_().join(' | ');
    restore(snap);
    c = (() => { data['data_gains'] = gainsWith(); data['data_ply_lvl'] = sampleSheet({ upsMult: 2 }); return fresh(); })(); const n2 = plyNotes_().join(' | ');
    restore(snap);
    c = withPull(() => { const hdr = ['player_level', 'level_ups', 'xp_required', 'xp_between_p50', 'levels_between_p50', 'Coins', 'Chuck', 'Unlimited Lives'];
      data['data_ply_lvl_table'] = { values: [hdr, [1, 100, 500, 500, 5, 20, 2, 0], [2, 90, 900, 900, 9, 25, 0, 0], [4, 80, 913, 913, 9, 35, 0, 45], [40, 5, 4000, 4000, 40, 60, 0, 0]], merges: [] }; });
    const n3 = plyNotes_().join(' | ');
    restore(snap);
    gate('D8 notes: the last-row-repeats rule is named as ASSUMED; a sample whose measured level-ups are twice the replay\'s is called out; players past the table are counted',
         /ASSUMED/.test(n1) && !/DOES NOT REPRODUCE/.test(n1) && /DOES NOT REPRODUCE THE MEASURED LEVEL-UPS/.test(n2) && /players already past level/.test(n1), n1.slice(0, 260));
    gate('D8b data_ply_lvl_table is checked against the sheet: a requirement and a reward that differ are listed, level 1 that matches is not, and levels past the table are asked for',
         /DIFFERS FROM THE TABLE THE GAME RAN/.test(n3) && /level 2 XP 671 vs 900/.test(n3) && /level 4 Unlimited Lives 60 vs 45/.test(n3) && !/level 1 /.test(n3) && /up to level 40/.test(n3), n3.slice(-420));
  }
  {
    // D9: the daily view conserves the row; flag off = the export carried
    const snap = snapAll(), c = withPull();
    const tot = resultRow_(CAT, '20-39', 'NONPAYER', c), days = dailySeries_(CAT, '20-39', 'NONPAYER', c, true);
    let bad = ''; RESOURCES.forEach(r => { let s = 0; days.forEach(d => { s += num(d[r]); }); if (!close(s, num(tot[r]), 1e-9)) bad = bad || `${r}: days ${s} vs row ${tot[r]}`; });
    PLY_LVL_ON = false; const cOff = fresh(), off = resultRow_(CAT, '20-39', 'NONPAYER', cOff), ex = cOff.ds.dataRow(CAT, '20-39', 'NONPAYER'); PLY_LVL_ON = true;
    gate('D9 the daily view spreads the row over the window\'s days without losing any of it; PLY_LVL_ON = false carries the export', !bad && num(tot.Shuffle) > 0 && RESOURCES.every(r => num(off[r]) === num(ex[r])), bad);
    restore(snap);
  }

  // ================================================================ F: Fill all sims gives the source its row
  // The workbook's grid tables have no blank row left under them (Mighty Ice Cream took the D102 spacer; the next
  // table's tag follows directly), so the fill INSERTS one row under each table for the new label.
  ['EcoGainsSim', 'EcoGainsSim_so_far'].forEach(SH => {
    if (!data[SH]){ say('     (F skipped for ' + SH + ': not in this dump)'); return; }
    const keep = JSON.stringify(data[SH]);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    // the fixture: every table ends on the engine's previous last label with the next tag (or text) directly below
    const prevLast = CATEGORY_ORDER[CATEGORY_ORDER.length - 2];
    const strip = () => { const v = data[SH].values; for (let r = v.length - 1; r >= 0; r--) if (String((v[r] || [])[0]).trim() === CAT) v.splice(r, 1); };
    strip();
    const v0 = clone(data[SH].values), tags0 = simFillSegTags_(v0);
    const tight = tags0.filter((t, i) => { const nx = (i + 1 < tags0.length) ? tags0[i + 1].r : null; return nx && String((v0[nx - 2] || [])[t.c - 1]).trim() === prevLast; }).length;
    const added = simFillAppendSources_(ss, SH), vv = data[SH].values, tags1 = simFillSegTags_(vv);
    let under = 0, bad = '';
    tags1.forEach((t, i) => {
      const end = (i + 1 < tags1.length) ? tags1[i + 1].r - 1 : vv.length;
      let rowP = -1; for (let r = t.r + 1; r < end; r++) if (String((vv[r] || [])[t.c - 1]).trim() === CAT) rowP = r;
      if (rowP < 0){ bad = bad || t.tag + ': no ' + CAT + ' row'; return; }
      if (String((vv[rowP - 1] || [])[t.c - 1]).trim() !== prevLast) bad = bad || t.tag + ': not under ' + prevLast;
      else under++;
    });
    const ins = (data[SH].inserted || []).length;
    gate('F1 ' + SH + ': every table (' + tags0.length + ', ' + tight + ' with the next tag directly below) gets a ' + CAT + ' row under ' + prevLast + ', by an inserted row where none is blank',
         !bad && under === tags0.length && tags1.length === tags0.length && tight > 0 && ins >= tight && added.filter(a => a.indexOf(': ' + CAT) > 0).length === tags0.length, bad || added.join('; '));
    // the sheet is what it was once the new rows are taken out
    // (an inserted row is dropped; a blank row that took the label is blanked back)
    const insAt = {}; (data[SH].inserted || []).forEach((p, k, all) => { let q = p; all.slice(k + 1).forEach(p2 => { if (p2 <= q) q++; }); insAt[q] = true; });
    const rest = []; vv.forEach((row, r) => { if (!insAt[r + 1]) rest.push(row.map((x, c) => (c === tags0[0].c - 1 && String(x).trim() === CAT) ? '' : x)); });
    let same = rest.length >= v0.length && rest.slice(v0.length).every(row => row.every(x => String(x) === ''));
    v0.forEach((row, r) => row.forEach((x, c) => { if (String(x) !== String((rest[r] || [])[c] == null ? '' : rest[r][c])) same = false; }));
    const lay = simFillLayoutAnchors_(SH, vv, vv.length, 80), grid = lay.anchors.filter(a => a.map && a.map.rows);
    const mapped = grid.filter(a => a.map.rows[CAT] !== undefined && a.map.rows[prevLast] === a.map.rows[CAT] - 1).length;
    gate('F2 ' + SH + ': no other cell changes, a second run adds nothing, and every SIM / DIFF block maps the new row (' + mapped + ' of ' + grid.length + ')',
         same && simFillAppendSources_(ss, SH).length === 0 && grid.length >= 2 * tags0.length && mapped === grid.length, 'same ' + same);
    data[SH] = JSON.parse(keep); strip(); const before = JSON.stringify(data[SH].values);
    SIMFILL_INSERT_SOURCE_ROWS = false; const off = simFillAppendSources_(ss, SH); SIMFILL_INSERT_SOURCE_ROWS = true;
    gate('F3 ' + SH + ': SIMFILL_INSERT_SOURCE_ROWS = false inserts nothing (a table with no blank row is left as it is - D102)',
         off.filter(a => /inserted/.test(a)).length === 0 && (tight < tags0.length || JSON.stringify(data[SH].values) === before) && !(data[SH].inserted || []).length);
    data[SH] = JSON.parse(keep);
  });

  // ================================================================ P: the play-by-play goal
  {
    const snap = snapAll();
    const a = pbpArgs_('cal_new', 9, '40-99', 'PAYER', 'Sampled', 'p50', 32, 0, 0);
    delete data['data_ply_lvl'];                            // the rule, whatever the dump carries: no sample -> a blank block
    let c = fresh(); const d0 = pbpDay_(a, { album: false });
    gate('P1 without the players\' sample the Player level block is blank and the day\'s notes say what is missing', !d0.goalsRun['Player Level'] && d0.notes.some(n => /Player level not shown: no data_ply_lvl rows/.test(n)), d0.notes.join(' | '));
    c = withPull();
    const cur = pbpDay_(pbpArgs_('cal_curr', 9, '40-99', 'PAYER', 'Sampled', 'p50', 32, 0, 0), { album: false }), nw = pbpDay_(a, { album: false });
    const check = (d, ladRaw) => {
      let xp = null, lvl = null, bad = '', claims = 0, wins = 0;
      const by = {}; ladRaw.rows.forEach(r => { by[r.lvl] = r; }); const last = ladRaw.rows[ladRaw.rows.length - 1];
      d.rows.forEach((r, i) => {
        const s = r.goals['Player Level'];
        if (!s){ bad = bad || 'no state on row ' + i; return; }
        if (xp == null){ xp = s.done; lvl = s.n; return; }
        if (r.tag !== '' && r.result === 'WIN'){ wins++; xp += ladRaw.xpPer; for (;;){ const row = by[lvl] || last; if (xp + 1e-9 < row.req) break; xp -= row.req; lvl++; claims++; } }
        if (r.tag !== '' && (s.n !== lvl || !close(s.done, xp, 1e-9))) bad = bad || `row ${i}: level ${s.n} ${s.done} XP, expected ${lvl} ${xp}`;
      });
      const got = d.rows.filter(r => /^Player Level level \d+ completed/.test(r.text)).length;
      return { bad: bad || (got !== claims ? `${got} claims vs ${claims} levels filled` : ''), claims, wins };
    };
    const k1 = check(cur, R0), k2 = check(nw, R2);
    gate('P2 the Player level bar: +Xp per Level on every win, the level\'s reward on the play that fills its requirement, on ply_lvl (cal_curr) and ply_lvl_v2 (cal_new)',
         !k1.bad && !k2.bad && k1.wins > 0 && cur.goalsRun['Player Level'] && nw.goalsRun['Player Level'], k1.bad || k2.bad);
    const coinRow = (d) => d.summary.filter(s => s.cat === CAT)[0];
    const longA = pbpArgs_('cal_curr', 9, '40-99', 'PAYER', 'Sampled', 'p50', 32, 400, 0), long = pbpDay_(longA, { album: false }), longN = pbpDay_(pbpArgs_('cal_new', 9, '40-99', 'PAYER', 'Sampled', 'p50', 32, 400, 0), { album: false });
    const kl = check(long, R0);
    gate('P3 a 400-level day levels up (' + kl.claims + ' times) and pays the ladder of the calendar\'s side: coins on cal_curr, none on cal_new where the workbook took them off',
         !kl.bad && kl.claims >= 2 && coinRow(long) && num(coinRow(long).row.HC) > 0 && (R2.rows.some(r => r.rew.HC) || (coinRow(longN) && num(coinRow(longN).row.HC) === 0)), kl.bad || JSON.stringify(coinRow(longN) && coinRow(longN).row).slice(0, 200));
    gate('P4 Today\'s table carries the Player level line (level, XP inside it, where the start came from)', nw.today.some(r => r[0] === 'Player level' && /^level \d+: /.test(r[4]) && /XP per completed level/.test(r[5])));
    restore(snap);
  }
  // ================================================================ S: D123 - the starting XP the pull does not measure
  {
    const snap = snapAll();
    const N = PLY_START_SPREAD_N, by0 = {}; R0.rows.forEach(r => { by0[r.lvl] = r; }); const last0 = R0.rows[R0.rows.length - 1];
    const req0 = (L) => (by0[L] || (L > last0.lvl ? last0 : R0.rows[0])).req;
    // this file's own spread: N midpoints of the level's BASE requirement, the same XP on whichever ladder is replayed
    const meanSpread = (lad, list) => { const E = {}; let W = 0, U = 0; list.forEach(pl => { W += pl.w;
      for (let k = 0; k < N; k++){ const rp = replay(lad, pl.L, (k + 0.5) / N * req0(pl.L), pl.X); U += pl.w / N * rp.ups; for (const r in rp.rew) E[r] = (E[r] || 0) + pl.w / N * rp.rew[r]; } });
      for (const r in E) E[r] /= W; return { E, ups: U / W }; };
    const dblSheet = () => { const v2 = clone(data['ply_lvl']); v2.values.forEach((r, i) => { if (i > R0.hr && r[0] !== '' && !isNaN(+r[0])) r[R0.cX] = (+r[R0.cX]) * 2; }); return v2; };
    const dbl = { rows: R0.rows.map(r => ({ lvl: r.lvl, req: r.req * 2, rew: r.rew })), xpPer: R0.xpPer };
    const pull = (opts, mut) => { data['data_gains'] = gainsWith(); data['data_ply_lvl'] = sampleSheet(opts); data['ply_lvl_v2'] = dblSheet(); if (mut) mut(); return fresh(); };
    const someCells = cells.filter(([sg]) => sg !== SEG_ALL).slice(2, 8);
    const versus = (c, want) => { let bad = '', n = 0; someCells.forEach(([sg, py]) => { const E = plyE_(sg, py), list = sampleOf(sg, py), wb = want(R0, list), wv = want(dbl, list);
        if (!close(E.upsBase, wb.ups, 1e-9) || !close(E.upsV2, wv.ups, 1e-9)) bad = bad || `${sg} ${py} ups ${E.upsBase} / ${E.upsV2} vs ${wb.ups} / ${wv.ups}`;
        RESOURCES.forEach(r => { n++; if (!close(num(E.base[r]), wb.E[r] || 0, 1e-9) || !close(num(E.v2[r]), wv.E[r] || 0, 1e-9)) bad = bad || `${sg} ${py} ${r}: ${E.base[r]} / ${E.v2[r]} vs ${wb.E[r]} / ${wv.E[r]}`; });
        const m = measuredRow_(CAT, sg, py, c.ds), nw = resultRow_(CAT, sg, py, c);
        RESOURCES.forEach(r => { if (!(num(m[r]) > 0) || !(wb.E[r] > 0)) return; const w = num(m[r]) * (wv.E[r] || 0) / wb.E[r]; if (!close(num(nw[r]), w, 1e-9)) bad = bad || `${sg} ${py} ${r} row: ${nw[r]} vs ${w}`; }); });
      return { bad, n }; };
    const plain = (lad, list) => { const E = meanE(lad, list); let W = 0, U = 0; list.forEach(pl => { W += pl.w; U += pl.w * replay(lad, pl.L, pl.x0, pl.X).ups; }); return { E, ups: U / W }; };
    // S1: start_xp 0 on every row of the arm -> the spread, on both ladders (requirements doubled on the redesign), by hand
    let c = pull({ zeroStart: true });
    const on1 = plyStartSpread_(), k1 = versus(c, meanSpread), k1plain = versus(c, plain), note1 = plyNotes_().join(' | ');
    gate('S1 start_xp = 0 on every row: each player is replayed from ' + N + ' evenly spaced points inside their starting level, the same XP on both ladders - ' +
         'the replay, the level-ups and the redesign row equal this file\'s own spread (' + k1.n + ' amounts), not the replay from 0; the notes name the assumption',
         on1 && !k1.bad && k1.n > 50 && !!k1plain.bad && /start_xp above 0 on any row/.test(note1) && /ASSUMED: each player is replayed from/.test(note1), k1.bad || note1.slice(0, 200));
    // S2: the pull has no start_xp column at all -> the same
    restore(snap); c = pull({ zeroStart: true, noStartCol: true });
    const k2 = versus(c, meanSpread);
    gate('S2 a pull with no start_xp column at all is spread the same way', plyStartSpread_() && !k2.bad, k2.bad);
    // S3: ONE row of the arm carries a start_xp above 0 -> the pull measures it: every row is replayed from its own value
    restore(snap); c = pull({ zeroStart: true }, () => { const v = data['data_ply_lvl'].values, h = v[0].indexOf('start_xp'); const row = v.find((r, i) => i > 0 && r[0] === 'Variant A'); row[h] = 123; });
    const k3 = versus(c, plain), note3 = plyNotes_().join(' | ');
    gate('S3 one row of the anchor arm with a start_xp above 0 = the pull measures it: no spread, every player from their own value (the other arm\'s rows never count), no assumption in the notes',
         !plyStartSpread_() && !k3.bad && !/ASSUMED: each player is replayed from/.test(note3), k3.bad || note3.slice(0, 200));
    // S4: the panel switch, and the flag: replay from 0 as pulled (D122)
    restore(snap); c = pull({ zeroStart: true }, () => { data['ply_lvl'].values[3][0] = 'Start XP when the pull has none'; data['ply_lvl'].values[3][1] = 0; });
    const k4 = versus(c, plain), note4 = plyNotes_().join(' | '), off4 = !plyStartSpread_();
    restore(snap); const keepFlag = PLY_START_SPREAD; PLY_START_SPREAD = false; c = pull({ zeroStart: true });
    const k4b = versus(c, plain); PLY_START_SPREAD = keepFlag;
    gate('S4 "Start XP when the pull has none | 0" on the ply_lvl panel, or PLY_START_SPREAD = false: replayed from 0 as pulled, and the notes say level-ups read low',
         off4 && !k4.bad && !k4b.bad && /Replayed from 0 as pulled/.test(note4), k4.bad || k4b.bad || note4.slice(0, 200));
    // S5: the play-by-play's one player starts in the middle of their level, and says it is assumed
    restore(snap); c = pull({ zeroStart: true });
    const a5 = pbpArgs_('cal_curr', 1, '40-99', 'PAYER', 'Expected', 'p50', 32, 0, 0), st5 = pbpPlyStart_(a5, c, true);
    const list5 = sampleOf('40-99', 'PAYER').slice().sort((x, y) => (x.L - y.L)); let acc5 = 0, W5 = 0, pick5 = null; list5.forEach(x => { W5 += x.w; });
    for (const x of list5){ acc5 += x.w; if (acc5 >= 0.5 * W5 - 1e-9){ pick5 = x; break; } }
    const sameLevel = list5.filter(x => x.L === pick5.L).length;
    const one5 = plyStartOne_({ L: pick5.L, x0: 0 });
    data['ply_lvl'].values[3][0] = 'Start XP when the pull has none'; data['ply_lvl'].values[3][1] = 0; const c5z = fresh(), st5z = pbpPlyStart_(a5, c5z, true);   // the same player from the pull's 0
    gate('S5 play-by-play: the player starts in the MIDDLE of their starting level when the pull does not measure it (level ' + pick5.L + ': ' + req0(pick5.L) / 2 + ' XP), and Today\'s line says it is assumed',
         st5.ok && /ASSUMED the middle of the level/.test(st5.from) && st5.from.indexOf('level ' + pick5.L + ', ' + pbpNum_(req0(pick5.L) / 2) + ' XP') >= 0 && sameLevel >= 1 &&
         close(one5, req0(pick5.L) / 2, 1e-12) && (st5.lvl !== st5z.lvl || !close(st5.xp, st5z.xp, 1e-9)) && !/ASSUMED/.test(st5z.from), st5.from + ' || from 0: ' + st5z.from);
    restore(snap);
  }
  // ================================================================ W: D122b - the waiting state, the pull's own defects
  {
    const snap = snapAll(), snapES = data['export_scale'] ? JSON.stringify(data['export_scale']) : null, snapSB = JSON.stringify(data['data_seg_beh']);
    const back = () => { if (snapES == null) delete data['export_scale']; else data['export_scale'] = JSON.parse(snapES); data['data_seg_beh'] = JSON.parse(snapSB); return restore(snap); };
    const head4 = (c) => { const L = csLayout_(); return String(csHeadRows_(L, c, windowDays_(), [], SpreadsheetApp.getActiveSpreadsheet(), csPopulation_(c), {}, null)[3][0]); };
    // the by-source feed as export_scale pools it: with and without a 'Player Level' source row
    const esWith = (on) => {
      const es = snapES ? JSON.parse(snapES) : { values: [['EXPORT SCALE'], ['export days', '1..2'], [''], ['source', 'resource', 'recipients', 'd1', 'd2'], ['Core', 'HC', 10, 5, 5]], merges: [] };
      const v = es.values, hr = v.findIndex(r => (r || []).indexOf('source') >= 0 && (r || []).indexOf('resource') >= 0), cS = v[hr].indexOf('source');
      es.values = v.filter((r, i) => i <= hr || r[cS] !== CAT);
      if (on){ const tpl = es.values[hr + 1].slice(); tpl[cS] = CAT; es.values.splice(hr + 1, 0, tpl); }
      data['export_scale'] = es;
    };
    const noCat = () => { data['data_gains'] = JSON.parse(SNAP0['data_gains']); const g = data['data_gains'].values, ci = g[0].indexOf('category'); data['data_gains'].values = g.filter((r, i) => i === 0 || r[ci] !== CAT); };
    // W1: no category in data_gains. The feed silent -> the old sentence; the feed carrying the source -> it names the two sheets
    noCat(); esWith(false); let c = fresh();
    const w0 = plyWaiting_(), m0 = csModelOf_(CAT, 0, {}), h0 = head4(c);
    esWith(true); c = fresh();
    const w1 = plyWaiting_(), m1 = csModelOf_(CAT, 0, {}), h1 = head4(c), n1 = plyNotes_().join(' | ');
    gate('W1 data_gains without the category: the row\'s Model key reads "waiting for data_gains" and the notes row STARTS with the reason; ' +
         'when the by-source feed already has the source the sentence says data_gains was not re-categorised',
         /no "Player Level" category yet/.test(w0) && !/data_econ_daily_by_source has/.test(w0) && m0 === 'waiting for data_gains' && h0.indexOf('PLAYER LEVEL READS 0: ') === 0 &&
         /^data_econ_daily_by_source has the "Player Level" source but data_gains has NO/.test(w1) && m1 === 'waiting for data_gains' && h1.indexOf('PLAYER LEVEL READS 0: data_econ_daily_by_source') === 0 &&
         n1.indexOf(w1) >= 0, [w0, m0, h0.slice(0, 80), w1.slice(0, 80), m1].join(' || '));
    // W2: once data_gains carries the category nothing is "waiting": no leading note, the usual Model key, and another source never reads it
    back(); esWith(true); c = withPull();
    const w2 = plyWaiting_(), m2 = csModelOf_(CAT, 0, {}), h2 = head4(c);
    gate('W2 with the category in data_gains the row is priced: no waiting sentence, Model "anchored", no leading note; another source\'s key never says waiting',
         w2 === '' && m2 === 'anchored' && h2.indexOf('PLAYER LEVEL READS 0') < 0 && csModelOf_('Kite Festival', 0, {}) === 'anchored', [w2, m2, h2.slice(0, 60)].join(' || '));
    back(); c = fresh();
    // W3: data_gains rows listed twice - counted, the LAST one read, named first on the notes row and by dataNotes_
    const n0 = c.ds.gainsDupes.n;
    let dup = null;
    { const g = data['data_gains'].values, h = {}; g[0].forEach((x, i) => { h[x] = i; });
      const arm = (typeof ANCHOR_ARM !== 'undefined' && h['ab_variant'] != null) ? ANCHOR_ARM : null, seen = {};
      const pick = g.slice(1).filter(r => { const k = [r[h['engagement_segment']], r[h['payer_flag']], r[h['category']], r[h['resource']]].join('|');
        const ok = (!arm || r[h['ab_variant']] === arm) && num(r[h['amount_per_earner']]) > 0 && !seen[k] && !(c.ds.ignore && c.ds.ignore[r[h['category']]]); seen[k] = 1; return ok; }).slice(-7);
      dup = { seg: pick[0][h['engagement_segment']], pay: pick[0][h['payer_flag']], cat: pick[0][h['category']], res: pick[0][h['resource']], want: num(pick[0][h['amount_per_earner']]) * 3 + 1 };
      pick.forEach(r => { const n = r.slice(); n[h['amount_per_earner']] = num(r[h['amount_per_earner']]) * 3 + 1; g.push(n); }); }
    c = fresh();
    const dn = dataNotes_().join(' | '), rawRead = (() => { const f = c.ds.scaleFn; c.ds.scaleFn = null; const x = c.ds.gains(dup.seg, dup.pay, dup.cat, dup.res); c.ds.scaleFn = f; return x; })();
    gate('W3 seven data_gains rows pasted a second time under the pull: counted (' + n0 + ' -> ' + c.ds.gainsDupes.n + '), named by dataNotes_ and on the notes row, and the LAST row is the one read',
         c.ds.gainsDupes.n === n0 + 7 && /data_gains has \d+ rows whose \(segment, payer, category, resource\) was already listed/.test(dn) &&
         head4(c).indexOf('THE PULL: ') >= 0 && close(rawRead, dup.want, 1e-12), dn.slice(0, 200) + ' read ' + rawRead + ' want ' + dup.want);
    back(); c = fresh();
    // W4: the segment split. data_seg_beh's player counts set to data_gains' own (one population, one split) -> no note; the same
    // head-count moved between two cells -> 'SAME PLAYERS INTO DIFFERENT SEGMENTS'; every cell x1.4 -> another population, uniform: no note
    const segNote = () => dataNotes_().filter(t => /PER SEGMENT|DIFFERENT SEGMENTS/.test(t)).join(' | ');
    const gp = {}; segMembers_(c.ds).forEach(sg => ['NONPAYER', 'PAYER'].forEach(py => { gp[sg + '|' + py] = c.ds.gainsPlayers(sg, py); }));
    const setBeh = (f) => { data['data_seg_beh'] = JSON.parse(snapSB); const b = data['data_seg_beh'].values, h = {}; b[0].forEach((x, i) => { h[String(x).trim()] = i; });
      const arm = (typeof ANCHOR_ARM !== 'undefined' && h['ab_variant'] != null) ? ANCHOR_ARM : null, col = h['players_in_cell'] != null ? h['players_in_cell'] : h['unique_players'];
      b.slice(1).forEach(r => { if (!r[h['segment']] || (arm && r[h['ab_variant']] !== arm)) return; const sg = segCanon_(r[h['segment']]), g = gp[sg + '|' + r[h['payer_flag']]]; if (g > 0) r[col] = f(g, sg, r[h['payer_flag']]); }); };
    const big = segMembers_(c.ds).filter(sg => gp[sg + '|NONPAYER'] >= 400);
    if (big.length < 2){ say('     (W4 skipped: this data_gains carries no players_in_cell)'); }
    else {
      setBeh(g => g); c = fresh(); const a0 = segNote();
      const A = big[0], B = big[1], move = Math.round(0.3 * Math.min(gp[A + '|NONPAYER'], gp[B + '|NONPAYER']));
      setBeh((g, sg, py) => (py !== 'NONPAYER') ? g : (sg === A ? g + move : (sg === B ? g - move : g))); c = fresh(); const a1 = segNote();
      setBeh(g => g * 1.4); c = fresh(); const a2 = segNote();
      setBeh((g, sg) => (sg === A) ? g * 2 : g * 1.4); c = fresh(); const a3 = segNote();
      gate('W4 data_gains against data_seg_beh, players per cell: equal -> silent; ' + move + ' players moved between two cells (same total) -> "the same players into different segments"; ' +
           'every cell x1.4 -> silent (another population, split alike); one cell x2 on top -> "count different players per segment"',
           a0 === '' && /PUT THE SAME PLAYERS INTO DIFFERENT SEGMENTS/.test(a1) && a2 === '' && /COUNT DIFFERENT PLAYERS PER SEGMENT/.test(a3), [a0, a1, a2, a3].map(x => x.slice(0, 70)).join(' || '));
    }
    back();
  }
  restore(SNAP0);
  say(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
eval(PRELUDE + '\n' + ENG('EcoGainsSim_PBP.gs') + '\n' + ENG('SimPerSegmentFill.gs') + '\n' + ENG('SimFill.gs') + '\n' + ENG('ChangeSummary.gs') + '\n(' + TEST.toString() + ')();\n');
