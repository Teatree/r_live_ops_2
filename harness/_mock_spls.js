// SPLS gates (2026-12-01): the Season Pass local sim (engine/SeasonPassSim.gs) - menu run on SP_v2 at AW1.
//   node harness/_mock_spls.js [--data v3z13] [--n 2000]
// Every gate is a rule with a fixture (snapshot the sheet, mutate, assert, restore), never a frozen workbook number.
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z13');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
const PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const _log = console.log; global.__say = _log; console.log = () => {};

function GATES(){
  const say = global.__say;
  eval(fs.readFileSync(ENGINE('ChangeSummary.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('SeasonPassSim.gs'), 'utf8'));
  let pass = 0, fail = 0;
  const gate = (name, ok, detail) => { ok ? pass++ : fail++; say((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
  const fresh = () => { resetSheetCache_mock(); _sheetValsCache = {}; Context.reset(); return Context.get(); };
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const N = +arg('--n', 2000);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const snap = (n) => data[n] ? clone(data[n]) : undefined;
  const restore = (n, s) => { if (s === undefined) delete data[n]; else data[n] = s; };
  const inp = (o) => Object.assign({ payer: 'All', detail: '20-39', n: N, seed: 1, share: null }, o || {});
  const col = (t, name) => t.rows[0].indexOf(name);
  const rowsOf = (t, seg, wk) => t.rows.slice(1).filter(r => r[0] === seg && (wk == null || r[2] === wk));
  say('data: ' + (data._meta ? data._meta.source : '?') + '   ' + SPLS_BUILD + '   ' + ENGINE_BUILD);

  // ---- S1: readSPTrack_ ignores a local sim right of the ladder; the fixture bites without the bar ----
  {
    const s0 = snap('SP_v2');
    const v = data['SP_v2'].values, hdr = v.findIndex(r => String(r[2]).trim().toLowerCase() === 'cumul');
    const put = (r, c, x) => { while (v.length <= r) v.push([]); while (v[r].length <= c) v[r].push(''); v[r][c] = x; };
    // a paid track without a ToF_Ticket column (the header mapper takes a resource's FIRST column, so a local-sim header
    // can only leak into the track when the track itself lacks that resource)
    const tc = v[hdr].lastIndexOf('ToF_Ticket');
    if (tc > 24) put(hdr, tc, '');
    _sheetValsCache = {};
    const t0 = JSON.stringify(readSPTrack_('SP_v2'));
    // junk a local-sim table would put on the ladder's header row, right of the paid track
    put(hdr, 48, 'ToF_Ticket'); put(hdr, 49, 'SPT'); put(hdr, 50, 'Red');
    for (let r = hdr + 1; r < hdr + 31; r++){ put(r, 48, 999); put(r, 49, 999); put(r, 50, 999); }
    _sheetValsCache = {};
    const tJunk = JSON.stringify(readSPTrack_('SP_v2'));
    put(0, 48, SPLS_BAR);
    _sheetValsCache = {};
    const tBar = JSON.stringify(readSPTrack_('SP_v2'));
    restore('SP_v2', s0); _sheetValsCache = {};
    gate('S1: a local sim right of the ladder (bar on row 1) leaves the Season Pass track exactly as without it', tBar === t0);
    gate('S1b: the fixture bites - the same cells without the bar DO change the track (so S1 can fail)', tJunk !== t0);
  }

  // ---- S2: the model's mean points at season end = the engine's season SPT of the cell (the level rule) ----
  const ctx = fresh();
  const res = splsCompute_(ctx, inp());
  gate('S2a: the sim runs on this dump (no error, five tables)', !res.err && res.tables.length === 5, res.err || res.summary);
  {
    const sp = spPaidTracks_(), W = windowDays_(), len = sp.daysBase, days = splsCheckpoints_(len), bad = [];
    const cells = [['0-9', 'NONPAYER'], ['20-39', 'PAYER'], ['40-99', 'NONPAYER']];
    cells.forEach(([s, p]) => {
      const c = splsCell_(s, p, ctx, inp({ n: 8000 }), days, null), d = days[days.length - 1];
      const m = c.at[d].cur.reduce((a, x) => a + x, 0) / c.at[d].cur.length, want = c.meas * len / W;
      const mn = c.at[d].nw.reduce((a, x) => a + x, 0) / c.at[d].nw.length, wantN = c.sim * len / W;
      if (Math.abs(m / want - 1) > 0.03 || Math.abs(mn / wantN - 1) > 0.03) bad.push(s + ' ' + p + ' ' + m.toFixed(0) + ' vs ' + want.toFixed(0));
    });
    gate('S2b: mean season points of the simulated players = the engine\'s season SPT (sptTotals_ x season / window), both sides, within 3%', bad.length === 0, bad.join(' | '));
    const c = splsCell_('20-39', 'NONPAYER', ctx, inp(), days, null);
    gate('S2c: NEW points = CURRENT points x the cell\'s SPT change, player by player (the same players on both sides)',
      c.at[days[0]].cur.every((x, i) => Math.abs(c.at[days[0]].nw[i] - x * c.R) < 1e-6 * Math.max(1, x)), 'R ' + c.R.toFixed(3));
    const d0 = c.at[days[0]].cur, d1 = c.at[days[days.length - 1]].cur;
    gate('S2d: a player\'s points never fall from one week to the next', d0.every((x, i) => d1[i] >= x - 1e-9));
  }

  // ---- S3: the tier rule by hand, and identical ladders + identical SPT give identical CUR / NEW columns ----
  {
    const sp = spPaidTracks_(), cum = sp.base.cum;
    const pts = [0, cum[0] - 0.01, cum[0], cum[4] + 1, cum[cum.length - 1], cum[cum.length - 1] * 3];
    const want = [0, 0, 1, 5, cum.length, cum.length];
    gate('S3a: tier = the last tier whose Cumul the points reach (by hand)', pts.every((x, i) => spTier_(x, cum) === want[i]));
    const s0 = snap('SP_v2'), realSpt = sptTotals_;
    data['SP_v2'] = clone(data['SP']);
    sptTotals_ = function(seg, payer, c){ const t = realSpt(seg, payer, c); return { meas: t.meas, sim: t.meas }; };
    const c2 = fresh(), r2 = splsCompute_(c2, inp({ n: 500 }));
    sptTotals_ = realSpt; restore('SP_v2', s0); fresh();
    const t1 = r2.tables[0], bad = [];
    t1.rows.slice(1).forEach(r => {
      t1.rows[0].forEach((h, j) => {
        if (h.indexOf('CUR ') !== 0) return;
        const k = t1.rows[0].indexOf('NEW ' + h.slice(4));
        if (k >= 0 && Math.abs(num(r[j]) - num(r[k])) > 1e-9) bad.push(r[0] + ' ' + r[2] + ' ' + h);
      });
    });
    const t3 = r2.tables[2], v1 = col(t3, 'CUR Free value per player'), v2 = col(t3, 'NEW Free value per player');
    const p1 = col(t3, 'CUR Paid value per pass buyer'), p2 = col(t3, 'NEW Paid value per pass buyer');
    t3.rows.slice(1).forEach(r => { if (Math.abs(r[v1] - r[v2]) > 1e-9 || Math.abs(r[p1] - r[p2]) > 1e-9) bad.push(r[0] + ' value'); });
    gate('S3b: SP_v2 := SP and NEW SPT := CURRENT SPT -> every CUR column equals its NEW twin (places, tiers, bands, value)', bad.length === 0, bad.slice(0, 5).join(', '));
  }

  // ---- S4: an SP_v2 requirement edit moves the NEW side only; a reward edit moves the NEW value only ----
  {
    const s0 = snap('SP_v2'), v = data['SP_v2'].values, hdr = v.findIndex(r => String(r[2]).trim().toLowerCase() === 'cumul');
    for (let r = hdr + 1; r <= hdr + 30; r++) v[r][2] = num(v[r][2]) * 2;           // every requirement x2
    const r2 = splsCompute_(fresh(), inp({ n: 500 }));
    restore('SP_v2', s0);
    const r1 = splsCompute_(fresh(), inp({ n: 500 }));
    const t = 0, a = rowsOf(r1.tables[t], '20-39', 'Week 4 (end)')[0], b = rowsOf(r2.tables[t], '20-39', 'Week 4 (end)')[0];
    const cm = col(r1.tables[t], 'CUR mean tier'), nm = col(r1.tables[t], 'NEW mean tier');
    gate('S4a: SP_v2 requirements x2 -> NEW mean tier falls, CURRENT unchanged', a && b && b[cm] === a[cm] && b[nm] < a[nm],
      a && b ? 'CUR ' + a[cm].toFixed(2) + ' -> ' + b[cm].toFixed(2) + ', NEW ' + a[nm].toFixed(2) + ' -> ' + b[nm].toFixed(2) : 'no row');
    const s1 = snap('SP_v2'), w = data['SP_v2'].values, hr = w[hdr], cc = hr.indexOf('Coins');
    for (let r = hdr + 1; r <= hdr + 30; r++) w[r][cc] = num(w[r][cc]) + 100;        // +100 coins on every Free tier
    const r3 = splsCompute_(fresh(), inp({ n: 500 }));
    restore('SP_v2', s1); fresh();
    const t3a = rowsOf(r1.tables[2], '20-39')[0], t3b = rowsOf(r3.tables[2], '20-39')[0];
    const fc = col(r1.tables[2], 'CUR Free coins per player'), fn = col(r1.tables[2], 'NEW Free coins per player');
    const mt = rowsOf(r1.tables[0], '20-39', 'Week 4 (end)')[0][nm];
    gate('S4b: +100 Free coins on every SP_v2 tier -> NEW Free coins per player rise by 100 x the mean NEW tier, CURRENT unchanged',
      Math.abs((t3b[fn] - t3a[fn]) - 100 * mt) < 1e-6 && t3b[fc] === t3a[fc], (t3b[fn] - t3a[fn]).toFixed(2) + ' vs ' + (100 * mt).toFixed(2));
  }

  // ---- S5: the measured distribution, when data_sp_progress exists ----
  {
    const s0 = snap('data_sp_progress');
    const H = ['ab_variant', 'segment', 'payer_flag', 'group', 'season_day', 'players', 'players_zero', 'pass_buyers', 'points_mean',
               'points_p10', 'points_p25', 'points_p50', 'points_p75', 'points_p90', 'points_p95', 'points_p98'];
    const rows = [H];
    // 20-39 NONPAYER: days 1..14 measured (p50 = 100 x day), the rest not pulled yet; a Control row that must be skipped
    for (let d = 1; d <= 14; d++){
      rows.push(['Variant A', '20-39', 'NONPAYER', 'all', d, 10000, 1000, 50 * d, 0, 10 * d, 40 * d, 100 * d, 200 * d, 300 * d, 350 * d, 400 * d]);
      rows.push(['Variant A', '20-39', 'NONPAYER', 'pass_buyers', d, 700, 0, '', 0, 100 * d, 200 * d, 300 * d, 400 * d, 500 * d, 550 * d, 600 * d]);
      rows.push(['Control', '20-39', 'NONPAYER', 'all', d, 10000, 0, 0, 0, 1e6, 1e6, 1e6, 1e6, 1e6, 1e6, 1e6]);
    }
    data['data_sp_progress'] = { values: rows, merges: [] };
    const c = fresh(), sp = spPaidTracks_(), days = splsCheckpoints_(sp.daysBase);
    const cell = splsCell_('20-39', 'NONPAYER', c, inp(), days, splsData_());
    const at7 = cell.at[7].cur.slice().sort((a, b) => a - b), med = at7[Math.floor(at7.length / 2)];
    gate('S5a: a measured week reads the measured distribution (day 7: p50 = 700, the Control arm skipped), Source = data',
      cell.src[7] === 'data' && Math.abs(med - 700) < 2 && at7[at7.length - 1] < 1e5, 'p50 ' + med.toFixed(1) + ', src ' + cell.src[7]);
    const z = cell.at[7].cur.filter(x => x === 0).length / cell.at[7].cur.length;
    gate('S5b: players_zero / players is the share at 0 points (10%)', Math.abs(z - 0.10) < 0.002, z.toFixed(4));
    gate('S5c: NEW with data = the measured players x the cell\'s SPT change', cell.at[7].nw.every((x, i) => Math.abs(x - cell.at[7].cur[i] * cell.R) < 1e-6));
    gate('S5d: a week the pull does not reach stays on the model (day 21: model)', cell.src[21] === 'model' && cell.src[14] === 'data');
    gate('S5e: pass buyers: their own distribution at the pull\'s last day, buyer share = buyers / players (7%)',
      cell.buyers && cell.buyers.day === 14 && Math.abs(cell.share - 0.07) < 1e-9, cell.buyers ? 'day ' + cell.buyers.day + ', share ' + cell.share : 'none');
    const r = splsCompute_(c, inp({ payer: 'NONPAYER' }));
    const row = rowsOf(r.tables[0], '20-39', 'Week 1')[0], sc = col(r.tables[0], 'Source');
    gate('S5f: the table says which it shows (20-39 week 1 = data, week 3 = model, 0-9 = model)',
      row[sc] === 'data' && rowsOf(r.tables[0], '20-39', 'Week 3')[0][sc] === 'model' && rowsOf(r.tables[0], '0-9', 'Week 1')[0][sc] === 'model');
    restore('data_sp_progress', s0); fresh();
  }

  // ---- S6: seeds, pooling ----
  {
    const a = splsCompute_(fresh(), inp({ n: 500 })), b = splsCompute_(fresh(), inp({ n: 500 })), c = splsCompute_(fresh(), inp({ n: 500, seed: 2 }));
    gate('S6a: same seed -> identical tables; another seed -> different players', JSON.stringify(a.tables) === JSON.stringify(b.tables) && JSON.stringify(a.tables) !== JSON.stringify(c.tables));
    const ctx2 = fresh(), all = splsCompute_(ctx2, inp({ n: 500 })), t3 = all.tables[2], pc = col(t3, 'Players');
    const ds = ctx2.ds, mem = segMembers_(ds), sum = mem.reduce((s, x) => s + num(ds.players(x, 'NONPAYER')) + num(ds.players(x, 'PAYER')), 0);
    const allRow = t3.rows.slice(1).filter(r => /^ALL/.test(r[0]))[0];
    gate('S6b: ALL = the member segments pooled (its players = the sum of the members\' NONPAYER + PAYER players)', allRow && allRow[pc] === sum, allRow ? allRow[pc] + ' vs ' + sum : 'no ALL row');
    const bands = all.tables[1], bad = [];
    bands.rows.slice(1).forEach(r => {
      const nC = (bands.rows[0].length - 4) / 2;
      const sC = r.slice(4, 4 + nC).reduce((s, x) => s + x, 0), sN = r.slice(4 + nC).reduce((s, x) => s + x, 0);
      if (Math.abs(sC - 1) > 1e-9 || Math.abs(sN - 1) > 1e-9) bad.push(r[0] + ' ' + r[2]);
    });
    gate('S6c: each side\'s tier bands add up to 100% on every row', bad.length === 0, bad.slice(0, 4).join(', '));
  }

  // ---- S7: the menu run writes where the layout says, and a re-run leaves no tail ----
  {
    const s0 = snap('SP_v2'), v = data['SP_v2'].values;
    const put = (r, c, x) => { while (v.length <= r) v.push([]); while (v[r].length <= c) v[r].push(''); v[r][c] = x; };
    put(0, 48, SPLS_BAR);
    [['Payer', 'NONPAYER'], ['Tier detail of', '40-99'], ['Players per cell', 300], ['Seed', 1], ['Pass buyer share', '']].forEach((p, i) => { put(1 + i, 48, p[0]); put(1 + i, 49, p[1]); });
    fresh();
    const r = splsFill_({});
    const w = data['SP_v2'].values, cell = (rr, cc) => (w[rr - 1] || [])[cc - 1];
    gate('S7a: the fill runs and writes the first table bar 8 rows under the bar (AW9) and its header under it',
      r.ok && String(cell(9, 49)).indexOf('WHERE PLAYERS LAND') === 0 && cell(10, 49) === 'Segment' && cell(11, 50) === 'NONPAYER', r.msg);
    gate('S7b: the stamp and the source line sit right of the inputs (AZ2, AZ3)', /^Filled .* SPLS/.test(String(cell(2, 52))) && /^Source: MODEL/.test(String(cell(3, 52))));
    const titles = []; w.forEach((row, i) => { const t = String((row || [])[48] || ''); if (/^(WHERE|TIER BANDS|SEASON VALUE|TIER DETAIL|HOW THIS)/.test(t)) titles.push(i + 1); });
    gate('S7c: five table bars, in order, the tier detail of the input segment', titles.length === 5 && /TIER DETAIL of 40-99/.test(String(cell(titles[3], 49))), titles.join(','));
    // a re-run with fewer rows (Payer All -> the same rows; Tier detail of a 20-tier fixture would be shorter: use a short garbage tail instead)
    put(w.length + 3, 49, 'LEFTOVER');
    const lastBefore = w.length;
    splsFill_({});
    const w2 = data['SP_v2'].values;
    gate('S7d: a re-run clears what an older fill left under the tables', !w2.some(row => (row || []).indexOf('LEFTOVER') >= 0), 'rows ' + lastBefore + ' -> ' + w2.length);
    _sheetValsCache = {};
    gate('S7e: after the fill the engine still reads the same Season Pass track', JSON.stringify(readSPTrack_('SP_v2')) === JSON.stringify((() => { const x = clone(data['SP_v2']); restore('SP_v2', s0); _sheetValsCache = {}; const t = readSPTrack_('SP_v2'); data['SP_v2'] = x; _sheetValsCache = {}; return t; })()));
    restore('SP_v2', s0); fresh();
  }

  say('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
eval(PRELUDE + '\n(' + GATES.toString() + ')();\n');
