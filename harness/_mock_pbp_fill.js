// D120 gates: the play-by-play SHEET VIEW (EcoGainsSim_PBP.gs pbpDay_ / pbpFill_) on the builder's own frame.
//   node harness/_mock_pbp_fill.js [--data v3z11]   (v3z11 = LiveOpsCal_INITIATIVE (3): the full data_ns_runs pull; v3z10 = (1), a 50-row preview)
// The frame is display/EcoGainsSim_PlybyPly_v7.xlsx as dumped by harness/_dump_display_formulas.py (re-run that
// after changing builders/_build_pbp_v7.py), mounted as the workbook's EcoGainsSim_PlybyPly sheet.
//   P  builder parity: the labels the fill looks for, the three header rows, the chart block, the JSON spec
//   F  the fill: structure, goal cells (number | SPARKLINE | done/required), text formats before values,
//      conservation, leftovers of a longer run, determinism, the hide toggle, the STALE mark, the old layout
//   A  the album: the card core's stop-before-day hook plays exactly the season's first days, every envelope the
//      ledger grants is opened once, set rewards reach the inventory, the bar follows the card state
//   S  Season Pass tiers on the player's own SPT;  N  Night Sky checkpoint replay;  B  leaderboards
//   L  ladders of the calendar's side (base on cal_curr), Photoshoot's requirement axis, the Bomb proxy,
//      a config sheet the workbook lacks
//   T  a Sampled day is a real player-day of data_ns_runs (D121)
//   X  the legacy spill and the sheet view are one simulation;  Z  Fill all sims / namespace
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z11');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const ENG = f => fs.readFileSync(path.join(__dirname, '..', 'engine', f), 'utf8');
global.__disp = JSON.parse(fs.readFileSync(path.join(__dirname, '_display_formulas.json'), 'utf8'));
global.__engineDir = path.join(__dirname, '..', 'engine');
const _log = console.log; console.log = () => {}; global.__say = _log;

function TEST(){
  const say = global.__say, DISP = global.__disp;
  let pass = 0, fail = 0;
  const gate = (name, ok, extra) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + ((extra && !ok) ? '  ' + String(extra).slice(0, 400) : '')); };
  const clone = x => JSON.parse(JSON.stringify(x));
  const FRAME = DISP['EcoGainsSim_PlybyPly_v7'], V6 = DISP['EcoGainsSim_PlybyPly'];
  if (!FRAME){ say('no EcoGainsSim_PlybyPly_v7 in _display_formulas.json - run python harness/_dump_display_formulas.py'); process.exit(1); }
  const mount = () => { data[PBP_SHEET] = { values: clone(FRAME.values), merges: [] }; };
  const reload = () => { _sheetValsCache = {}; Context.reset(); PBPData.reset(); };
  mount();
  const g = pbpGeom_(), SP = PBP_SPEC;
  const S = () => data[PBP_SHEET].values;
  const at = (r, c) => { const row = S()[r - 1] || []; return row[c - 1] === undefined ? '' : row[c - 1]; };
  const setInputs = (o) => { const L = pbpLocate_(S()); Object.keys(o).forEach(k => { ensure(data[PBP_SHEET], L.inputs[k] + 1, 2)[1] = o[k]; }); };
  const A0 = { 'Calendar': 'cal_new', 'Day to Simulate': 9, 'Player Segment': '20-39', 'Payer': 'NONPAYER', 'Mode': 'Sampled',
               'Luck': 'p50', 'Seed': 32, 'Levels Played': '', 'Starting Saga Level': '', 'Open envelopes': 1, 'Hide goals not running': 0 };
  // record the order of setNumberFormats / setValues on every range the fill asks for
  let calls = [];
  const _wf = withFmt;
  withFmt = function(rng){
    const sv = rng.setValues;
    rng.setValues = (grid) => { calls.push({ k: 'val', r: rng.getRow(), c: rng.getColumn(), n: grid.length }); return sv(grid); };
    rng.setNumberFormats = (grid) => { calls.push({ k: 'fmt', r: rng.getRow(), c: rng.getColumn(), n: grid.length, grid: grid }); return rng; };
    return _wf(rng);
  };
  const fill = (o) => { mount(); setInputs(Object.assign({}, A0, o || {})); calls = []; return pbpFill_({}); };
  // a bar: whole per-mille segments in a one-column array + an options RANGE (locale-proof: no ',' array, no decimal)
  const BAR = /^=SPARKLINE\(\{(\d+);(\d+)\},\$([A-Z]+)\$(\d+):\$([A-Z]+)\$(\d+)\)$/;
  const colNum = s => s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
  // the option block a bar formula points at, read back off the sheet: { charttype, max, color1, color2 }
  const optsOf = (m) => { const o = {}, c = colNum(m[3]); for (let r = +m[4]; r <= +m[6]; r++) o[at(r, c)] = at(r, c + 1); return (colNum(m[5]) === c + 1 && +m[6] === +m[4] + 3) ? o : {}; };
  say(`data ${data._meta ? data._meta.source : '?'} | ${PBP_BUILD} | frame ${FRAME.file} ${FRAME.values.length} rows`);

  // ================================================================ P: builder parity
  {
    const L = pbpLocate_(FRAME.values), H = pbpHeader_();
    gate('P1 the fill locates the frame: every bar and all ' + SP.inputs.length + ' inputs, by label', !L.err && SP.inputs.every(l => L.inputs[l] != null), L.err || JSON.stringify(L.inputs));
    let bad = '';
    for (let i = 0; i < 3; i++) for (let c = 0; c < g.cols; c++){
      const f = String((FRAME.values[L.ledger + 1 + i] || [])[c] === undefined ? '' : FRAME.values[L.ledger + 1 + i][c]);
      if (f !== String(H.values[i][c]) && !bad) bad = `header row ${i + 1} col ${c + 1}: frame "${f}" vs engine "${H.values[i][c]}"`;
    }
    gate('P2 the builder\'s three ledger header rows are the engine\'s, cell for cell (' + g.cols + ' columns)', !bad, bad);
    const hr = FRAME.values[L.chartRow + 1] || [];
    const okC = L.chartCol + 1 === g.chart0 && SP.chartPlay.every((x, j) => hr[g.chart0 - 1 + j] === x) &&
                SP.chartSource.every((x, j) => hr[g.chartSrc0 - 1 + j] === x) && SP.chartAlbum.every((x, j) => hr[g.chartAlb0 - 1 + j] === x) &&
                SP.barOptions.every((x, j) => hr[g.opt0 - 1 + j] === x);
    gate('P3 the chart-data block sits where the geometry says, with the spec\'s headers', okC, `chartCol ${L.chartCol + 1} vs ${g.chart0}: ${hr.slice(g.chart0 - 1).join('|')}`);
    const src = fs.readFileSync(path.join(global.__engineDir, 'EcoGainsSim_PBP.gs'), 'utf8');
    let strict = false; try { strict = !!JSON.parse(/\/\*PBP_SPEC_JSON\*\/([\s\S]*?)\/\*PBP_SPEC_END\*\//.exec(src)[1]).goals; } catch (e){}
    gate('P4 PBP_SPEC between its markers is strict JSON (the builder parses it)', strict);
    gate('P5 the v6 sheet is recognised as the old layout', V6 && !pbpIsNewLayout_(V6.values) && pbpIsNewLayout_(FRAME.values));
    const keys = SP.goals.map(x => x.key).concat(SP.boards.map(x => x.key));
    gate('P6 every goal and board has an activity with a colour; keys are unique',
         SP.goals.concat(SP.boards).every(x => SP.activities[x.activity] && /^#[0-9A-F]{6}$/i.test(SP.activities[x.activity].color)) && new Set(keys).size === keys.length);
  }

  // ================================================================ F: the fill
  const R = fill();
  gate('F1 the fill runs on the frame (cal_new day 9, 20-39 NONPAYER, Sampled seed 32)', R.ok, R.msg);
  if (!R.ok){ say(`\n${pass} pass, ${fail} fail`); process.exit(1); }
  const day = R.day, top = R.top, d0 = top + 3;              // first data row (1-based)
  say('     ' + R.msg);
  {
    const tags = []; for (let i = 0; i < R.rows; i++) if (at(d0 + i, 1) !== '') tags.push(at(d0 + i, 1));
    const want = ['S'].concat(day.sim.plays.map(p => p.n)).concat(['E']);
    gate('F2 one tagged row per play in order: S, 1..N, E (further rewards on untagged rows)', JSON.stringify(tags) === JSON.stringify(want), tags.join(','));
    // goal cells
    let bad = '', nBars = 0;
    for (let i = 0; i < R.rows && !bad; i++) SP.goals.forEach((G, j) => {
      const c = g.goal0 + 3 * j, n = at(d0 + i, c), bar = at(d0 + i, c + 1), txt = at(d0 + i, c + 2), st = day.rows[i].goals[G.key];
      if (!day.goalsRun[G.key]){ if (n !== '' || bar !== '' || txt !== '') bad = bad || `${G.key} not running but row ${i} holds ${n}|${bar}|${txt}`; return; }
      if (!st){ bad = bad || `${G.key} running but no state on row ${i}`; return; }
      const m = BAR.exec(String(bar));
      if (!m){ bad = bad || `${G.key} row ${i}: bar "${bar}"`; return; }
      nBars++;
      const dn = +m[1], left = +m[2], o = optsOf(m), col = SP.activities[G.activity].color;
      if (o.charttype !== 'bar' || o.max !== 1000 || o.color1 !== col || o.color2 !== SP.track) bad = bad || `${G.key}: options ${JSON.stringify(o)}`;
      if (dn + left !== 1000) bad = bad || `${G.key} row ${i}: ${dn} + ${left} != 1000`;
      if (st.max){ if (txt !== 'done' || n !== st.n || dn !== 1000) bad = bad || `${G.key} row ${i}: max state shown as ${n}|${txt}`; return; }
      if (n !== st.n || txt !== pbpNum_(st.done) + '/' + pbpNum_(st.req)) bad = bad || `${G.key} row ${i}: ${n} ${txt} vs state ${JSON.stringify(st)}`;
      if (dn !== Math.round(1000 * Math.min(st.req, st.done) / st.req)) bad = bad || `${G.key} row ${i}: bar ${dn} per mille vs ${st.done}/${st.req}`;
    });
    gate('F3 goal cells: number | SPARKLINE({done; left} per mille, the activity colour\'s option block) | done/required; idle goals blank (' + nBars + ' bars)', !bad && nBars > 0, bad);
    const run = Object.keys(day.goalsRun);
    gate('F3b the goals running on this day: Saga, Season Pass, Album, Night Sky, Rainbow Maker', ['Saga', 'Season Pass', 'Album', 'Daily Night Sky Prize', 'Rainbow Maker'].every(k => day.goalsRun[k]), run.join(', '));
    // formats before values, text columns '@'
    const fi = calls.findIndex(c => c.k === 'fmt' && c.r === top && c.c === 1), vi = calls.findIndex(c => c.k === 'val' && c.r === top && c.c === 1);
    const fr = fi >= 0 ? calls[fi].grid[3] : [];
    const textCols = SP.goals.map((G, j) => g.goal0 + 2 + 3 * j).concat(SP.boards.map((B, j) => g.board0 + 1 + 2 * j)).concat([3, 6, g.album0, g.album0 + 5]);
    gate('F4 the ledger\'s number formats are set BEFORE its values, and every done/required, place and text column is @',
         fi >= 0 && vi > fi && textCols.every(c => fr[c - 1] === '@') && SP.goals.every((G, j) => fr[g.goal0 + 3 * j] !== '@'), `fmt ${fi} val ${vi}`);
    // conservation: last ledger row inventory == summary TOTAL == sum of source rows
    const lastRow = d0 + R.rows - 1, sumHdr = R.sumTop;
    let tot = -1; for (let r = sumHdr + 1; r < R.notesTop; r++) if (at(r, 6) === 'TOTAL') tot = r;
    let bad2 = '';
    RESOURCES.forEach((res, k) => {
      const c = g.inv0 + k; let s = 0;
      for (let r = sumHdr + 1; r < tot; r++) s += +at(r, c) || 0;
      if (Math.abs(s - (+at(tot, c) || 0)) > 0.011 * (tot - sumHdr) || Math.abs((+at(lastRow, c) || 0) - (+at(tot, c) || 0)) > 0.011 * (tot - sumHdr))
        bad2 = bad2 || `${res}: rows ${s} total ${at(tot, c)} last inventory ${at(lastRow, c)}`;
    });
    gate('F5 conservation: the last row\'s inventory == the Session Summary TOTAL == the sum of its source rows (every resource)', tot > 0 && !bad2, bad2);
    gate('F5b the Value column of the last row == the TOTAL value', Math.abs((+at(lastRow, g.value)) - (+at(tot, g.value))) < 0.6, at(lastRow, g.value) + ' vs ' + at(tot, g.value));
    gate('F6 the notes sit under the summary: the bar, then the model notes', String(at(R.notesTop, 1)).indexOf(SP.bars.notes) === 0 && String(at(R.notesTop + 1, 1)).indexOf('1. ') === 0 &&
         String(at(R.notesTop + PBP_NOTES.length, 1)).indexOf(PBP_NOTES.length + '. ') === 0);
    gate('F7 no em dash anywhere on the filled sheet', JSON.stringify(S()).indexOf('—') < 0);
  }
  // chart data
  {
    const L = pbpLocate_(S()), h = L.chartRow + 2, CP = SP.chartPlay.length;
    const rowsC = []; for (let r = h + 1; r <= h + SP.chartPlayRows; r++){ if (at(r, g.chart0) === '') break; rowsC.push(S()[r - 1].slice(g.chart0 - 1, g.chart0 - 1 + CP)); }
    const led = []; for (let i = 0; i < R.rows; i++) if (at(d0 + i, 1) !== '') led.push([String(at(d0 + i, 1)), at(d0 + i, 4)]);
    const okLabels = rowsC.length === day.sim.N + 2 && rowsC.every((r, i) => r[0] === led[i][0] && (r[1] === led[i][1] || (r[1] === '' && led[i][1] === '')));
    let mono = true; for (let i = 1; i < rowsC.length; i++) if (rowsC[i][7] < rowsC[i - 1][7] || rowsC[i][2] < rowsC[i - 1][2] - 1e-9) mono = false;
    const lastV = rowsC[rowsC.length - 1][2];
    gate('F8 chart data: one row per play (text labels S, 1..N, E) carrying the ledger\'s streak; value and rewards never fall', okLabels && mono && rowsC.every(r => typeof r[0] === 'string'), rowsC.length + ' rows');
    const src = []; for (let r = h + 1; r <= h + SP.chartSourceRows; r++){ if (at(r, g.chartSrc0) === '') break; src.push([at(r, g.chartSrc0), +at(r, g.chartSrc0 + 1)]); }
    const sumS = src.reduce((a, x) => a + x[1], 0);
    gate('F9 chart data: value by source sorted high to low, summing to the value earned', src.length > 0 && src.every((x, i) => !i || x[1] <= src[i - 1][1]) && Math.abs(sumS - lastV) < 0.06 * src.length + 0.2, `${sumS} vs ${lastV}`);
    const alb = []; for (let r = h + 1; r <= h + SP.chartAlbumRows; r++){ if (at(r, g.chartAlb0) === '') break; alb.push(+at(r, g.chartAlb0)); }
    gate('F10 chart data: the album by day = the season\'s days before today, then today', alb.length === 9 && alb[alb.length - 1] === 9 && alb[0] === 1, alb.join(','));
    gate('F11 the 10 plays-since-the-last-reward counter restarts on a play with a reward', rowsC.every((r, i) => i === 0 || (r[4] > 0 ? r[5] === 0 : r[5] === rowsC[i - 1][5] + 1)));
  }

  // ================================================================ A: the album
  {
    const a = day.args, ctx = Context.get();
    const cfg = loadPackConfig_(), cat = loadCardCatalog_(cfg, SpreadsheetApp.getActiveSpreadsheet().getSheetByName(cardSheet_('AlbumConfig')));
    const pre = cardSeasonPre_(a.seg, a.payer, ctx);
    const full = runOneCardSeason_(a.seg, a.payer, a.seed, cfg, cat, pre);
    const part = runOneCardSeason_(a.seg, a.payer, a.seed, cfg, cat, pre, { stopBeforeDay: a.day });
    const full2 = runOneCardSeason_(a.seg, a.payer, a.seed, cfg, cat, pre, {});
    gate('A1 the card core without the option is the season as before (no resume, two calls identical)', full.resume === null && JSON.stringify(full.daily) === JSON.stringify(full2.daily) && JSON.stringify(full.log) === JSON.stringify(full2.log));
    const logBefore = full.log.filter(r => r[0] < a.day);
    gate('A2 stopBeforeDay plays exactly the season\'s first days: the same daily rows and pack log as the full season up to yesterday',
         part.daily.length === a.day - 1 && JSON.stringify(part.daily) === JSON.stringify(full.daily.slice(0, a.day - 1)) && JSON.stringify(part.log) === JSON.stringify(logBefore),
         `${part.daily.length} daily rows, ${part.log.length} vs ${logBefore.length} log rows`);
    const st0 = part.resume.state();
    gate('A3 the state on the morning of day d is yesterday\'s closing row (cards owned, stars, envelopes)',
         st0.owned === full.daily[a.day - 2][2] && st0.balance === full.daily[a.day - 2][1] && st0.packs === full.daily[a.day - 2][6], JSON.stringify(st0).slice(0, 200));
    // every envelope the ledger grants is opened exactly once, on a row of its own, right under its reward
    let granted = 0, opened = 0, chest = 0, orderOk = true, stars = st0.balance, owned = st0.owned, mono = true;
    day.rows.forEach((r, i) => {
      if (r.album){
        if (/^opened the /.test(r.text)) opened++; else chest++;
        const o = +String(r.album[5]).split('/')[0];
        if (o < owned) mono = false; owned = o;
        if (!/envelope$/.test(r.album[0]) || r.album[2] + r.album[3] <= 0) orderOk = false;
      }
    });
    day.summary.forEach(s => PACK_RES.forEach(p => { granted += Math.floor(num(s.row[p]) + 1e-9); }));
    gate('A4 every envelope the day grants is opened once on its own row (granted ' + granted + ', opened ' + opened + ', chest-bought ' + chest + ')',
         granted === opened && opened === day.envelopes - chest && orderOk && mono && granted > 0);
    // the resume routine is the core's: replaying the same opens on a fresh resume gives the same cards
    const again = runOneCardSeason_(a.seg, a.payer, a.seed, cfg, cat, pre, { stopBeforeDay: a.day }).resume;
    const want = [], got = [];
    day.rows.forEach(r => { if (r.album && /^opened the /.test(r.text)) want.push(r.album[1]); });
    let k = 0;
    day.rows.forEach(r => {
      const m = /^opened the (\d-star) envelope from (.+)$/.exec(r.text);
      if (!m) return;
      const ev = again.open(m[1] + ' Pack', m[2], ''); got.push(ev.length ? ev[0].row[5] : '?');
    });
    gate('A5 the cards in the ledger are the card core\'s own draw for that open sequence (deterministic by seed)', JSON.stringify(want) === JSON.stringify(got) && want.length === opened, `${want.length} opens`);
    // album bar = the card state after each row
    const albRows = day.rows.filter(r => r.goals['Album']);
    gate('A6 the Album bar is on every row and never moves backwards inside a set', albRows.length === day.rows.length &&
         day.rows.every((r, i) => !i || r.goals.Album.n > day.rows[i - 1].goals.Album.n || r.goals.Album.max || r.goals.Album.done >= day.rows[i - 1].goals.Album.done - 1e-9));
  }
  {
    // a heavy album day: set completions pay into the inventory, chests are bought with stars
    const R2 = fill({ 'Calendar': 'cal_curr', 'Day to Simulate': 28, 'Player Segment': '40-99', 'Payer': 'PAYER', 'Seed': 5 });
    const d2 = R2.day, sets = d2.summary.filter(s => s.cat === 'Col - Sets')[0];
    const setRows = d2.rows.filter(r => /^Col - Sets .*completed -> \{/.test(r.text));
    let afterOpen = true;
    d2.rows.forEach((r, i) => { if (/^Col - Sets /.test(r.text) && !(d2.rows[i - 1] && d2.rows[i - 1].album)) afterOpen = false; });
    gate('A7 a set completed by an opened envelope pays its reward on the next row and into the Session Summary (cal_curr day 28, 40-99 PAYER, seed 5: ' + setRows.length + ' sets)',
         R2.ok && setRows.length > 0 && !!sets && afterOpen && micValue_(sets.row) > 0, R2.msg);
    gate('A8 stars buy chests during the day, each on its own row with its own cards', d2.rows.some(r => r.album && /chest bought with \d+ stars -> \d-star envelope opened/.test(r.text)));
    const n0 = d2.rows[0].goals.Album.n, n1 = d2.rows[d2.rows.length - 1].goals.Album.n;
    gate('A9 the Album bar\'s set number rises by the sets completed today', n1 - n0 === setRows.reduce((a, r) => a + (r.text.match(/Set \d+ completed/g) || []).length, 0), `${n0} -> ${n1}`);
    const R3 = (function(){ mount(); setInputs(Object.assign({}, A0)); return pbpFill_({ album: false }); })();
    gate('A10 album off: envelopes stay in the inventory, no album row, no Album bar, and the note says so',
         R3.ok && !R3.day.rows.some(r => r.album) && !R3.day.goalsRun['Album'] && R3.day.notes.some(n => /Album not simulated/.test(n)) &&
         PACK_RES.some(p => num(R3.day.inv[p]) > 0));
    const R3b = fill({ 'Open envelopes': 0 }), R3c = fill({ 'Open envelopes': '' });
    gate('A11 the Open envelopes input: 0 = the album left out (the same rows as the option), blank or 1 = opened',
         R3b.ok && JSON.stringify(R3b.day.rows) === JSON.stringify(R3.day.rows) && R3c.day.rows.some(r => r.album));
  }

  // ================================================================ S: Season Pass
  {
    const R4 = fill({ 'Player Segment': '40-99', 'Payer': 'PAYER' }), d4 = R4.day, sp = d4.sp;
    let ok = !!sp, det = '';
    if (sp) d4.rows.forEach((r, i) => {
      const lastOfPlay = (i === d4.rows.length - 1) || d4.rows[i + 1].tag !== '';
      if (!lastOfPlay) return;
      const t = spTier_(sp.start + num(r.inv.SPT) - 0, sp.cum), st = r.goals['Season Pass'];
      const tierShown = st.max ? sp.cum.length : st.n - 1;
      if (tierShown !== t){ ok = false; det = det || `row ${i}: SPT ${sp.start} + ${r.inv.SPT} = tier ${t}, shown ${tierShown}`; }
    });
    const free = d4.rows.filter(r => /^Season Pass \(Free\) tier \d+ reached/.test(r.text)).length;
    const paid = d4.rows.filter(r => /^Season Pass \(Paid\) tier \d+/.test(r.text)).length;
    gate('S1 after every play the Season Pass tier is the tier of (points at session start + SPT earned today) on the side\'s track', ok && sp.tier > sp.tier0, det || `tier ${sp && sp.tier0} -> ${sp && sp.tier}`);
    gate('S2 every tier crossed today is claimed once (' + free + ' free), a payer also claims the paid track (' + paid + ')', free === sp.tier - sp.tier0 && paid > 0 && paid <= free);
    const dN = fill().day;
    // a rule, not this seed's day: a day on which the non-payer crosses a tier is looked for (D124 changed which days the default player has behind them)
    let dNp = null; for (let sd = 1; sd <= 40 && !dNp; sd++){ const dd = pbpDay_(pbpArgs_('cal_new', 9, '40-99', 'NONPAYER', 'Sampled', 'p50', sd, 0, 0), { album: false }); if (dd.sp && dd.sp.tier > dd.sp.tier0) dNp = dd; }
    gate('S3 a non-payer claims no paid tier (the default day and a day on which a free tier is crossed)', !dN.rows.some(r => /Season Pass \(Paid\)/.test(r.text)) &&
         !!dNp && !dNp.rows.some(r => /Season Pass \(Paid\)/.test(r.text)) && dNp.rows.filter(r => /^Season Pass \(Free\) tier \d+ reached/.test(r.text)).length === dNp.sp.tier - dNp.sp.tier0,
         dNp ? `tier ${dNp.sp.tier0} -> ${dNp.sp.tier}` : 'no seed of 40 crosses a tier');
    const coreWins = dN.sim.wins, coreRow = dN.summary.filter(s => s.cat === 'Core')[0];
    gate('S4 Core SPT is paid on each win: wins x the difficulty-mix SPT, and row E only reports it', coreRow && Math.abs(num(coreRow.row.SPT) - coreWins * dN.sim.eSPT) < 1e-6 &&
         dN.rows.some(r => /^Core \d+ level completions .* already paid on the wins above$/.test(r.text)));
    // D124: the days behind the Season Pass points are a SEGMENT player's, never the album block's player
    {
      const SEG = '20-39', PY = 'PAYER', ctxS = Context.get(), b = ctxS.ds.beh(SEG, PY), wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
      const dayOf = (day, seed, mode, album) => pbpDay_(pbpArgs_('cal_curr', day, SEG, PY, mode || 'Sampled', 'p50', seed, 0, 0), { album: !!album });
      const one = dayOf(20, 3, 'Sampled', true), oneNo = dayOf(20, 3, 'Sampled', false), albDays = one.album.res.resume.state().playedBefore;
      gate('S5 points at session start = SPT per active day x the days a player of the SEGMENT played before today: a whole number of days below the day, ' +
           'the same with the album on or off, and Today\'s line says where the days come from',
           one.sp && Math.abs(one.sp.start - one.sp.perDay * one.sp.before) < 1e-6 && one.sp.perDay > 0 && one.sp.daysFrom === 'segment' &&
           one.sp.before === Math.round(one.sp.before) && one.sp.before <= 19 && oneNo.sp.before === one.sp.before && oneNo.sp.start === one.sp.start &&
           one.today.some(r => r[0] === 'Season Pass' && /a player of the segment, drawn with Seed from data_seg_beh/.test(r[5])),
           `start ${one.sp && one.sp.start} before ${one.sp && one.sp.before} (album player ${albDays}) / album off ${oneNo.sp && oneNo.sp.before}`);
      // the same Seed is the same player on every day: the days only grow, by at most one a day, from 0 on day 1
      let mono = true, prev = null, seq = [];
      for (let d = 1; d <= windowDays_(); d++){ const x = dayOf(d, 11).sp.before; seq.push(x); if (prev != null && (x < prev || x > prev + 1)) mono = false; prev = x; }
      gate('S6 one Seed = one player across the days: 0 days before day 1, never fewer on a later day, at most one more per day', mono && seq[0] === 0 && seq[seq.length - 1] > 0, seq.join(' '));
      // the cohort the Seeds draw is the SEGMENT: mean days = the segment's expected days, with the percentile spread - not the album players'
      const N = 300, D = windowDays_(), got = []; for (let sd = 1; sd <= N; sd++) got.push(dayOf(D, 1000 + sd).sp.before);
      const mean = got.reduce((x, y) => x + y, 0) / N, exp = pDaySum_(1, D - 1, wd, we), srt = got.slice().sort((x, y) => x - y);
      const q25 = srt[Math.floor(0.25 * N)], q75 = srt[Math.floor(0.75 * N)];
      // the spread the segment's own percentiles ask for (p75 - p25 of active days, on this many days); one Binomial on the average rates is ~4 days wide
      const wantIqr = (num(b.active_days_p75) > 0 && typeof attDataDays_ === 'function') ? (num(b.active_days_p75) - num(b.active_days_p25)) * (D - 1) / attDataDays_() : null;
      const cb = (typeof cardBeh_ === 'function') ? cardBeh_(SEG, PY, ctxS) : null, albExp = cb ? pDaySum_(1, D - 1, num(cb.row.weekday_active_rate), num(cb.row.weekend_active_rate)) : null;
      gate('S7 over ' + N + ' Seeds the days played before day ' + D + ' average the SEGMENT\'s expected days (' + exp.toFixed(1) + '; the album block\'s player: ' + (albExp == null ? 'n/a' : albExp.toFixed(1)) +
           ') and spread like its active-day percentiles',
           Math.abs(mean / exp - 1) < 0.10 && (wantIqr == null || q75 - q25 >= 0.6 * wantIqr) && (albExp == null || Math.abs(albExp - exp) < 1 || Math.abs(mean - exp) < Math.abs(mean - albExp)),
           `mean ${mean.toFixed(2)} expected ${exp.toFixed(2)} p25 ${q25} p75 ${q75} wanted spread ${wantIqr}`);
      // Expected mode: the segment's expected days, album on or off
      const e1 = dayOf(20, 3, 'Expected', true), e0 = dayOf(20, 3, 'Expected', false);
      gate('S8 Expected mode: the segment\'s expected days (the sum of the daily activity rates), with the album on or off',
           Math.abs(e1.sp.before - pDaySum_(1, 19, wd, we)) < 1e-9 && e0.sp.before === e1.sp.before && e1.sp.daysFrom === 'expected', `${e1.sp.before} vs ${pDaySum_(1, 19, wd, we)}`);
      // the album players' sheet moves the album block only: with their activity doubled or the sheet gone the Season Pass start is the same
      const keepCB = data['data_col_beh'] ? JSON.stringify(data['data_col_beh']) : null, ref = dayOf(20, 3, 'Sampled', true).sp.start;
      let moved = null, gone = null;
      if (keepCB){
        const v = data['data_col_beh'].values, h = v[0].map(x => String(x).trim()); v.slice(1).forEach(r => { ['weekday_active_rate', 'weekend_active_rate'].forEach(k => { const i = h.indexOf(k); if (i >= 0 && +r[i] > 0) r[i] = Math.min(1, +r[i] * 0.3); }); });
        _sheetValsCache = {}; Context.reset(); if (typeof PBPData !== 'undefined') PBPData.reset(); moved = dayOf(20, 3, 'Sampled', true).sp.start;
        delete data['data_col_beh']; _sheetValsCache = {}; Context.reset(); if (typeof PBPData !== 'undefined') PBPData.reset(); gone = dayOf(20, 3, 'Sampled', true).sp.start;
        data['data_col_beh'] = JSON.parse(keepCB); _sheetValsCache = {}; Context.reset(); if (typeof PBPData !== 'undefined') PBPData.reset();
      }
      gate('S9 the album players\' sheet (data_col_beh) does not reach the Season Pass: its activity cut to 30%, or the sheet removed, leaves the points at session start unchanged',
           !keepCB || (moved === ref && gone === ref), `${ref} / ${moved} / ${gone}`);
      if (!keepCB) say('     (S9: this dump has no data_col_beh - nothing to mutate)');
      // the flag: off = the album block's player, as before D124
      const keepF = PBP_SP_SEGMENT_DAYS; PBP_SP_SEGMENT_DAYS = false; const off = dayOf(20, 3, 'Sampled', true); PBP_SP_SEGMENT_DAYS = keepF;
      gate('S10 PBP_SP_SEGMENT_DAYS = false: the days are the album block\'s player again (D120)', off.sp.before === off.album.res.resume.state().playedBefore && off.sp.daysFrom === 'album' && off.sp.own === true,
           `${off.sp.before} vs ${off.album.res.resume.state().playedBefore}`);
    }
  }

  // ================================================================ N: Night Sky (the checkpoint replay)
  {
    let ok = true, det = '', cleared = 0, lossZero = true;
    for (let sd = 1; sd <= 25; sd++){
      const a = pbpArgs_('cal_new', 9, '0-9', 'NONPAYER', 'Sampled', 'p50', sd, 0, 0), d = pbpDay_(a, { album: false });
      const lad = nsLadderForDay_(d.sim.cfgSeg, 9).map(ms => num(ms.req));
      let k = 0, last = 0, base = 0, run = 0; const want = [];
      d.sim.plays.forEach(p => { if (p.win){ run++; while (k < lad.length && lad[k] <= base + run + 1e-9){ last = Math.max(last, lad[k]); want.push(p.n); k++; } } else { run = 0; base = last; } });
      const got = []; let tag = null;
      d.rows.forEach(r => { if (r.tag !== '') tag = r.tag; if (/^Daily Night Sky Prize round \d+ cleared/.test(r.text)) got.push(tag); });
      cleared += want.length;
      if (JSON.stringify(got) !== JSON.stringify(want)){ ok = false; det = det || `seed ${sd}: want [${want}] got [${got}]`; }
      d.rows.forEach((r, i) => { const s = r.goals['Daily Night Sky Prize']; if (r.result === 'LOSS' && s && !s.max && s.done !== 0) lossZero = false; });
    }
    gate('N1 Sampled: a Night Sky round pays on the play that clears it under the checkpoint rule (25 seeds, ' + cleared + ' rounds)', ok && cleared > 0, det);
    gate('N2 a lost level empties the bar of the round being worked on, never a cleared round', lossZero);
    const e = pbpDay_(pbpArgs_('cal_new', 9, '40-99', 'PAYER', 'Expected', 'p50', 1, 0, 0), { album: false });
    const paid = e.rows.filter(r => /^Daily Night Sky Prize round \d+ @/.test(r.text)).length, lastS = e.rows[e.rows.length - 1].goals['Daily Night Sky Prize'];
    const maxShown = Math.max.apply(null, e.rows.map(r => { const s = r.goals['Daily Night Sky Prize']; return s.max ? 99 : s.n - 1; }).slice(0, -1).concat([0]));
    gate('N3 Expected: the rounds the day end pays are what row E shows, and no play shows more', paid >= 0 && (lastS.max ? paid === nsLadderForDay_('40-99', 9).length : lastS.n - 1 === paid) && Math.min(maxShown, 98) <= paid, `paid ${paid}, row E ${JSON.stringify(lastS)}, max on plays ${maxShown}`);
  }

  // ================================================================ B: leaderboards
  {
    const R5 = fill(), d5 = R5.day, t5 = R5.top + 3;
    let bad = '', n = 0;
    SP.boards.forEach((B, j) => {
      const c = g.board0 + 2 * j, b = d5.boards[B.key];
      for (let i = 0; i < R5.rows; i++){
        const bar = at(t5 + i, c), txt = at(t5 + i, c + 1);
        if (!b){ if (bar !== '' || txt !== '') bad = bad || B.key + ' idle but filled'; continue; }
        const m = BAR.exec(String(bar)), o = m ? optsOf(m) : {};
        if (!m || txt !== b.place + ' of ' + b.size || +m[1] !== Math.round(1000 * (b.size - b.place + 1) / b.size) || +m[1] + +m[2] !== 1000 ||
            o.color1 !== (b.paid ? SP.activities[B.activity].color : SP.unpaid) || o.max !== 1000 || o.charttype !== 'bar' || o.color2 !== SP.track)
          bad = bad || `${B.key} row ${i}: ${bar} | ${txt} | ${JSON.stringify(o)}`;
        n++;
      }
    });
    gate('B1 a running leaderboard shows "place of size" and a bar (full = first place, grey = a place that pays nothing) on every row; idle boards blank', !bad && n > 0, bad);
    const kite = d5.boards['Kite Festival'], bomb = d5.boards['Bomb Challenge'];
    gate('B2 a board pays on row E of its last day only (Kite: day 2 of 3, no payout; Bomb\'s Challenge: last day, paid on E)',
         kite && !kite.endsToday && !d5.rows.some(r => /^Kite Festival rank/.test(r.text)) && bomb && bomb.endsToday && d5.rows.filter(r => /^Bomb Challenge rank \d+/.test(r.text)).length === 1);
    const inst = data['data_event_inst'].values, h = {}; inst[0].forEach((x, i) => h[x] = i);
    const noBomb = !inst.some(r => r[h.event_name] === 'Bomb');
    const e = pbpDay_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Expected', 'p50', 1, 0, 0), { album: false });
    const red = inst.filter(r => r[h.event_name] === 'Red' && segCanon_(r[h.segment]) === '20-39' && r[h.payer_flag] === 'NONPAYER')[0];
    gate('L3 an event the pull has no rows for takes its proxy\'s places (Bomb\'s Challenge on Red\'s: place ' + (e.boards['Bomb Challenge'] || {}).place + ')',
         !noBomb || (red && e.boards['Bomb Challenge'] && e.boards['Bomb Challenge'].place === Math.max(1, Math.round(num(red[h.position_p50])))));
    const sizes = { 'Kite Festival': 60, 'Bomb Challenge': 10, 'Flock Flurry': 5 };
    gate('B3 the board size is the config sheet\'s own (Kite league 60, challenge LBSize 10, Flock Total Players 5)', Object.keys(sizes).every(k => d5.boards[k] && d5.boards[k].size === sizes[k]), JSON.stringify(d5.boards));
    // the place of one board does not depend on which other boards run (own seeded stream)
    const p1 = pbpDay_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', 77, 0, 0), { album: false }).boards['Kite Festival'].place;
    const keep = data['cal_parsed'].values; data['cal_parsed'].values = keep.filter(r => !(r[0] === 'cal_new' && /Flock|Bomb's Challenge/.test(String(r[1])))); reload();
    const p2 = pbpDay_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', 77, 0, 0), { album: false }).boards['Kite Festival'].place;
    data['cal_parsed'].values = keep; reload();
    gate('B4 a board\'s Sampled place is drawn on its own stream: removing other boards from the day leaves it unchanged', p1 === p2, `${p1} vs ${p2}`);
  }

  // ================================================================ L: ladders of the calendar's side
  {
    const ctx = Context.get();
    const hhDay = (ctx.calNew['Hatchling Hideaway'] || [])[0], hhCur = (ctx.calCur['Hatchling Hideaway'] || [])[0];
    const lad = (cal, dayN) => { const s = pbpSimulate_(pbpArgs_(cal, dayN, '20-39', 'NONPAYER', 'Expected', 'p50', 1, 0, 0)); const ev = s.active.filter(x => x.cat === 'Hatchling Hideaway')[0]; return ev ? ev.ladder : null; };
    if (hhDay && hhCur){
      const n0 = lad('cal_new', hhDay.start), c0 = lad('cal_curr', hhCur.start);
      const snap = clone(data['HH_v2'].values), v = data['HH_v2'].values;
      const hdr = v.findIndex(r => (r || []).filter(x => RES_MAP[String(x == null ? '' : x).trim()]).length >= 3), cC = v[hdr].findIndex(x => String(x).trim() === 'Coins');
      v.forEach(r => { if (/^Gate \d/.test(String((r || [])[0]))) r[cC] = num(r[cC]) + 1000; });
      reload();
      const n1 = lad('cal_new', hhDay.start), c1 = lad('cal_curr', hhCur.start);
      data['HH_v2'].values = snap; reload();
      gate('L1 a reward typed on HH_v2 moves the cal_new ladder (+1000 coins on every gate) and leaves cal_curr\'s, which reads the base HH',
           n0 && c0 && n1.every((ms, i) => num(ms.rew.HC) === num(n0[i].rew.HC) + 1000) && JSON.stringify(c1) === JSON.stringify(c0));
      gate('L1b the restored sheet reproduces the first ladders', JSON.stringify(lad('cal_new', hhDay.start)) === JSON.stringify(n0));
      eval(fs.readFileSync(path.join(global.__engineDir, 'EcoGainsSim_PBP.gs'), 'utf8').replace('var PBP_SIDE_LADDERS = true', 'var PBP_SIDE_LADDERS = false'));
      const cOld = lad('cal_curr', hhCur.start);
      eval(fs.readFileSync(path.join(global.__engineDir, 'EcoGainsSim_PBP.gs'), 'utf8'));
      const v2Lad = pbpCollLadder_({ collSpec: COLL_R_SPECS['Hatchling Hideaway'], cfg: 'HH_v2' }, '20-39', false).ladder;
      gate('L1c PBP_SIDE_LADDERS = false: cal_curr reads the _v2 ladder again (the pre-D120 rule), and it is not the base one',
           PBP_SIDE_LADDERS === true && JSON.stringify(cOld) === JSON.stringify(v2Lad) && JSON.stringify(cOld) !== JSON.stringify(c0));
    } else gate('L1 Hatchling runs on both calendars (fixture)', false, 'no Hatchling instance');
    // Photoshoot: the requirement axis is the 'Cum item price' column, wherever it sits
    const ph = data['Ph_v2'].values; let hc = null;
    for (let r = 0; r < 8 && !hc; r++) (ph[r] || []).forEach((x, c) => { if (!hc && String(x == null ? '' : x).trim().toLowerCase().indexOf('cum item price') === 0) hc = { r, c }; });
    const want = []; if (hc) for (let r = hc.r + 1; r < hc.r + 31; r++){ const x = num((ph[r] || [])[hc.c]); if (x > 0) want.push(x); }
    const got = pbpCollLadder_({ collSpec: COLL_R_SPECS['Photoshoot'], cfg: 'Ph_v2' }, '20-39', false).ladder.map(ms => ms.req);
    gate('L2 Photoshoot\'s milestones are read off the "Cum item price" column (it read the milestone numbers 1..30 since the block moved)',
         hc && got.length === want.length && got.every((x, i) => x === want[i]) && got[0] > 30, `sheet ${want.slice(0, 4)} engine ${got.slice(0, 4)}`);
    // a config sheet the workbook lacks: named, never thrown
    if (!data['Mic_v2']){
      // window day 1 = the grid day the season-long Season Pass lane starts on (the calendars keep lead-in days)
      const keep = data['cal_parsed'].values, day1 = +keep.filter(r => r[0] === 'cal_new' && r[1] === 'Season Pass')[0][2];
      data['cal_parsed'].values = keep.concat([['cal_new', 'Mighty Ice Cream', day1 + 8, 2]]); reload();
      let d = null, err = '';
      try { d = pbpDay_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', 32, 0, 0), { album: false }); } catch (e){ err = e.message; }
      data['cal_parsed'].values = keep; reload();
      gate('L4 an event on the calendar whose config sheet the workbook lacks (Mighty Ice Cream, no Mic_v2) is named in the notes and Today\'s table, not thrown',
           d && d.notes.some(n => /Mighty Ice Cream.*no Mic_v2 sheet/.test(n)) && d.today.some(r => r[0] === 'Mighty Ice Cream' && r[1] === 'NOT SIMULATED'), err || (d && d.notes.join(' | ')));
    }
  }

  // ================================================================ X: one simulation, two views
  {
    const cmp = (cal, dayN, seg, payer, mode, seed) => {
      const a = pbpArgs_(cal, dayN, seg, payer, mode, 'p50', seed, 0, 0);
      const Lg = pbpLedger_(a), si = Lg.findIndex(r => String(r[0]).indexOf('Session') === 0), leg = {};
      for (let r = si + 1; r < Lg.length - 1; r++) leg[Lg[r][1]] = Lg[r].slice(2, 2 + RESOURCES.length);
      const d = pbpDay_(a, {}), skip = { 'Season Pass (Free)': 1, 'Season Pass (Paid)': 1, 'Col - Sets': 1, 'Col - Albums': 1 };
      let bad = '';
      d.summary.forEach(s => { if (skip[s.cat]) return; RESOURCES.forEach((res, k) => { if (Math.abs(num(s.row[res]) - num((leg[s.cat] || [])[k])) > 0.011) bad = bad || `${s.cat} ${res}: view ${s.row[res]} legacy ${(leg[s.cat] || [])[k]}`; }); });
      Object.keys(leg).forEach(c => { if (!d.summary.some(s => s.cat === c) && leg[c].some(x => num(x) !== 0)) bad = bad || 'legacy has ' + c; });
      return bad;
    };
    const bads = [['cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 32], ['cal_curr', 28, '40-99', 'PAYER', 'Sampled', 5], ['cal_new', 17, '0-9', 'PAYER', 'Expected', 1], ['cal_new', 3, 'ALL', 'NONPAYER', 'Sampled', 9]]
      .map(x => cmp.apply(null, x)).filter(x => x);
    gate('X1 every source the legacy spill carries pays the same in the sheet view; the view only ADDS the Season Pass tiers and the album rewards (4 days)', !bads.length, bads[0]);
  }

  // ================================================================ F (continued): leftovers, determinism, toggles
  {
    const Rl = fill({ 'Player Segment': '250+', 'Payer': 'PAYER' }), longEnd = Rl.notesTop + PBP_NOTES.length + 4, longPlays = Rl.day.plays.length;
    const keep = clone(S());
    setInputs(Object.assign({}, A0, { 'Player Segment': '0-9' })); calls = [];
    const Rs = pbpFill_({}), shortEnd = Rs.notesTop + PBP_NOTES.length + Rs.day.notes.length;
    let left = 0; for (let r = shortEnd + 1; r <= longEnd; r++) for (let c = 1; c <= g.cols; c++) if (at(r, c) !== '') left++;
    const L = pbpLocate_(S()), h = L.chartRow + 2; let leftC = 0;
    for (let r = h + 1 + Rs.day.plays.length; r <= h + longPlays + 1; r++) if (at(r, g.chart0) !== '') leftC++;
    gate('F12 a shorter day leaves nothing of the longer one under it (ledger: ' + Rl.rows + ' -> ' + Rs.rows + ' rows; chart data: ' + longPlays + ' -> ' + Rs.day.plays.length + ')',
         Rl.ok && Rs.ok && Rl.rows > Rs.rows + 20 && left === 0 && leftC === 0, `${left} ledger cells, ${leftC} chart cells left`);
    const s1 = JSON.stringify(fill() && S()), s2 = JSON.stringify(fill() && S());
    const strip = t => t.replace(/Filled [^"]*/g, '');
    gate('F13 two fills of the same inputs write the same sheet', strip(s1) === strip(s2));
    const s3 = JSON.stringify(fill({ 'Seed': 33 }) && S());
    gate('F14 another seed is another day', strip(s3) !== strip(s1));
    fill({ 'Hide goals not running': 1 });
    const hid = data[PBP_SHEET].hidden || {}, wantHid = {};
    SP.goals.forEach((G, j) => { if (!R.day.goalsRun[G.key]) for (let q = 0; q < 3; q++) wantHid[g.goal0 + 3 * j + q] = true; });
    SP.boards.forEach((B, j) => { if (!R.day.boards[B.key]) for (let q = 0; q < 2; q++) wantHid[g.board0 + 2 * j + q] = true; });
    gate('F15 Hide goals not running = 1 hides exactly the idle goal and leaderboard blocks (' + Object.keys(wantHid).length + ' columns)', JSON.stringify(Object.keys(hid).sort()) === JSON.stringify(Object.keys(wantHid).sort()) && Object.keys(hid).length > 0);
    fill({ 'Hide goals not running': 0 });
    gate('F15b ... and 0 shows every block again', Object.keys(data[PBP_SHEET].hidden || {}).length === 0);
    gate('F16 the stamp says what was filled', /^Filled .* for cal_new day 9, 20-39 NONPAYER, Sampled seed 32, p50/.test(String(at(1, 3))), at(1, 3));
    const m1 = pbpMarkStale_({ getColumn: () => 6, getRow: () => 60 }, null), m2 = pbpMarkStale_({ getColumn: () => 2, getRow: () => 4 }, null), m3 = pbpMarkStale_(null, 'HH_v2');
    gate('F17 an edit of an input (column B) marks the stamp STALE once; an edit elsewhere on the sheet does not', m1 === false && m2 === true && m3 === false && /^STALE/.test(String(at(1, 3))), at(1, 3));
    fill(); gate('F17b the next fill clears the mark', /^Filled/.test(String(at(1, 3))));
    pbpMarkStale_(null, 'HH_v2'); gate('F17c an edit of a config sheet marks it too, naming the sheet', /^STALE - HH_v2 was edited/.test(String(at(1, 3))));
    // the old layout: refused with the import message, nothing written
    data[PBP_SHEET] = { values: clone(V6.values), merges: [] };
    const before = JSON.stringify(data[PBP_SHEET].values), Ro = pbpFill_({});
    gate('F18 on the v6 sheet the fill writes nothing and says which file to import', !Ro.ok && /EcoGainsSim_PlybyPly_v7\.xlsx/.test(Ro.msg) && JSON.stringify(data[PBP_SHEET].values) === before, Ro.msg);
    mount(); setInputs(Object.assign({}, A0, { 'Luck': 'p99' }));
    const Rb = pbpFill_({}); gate('F19 a bad input is named, not thrown', !Rb.ok && /luck must be/.test(Rb.msg), Rb.msg);
  }

  // ================================================================ T: the sampled day is a real player-day (D121)
  if (data['data_ns_runs'] && nsRunsFor_('20-39', 'NONPAYER', 'weekday')){
    const sig = (levels, runs) => levels + '|' + runs.join(',');
    const runsOf = (plays) => { const out = []; let cur = 0; plays.forEach(pl => { if (pl.win) cur++; else if (cur){ out.push(cur); cur = 0; } }); if (cur) out.push(cur); return out; };
    let bad = '', nSeen = 0;
    [['20-39', 'NONPAYER', 9], ['40-99', 'PAYER', 12], ['10-19', 'NONPAYER', 9], ['250+', 'PAYER', 9]].forEach(([seg, payer, dayN]) => {
      const RN = nsRunsFor_(segCfgRep_(seg, payer, Context.get().ds), payer, isWeekend_(dayN) ? 'weekend' : 'weekday');
      if (!RN){ bad = bad || 'no rows for ' + seg; return; }
      const have = {}; RN.list.forEach(r => { have[sig(Math.max(r.levels, r.wins + Math.max(0, r.runs.length - 1), 1), r.runs)] = true; });
      for (let sd = 1; sd <= 30; sd++){
        const sm = pbpSimulate_(pbpArgs_('cal_new', dayN, seg, payer, 'Sampled', 'p50', sd, 0, 0));
        const rr = runsOf(sm.plays), wins = sm.plays.filter(x => x.win).length; nSeen++;
        if (!sm.trace) bad = bad || `${seg} seed ${sd}: no trace`;
        else if (!have[sig(sm.plays.length, rr)]) bad = bad || `${seg} seed ${sd}: ${sm.plays.length} plays, runs ${rr} is no row of the sheet`;
        else if (wins !== sm.trace.wins || sm.plays.length - wins !== sm.trace.levels - sm.trace.wins) bad = bad || `${seg} seed ${sd}: wins / losses`;
      }
    });
    gate('T1 a Sampled day is one row of data_ns_runs for the ladder the segment plays, its payer and day type: its levels, its wins, its runs in order (' + nSeen + ' days; 10-19 arrives as a date, 250+ plays the 100+ ladder)', !bad && nSeen === 120, bad);
    // drawn by player-days: the sampled days' mean levels and round-1 clears follow the sheet's weighted figures
    {
      const seg = '20-39', payer = 'NONPAYER', dayN = 9, M = 1500, RN = nsRunsFor_(seg, payer, 'weekday');
      let W = 0, L = 0; RN.list.forEach(r => { W += r.w; L += r.w * r.levels; });
      const lad = nsLadderForDay_(seg, dayN), want = nsReplayP_(RN, lad);
      let lv = 0, c1 = 0;
      for (let sd = 1; sd <= M; sd++){ const sm = pbpSimulate_(pbpArgs_('cal_new', dayN, seg, payer, 'Sampled', 'p50', sd, 0, 0)); lv += sm.plays.length; const ev = sm.active.filter(x => x.family === 'nightsky')[0]; if (ev.cleared >= 1) c1++; }
      gate('T2 days are drawn by their player-days: mean levels ' + (lv / M).toFixed(1) + ' vs the sheet\'s ' + (L / W).toFixed(1) + ', Night Sky round 1 cleared on ' + (100 * c1 / M).toFixed(1) + '% of days vs the replay\'s ' + (100 * want[0]).toFixed(1) + '% (' + M + ' seeds)',
           Math.abs(lv / M - L / W) < 0.06 * (L / W) && Math.abs(c1 / M - want[0]) < 0.04);
    }
    {
      const a1 = pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', 32, 40, 0), s1 = pbpSimulate_(a1);
      gate('T3 Levels Played typed = the chain: that many plays, and the profile line says so', !s1.trace && s1.plays.length === 40 && /Levels Played/.test(s1.traceRow[2]) && s1.traceRow[1] === '2-state chain', s1.traceRow.join(' | '));
      const keep = data['data_ns_runs'];
      const sigDay = (sm) => sm.plays.map(x => x.win ? 'W' : 'L').join('');
      const on = [1, 2, 3, 4, 5].map(sd => sigDay(pbpSimulate_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', sd, 0, 0))));
      const ex0 = sigDay(pbpSimulate_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Expected', 'p50', 1, 0, 0)));
      PBP_RUNS_TRACE = false;
      const off = [1, 2, 3, 4, 5].map(sd => sigDay(pbpSimulate_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', sd, 0, 0))));
      PBP_RUNS_TRACE = true;
      delete data['data_ns_runs']; reload();
      const none = [1, 2, 3, 4, 5].map(sd => sigDay(pbpSimulate_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Sampled', 'p50', sd, 0, 0))));
      const ex1 = sigDay(pbpSimulate_(pbpArgs_('cal_new', 9, '20-39', 'NONPAYER', 'Expected', 'p50', 1, 0, 0)));
      data['data_ns_runs'] = keep; reload();
      gate('T4 PBP_RUNS_TRACE = false is the chain a workbook without data_ns_runs gets, play for play; with the sheet the days differ', JSON.stringify(off) === JSON.stringify(none) && JSON.stringify(on) !== JSON.stringify(off));
      gate('T5 Expected mode does not read the runs sheet (the same representative day with and without it)', ex0 === ex1);
    }
    {
      const Rt = fill(), Lp = pbpLocate_(S());
      const r1 = [at(Lp.profile + 2, 1), at(Lp.profile + 2, 2), String(at(Lp.profile + 2, 3))];
      const Re = fill({ 'Mode': 'Expected' }), r2 = [at(Lp.profile + 2, 1), at(Lp.profile + 2, 2)];
      gate('T6 the Player Profile\'s first line names where the day\'s plays came from (a real player-day with its ladder, shapes, levels, wins and runs; the representative day in Expected mode)',
           Rt.ok && Re.ok && r1[0] === 'The day\'s plays' && r1[1] === 'a real player-day' && /data_ns_runs, ladder 20-39 \/ NONPAYER \/ weekdays: one of \d+ day shapes/.test(r1[2]) &&
           r2[1] === 'representative day' && at(Lp.profile + 3, 1) === 'Attempts / active day', r1.join(' | ').slice(0, 300));
    }
  } else say('     (no data_ns_runs rows for 20-39 in this dump: the T gates - a sampled day is a real player-day - are skipped)');

  // ================================================================ Z: Fill all sims, namespace
  {
    mount();
    const store = {}; store['simFill.' + PBP_SHEET] = JSON.stringify([[14, 1, '=ECOGAINS_PBP_PROFILE($B$5,$B$6)'], [23, 1, '=ECOGAINS_PBP_EVENTS($B$3,$B$4,$B$5,$B$6,$B$8)'], [52, 1, '=ECOGAINS_PBP($B$3)']]);
    store['simFormulas.' + PBP_SHEET] = store['simFill.' + PBP_SHEET];
    const props = { getProperty: k => (k in store ? store[k] : null), setProperty: (k, v) => { store[k] = v; }, deleteProperty: k => { delete store[k]; } };
    const ss = SpreadsheetApp.getActiveSpreadsheet(), dropped = [], notes = [];
    // the fill scans formulas: this mock returns values there, so hand it the strings a Sheets range would
    const fm = (sheet) => { const dr = sheet.getDataRange; sheet.getDataRange = () => { const r = dr(); r.getFormulas = () => r.getValues().map(row => row.map(x => (typeof x === 'string' && x.charAt(0) === '=') ? x : '')); return r; }; return sheet; };
    const sh = fm(ss.getSheetByName(PBP_SHEET)); sh.getMaxRows = () => 2000; sh.getMaxColumns = () => 200;
    const an = simFillAnchors_({ getSheetByName: () => sh }, PBP_SHEET, props, notes, dropped);
    gate('Z1 Fill all sims lays no anchor on the menu-run sheet and forgets the v6 anchors it remembered (they would land inside the new layout)',
         an.length === 0 && Object.keys(store).length === 0 && dropped.length === 1, JSON.stringify(an).slice(0, 200));
    data[PBP_SHEET] = { values: clone(V6.values), merges: [] };
    const sh6 = fm(ss.getSheetByName(PBP_SHEET)); sh6.getMaxRows = () => 2000; sh6.getMaxColumns = () => 200;
    const an6 = simFillAnchors_({ getSheetByName: () => sh6 }, PBP_SHEET, props, [], []);
    gate('Z2 the v6 layout keeps its three label-located anchors (a workbook that has not imported v7 still fills)', an6.length === 3 && an6.every(a => /^=ECOGAINS_PBP/.test(a.formula)), an6.map(a => a.row).join(','));
    mount();
    // no global of the play-by-play file is declared in another engine file
    const dir = global.__engineDir, names = f => { const out = {}; fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).forEach(l => { const m = /^(?:function\s+([A-Za-z_$][\w$]*)|(?:var|const|let)\s+([A-Za-z_$][\w$]*))/.exec(l); if (m) out[m[1] || m[2]] = true; }); return out; };
    const mine = names('EcoGainsSim_PBP.gs'), dup = [];
    fs.readdirSync(dir).filter(f => /\.gs$/.test(f) && f !== 'EcoGainsSim_PBP.gs').forEach(f => { const o = names(f); Object.keys(mine).forEach(n => { if (o[n]) dup.push(n + ' (' + f + ')'); }); });
    gate('Z3 no global of EcoGainsSim_PBP.gs is declared in another engine file (' + Object.keys(mine).length + ' names)', dup.length === 0, dup.join(', '));
    const v4 = fs.readFileSync(path.join(dir, 'EcoGainsSim_v4.gs'), 'utf8');
    gate('Z4 the menu carries Fill play-by-play, and the one onOpen is v4\'s', /addItem\('Fill play-by-play', 'fillPlayByPlay'\)/.test(v4) && typeof fillPlayByPlay === 'function' &&
         fs.readdirSync(dir).filter(f => /\.gs$/.test(f)).filter(f => /^function onOpen\(/m.test(fs.readFileSync(path.join(dir, f), 'utf8'))).length === 1);
  }

  say(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
eval(PRELUDE + '\n' + ENG('EcoGainsSim_PBP.gs') + '\n' + ENG('SimFill.gs') + '\n(' + TEST.toString() + ')();\n');
