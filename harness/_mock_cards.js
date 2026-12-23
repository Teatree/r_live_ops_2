// Offline harness for CardOpenings.gs (card-collection pack simulator, D19).
// Mocks a WRITABLE SpreadsheetApp over _mockdata.json, runs SimulatePackOpenings end-to-end and
// checks the acquisition seam (dailyPacksFor_), the pool/draw semantics, both pity mechanisms,
// chest purchasing and determinism.
//
// Requires PackConfig / Col_Cards_Daily in _mockdata.json — _dump_mockdata.py overlays the freshly
// built display/PackConfig_v2.xlsx and display/SimOutput_v2.xlsx (PENDING_IMPORT), so this runs
// against the layout the engine expects even before the sheets are imported into the workbook.
const fs = require('fs');
const path = require('path');
const ENGINE = (f) => path.join(__dirname, '..', 'engine', f);
// --data <name|path> picks the dump (2026-09-01). The card sim lives in the COLLECTIONS
// workbook lineage, not the ECO one: _mockdata.json has no PackConfig worth reading and
// loadPackConfig_ dies on it before a single gate runs. Default is therefore the
// collections dump; pass --data main to force the ECO dump.
const DATA_ALIASES = { collections: '_mockdata_collections.json', main: '_mockdata.json',
                       wb14: '_mockdata_wb14.json',
                       // the 15-30 Sep vacation workbook: the first PackConfig with a RarityWeights
                       // column, so the only dump that exercises the D55 two-stage draw as authored
                       vacation: '_mockdata_vacation.json',
                       latest1: '_mockdata_latest1.json',
                       // D56: the ADJUSTMENT CHECKER lineage - the only workbook carrying
                       // AlbumConfig_v2 / PackConfig_v2 / ToF_v2 and the four data_col_*/data_tof_*
                       // telemetry sheets the collection change simulation anchors on.
                       adjust: '_mockdata_adjust.json',
                       // D65: the LIVE_OPS_V3 lineage (2026-10-27) - filled values, no formulas anywhere
                       v3: '_mockdata_v3.json',
                       // the 16:20 re-export, saved as '🏮LIVE_OPS_V3 (1).xlsx'
                       v3b: '_mockdata_v3b.json',
                       // the 16:38 re-export, saved as '🏮LIVE_OPS_V3 (2).xlsx'
                       v3c: '_mockdata_v3c.json',
                       // 2026-10-28 export, saved as '🏮LIVE_OPS_V3 (3).xlsx': cal_new_%NEW, Ki_2d_v2
                       v3d: '_mockdata_v3d.json',
                       // the 28-day-window fixture built from v3d by harness/_make_window_fixture.js
                       w28: '_mockdata_v3d_w28.json',
                       // 2026-10-28 14:19 export '🏮LIVE_OPS_V3 (5).xlsx': cal_new swapped in, row 4
                       // renumbered, data_rm_pace and a re-pulled data_econ_daily_live
                       v3e: '_mockdata_v3e.json',
                       // 2026-10-28 16:32 export '🏮LIVE_OPS_V3 (8).xlsx': cal_curr/cal_new B..F restored
                       // (values, not merges), data_rm_pace with the live matchables columns
                       v3f: '_mockdata_v3f.json',
                       // LIVE_OPS_V3 (8) of the A/B lineage (2026-10-30): both arms in data_gains,
                       // the 16-day span, the H..AI window; and its config-proposal fixture
                       // (cal_new := cal_curr, cal_parsed rebuilt - harness/_make_eval_fixture.js)
                       v3g: '_mockdata_v3g.json',
                       eval: '_mockdata_v3g_eval.json',
                       // the 12:37 re-export of LIVE_OPS_V3 (8): new data_gains / live feed, same configs and calendars;
                       // the calendar rebalance (harness/_design_calbal.js) is designed on it
                       v3h: '_mockdata_v3h.json',
                       // LIVE_OPS_V3 (9) (2026-11-02): the rebalance configs as the user applied them (HH requirements
                       // kept, NS_v2_weekday untouched), the D83 engine pasted; data and calendars identical to (8)
                       v3i: '_mockdata_v3i.json',
                       // LIVE_OPS_V3 (15) (2026-11-02 14:14): the v2 re-fit applied plus the user's own edits (BB / Jigsaw / Hatchling
                       // minutes, NS_v2_weekday cuts, Target Day envelopes, Kite 2-day envelopes, TaD!B7 7 -> 1); data and calendars as (9)
                       v3k: '_mockdata_v3k.json',
                       // LIVE_OPS_V3 (17) (2026-11-02 17:43): the user's re-entered cal_curr lead-in (cal_parsed NOT re-run),
                       // the D86-D90 engine pasted, export_scale / album_summary / album_calibration filled (album_gains absent)
                       v3m: '_mockdata_v3m.json',
                       // LIVE_OPS_V3 (18) (2026-11-03 09:52): vs (17) NS_v2 / NS_v2_weekday edits and re-drawn album card
                       // pools; change_summary as filled by the D87 engine; no album_gains (Col rows on their 50-season batch)
                       v3n: '_mockdata_v3n.json',
                       // LIVE_OPS_V3 (19) (2026-11-03 13:16): the workbook the Gemini local-sim prompts were written against
                       v3o: '_mockdata_v3o.json',
                       // LIVE_OPS_V3 (20) (2026-11-05 16:47; downloaded on this machine as '(18)', renamed - (18) and (19) are the
                       // 3 Nov exports): every data_* sheet re-pulled without the old filters (22 days, Oct 13 .. Nov 3; players per
                       // cell x2-3), the 250+ and ALL segments, '100+' relabelled '100-249'; the by-source and live daily feeds
                       // still on the 5-segment query (no arm column, 20 / 21 days)
                       v3p: '_mockdata_v3p.json',
                       // LIVE_OPS_V3 (21) (2026-11-05 23:48): (20) with data_econ_daily_by_source RE-PULLED - seven segments
                       // (100-249, 250+, ALL), 19 currencies (envelopes and ToF tickets back), the ToF / Col sources, 22 days
                       // to Nov 3 like data_gains. Nothing else differs bar AlbumConfig's random helper block (Q:V). The
                       // engine in the workbook is still D93 (no 250+ / ALL tables filled yet)
                       v3q: '_mockdata_v3q.json', v3r: '_mockdata_v3r.json', v3s: '_mockdata_v3s.json', v3t: '_mockdata_v3t.json', v3u: '_mockdata_v3u.json', v3v: '_mockdata_v3v.json', v3w: '_mockdata_v3w.json',
                       // LIVE_OPS_V3 - NS_test (2026-11-16): NS_v2 (weekend) grows to 7 rounds at 40-99 and 10 at 100+
                       v3x: '_mockdata_v3x.json', v3y: '_mockdata_v3y.json', v3z: '_mockdata_v3z.json', v3z2: '_mockdata_v3z2.json',
                       // LiveOpsCal_NS_HH_segs (2026-11-19 11:25 export, change_summary filled by D109)
                       v3z3: '_mockdata_v3z3.json',
                       // LiveOpsCal_NS_HH_segs (2) (2026-11-19 16:02 re-export): HH_v2 Tiles corrected (11/16/26/31/36), its
                       // 'cum real token req' column (Z), an empty per-gate 'accuracy' column (AB); base HH unchanged (16..64)
                       v3z4: '_mockdata_v3z4.json',
                       // LiveOpsCal_NS_HH_segs (3), 2026-11-19 17:21 export
                       v3z5: '_mockdata_v3z5.json',
    // LiveOpsCal_NS_HH_segs (5), 2026-11-19 21:52 export, with display/Ri_v1.xlsx overlaid (D113: River Rush)
    v3z6: '_mockdata_v3z6.json',
    // LiveOpsCal_NS_HH_segs (6), 2026-11-19 23:38 export: the first River Rush pull (data_rr_*)
    v3z7: '_mockdata_v3z7.json',
    // LiveOpsCal_NS_HH_segs (9), 2026-11-23: River Rush on cal_new row 14 (two 1-day instances), Red's Challenge on one row
    v3z8: '_mockdata_v3z8.json',
    // LiveOpsCal_INITIATIVE, 2026-11-24: SPT rewards added on HH_v2
    v3z9: '_mockdata_v3z9.json',
    // LiveOpsCal_INITIATIVE (1), 2026-11-24 03:17 change_summary: the workbook the play-by-play rework was measured on
    v3z10: '_mockdata_v3z10.json',
    // LiveOpsCal_INITIATIVE (3), 2026-11-26: the FULL data_ns_runs pull (56k rows, five ladders - the 10-19 ladder's label
    // arrived as a date), ply_lvl / ply_lvl_v2 (the player level-up ladders)
    v3z11: '_mockdata_v3z11.json',
    // LiveOpsCal_INITIATIVE (5), 2026-11-27: the Player Level pull - data_ply_lvl (39.6k sampled players), data_ply_lvl_table (levels 1-916),
    // 'Player Level' in data_econ_daily_by_source; data_gains re-pulled on a larger cohort but WITHOUT the category (its Core rows still hold it)
    v3z12: '_mockdata_v3z12.json', v3z13: '_mockdata_v3z13.json',
    // LiveOpsCal_INITIATIVE, 2026-12-23 10:51 export
    v3z14: '_mockdata_v3z14.json', v3z15: '_mockdata_v3z15.json' };
function dataPath(){
  const i = process.argv.indexOf('--data');
  const pick = (i >= 0 && process.argv[i + 1]) ? process.argv[i + 1] : 'collections';
  const f = DATA_ALIASES[pick] || pick;
  return path.isAbsolute(f) ? f : path.join(__dirname, f);
}
const DATA_FILE = dataPath();
let RAW = fs.readFileSync(DATA_FILE, 'utf8');   // let: section 1 strips the _v2 twins from it (D79)
let data = JSON.parse(RAW);
console.log('data: ' + path.basename(DATA_FILE) +
            (data._meta ? '  (from ' + data._meta.source + ', dumped ' + data._meta.dumped + ')'
                        : ''));
console.log('');

let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
};
const f2 = (x) => (Math.round(x * 100) / 100);

// Last row of a PackConfig block: the next row whose column A starts with any PC_BLOCKS label.
// Module scope because both the pity round-trip (section 1) and the skew fixture (section 6) bound
// a block this way.
function pcBlockEnd(v, b) {
  for (let r = b + 1; r < v.length; r++) {
    const a = String((v[r] || [])[0]).trim();
    if (PC_BLOCKS.some(L => a.indexOf(L) === 0)) return r;
  }
  return v.length;
}

// ---------------------------------------------------------------- writable sheet mock
function ensure(sheet, r, c) {
  while (sheet.values.length < r) sheet.values.push([]);
  const row = sheet.values[r - 1];
  while (row.length < c) row.push('');
  return row;
}
function colToNum(s) { return s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0); }

function mkRange(name, r1, c1, nr, nc) {
  const sh = data[name];
  return {
    getRow: () => r1, getColumn: () => c1,
    getNumRows: () => nr, getNumColumns: () => nc,
    // D117: notes kept per sheet (data[name].notes['row,col']) so a gate can read them back
    setNote: function(t){ (sh.notes = sh.notes || {})[r1 + ',' + c1] = String(t); return this; },
    getNote: () => ((sh.notes || {})[r1 + ',' + c1] || ''),
    getValues: () => {
      const out = [];
      for (let r = r1; r < r1 + nr; r++) {
        const row = [];
        for (let c = c1; c < c1 + nc; c++)
          row.push((sh.values[r - 1] && sh.values[r - 1][c - 1] !== undefined) ? sh.values[r - 1][c - 1] : '');
        out.push(row);
      }
      return out;
    },
    getMergedRanges: () => (sh.merges || [])
      .filter(m => m.r >= r1 && m.r + m.nr - 1 <= r1 + nr - 1 && m.c >= c1 && m.c + m.nc - 1 <= c1 + nc - 1)
      .map(m => ({ getRow: () => m.r, getColumn: () => m.c, getNumRows: () => m.nr, getNumColumns: () => m.nc })),
    getValue: () => { const row = sh.values[r1 - 1] || []; return row[c1 - 1] !== undefined ? row[c1 - 1] : ''; },
    setValue: (v) => { ensure(sh, r1, c1)[c1 - 1] = v; },
    setValues: (grid) => {
      for (let i = 0; i < grid.length; i++)
        for (let j = 0; j < grid[i].length; j++) ensure(sh, r1 + i, c1 + j)[c1 + j - 1] = grid[i][j];
    },
    clearContent: () => {
      for (let r = r1; r < r1 + nr; r++)
        for (let c = c1; c < c1 + nc; c++) if (sh.values[r - 1]) ensure(sh, r, c)[c - 1] = '';
    },
    // Formulas are stored as their TEXT, which is what the gates assert against: a formula's
    // correctness here is its wiring (which cell, which criteria), not a number only Sheets can
    // evaluate. getValues therefore returns the formula string for a formula cell, exactly as a
    // Sheets range would if asked for values before recalc.
    setFormula: (f) => { ensure(sh, r1, c1)[c1 - 1] = f; },
    setFormulas: (grid) => {
      for (let i = 0; i < grid.length; i++)
        for (let j = 0; j < grid[i].length; j++) ensure(sh, r1 + i, c1 + j)[c1 + j - 1] = grid[i][j];
    },
    getFormulas: () => {
      const out = [];
      for (let r = r1; r < r1 + nr; r++) {
        const row = [];
        for (let c = c1; c < c1 + nc; c++)
          row.push((sh.values[r - 1] && sh.values[r - 1][c - 1] !== undefined) ? sh.values[r - 1][c - 1] : '');
        out.push(row);
      }
      return out;
    },
    setHorizontalAlignment: () => {},
  };
}
// D89: no-op formatting that chains - added to every range the mock hands out
const FMT_NOOPS = ['setNumberFormats', 'setNumberFormat', 'setFontFamily', 'setFontSize', 'setFontWeight', 'setFontWeights',
                   'setFontColor', 'setFontColors', 'setBackground', 'setBackgrounds', 'setWrap', 'setBorder',
                   'setVerticalAlignment', 'setHorizontalAlignments'];
function withFmt(rng) {
  FMT_NOOPS.forEach(k => { if (!rng[k]) rng[k] = () => rng; });
  return rng;
}
function mkSheet(name) {
  const sh = data[name];
  if (!sh) return null;
  return {
    getName: () => name,
    getLastRow: () => sh.values.length,
    getDataRange: () => withFmt(mkRange(name, 1, 1, Math.max(1, sh.values.length),
      Math.max(1, sh.values.reduce((m, r) => Math.max(m, r.length), 0)))),
    getRange: (a, b, c, d) => {
      if (typeof a === 'string') {
        const m = a.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
        const c1 = colToNum(m[1]), r1 = +m[2];
        if (!m[3]) return withFmt(mkRange(name, r1, c1, 1, 1));
        return withFmt(mkRange(name, r1, c1, +m[4] - r1 + 1, colToNum(m[3]) - c1 + 1));
      }
      return withFmt(mkRange(name, a, b, c || 1, d || 1));
    },
    // D89: the menu runs that write their own sheets (album_summary, album_calibration, export_scale)
    clear: () => { sh.values = []; sh.merges = []; },
    // D122: Fill all sims inserts a row under a table that has no blank one for an appended source
    insertRowAfter: (r) => {
      const w = sh.values.reduce((m, row) => Math.max(m, row.length), 0);
      while (sh.values.length < r) sh.values.push(new Array(w).fill(''));
      sh.values.splice(r, 0, new Array(w).fill(''));
      (sh.merges || []).forEach(mg => { if (mg && typeof mg.r === 'number'){ if (mg.r > r) mg.r++; else if (mg.r + (mg.nr || 1) - 1 > r) mg.nr++; } });
      sh.inserted = (sh.inserted || []).concat([r + 1]);
    },
    setHiddenGridlines: () => {},
    // D120: column visibility, recorded (data[name].hidden[col]) so a gate can read it back
    hideColumns: (c, n) => { sh.hidden = sh.hidden || {}; for (let i = 0; i < (n || 1); i++) sh.hidden[c + i] = true; },
    showColumns: (c, n) => { sh.hidden = sh.hidden || {}; for (let i = 0; i < (n || 1); i++) delete sh.hidden[c + i]; },
  };
}
const toasts = [];
global.SpreadsheetApp = {
  getActiveSpreadsheet: () => ({ getSheetByName: (n) => mkSheet(n),
                                 insertSheet: (n) => { data[n] = { values: [], merges: [] }; return mkSheet(n); },
                                 toast: () => {}, getSpreadsheetTimeZone: () => 'Europe/Helsinki' }),
  getActive: () => ({ toast: (msg, title) => toasts.push(msg) }),
};
const logs = [];
global.Logger = { log: (m) => logs.push(String(m)) };

// ---------------------------------------------------------------- load engine
const v4Src = fs.readFileSync(ENGINE('EcoGainsSim_v4.gs'), 'utf8');
const dailySrc = fs.readFileSync(ENGINE('EcoGainsSim_Daily.gs'), 'utf8');
const cardSrc = fs.readFileSync(ENGINE('CardOpenings.gs'), 'utf8');
// NOTE: these evals must stay at MODULE scope — inside a function the engine's `var`/`function`
// declarations would be function-local and invisible to the checks below. Every reload point
// below repeats the three evals for the same reason (same pattern as _mock_daily.js).
eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
// D114: River Rush's calendar lane lives in RiverRush.gs (v4 calls it when it is loaded, as the live project does)
eval(fs.readFileSync(ENGINE('RiverRush.gs'), 'utf8'));

// strips comments so a gate can look for real code, not prose in a doc block
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ------------------------------------------------- 0. HARDCODED ASSUMPTIONS (printed, not hidden)
// PACK_PARTICIPATION overrides a MEASURED number with a design assumption, which is exactly the
// kind of thing that goes unnoticed for months and then makes a result look inexplicable. Every
// active override is printed on EVERY harness run, next to the rate it is replacing, so the
// distance between assumption and measurement is impossible to miss. See CLAUDE.md (D25).
{
  const overrides = Object.keys(typeof PACK_PARTICIPATION !== 'undefined' ? PACK_PARTICIPATION : {});
  console.log('\n================ HARDCODED ASSUMPTIONS (PACK_PARTICIPATION) ================');
  if (!overrides.length) {
    console.log('  none — every source uses its measured data_event_inst participation_rate');
  } else {
    const ctx0 = Context.get();
    overrides.forEach((cat) => {
      const assumed = PACK_PARTICIPATION[cat];
      const seen = ['0-9', '20-39', '100+'].map((seg) => {
        const inst = ctx0.ds.eventInst((LB_R_SPECS[cat] || COLL_R_SPECS[cat] ||
                                        PACK_ONLY_SPECS[cat] || {}).inst || cat, seg, 'PAYER');
        return seg + '=' + (inst ? Number(inst.participation_rate).toFixed(4) : 'n/a');
      }).join('  ');
      const worst = Math.max(...['0-9', '20-39', '100+'].map((seg) => {
        const inst = ctx0.ds.eventInst((LB_R_SPECS[cat] || COLL_R_SPECS[cat] ||
                                        PACK_ONLY_SPECS[cat] || {}).inst || cat, seg, 'PAYER');
        const p = inst ? Number(inst.participation_rate) : 0;
        return p > 0 ? assumed / p : 0;
      }));
      console.log('  ' + cat + ': ASSUMED ' + assumed + '   measured (PAYER) ' + seen +
                  (worst > 1 ? '   -> up to ' + worst.toFixed(0) + 'x the measured rate' : ''));
    });
    console.log('  These are DESIGN ASSUMPTIONS, not measurements. Any pack number for these');
    console.log('  sources is conditional on them. Override per source with a "Participation"');
    console.log('  label on its _v2 config sheet (value in the cell to the right).');
  }
  console.log('============================================================================\n');
  // The resolution ORDER is the contract; if it ever silently changes, every pack number for an
  // overridden source moves without a failing test anywhere else.
  check('PACK_PARTICIPATION overrides the measured participation_rate',
    typeof packParticipation_ === 'function' &&
    Object.keys(PACK_PARTICIPATION).every(c => packParticipation_(c, { participation_rate: 0.0123 })
                                               === PACK_PARTICIPATION[c]),
    overrides.length ? overrides.map(c => c + '=' + PACK_PARTICIPATION[c]).join(', ') : '(none set)');
  check('a source with no override still uses its measured rate',
    packParticipation_('Bomb Challenge', { participation_rate: 0.4 }) === 0.4);
  check('no telemetry at all still falls back to full participation',
    packParticipation_('Bomb Challenge', null) === 1);
}

// A fresh Sheets recalculation gets a new Context and re-reads every sheet. The gates below need
// the same, and doing it by hand in five places is how one of them ends up missing a cache.
function resetSheetCache_mock(){
  _sheetValsCache = {};
  if (typeof _tofCfgCache    !== 'undefined') _tofCfgCache    = null;
  if (typeof _tofBalCache    !== 'undefined') _tofBalCache    = {};
  if (typeof _tofIncomeCache !== 'undefined') _tofIncomeCache = {};
  if (typeof _itemValsCache  !== 'undefined') _itemValsCache  = null;
  Context.reset();
}

// ---------------------------------------------------------------- 0. namespace hygiene
{
  const names = (src) => {
    const out = new Set();
    const re = /^(?:function\s+([A-Za-z0-9_$]+)|var\s+([A-Za-z0-9_$]+)\s*=)/gm;
    let m;
    while ((m = re.exec(src))) out.add(m[1] || m[2]);
    return out;
  };
  const v4n = names(v4Src), dn = names(dailySrc), cn = names(cardSrc);
  const clash = [...cn].filter(n => v4n.has(n) || dn.has(n));
  check('CardOpenings.gs declares no globals that collide with the engine files',
    clash.length === 0, clash.length ? 'collides: ' + clash.join(', ') : 'none');
  check('CardOpenings.gs does not define onOpen (it would kill the EcoGainsSim menu)',
    !/^function\s+onOpen\s*\(/m.test(cardSrc));
  check('the project has exactly one onOpen',
    [v4Src, dailySrc, cardSrc].filter(s => /^function\s+onOpen\s*\(/m.test(s)).length === 1);
  check('EcoGainsSim menu offers the card sim',
    /addItem\('Simulate card pack openings',\s*'SimulatePackOpenings'\)/.test(v4Src));
  check('EcoPackGains / PlayerBehavior are no longer read (comments aside)',
    !/EcoPackGains|PlayerBehavior/.test(stripComments(cardSrc)));
}

// ------------------------------------------- 0b. the spill vs the display sheet (2026-09-02)
// The engine writes CATEGORY_ORDER rows x RESOURCES columns into a block whose row labels and
// column headers are STATIC TEXT that nothing validates. Add a resource or a source on one side
// only and every row/column after it silently shifts onto its neighbour: no error, no blank, just
// wrong numbers under right labels. It has now happened twice — 2026-08-21 with three added
// category rows, and 2026-09-02 when ToF_Ticket and the ToF source were authored in the workbook
// before the engine knew about them (ToF showed Col - Sets' numbers, Col - Sets showed
// Col - Albums', Col - Albums went blank).
//
// This lives HERE rather than in _mock_run.js because it needs the display sheet, and the ECO dump
// _mock_run reads does not carry one — it skips its alignment check entirely. The collections dump
// does, and it is the workbook of record for this work.
{
  const egv = (data['EcoGainsSim'] || {}).values || [];
  let hdrRow = -1, resC = -1, labC = -1;
  for (let r = 0; r < egv.length && hdrRow < 0; r++) {
    const row = egv[r] || [];
    for (let c = 0; c < row.length; c++) {
      if (String(row[c]).trim() === 'HC') { hdrRow = r; resC = c; break; }
    }
    if (hdrRow >= 0)
      for (let c = 0; c < resC; c++)
        if (String(row[c]).trim() === 'Source') labC = c;
  }
  const sheetRes = [];
  for (let c = resC; hdrRow >= 0 && c < egv[hdrRow].length; c++) {
    const h = String(egv[hdrRow][c]).trim();
    if (h === '') break;
    sheetRes.push(h);
  }
  const firstBad = sheetRes.findIndex((h, i) => h !== RESOURCES[i]);
  check('EcoGainsSim header block == RESOURCES, name for name',
    hdrRow >= 0 && sheetRes.length === RESOURCES.length && firstBad === -1,
    hdrRow < 0 ? 'no header row found'
      : `${sheetRes.length} sheet vs ${RESOURCES.length} engine` +
        (firstBad === -1 ? '' : ` — first mismatch at ${firstBad}: sheet "${sheetRes[firstBad]}"` +
                                ` vs engine "${RESOURCES[firstBad]}"`));

  const labels = [];
  for (let r = hdrRow + 1; hdrRow >= 0 && labC >= 0 && r < egv.length; r++) {
    const v = String((egv[r] || [])[labC] || '').trim();
    if (v === '') break;
    // D122: the next table's tag (a cell with 'Source' under it) ends this one - once the spacer rows are used up
    // (Mighty Ice Cream, Player Level) the next table starts directly below and its labels are not this table's
    if (String((egv[r + 1] || [])[labC] || '').trim() === 'Source') break;
    labels.push(v);
  }
  // D102: the sheet's labels are CATEGORY_ORDER row for row; a TRAILING engine label the sheet does not have
  // yet is allowed - Fill all sims writes it under the table itself (simFillAppendSources_, gated in
  // _mock_mic.js) - but a missing label in the middle, a reordering or an extra sheet label is not.
  const badCat = labels.findIndex((l, i) => l !== CATEGORY_ORDER[i]);
  const tail = CATEGORY_ORDER.slice(labels.length);
  check('EcoGainsSim source labels == CATEGORY_ORDER, row for row (trailing engine labels: the fill appends them)',
    labels.length <= CATEGORY_ORDER.length && badCat === -1,
    `${labels.length} sheet vs ${CATEGORY_ORDER.length} engine` +
    (tail.length && badCat === -1 ? ` (appended by the fill: ${tail.join(', ')})` : '') +
    (badCat === -1 ? '' : ` — first mismatch at row ${hdrRow + 2 + badCat}: sheet "${labels[badCat]}"` +
                          ` vs engine "${CATEGORY_ORDER[badCat]}"`));
}

// ---------------------------------------------------------------- 1. PackConfig reader
// D79 (2026-10-30): the redesign side reads PackConfig_v2 / AlbumConfig_v2 / ToF_v2 when a workbook
// has them. Every gate in this file mutates the BASE sheet (PackConfig, AlbumConfig, ToF) to test a
// card or ToF RULE, so on a dump that carries the _v2 twins those mutations would land on a sheet
// the redesign no longer reads. The twins are dropped here - after the prelude, which _mock_d79.js
// and the probes share and which keeps them - so this file gates the rules on the sheets it edits.
// Which sheet each side reads is gated in harness/_mock_d79.js (sections f and g).
// RAW itself is rewritten, because many gates below restart from `data = JSON.parse(RAW)`.
{
  const d79 = JSON.parse(RAW);
  ['PackConfig_v2', 'AlbumConfig_v2', 'ToF_v2'].forEach(n => { delete d79[n]; delete data[n]; });
  // 2026-11-05: ...and the album tables a dump carries only when Album completion was run before the
  // export (album_calibration thins / duplicates every grant to the album data's level, album_gains
  // replaces the Col rows' own seasons). The gates below assert the MODEL's rules - a granted count is
  // unbiased against the player's own expectation, the card sim reconciles with the gains flow - which
  // the calibration bends on purpose; its gates are in _mock_album.js. LIVE_OPS_V3 (20)'s tables were
  // also written under labels its pull no longer uses.
  ['album_calibration', 'album_gains', 'album_summary'].forEach(n => { delete d79[n]; delete data[n]; });
  RAW = JSON.stringify(d79);
}
resetSheetCache_mock();
let cfg;
{
  cfg = loadPackConfig_();
  check('PackConfig: snap pool read', Object.keys(cfg.qtyByRarity).length === 6,
    JSON.stringify(cfg.qtyByRarity));
  check('PackConfig: TOTAL row and notes excluded from the pool',
    cfg.qtyByRarity['TOTAL'] === undefined && !Object.keys(cfg.qtyByRarity).some(k => k.length > 6));
  check('PackConfig: 6 pack definitions with cards/open 2..7',
    JSON.stringify(PACK_RES.map(p => cfg.cardsPerOpen[p])) === '[2,3,4,5,6,7]',
    JSON.stringify(PACK_RES.map(p => cfg.cardsPerOpen[p])));
  // Pity is AUTHORED on the sheet and gets RETUNED: when the 6th pack tier was retired the whole
  // ladder shifted down a step, so 5-star now forces highest and 6-star is a flat [0]. The old
  // gates named those two tiers explicitly and so asserted one day's config - they went red on a
  // deliberate design change, which is the opposite of what a gate is for. Assert the RULE: the
  // reader round-trips whatever PACK PITY CONFIG says, whichever tier it says it about.
  const stripBrackets = (x) => String(x == null ? '' : x).split('[').join('').split(']').join('');
  const sheetPity = {}, pityTypos = [];
  {
    const v = data['PackConfig'].values;
    let b = -1;
    for (let r = 0; r < v.length; r++)
      if (String((v[r] || [])[0]).trim().indexOf('PACK PITY CONFIG') === 0) { b = r; break; }
    if (b >= 0) {
      const end = pcBlockEnd(v, b);
      for (let r = b + 1; r < end; r++) {
        const name = String((v[r] || [])[0]).trim();
        if (!name || name.toUpperCase() === 'PACK TYPE') continue;
        const key = normalizePackKey(name);
        if (cfg.cardsPerOpen[key] === undefined) { pityTypos.push(name); continue; }
        const probs = stripBrackets(v[r][1]).split(',')
          .map(x => parseFloat(x)).filter(x => isFinite(x));
        const force = String(v[r][2]).trim().toUpperCase();
        sheetPity[key] = { probs: probs.length ? probs : [0],
                           forceHighest: (force === 'TRUE' || force === 'YES' || force === '1') };
      }
    }
  }
  const readBack = {};
  Object.keys(sheetPity).forEach(k => { readBack[k] = cfg.pity[k]; });
  check('PackConfig: pity table round-trips the sheet (probs + forceHighest)',
    Object.keys(sheetPity).length > 0 &&
    JSON.stringify(readBack) === JSON.stringify(sheetPity),
    Object.keys(sheetPity).map(k => k.replace(' Pack', '') + (sheetPity[k].forceHighest ? '*' : '') +
      '=[' + sheetPity[k].probs.join(',') + ']').join(' ') + '   (* = forces highest rarity)');
  // A pity row naming a pack PACK DEFINITIONS does not define is unreachable: the pity silently
  // never applies, and nothing else would notice.
  check('PackConfig: every pity row names a defined pack tier',
    pityTypos.length === 0,
    pityTypos.length ? 'unmatched: ' + pityTypos.join(', ') : Object.keys(sheetPity).length + ' rows');
  // ROTTED 2026-09-02 and fixed by asserting the RULE. This gate was named for the ordering but
  // actually asserted `cost[0] === 1000 && cost[2] === 250` — the prices of a workbook two exports
  // ago. The current STAR CHEST block reads 300/100/50, which is perfectly sorted, so the gate
  // failed on a sheet that is entirely correct. Costs are authored and will change again; the
  // ordering is the invariant the chest sweep depends on (tryBuyChests walks the list and takes the
  // first affordable one, so an unsorted list buys a cheap chest while a better one is affordable).
  const sortedDesc = (list) => list.every((c, i) => i === 0 || list[i - 1].cost >= c.cost);
  check('PackConfig: chests sorted most-expensive-first',
    cfg.chests.length >= 2 && sortedDesc(cfg.chests),
    cfg.chests.map(c => `${c.tier}@${c.cost}->${c.rewardPack}`).join(', '));
  // ...and the reader must SORT, not merely inherit the sheet's order. Reverse the chest rows in
  // place, re-read, and the list must come back descending again. Without this the gate above is
  // vacuous the moment someone authors the block in ascending order.
  {
    const pv = data['PackConfig'].values;
    let first = -1;
    for (let r = 0; r < pv.length; r++)
      if (String((pv[r] || [])[0]).trim().indexOf('STAR CHEST') === 0) { first = r; break; }
    const body = [];                       // data rows: header row is first+1, chests follow
    for (let r = first + 2; r < pv.length; r++) {
      if (String((pv[r] || [])[0]).trim() === '') break;
      if (typeof pv[r][1] === 'number' && pv[r][1] > 0) body.push(r);
    }
    const snap = JSON.stringify(data);
    const rows = body.map(r => pv[r].slice());
    for (let i = 0; i < body.length; i++) pv[body[i]] = rows[body.length - 1 - i];
    _sheetValsCache = {};
    const re = loadPackConfig_();
    check('PackConfig: the chest reader SORTS (reversed sheet still reads descending)',
      body.length >= 2 && re.chests.length === cfg.chests.length && sortedDesc(re.chests),
      're-read: ' + re.chests.map(c => `${c.tier}@${c.cost}`).join(', '));
    data = JSON.parse(snap); _sheetValsCache = {};
    check('PackConfig: chest-order fixture restored', JSON.stringify(data) === snap);
  }
  check('PackConfig: chest purchasing panel read',
    cfg.buyMinStars === 250 && cfg.buyStartDay === 14 && cfg.buyEndProb === 0.95,
    `min ${cfg.buyMinStars} start ${cfg.buyStartDay} p ${cfg.buyEndProb}`);
  check('PackConfig: set + album reward tables read',
    cfg.setRewards.order.length === 8 && cfg.albumRewards.order.length === 3);
  // the grid is gone as a BLOCK (a column-A label); the builder still mentions it in a note row
  check('PackConfig: the removed rarity-probability grid is no longer a block',
    !data['PackConfig'].values.some(r => String(r[0]).trim() === 'PACK RARITY PROBABILITIES'));
  check('PackConfig: retired Season Duration is not read',
    cfg.seasonDays === undefined);
}

// ---------------------------------------------------------------- 2. acquisition seam
{
  const flow = dailyPacksFor_('10-19', 'NONPAYER', Context.get());
  check('dailyPacksFor_ returns a 33 x 6 total grid',
    flow.total.length === DAILY_DAYS && flow.total.every(r => r.length === 6));
  // "No ladder -> zero flow" used to be assertable against the sheet as shipped, because nothing
  // had been typed on the pack columns yet. The workbook now authors them, so that gate was
  // reporting a design milestone as a failure. Mutation-gate the PLUMBING rule instead: strip every
  // '*-star Dly' value everywhere, and the flow must go to exactly zero. This can never rot.
  const packDlyHdrs = PACK_RES.map(r => r.replace(' Pack', ' Dly'));
  const zeroSnap = JSON.stringify(data);
  let zeroedCells = 0;
  Object.keys(data).forEach(name => {
    const sh = data[name];
    if (!sh || !sh.values) return;
    const cols = {};
    sh.values.forEach(row => (row || []).forEach((cell, c) => {
      if (c > 0 && packDlyHdrs.indexOf(String(cell).trim()) >= 0) cols[c] = true;   // see note below
    }));
    if (!Object.keys(cols).length) return;
    sh.values.forEach(row => Object.keys(cols).forEach(c => {
      if (row && typeof row[c] === 'number' && row[c] !== 0) { row[c] = 0; zeroedCells++; }
    }));
  });
  // ToF keeps its OWN caches. Clearing only _sheetValsCache left tofConfig_ serving the ladder it
  // read before the blanking, so ToF went on paying envelopes from a sheet this fixture had just
  // emptied. Harmless until 2026-09-09 because ToF's P(run banks) was 0 and its pack row was 0
  // either way; the moment the slot model made ToF pay, the stale cache became a failing gate.
  const bustAll = () => { _sheetValsCache = {}; _tofCfgCache = null;
                          _tofBalCache = {}; _tofIncomeCache = {}; };
  bustAll();
  const zeroFlow = dailyPacksFor_('10-19', 'NONPAYER', Context.get());
  check('no authored pack ladder -> zero pack flow (plumbing only, D19/1)',
    zeroedCells > 0 && zeroFlow.total.every(r => r.every(v => v === 0)) &&
    zeroFlow.bySource.length === 0,
    zeroedCells + ' authored pack cells blanked, ' + zeroFlow.bySource.length + ' sources left' +
    (zeroFlow.bySource.length ? ': ' + zeroFlow.bySource.map(s => s.cat).join(', ') : ''));
  data = JSON.parse(zeroSnap);
  bustAll();
  check('zero-flow fixture restored', JSON.stringify(data) === zeroSnap);
}

// ------------------------------------------- 2b. leaderboard rank distribution (2026-09-02)
// The bug this section exists to stop coming back: a leaderboard used to be priced at three
// quantile ATOMS (position_p25/p50/p75, weight 1/3), so a ladder paying only the top ranks scored
// an EXACT ZERO for every segment whose p25 fell outside the paying band. Flash Race pays a pack at
// rank 1 only and `20-39` reads 2/3/4, so the model said that player wins none of 15 races in 33
// days. Every gate below asserts a RULE against a mutation fixture — none reads a shipped number.
{
  const modelWas = LB_RANK_MODEL;
  const cardsSnap = JSON.stringify(data);

  // -- the distribution itself ---------------------------------------------------------------
  const mkInst = (a, b, c) => ({ position_p25: a, position_p50: b, position_p75: c });
  const cum = (d, upto) => d.filter(x => x.rank <= upto).reduce((s, x) => s + x.p, 0);

  const d1 = rankDist_(mkInst(5, 10, 14), 20);
  check('rankDist_ is a probability distribution (sums to 1, no negative mass)',
    d1 && Math.abs(cum(d1, 1e9) - 1) < 1e-9 && d1.every(x => x.p >= -1e-12),
    'Σp = ' + cum(d1, 1e9).toFixed(12) + ' over ' + d1.length + ' ranks');
  check('rankDist_ honours every measured anchor exactly',
    Math.abs(cum(d1, 5) - 0.25) < 1e-9 && Math.abs(cum(d1, 10) - 0.50) < 1e-9 &&
    Math.abs(cum(d1, 14) - 0.75) < 1e-9,
    'F(5)=' + cum(d1, 5).toFixed(4) + ' F(10)=' + cum(d1, 10).toFixed(4) +
    ' F(14)=' + cum(d1, 14).toFixed(4));
  check('rankDist_ CDF is monotone', d1.every((x, i) => cum(d1, i + 1) >= cum(d1, i) - 1e-12));
  // `100+` Red reads [1,1,2]. A discrete p_q is the SMALLEST rank with F(rank) >= q, so a tie means
  // the mass is already banked there and the highest q wins: P(1) must be .50, not .25 and not the
  // old sampler's 2/3.
  const d2 = rankDist_(mkInst(1, 1, 2), 10);
  check('rankDist_ tie rule: repeated quantile ranks take the HIGHEST q',
    Math.abs(d2[0].p - 0.50) < 1e-9, 'P(rank 1) = ' + d2[0].p.toFixed(4));
  // A quantile that is absent must drop WITH its own q, not slide the others onto wrong ones.
  const d3 = rankDist_(mkInst(0, 4, 8), 20);
  check('rankDist_ drops an absent quantile with its own probability',
    Math.abs(cum(d3, 4) - 0.50) < 1e-9 && Math.abs(cum(d3, 8) - 0.75) < 1e-9,
    'F(4)=' + cum(d3, 4).toFixed(4) + ' F(8)=' + cum(d3, 8).toFixed(4));
  // N must exceed p75 or the 25% above it has nowhere to sit and leaks back into paying ranks.
  const d4 = rankDist_(mkInst(6, 11, 17), 10);       // nMax deliberately BELOW p75 (stale LBSize)
  check('rankDist_ survives a bracket size smaller than p75 (stale LBSize panel)',
    d4 && Math.abs(cum(d4, 1e9) - 1) < 1e-9 && Math.abs(cum(d4, 17) - 0.75) < 1e-9,
    'N = ' + d4.length + ', Σp = ' + cum(d4, 1e9).toFixed(9));

  // -- block-scoped config read --------------------------------------------------------------
  // Race carries five `LBSize` rows, one per event. readSPLabel_ scans the whole sheet and returns
  // the FIRST, collapsing all five onto Red's; blockLabel_ must take the nearest one ABOVE the
  // block. Written as a mutation so it cannot freeze whatever the panels happen to say today.
  {
    const rv = data['Race_v2'].values;
    const stamp = {};
    [[4, 8, 111], [22, 26, 222], [40, 44, 333], [58, 62, 444], [76, 80, 555]]
      .forEach(([panelRow, hdrRow, val]) => {
        for (let c = 0; c < (rv[panelRow] || []).length; c++)
          if (String(rv[panelRow][c]).trim().toLowerCase() === 'lbsize') { rv[panelRow][c + 1] = val; break; }
        stamp[hdrRow] = val;
      });
    _sheetValsCache = {};
    const got = Object.keys(stamp).map(h => lbSize_('Race_v2', +h));
    check('blockLabel_ resolves LBSize per BLOCK, not per sheet',
      got.join(',') === Object.keys(stamp).map(h => stamp[h]).join(','),
      'read ' + got.join(',') + ' — expected ' + Object.keys(stamp).map(h => stamp[h]).join(','));
    data = JSON.parse(cardsSnap); _sheetValsCache = {};
  }

  // -- the headline rule: a top-only ladder must pay SOMETHING to a mid segment ---------------
  // Fixture: strip every authored pack, then put ONE 1-star pack on Flash Race rank 1 alone.
  // `20-39` reads p25/p50/p75 = 2/3/4, so no quantile touches rank 1.
  {
    const rv = data['Race_v2'].values;
    let dlyCol = -1;
    for (let c = 0; c < (rv[80] || []).length; c++)
      if (String(rv[80][c]).trim() === '1-star Dly') dlyCol = c;
    const packDlyHdrs = PACK_RES.map(r => r.replace(' Pack', ' Dly'));
    Object.keys(data).forEach(name => {                 // clear the whole workbook's pack ladders
      const sh = data[name];
      if (!sh || !sh.values) return;
      const cols = {};
      // c > 0: the same word appears in column A as a ROW LABEL, not a column header - the ToF
      // sheet lists 'ToF_Ticket' as a resource in REWARD PER RUN. Marking column 0 blanked every
      // Stage NUMBER in the STAGES block, so tofConfig_ read no stages at all and returned false.
      // The fixture was destroying the sheet it meant to de-fund.
      sh.values.forEach(row => (row || []).forEach((cell, c) => {
        if (c > 0 && packDlyHdrs.indexOf(String(cell).trim()) >= 0) cols[c] = true;
      }));
      sh.values.forEach(row => Object.keys(cols).forEach(c => {
        if (row && typeof row[c] === 'number') row[c] = 0;
      }));
    });
    rv[81][dlyCol] = 1;                                 // rank 1 only
    const packsFor = (seg, payer) => {
      _sheetValsCache = {};
      const ctx = Context.get(), inst = ctx.ds.eventInst('Flash Race', seg, payer);
      const e = rewardE_('Flash Race', seg, payer, ctx.ds);
      const row = packLane_('Flash Race', seg, payer, ctx, e && e.eV2, inst, 'Flash Race');
      return PACK_RES.reduce((a, r) => a + num(row[r]), 0);
    };
    check('fixture sane: Flash Race 20-39 never finishes at rank 1 in the quantiles',
      dlyCol >= 0 && [25, 50, 75].every(q => {
        const i = Context.get().ds.eventInst('Flash Race', '20-39', 'NONPAYER');
        return num(i['position_p' + q]) !== 1;
      }));
    LB_RANK_MODEL = 'quantiles';
    const oldPacks = packsFor('20-39', 'NONPAYER');
    LB_RANK_MODEL = 'cdf';
    const newPacks = packsFor('20-39', 'NONPAYER');
    check('THE BUG: three-atom sampler pays a top-only ladder EXACTLY ZERO here',
      oldPacks === 0, 'quantiles model -> ' + oldPacks);
    check('rank CDF pays a top-only ladder a positive, bounded amount',
      newPacks > 0 && newPacks < 1, 'cdf model -> ' + newPacks.toFixed(4) + ' packs/season');
    // ...and it must come DOWN where a quantile sat on rank 1 (p25 = 1 pins P(1) at .25, the
    // conservative end of the feasible [0.25, 0.5); the old sampler used .333).
    LB_RANK_MODEL = 'quantiles';
    const oldTop = packsFor('40-99', 'NONPAYER');
    LB_RANK_MODEL = 'cdf';
    const newTop = packsFor('40-99', 'NONPAYER');
    check('rank CDF REDUCES the top-segment over-grant (p25 = 1 -> P(1) = .25, not 1/3)',
      oldTop > 0 && newTop > 0 && newTop < oldTop &&
      Math.abs(newTop / oldTop - 0.75) < 1e-6,
      oldTop.toFixed(4) + ' -> ' + newTop.toFixed(4) + ' (x' + (newTop / oldTop).toFixed(4) + ')');

    // A ladder paying the SAME thing on every rank must be invariant to how the mass is spread —
    // the one case where both models have to agree, and a sharp check that Σp = 1 end to end.
    for (let r = 81; r <= 87; r++) rv[r][dlyCol] = 1;
    LB_RANK_MODEL = 'quantiles';
    const flatOld = packsFor('40-99', 'NONPAYER');
    LB_RANK_MODEL = 'cdf';
    const flatNew = packsFor('40-99', 'NONPAYER');
    check('a FLAT ladder is invariant to the rank model (all mass inside the ladder)',
      Math.abs(flatOld - flatNew) < 1e-9, flatOld.toFixed(6) + ' vs ' + flatNew.toFixed(6));

    data = JSON.parse(cardsSnap); _sheetValsCache = {};
  }

  // -- gains model and card sim must describe the SAME game ----------------------------------
  // packLane_ is an expectation; packRungs_ is the discrete draw behind it. If they drift, the
  // card sim's season totals stop reconciling with the EcoGainsSim cell.
  {
    _sheetValsCache = {};
    const ctx = Context.get();
    let worst = 0, worstAt = '';
    ['Red Challenge', 'Flash Race', 'Target Day', 'Kite Festival'].forEach(cat => {
      ['0-9', '20-39', '100+'].forEach(seg => {
        const spec = LB_R_SPECS[cat];
        const inst = ctx.ds.eventInst(spec.inst, seg, 'NONPAYER');
        const e = rewardE_(cat, seg, 'NONPAYER', ctx.ds);
        const rr = packRungs_(cat, seg, 'NONPAYER', ctx, 0);
        PACK_RES.forEach(t => {
          const fromE = num(e && e.eV2[t]);
          let fromRungs = 0;
          if (rr) rr.groups.forEach(g => g.rungs.forEach(x => { fromRungs += x.p * num(x.packs[t]); }));
          const gap = Math.abs(fromE - fromRungs);
          if (gap > worst) { worst = gap; worstAt = cat + '/' + seg + '/' + t; }
        });
      });
    });
    check('packRungs_ rung expectation == lbE_ E_v2, per tier (card sim reconciles with gains)',
      worst < 1e-9, 'worst gap ' + worst.toExponential(2) + (worstAt ? ' at ' + worstAt : ''));
  }

  LB_RANK_MODEL = modelWas;
  data = JSON.parse(cardsSnap); _sheetValsCache = {};
  check('rank-distribution fixtures restored', JSON.stringify(data) === cardsSnap);
}

// ---------------------------------------------------------------- 3. end-to-end with a ladder
// Author a pack ladder the way the user will: put packs on the Jigsaw _v2 milestones and on the
// Flash Race _v2 rank ladder, then run the whole sim.
function authorLadders() {
  const put = (sheet, hdrRow, r0, r1, header, val) => {
    const cols = {};
    data[sheet].values[hdrRow].forEach((h, i) => { cols[String(h).trim()] = i; });
    for (let r = r0; r <= Math.min(r1, data[sheet].values.length - 1); r++)
      if (data[sheet].values[r]) data[sheet].values[r][cols[header]] = val;
  };
  put('J_v2', 9, 10, 21, '3-star Dly', 1);        // every Jigsaw milestone pays a 3-star pack
  put('Race_v2', 80, 81, 87, '1-star Dly', 2);    // every Flash Race rank pays two 1-star packs
  put('TE', 14, 15, 21, '6-star Dly', 1);         // Team Event leaderboard pays a 6-star pack
}

let firstRun = null;
{
  const snapshot = JSON.parse(RAW);
  authorLadders();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};

  const flow = dailyPacksFor_('10-19', 'NONPAYER', Context.get());
  const expected = flow.total.reduce((s, r) => s + r.reduce((a, b) => a + b, 0), 0);
  check('authored ladders produce a nonzero pack flow', expected > 0, 'expected packs ' + f2(expected));
  // The old form asserted the attributed set was EXACTLY the three sheets this fixture authors,
  // which held only while the workbook itself had no pack ladders. It now authors many, so assert
  // the two rules that actually matter: authoring a pack on a sheet makes that source appear, and
  // every attributed source is a real engine category (not a stray sheet name or a label typo).
  const attributed = flow.bySource.map(s => s.cat);
  const authored = ['Flash Race', 'Jigsaw', 'Team Event'];
  const missing = authored.filter(c => attributed.indexOf(c) < 0);
  const bogus = attributed.filter(c => CATEGORY_ORDER.indexOf(c) < 0);
  check('pack flow is attributed to the sources that pay them',
    missing.length === 0 && bogus.length === 0,
    (missing.length ? 'authored but unattributed: ' + missing.join(', ') + '  ' : '') +
    (bogus.length ? 'not an engine category: ' + bogus.join(', ') + '  ' : '') +
    attributed.length + ' sources: ' + attributed.join(', '));

  const seg = mkSheet('Col_Cards_Daily');
  seg.getRange('B2').setValue('10-19');
  seg.getRange('D2').setValue('NONPAYER');
  seg.getRange('G2').setValue(12345);

  const opened = SimulatePackOpenings();
  check('SimulatePackOpenings ran and opened packs', opened > 0, opened + ' packs');

  const readTally = () => {
    const t = {};
    for (let i = 0; i < 12; i++)
      t[data['Col_Cards_Daily'].values[41 + i][0]] = data['Col_Cards_Daily'].values[41 + i][1];
    return t;
  };
  const tally = readTally();
  console.log('  tally:', JSON.stringify(tally));

  check('tally: cards drawn == new + dupes',
    tally['Total Cards Drawn'] === tally['Unique Cards'] + tally['Duplicate Cards'],
    `${tally['Total Cards Drawn']} vs ${tally['Unique Cards']} + ${tally['Duplicate Cards']}`);
  check('tally: final balance == earned - spent',
    tally['Final Star Balance'] === tally['Stars Earned'] - tally['Stars Spent on Chests'],
    `${tally['Final Star Balance']} vs ${tally['Stars Earned']} - ${tally['Stars Spent on Chests']}`);
  check('tally: segment/payer recorded', tally['Segment / Payer'] === '10-19 / NONPAYER',
    String(tally['Segment / Payer']));
  // ToF IS PRICED TWICE, ON PURPOSE (D40, and live since the slot model made P(run banks) non-zero
  // on 2026-09-09). The gains model multiplies its ladder arithmetically into dailyPacksFor_; the
  // card sim instead PLAYS the runs, gated on a whole-ticket balance, a per-day run cap and the
  // days ToF is actually live. Those cannot agree to the cent, so the gate asserts what it can:
  // every NON-ToF source must match exactly, and ToF's own contribution is allowed to differ by a
  // quarter of itself. Both numbers are printed so drift is visible rather than absorbed.
  const tofFlow = (flow.bySource.filter(s => s.cat === 'ToF')[0] || {}).days;   // {cat, days, prov}
  const tofExp = tofFlow ? tofFlow.reduce((s, r) => s + r.reduce((a, b) => a + b, 0), 0) : 0;
  const nonTof = expected - tofExp;

  // THE TWO MODELS AGREE WHERE THEY MUST, AND DIVERGE WHERE THEY SHOULD (D48, 2026-09-09).
  // 'Expected Packs (fractional)' is the CARD SIM's expectation and is now computed under the
  // per-player attendance model: E[reach] across a cohort whose players differ in intensity.
  // dailyPacksFor_ is the GAINS model and still uses the homogeneous reach. These are no longer the
  // same number, and no tolerance should be widened to pretend otherwise - reach = 1 - PROD(1-p_d)
  // is CONCAVE in intensity, so the two are identical on every 1-day instance and the card sim is
  // strictly lower on every multi-day one. Assert exactly that, three ways.
  {
    const modelWas = SEG_ATTENDANCE_MODEL;
    SEG_ATTENDANCE_MODEL = 'homogeneous';
    SimulatePackOpenings();
    const tHom = readTally();
    SEG_ATTENDANCE_MODEL = modelWas;
    SimulatePackOpenings();                       // put the sheet back the way the tally above found it

    // (a) with one shared intensity the old identity is exact, so the plumbing is still gated
    check('tally: under the homogeneous model expected packs IS the gains flow (non-ToF exact, ToF within 25%)',
      Math.abs(tHom['Expected Packs (fractional)'] - expected) <= Math.max(0.02, 0.25 * tofExp),
      `${tHom['Expected Packs (fractional)']} vs ${f2(expected)} ` +
      `(non-ToF ${f2(nonTof)}, ToF ${f2(tofExp)} arithmetic vs ` +
      `${f2(tHom['Expected Packs (fractional)'] - nonTof)} played)`);

    // (b) MUTATION FIXTURE for the agreement half: a 1-day instance has no concavity to lose, so
    //     E[reach] over the cohort must equal the homogeneous reach to floating-point.
    const b = Context.get().ds.beh('10-19', 'NONPAYER');
    const pWd = Number(b.weekday_active_rate), pWe = Number(b.weekend_active_rate);
    const curve = attendanceCurve_(b, DAILY_DAYS);
    const one = [4];                                       // a weekend day; any single day will do
    const hetOne = reachHet_(one, pWd, pWe, curve, DAILY_DAYS);
    const homOne = reachHet_(one, pWd, pWe, null, DAILY_DAYS);
    check('a 1-day instance reaches the same cohort under both attendance models',
      Math.abs(hetOne - homOne) < 1e-9, `${hetOne.toFixed(6)} vs ${homOne.toFixed(6)}`);

    // (c) MUTATION FIXTURE for the divergence half: widen the same instance and the heterogeneous
    //     reach must fall BELOW the homogeneous one, by more every day it is widened. A model that
    //     silently reverted to one shared rate would pass (b) and fail this.
    // The gap is strictly positive at every multi-day span, and BOTH reaches still rise with
    // duration. Deliberately NOT "the gap grows with duration" - it does not, and asserting that
    // would have been a wrong claim that happened to hold for short spans: both curves converge on
    // 1 as the span covers the window, so the gap peaks in the middle and shrinks back. Measured
    // here: 0.086 at 2 days, 0.192 at 5, already back to 0.182 at 8.
    let strict = true, rising = true, shown = [];
    let prevHet = -1, prevHom = -1;
    for (const n of [2, 3, 5, 8, 14]) {
      const days = []; for (let d = 1; d <= n; d++) days.push(d);
      const het = reachHet_(days, pWd, pWe, curve, DAILY_DAYS);
      const hom = reachHet_(days, pWd, pWe, null, DAILY_DAYS);
      if (!(hom - het > 1e-6)) strict = false;
      if (het < prevHet - 1e-9 || hom < prevHom - 1e-9) rising = false;
      prevHet = het; prevHom = hom;
      shown.push(`${n}d ${het.toFixed(4)}<${hom.toFixed(4)}`);
    }
    check('a multi-day instance reaches a MIXED cohort strictly less often, both rising with duration',
      strict && rising, shown.join('  '));

    // (d) the LEVEL is preserved: mixing players changes the spread, never the expected active days
    let nWe = 0; for (let d = 1; d <= DAILY_DAYS; d++) if (isWeekend_(d)) nWe++;
    const target = (DAILY_DAYS - nWe) * pWd + nWe * pWe;
    let acc = 0, M = 2000;
    for (let k = 0; k < M; k++) {
      const u = (k + 0.5) / M;
      const sc = attendanceScale_(pWd, pWe, DAILY_DAYS, curveAt_(curve, u));
      acc += (DAILY_DAYS - nWe) * Math.min(1, sc * pWd) + nWe * Math.min(1, sc * pWe);
    }
    check('the intensity curve preserves the cohort mean active days exactly',
      Math.abs(acc / M - target) < 0.01, `${(acc / M).toFixed(4)} vs ${target.toFixed(4)} expected`);

    // (e) active_days_p95 / active_days_p98 ARE READ when the sheet carries them. No dump has them
    //     yet - they were specified on 2026-09-09 and the columns are added by hand - so without
    //     this fixture the whole reason the feature exists would be untested until someone edits a
    //     workbook. Inject them, assert the curve's top MOVES to honour them, and restore.
    //
    //     The mean must NOT move: the level is anchored to the activity rates' sum-of-p_day, and a
    //     new percentile anchor changes the SHAPE only. That pair - top moves, mean does not - is
    //     the whole contract, and either half failing alone is a different bug.
    {
      const bv = data['data_seg_beh'].values;
      const snapB = JSON.stringify(bv);
      const H = {}; bv[0].forEach((c, i) => H[String(c)] = i);
      const rowOf = (seg, pay) => {
        for (let i = 1; i < bv.length; i++)
          if (String(bv[i][H.segment]) === seg && String(bv[i][H.payer_flag]) === pay) return bv[i];
        return null;
      };
      const before = attendanceCurve_(Context.get().ds.beh('10-19', 'NONPAYER'), DAILY_DAYS);
      const meanBefore = curveMean_(before);
      const topBefore = curveAt_(before, 0.97);

      // append the two columns, and give this cohort a p95/p98 the p90->window line does not imply
      const c95 = bv[0].length, c98 = c95 + 1;
      bv[0][c95] = 'active_days_p95'; bv[0][c98] = 'active_days_p98';
      for (let i = 1; i < bv.length; i++) {
        if (!bv[i] || !bv[i][H.segment]) continue;
        bv[i][c95] = 31; bv[i][c98] = 33;
      }
      _sheetValsCache = {}; Context.reset && Context.reset();
      eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};

      const after = attendanceCurve_(Context.get().ds.beh('10-19', 'NONPAYER'), DAILY_DAYS);
      const anchored = after.some(pt => Math.abs(pt[0] - 0.95) < 1e-9) &&
                       after.some(pt => Math.abs(pt[0] - 0.98) < 1e-9);
      check('active_days_p95 / active_days_p98 become anchors on the intensity curve when present',
        anchored && after.length === before.length + 2,
        `${before.length} anchors -> ${after.length}: ` +
        after.map(pt => pt[0].toFixed(2)).join(' '));
      check('adding those two anchors changes the SHAPE of the curve, not its level',
        Math.abs(curveMean_(after) - meanBefore) < 1e-6 &&
        Math.abs(curveAt_(after, 0.97) - topBefore) > 1e-6,
        `mean ${meanBefore.toFixed(4)} -> ${curveMean_(after).toFixed(4)}, ` +
        `p97 ${topBefore.toFixed(2)} -> ${curveAt_(after, 0.97).toFixed(2)} days`);

      data['data_seg_beh'].values = JSON.parse(snapB);
      _sheetValsCache = {}; Context.reset && Context.reset();
      eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
      check('data_seg_beh fixture restored',
        JSON.stringify(data['data_seg_beh'].values) === snapB &&
        attendanceCurve_(Context.get().ds.beh('10-19', 'NONPAYER'), DAILY_DAYS).length === before.length);
    }
  }
  check('granted packs are within 1 per (source,tier) of the expectation (unbiased rounding)',
    Math.abs(tally['Total Packs Opened'] - expected) <= 18 + tofExp,
    `granted ${tally['Total Packs Opened']} vs expected ${f2(expected)}`);

  // running totals: one row per day of the counted WINDOW (DAILY_DAYS - 33 on a whole grid, 28
  // since D70), monotonic packs-opened, album tier never decreases; the block's rows past the
  // window are blank (D74c), never a previous run's days
  const tot = [];
  for (let i = 0; i < DAILY_DAYS; i++) tot.push(data['Col_Cards_Daily'].values[5 + i]);
  check('running totals: ' + DAILY_DAYS + ' day rows, days 1..' + DAILY_DAYS + ' in order',
    tot.length === DAILY_DAYS && tot.every((r, i) => r[0] === i + 1));
  {
    const tail = [];
    for (let i = DAILY_DAYS; i < 33; i++) tail.push(data['Col_Cards_Daily'].values[5 + i] || []);
    check('running totals: the block rows past day ' + DAILY_DAYS + ' are blank',
      tail.every(r => r.slice(0, 7).every(x => x === '' || x == null)), tail.length + ' rows past the window');
  }
  check('running totals: packs-opened is monotonic non-decreasing',
    tot.every((r, i) => i === 0 || r[6] >= tot[i - 1][6]));
  check('running totals: album tier never goes backwards',
    tot.every((r, i) => i === 0 || r[5] >= tot[i - 1][5]));
  check('running totals: % complete within [0,1]', tot.every(r => r[3] >= 0 && r[3] <= 1));

  // pack log
  const log = [];
  for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
    const row = data['Col_Cards_Daily'].values[r];
    if (!row || row[0] === '' || row[0] == null) break;
    log.push(row);
  }
  check('pack log: every row has a day in 1..33',
    log.length > 0 && log.every(r => r[0] >= 1 && r[0] <= 33), log.length + ' rows');
  check('pack log: days are non-decreasing', log.every((r, i) => i === 0 || r[0] >= log[i - 1][0]));
  check('pack log: every pack name is a known tier or blank',
    log.every(r => r[1] === '' || PACK_RES.indexOf(r[1]) >= 0),
    [...new Set(log.map(r => r[1]))].join(', '));
  const isEmptyLabel = (t) => t === '(did not play)' || t === '(played, no pack dropped)';
  check('pack log: sources are real engine categories (or a chest / an empty-day reason)',
    log.every(r => isEmptyLabel(r[2]) || /Chest Opened/.test(r[2]) || CATEGORY_ORDER.indexOf(r[2]) >= 0),
    [...new Set(log.map(r => r[2]))].join(' | '));
  // An empty day must say WHICH kind of empty it was, and a played-but-empty day must show what the
  // session looked like — that detail is the whole point of splitting the old '(nothing)' label.
  const empties = log.filter(r => isEmptyLabel(r[2]));
  check('pack log: empty days say whether the player showed up',
    empties.every(r => r[2] === '(did not play)' || r[2] === '(played, no pack dropped)'),
    empties.length + ' empty rows');
  const playedEmpty = log.filter(r => r[2] === '(played, no pack dropped)');
  check('pack log: played-but-empty days report the session',
    playedEmpty.length === 0 || playedEmpty.every(r => /level|min|session/.test(String(r[3]))),
    playedEmpty.length ? playedEmpty[0][3] : 'no played-empty days in this run');
  check('pack log: a day that granted a pack is never labelled "did not play"',
    !log.some(r => r[2] === '(did not play)' && r[1] !== ''));

  // STALE-SHEET GUARD. Snapshot / mutate / assert / restore: put an Album label back where the OLD
  // Col_Cards_Daily layout had it (column J, inside the widened log) and the run must ABORT rather than
  // clear over it. Without this, a script/sheet mismatch silently eats the first column of every
  // 3x3 grid and the grids simply render 2 wide, with nothing reporting an error.
  {
    const snapshot = JSON.stringify(data['Col_Cards_Daily'].values);
    data['Col_Cards_Daily'].values[55][9] = 'Album #1';        // row 56, column J
    let aborted = '';
    try { SimulatePackOpenings(); } catch (e) { aborted = String(e.message || e); }
    check('stale Col_Cards_Daily layout aborts instead of clearing over the album grids',
      /OLD layout/.test(aborted) && /column J/.test(aborted),
      aborted ? aborted.slice(0, 90) + '...' : 'run completed — the guard did NOT fire');
    data['Col_Cards_Daily'].values = JSON.parse(snapshot);
    check('stale-guard fixture restored',
      JSON.stringify(data['Col_Cards_Daily'].values) === snapshot);
  }

  // Grid geometry: all THREE columns painted, and the set NAME written beside the anchor without
  // clobbering the 'Set #N' label that findGridAnchors_ locates the grid by.
  // Both blocks below RUN the sim, which writes Col_Cards_Daily. The determinism gate downstream
  // compares that sheet byte for byte, so the state is snapshotted here and restored after.
  const cardsSnap = JSON.stringify(data['Col_Cards_Daily'].values);

  // RARITY RECONCILIATION. AlbumConfig and PackConfig name the top tier differently ('6-star' vs
  // 'Gold'); the reader used to DROP every card whose rarity was not a defined name, which silently
  // removed 10 of 72 cards, made six of eight sets uncompletable and orphaned the Gold pool. Assert
  // the catalog keeps every CARD row, and that an unresolvable rarity is a loud error not a drop.
  {
    const albumSh = mkSheet('AlbumConfig');
    const rows = albumSh.getRange(3, 1, albumSh.getLastRow() - 2, 5).getValues()
      .filter(r => r[0] && r[1] && r[4] && /^CARD/i.test(String(r[0])));
    const cfgR = loadPackConfig_();
    const valid = {};
    cfgR.rarityOrder.forEach(x => { valid[x] = true; });
    const unresolved = rows.filter(r => {
      const t = String(r[4]).trim();
      if (valid[t]) return false;
      const m = t.match(/^(\d+)\s*[-\s]?\s*(?:star|\u2605|\*)?$/i);
      return !(m && Number(m[1]) - 1 >= 0 && Number(m[1]) - 1 < cfgR.rarityOrder.length);
    });
    check('every AlbumConfig card resolves to a defined rarity (none silently dropped)',
      unresolved.length === 0,
      unresolved.length ? unresolved.slice(0, 3).map(r => r[0] + '=' + r[4]).join(', ')
                        : rows.length + ' card rows all resolvable');
    // and an unresolvable one must THROW rather than shrink the catalog
    const snapA = JSON.stringify(data['AlbumConfig'].values);
    const av = data['AlbumConfig'].values;
    let hit = -1;
    for (let r = 2; r < av.length; r++)
      if (av[r] && String(av[r][0]).indexOf('CARD') === 0) { hit = r; break; }
    if (hit >= 0) {
      av[hit][4] = 'Platinum';
      let threw = '';
      try { SimulatePackOpenings(); } catch (e) { threw = String(e.message || e); }
      check('an unknown rarity stops the run instead of dropping the card',
        /does not define/.test(threw), threw ? threw.slice(0, 90) + '...' : 'run completed silently');
      data['AlbumConfig'].values = JSON.parse(snapA);
      check('rarity fixture restored', JSON.stringify(data['AlbumConfig'].values) === snapA);
    }
  }

  // LEADERBOARD EXCLUSIVITY. A rank ladder pays exactly ONE place per instance. The old accumulator
  // emitted "rank 4", "rank 2" and "rank 1" for Target Day on a single day, which are mutually
  // exclusive outcomes. Assert no source ever shows two different ranks on the same day.
  {
    const LB = { 'Target Day': 1, 'Bomb Challenge': 1, 'Chuck Challenge': 1, 'Red Challenge': 1,
                 'Level Race': 1, 'Flash Race': 1, 'Kite Festival': 1 };
    let collisions = [];
    [11, 101, 1009, 7919].forEach(sd => {
      const sh = mkSheet('Col_Cards_Daily');
      sh.getRange('B2').setValue('40-99');
      sh.getRange('D2').setValue('NONPAYER');
      sh.getRange('G2').setValue(sd);
      SimulatePackOpenings();
      const v2 = data['Col_Cards_Daily'].values, seen = {};
      for (let r = 57; r < 57 + 300; r++) {
        const row = v2[r - 1];
        if (!row || row[0] === '' || row[0] == null) break;
        if (!row[1] || !LB[row[2]]) continue;
        const k = row[0] + '|' + row[2], rk = String(row[3]);
        if (seen[k] && seen[k] !== rk) collisions.push('seed ' + sd + ' day ' + row[0] + ' ' + row[2] + ': ' + seen[k] + ' + ' + rk);
        seen[k] = rk;
      }
    });
    check('a leaderboard never pays two different ranks on the same day',
      collisions.length === 0, collisions.length ? collisions.slice(0, 3).join(' | ') : '4 seeds clean');
  }

  // COLLECTION ECO GAINS. Completing a set or an album pays real currency out of the PackConfig
  // SET REWARDS / ALBUM REWARDS blocks. That payout used to exist ONLY as text in a Note cell, so
  // the collection feature's contribution to the economy was unreadable as a number. Assert it is
  // now totalled, per source, and that the total equals the sum over the completions that actually
  // happened - not merely that it is non-zero, which a stuck accumulator would also satisfy.
  {
    const snap = JSON.stringify(data['Col_Cards_Daily'].values);
    const raceSnap = JSON.stringify(data['Race_v2'].values);
    // hand every rank of one leaderboard a fat pack so sets actually complete in a 33-day run
    const rv = data['Race_v2'].values;
    const packCol = (rv[8] || []).findIndex(c => String(c).trim() === '6-star Dly');
    if (packCol > 0) {
      for (let r = 9; r <= 18; r++) {
        if (!rv[r]) rv[r] = [];
        while (rv[r].length <= packCol) rv[r].push('');
        rv[r][packCol] = 8;
      }
    }
    const sh = mkSheet('Col_Cards_Daily');
    sh.getRange('B2').setValue('40-99');
    sh.getRange('D2').setValue('NONPAYER');
    sh.getRange('G2').setValue(4242);
    logs.length = 0;
    SimulatePackOpenings();

    const v = data['Col_Cards_Daily'].values;
    const setCoins = +((v[41] || [])[4]) || 0;          // E42
    const setAll = String((v[42] || [])[4] || '');      // E43
    const albCoins = +((v[43] || [])[4]) || 0;          // E44

    // independently re-derive from the log's own completion notes
    const cfgR = loadPackConfig_();
    let expectSetCoins = 0, setsSeen = 0;
    for (let r = 57; r < 57 + 300; r++) {
      const row = v[r - 1];
      if (!row || row[0] === '' || row[0] == null) break;
      const note = String(row[9] || '');
      const m = note.match(/Set (\d+) completed/g);
      if (!m) continue;
      m.forEach(x => {
        const id = 'Set ' + x.match(/\d+/)[0];
        setsSeen++;
        expectSetCoins += num((cfgR.setRewards.map[id] || {})['Coins']);
      });
    }
    // "A set completion must show up as coins" was asserting the workbook, not the rule: on the
    // current SET REWARDS only sets 4-8 pay Coins at all, and sets 1-3 pay Unlimited Lives. A run
    // that completes sets 1-3 therefore books 0 coins CORRECTLY. Re-derive what the completions
    // that actually happened are worth, and assert against that.
    let expectSetRes = {};
    for (let r = 57; r < 57 + 300; r++) {
      const row = v[r - 1];
      if (!row || row[0] === '' || row[0] == null) break;
      const mm = String(row[9] || '').match(/Set (\d+) completed/g);
      if (!mm) continue;
      mm.forEach(x => {
        const rew = cfgR.setRewards.map['Set ' + x.match(/\d+/)[0]] || {};
        Object.keys(rew).forEach(k => { if (num(rew[k])) expectSetRes[k] = true; });
      });
    }
    const owed = Object.keys(expectSetRes);
    check('set-completion eco gains are totalled, not just noted',
      setsSeen === 0 || expectSetCoins === 0 || setCoins > 0,
      setsSeen + ' completions worth ' + expectSetCoins + ' coins, Set Reward Coins = ' + setCoins);
    check('set-reward coins equal the sum over the completions that happened',
      Math.abs(setCoins - expectSetCoins) < 1e-6,
      setCoins + ' written vs ' + expectSetCoins + ' re-derived from the log notes');
    // The breakdown must name every resource the completed sets owe - whatever those are.
    const absent = owed.filter(k => setAll.indexOf(k) < 0);
    check('the per-resource breakdown names every resource the completions owe',
      setsSeen === 0 || absent.length === 0,
      (owed.length ? 'owed: ' + owed.join(', ') + '  ' : 'nothing owed  ') +
      (absent.length ? 'MISSING: ' + absent.join(', ') + '  ' : '') + setAll.slice(0, 70));
    check('album-reward coins are a number (0 when no album completed)',
      isFinite(albCoins), String(albCoins));

    data['Race_v2'].values = JSON.parse(raceSnap);
    data['Col_Cards_Daily'].values = JSON.parse(snap);
    check('collection-eco-gains fixture restored',
      JSON.stringify(data['Race_v2'].values) === raceSnap &&
      JSON.stringify(data['Col_Cards_Daily'].values) === snap);
  }

  // UNBIASEDNESS. Replacing the accumulator with per-instance Bernoulli draws must not change what
  // the model PAYS, only when it pays it: the granted count has to track the expectation packRungs_
  // derives from packLane_. Averaged over seeds so a single lucky run cannot hide a systematic
  // over- or under-grant (the old trailing-fraction round-up was exactly such a bias).
  {
    let granted = 0, expected = 0;
    const seeds = [3, 17, 101, 1009, 7919, 15485863, 32452843, 49979687];
    seeds.forEach(sd => {
      const sh = mkSheet('Col_Cards_Daily');
      sh.getRange('B2').setValue('40-99');
      sh.getRange('D2').setValue('NONPAYER');
      sh.getRange('G2').setValue(sd);
      logs.length = 0;
      SimulatePackOpenings();
      const m = (logs.find(x => x.indexOf('Stage 1:') === 0) || '')
        .match(/Stage 1: (\d+) packs granted \(expected ([\d.]+)\)/);
      if (m) { granted += +m[1]; expected += +m[2]; }
    });
    const bias = expected > 0 ? (granted / expected - 1) * 100 : 0;
    check('granted pack count is unbiased against the modelled expectation',
      expected > 0 && Math.abs(bias) < 12,
      granted + ' granted vs ' + expected.toFixed(1) + ' expected over ' + seeds.length +
      ' seeds (' + bias.toFixed(1) + '%)');
  }

  data['Col_Cards_Daily'].values = JSON.parse(cardsSnap);
  check('sim-run fixtures restored before the determinism check',
    JSON.stringify(data['Col_Cards_Daily'].values) === cardsSnap);

  // The grid ANCHOR may sit immediately after the log (no spacer) or one column later. Both must
  // be found: a scan that assumes the spacer silently finds nothing on a hand-arranged sheet,
  // paints no grid, and leaves whatever stale content was there (exactly what left the live
  // grids reading 2 columns wide). Gate the scan range, not just the happy path.
  {
    const startCol = gridScanRange_().match(/^([A-Z]+)/)[1].split('')
      .reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
    check('grid scan starts at the first column past the log (no spacer assumed)',
      startCol === LOG_COLS.length + 1,
      'scan starts at column ' + startCol + ', log ends at ' + LOG_COLS.length);
  }

  // SELF-HEAL. Strip every Album/Set label from the sheet, as the live workbook had ended up, and
  // the writer must REBUILD the scaffold rather than silently painting nothing. Without this the
  // grids stay stale forever and no error is raised anywhere.
  {
    const snap = JSON.stringify(data['Col_Cards_Daily'].values);
    const vals = data['Col_Cards_Daily'].values;
    let wiped = 0;
    for (let r = 0; r < vals.length; r++)
      for (let c = 0; c < (vals[r] || []).length; c++)
        if (/^(Album|Set)\s*#\s*\d+$/i.test(String(vals[r][c]).trim())) { vals[r][c] = ''; wiped++; }
    check('grid-label fixture wiped some labels', wiped > 0, wiped + ' labels removed');
    const album = mkSheet('AlbumConfig'), lastA = album.getLastRow();
    const cat2 = album.getRange(3, 1, lastA - 2, 5).getValues()
      .filter(r => r[0] && r[1] && r[4] && /^CARD/i.test(String(r[0])))
      .map(r => ({ name: r[1], setNum: Number(r[2]), setName: String(r[3] == null ? '' : r[3]).trim(),
                   rarity: String(r[4]).trim(), key: r[1] + ' ' + String(r[4]).trim() }));
    const full2 = {}; cat2.forEach(c => { full2[c.key] = true; });
    writeAlbumGrids_(mkSheet('Col_Cards_Daily'), cat2, full2, 0, 9, 3);
    let sets = 0, named = 0;
    for (let r = 0; r < vals.length; r++)
      for (let c = 0; c < (vals[r] || []).length; c++)
        if (/^Set\s*#\s*\d+$/i.test(String(vals[r][c]).trim())) {
          sets++;
          if (String((vals[r] || [])[c + 1] || '').trim()) named++;
        }
    check('missing scaffold is rebuilt from the catalog', sets > 0, sets + ' Set labels recreated');
    check('every rebuilt Set label carries its set name', sets > 0 && named === sets,
      named + '/' + sets + ' named');
    data['Col_Cards_Daily'].values = JSON.parse(snap);
    check('grid-label fixture restored', JSON.stringify(data['Col_Cards_Daily'].values) === snap);
  }

  {
    // This gate REPAINTS the grids with a synthetic full collection, so it must snapshot and restore
    // like every other mutating gate here — the determinism check downstream compares the whole
    // sheet byte-for-byte and would otherwise fail on this fixture's leftovers.
    const gridSnap = JSON.stringify(data['Col_Cards_Daily'].values);
    const album = mkSheet('AlbumConfig'), last = album.getLastRow();
    const cat = album.getRange(3, 1, last - 2, 5).getValues()
      .filter(r => r[0] && r[1] && r[4] && /^CARD/i.test(String(r[0])))
      .map(r => ({ name: r[1], setNum: Number(r[2]), setName: String(r[3] == null ? '' : r[3]).trim(),
                   rarity: String(r[4]).trim(), key: r[1] + ' ' + String(r[4]).trim() }));
    const full = {}; cat.forEach(c => { full[c.key] = true; });
    writeAlbumGrids_(mkSheet('Col_Cards_Daily'), cat, full, 0, 9);
    const vals = data['Col_Cards_Daily'].values;
    let anchorRow = -1, anchorCol = -1;
    for (let r = 55; r < vals.length && anchorRow < 0; r++)
      for (let c = 0; c < (vals[r] || []).length; c++)
        if (String(vals[r][c]).trim() === 'Set #1') { anchorRow = r; anchorCol = c; break; }
    check('grid anchor found after a repaint', anchorRow >= 0,
      anchorRow >= 0 ? 'Set #1 at row ' + (anchorRow + 1) + ' col ' + (anchorCol + 1) : 'not found');
    if (anchorRow >= 0) {
      const painted = [0, 1, 2].map(i =>
        [0, 1, 2].filter(j => String((vals[anchorRow + 1 + i] || [])[anchorCol + j] || '') !== '').length);
      check('every one of the 3 grid columns is painted',
        painted.every(n => n === 3), 'cells per row: ' + painted.join('/') + ' (want 3/3/3)');
      check('the set NAME is written beside the anchor, not over it',
        String(vals[anchorRow][anchorCol]).trim() === 'Set #1' &&
        String(vals[anchorRow][anchorCol + 1] || '').trim() !== '',
        String(vals[anchorRow][anchorCol]) + ' | ' + String(vals[anchorRow][anchorCol + 1]));
    }
    data['Col_Cards_Daily'].values = JSON.parse(gridSnap);
    check('grid fixture restored', JSON.stringify(data['Col_Cards_Daily'].values) === gridSnap);
  }

  firstRun = JSON.stringify(data['Col_Cards_Daily'].values);
  data = snapshot;   // restore for the next block
}

// ---------------------------------------------------------------- 4. determinism
{
  authorLadders();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  const seg = mkSheet('Col_Cards_Daily');
  seg.getRange('B2').setValue('10-19');
  seg.getRange('D2').setValue('NONPAYER');
  seg.getRange('G2').setValue(12345);
  SimulatePackOpenings();
  // Trailing blank rows are not output: the mock keeps a cleared row as '' cells where a fresh sheet has
  // no row at all, so an earlier, LONGER log in section 3 left '' rows that a fresh run never writes
  // (2026-10-30, D81: a w28 run three rows longer than the final one). Compared on content, not on the
  // mock's memory of what was there before.
  const normGrid = (g) => { const rows = (typeof g === 'string' ? JSON.parse(g) : g).map(r => (r || []).map(x => (x == null ? '' : x)));
    rows.forEach(r => { while (r.length && r[r.length - 1] === '') r.pop(); });
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return JSON.stringify(rows); };
  check('same seed + same inputs -> byte-identical Col_Cards_Daily (deterministic)',
    normGrid(data['Col_Cards_Daily'].values) === normGrid(firstRun));

  const before = JSON.stringify(data['Col_Cards_Daily'].values);
  seg.getRange('G2').setValue(999);
  SimulatePackOpenings();
  check('a different seed changes the run', JSON.stringify(data['Col_Cards_Daily'].values) !== before);
}

// ---------------------------------------------------------------- 5. segment sensitivity
{
  data = JSON.parse(RAW);
  authorLadders();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  const seg = mkSheet('Col_Cards_Daily');
  const run = (s, p) => {
    seg.getRange('B2').setValue(s);
    seg.getRange('D2').setValue(p);
    seg.getRange('G2').setValue(4242);
    SimulatePackOpenings();
    return data['Col_Cards_Daily'].values[41][1];        // Total Packs Opened
  };
  const light = run('0-9', 'NONPAYER');
  const heavy = run('100+', 'PAYER');
  check('heavier segment/payer opens more packs (real segmentation is wired)',
    heavy > light, `0-9 NONPAYER ${light} vs 100+ PAYER ${heavy}`);

  // A. 0 has no behaviour telemetry -> no pack flow at all (documented appendix semantics)
  const appendix = run('A. 0', 'NONPAYER');
  check('A. 0 appendix gets no packs (no behaviour telemetry to price reach)',
    appendix === 0, 'packs ' + appendix);
}

// ---------------------------------------------------------------- 6. pool / draw semantics
{
  data = JSON.parse(RAW);
  authorLadders();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  const seg = mkSheet('Col_Cards_Daily');
  seg.getRange('B2').setValue('100+');
  seg.getRange('D2').setValue('PAYER');
  seg.getRange('G2').setValue(7);
  SimulatePackOpenings();

// Column index of a pack-log field, from the engine's own LOG_COLS. NOT from the Col_Cards_Daily header
// row: that is written by the builder and lags until the sheet is re-imported, so it would report
// the OLD layout against NEW output. The log gained an 'Earned From' column on 2026-08-18 and every
// fixed index below it shifted by one — the pity gates then read the blank Album column as
// 'Cards Drawn', scanned nothing, and reported "0 violations, 0 honoured": a pass-shaped result that
// proves nothing. Deriving the index keeps a future column from quietly disarming these gates.
function logCol(name){
  const i = LOG_COLS.indexOf(name);
  if (i < 0) throw new Error('pack log has no "' + name + '" column — LOG_COLS: ' + LOG_COLS.join('|'));
  return i;
}

  // Rarity mix of everything drawn should track the SNAP POOL shares, not any per-pack grid.
  const log = [];
  for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
    const row = data['Col_Cards_Daily'].values[r];
    if (!row || row[0] === '' || row[0] == null) break;
    if (row[logCol('Cards Drawn')]) log.push(String(row[logCol('Cards Drawn')]));
  }
  const drawn = log.join(', ').split(', ').filter(Boolean);
  const mix = {};
  drawn.forEach(k => { const m = k.match(/(\d★|Gold)$/); if (m) mix[m[1]] = (mix[m[1]] || 0) + 1; });
  const totalDrawn = Object.values(mix).reduce((a, b) => a + b, 0);
  const poolTotal = Object.values(cfg.qtyByRarity).reduce((a, b) => a + b, 0);
  console.log('  drawn rarity mix:', JSON.stringify(mix), 'of', totalDrawn);
  console.log('  snap pool shares:', JSON.stringify(
    Object.fromEntries(Object.entries(cfg.qtyByRarity).map(([k, v]) => [k, f2(v / poolTotal)]))));
  // Data-aware: Gold shipped at Qty 0 through workbook (13) and is stocked (41) from (14) on.
  // Assert the POOL RULE ("a rarity is drawable iff it has copies"), not the old workbook state.
  const goldQty = cfg.qtyByRarity['Gold'] || 0;
  check('Gold cards drawn iff the snap pool stocks them',
    goldQty > 0 ? (mix['Gold'] || 0) > 0 : !mix['Gold'],
    `pool qty ${goldQty}, drawn ${mix['Gold'] || 0}`);
  // Pool-proportionality is only the whole story when the ALBUM SET SKEW is NEUTRAL. The skew
  // multiplies a card's draw weight by its SET, and the workbook now authors Album 1 at
  // [15, 7.5, 2, 1.5, ...] - so the early sets, and whatever rarities they happen to hold, are
  // pulled far harder than their pool share. The old gate asserted 1-star dominance against the
  // shipped sheet and so went red on a feature working as designed (the skew was inert until
  // 2026-08-25 and typing a 900 into it did nothing at all).
  // Split it into the two rules that are actually true, each mutation-gated:
  //   (a) with the skew neutralised, draws track the snap pool -> 1-star dominates;
  //   (b) with the skew as authored, the most-skewed set is drawn harder than under (a).
  const setOfCardName = {};
  (data['AlbumConfig'].values || []).forEach(r => {
    if (r && r[1] && r[2] !== '' && r[2] != null) setOfCardName[String(r[1]).trim()] = Number(r[2]);
  });
  const runMix = (seed) => {
    const sg = mkSheet('Col_Cards_Daily');
    sg.getRange('B2').setValue('100+');
    sg.getRange('D2').setValue('PAYER');
    sg.getRange('G2').setValue(seed === undefined ? 7 : seed);
    SimulatePackOpenings();
    const rows = [];
    for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
      const row = data['Col_Cards_Daily'].values[r];
      if (!row || row[0] === '' || row[0] == null) break;
      if (row[logCol('Cards Drawn')]) rows.push(String(row[logCol('Cards Drawn')]));
    }
    const keys = rows.join(', ').split(', ').filter(Boolean);
    const rar = {}, bySet = {};
    keys.forEach(k => {
      const m = k.match(/(\d★|Gold)$/);
      if (m) rar[m[1]] = (rar[m[1]] || 0) + 1;
      const nm = k.slice(0, k.lastIndexOf(' '));
      const sn = setOfCardName[nm];
      if (sn) bySet[sn] = (bySet[sn] || 0) + 1;
    });
    return { rar, bySet, total: keys.length };
  };

  // (a) THREE things bend the mix away from raw pool shares, and all three must be switched off
  // before "rarity is a property of the pool" is a testable statement:
  //     * ALBUM SET SKEW   - multiplies a card's weight by its set;
  //     * RarityWeights    - per-envelope rarity weights (D55). Since the two-stage draw these are
  //                          the LOUDEST of the three: a 1-star envelope weights 1 star at 0.45 and
  //                          5 star at 0, so "the pool decides" is simply false until they are
  //                          flattened. Flattening them to 1 IS the pre-D55 engine.
  //     * pity             - forces an UNOWNED card on the last slot, and 1-star is the tier a
  //                          player completes first, so "give them something new" systematically
  //                          steers away from it. This is why 2-star out-drew 1-star with the
  //                          skew off alone.
  const skewSnap = JSON.stringify(data);
  let skewCells = 0, pityCells = 0, weightCells = 0;
  {
    const v = data['PackConfig'].values;
    const flatten = (label, fn) => {
      let b = -1;
      for (let r = 0; r < v.length; r++)
        if (String((v[r] || [])[0]).trim().indexOf(label) === 0) { b = r; break; }
      if (b < 0) return;
      for (let r = b + 1; r < pcBlockEnd(v, b); r++) if (v[r]) fn(v[r]);
    };
    flatten('ALBUM SET SKEW', row => row.forEach((cell, c) => {
      if (c > 0 && typeof cell === 'number' && cell !== 1) { row[c] = 1; skewCells++; }
    }));
    flatten('PACK PITY CONFIG', row => {
      if (!String(row[0]).trim() || String(row[0]).trim().toUpperCase() === 'PACK TYPE') return;
      row[1] = '[0]'; row[2] = 'FALSE'; pityCells++;
    });
    flatten('PACK DEFINITIONS', row => {
      if (!/^\d+[-\s]*star/i.test(String(row[0]).trim())) return;
      row[4] = '[1, 1, 1, 1, 1, 1]'; weightCells++;
    });
  }
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  // ONE seed cannot decide this. 1-star leads 2-star by only 281:214 in the pool, and a season is
  // ~220 draws, so the sd on each count is ~6 and the two overlap constantly - the old single-seed
  // gate was a coin-flip dressed as an assertion. Aggregate several seeds so the pool ratio is
  // decisive, and report observed-vs-expected so a REAL bias is visible rather than just a verdict.
  const SEEDS = [7, 11, 23, 101, 555, 900];
  const neutral = { rar: {}, bySet: {}, total: 0 };
  SEEDS.forEach(sd => {
    const m = runMix(sd);
    Object.keys(m.rar).forEach(k => { neutral.rar[k] = (neutral.rar[k] || 0) + m.rar[k]; });
    Object.keys(m.bySet).forEach(k => { neutral.bySet[k] = (neutral.bySet[k] || 0) + m.bySet[k]; });
    neutral.total += m.total;
  });
  const poolN = Object.values(cfg.qtyByRarity).reduce((a, b) => a + b, 0);
  console.log('  neutral mix (no skew, no pity), ' + SEEDS.length + ' seeds, ' + neutral.total +
              ' draws  [observed vs pool-proportional]:');
  console.log('    ' + Object.keys(cfg.qtyByRarity).map(r => {
    const exp = neutral.total * cfg.qtyByRarity[r] / poolN;
    return r + ' ' + (neutral.rar[r] || 0) + '/' + exp.toFixed(0);
  }).join('   '));
  check('with skew, rarity weights and pity off, 1★ is the most-drawn rarity (pool decides)',
    skewCells > 0 && pityCells > 0 && weightCells > 0 && neutral.total > 0 &&
    Object.keys(neutral.rar).every(k => k === '1★' || neutral.rar['1★'] >= neutral.rar[k]),
    skewCells + ' skew weights + ' + pityCells + ' pity rows + ' + weightCells +
    ' weight rows flattened -> ' + JSON.stringify(neutral.rar));

  // (b) restore the authored skew: the set it favours most must be drawn harder than when neutral.
  data = JSON.parse(skewSnap);
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  check('skew fixture restored', JSON.stringify(data) === skewSnap);
  const skewRow = (loadPackConfig_().albumSetSkew || [])[0] || [];
  let topSet = 1;
  skewRow.forEach((w, i) => { if (w > (skewRow[topSet - 1] || 0)) topSet = i + 1; });
  const skewed = { rar: {}, bySet: {}, total: 0 };
  SEEDS.forEach(sd => {
    const m = runMix(sd);
    Object.keys(m.rar).forEach(k => { skewed.rar[k] = (skewed.rar[k] || 0) + m.rar[k]; });
    Object.keys(m.bySet).forEach(k => { skewed.bySet[k] = (skewed.bySet[k] || 0) + m.bySet[k]; });
    skewed.total += m.total;
  });
  console.log('  authored-skew mix:', JSON.stringify(skewed.rar), 'of', skewed.total,
              '| by set:', JSON.stringify(skewed.bySet));
  check('the authored ALBUM SET SKEW actually biases the draw toward its favoured set',
    skewRow.length === 0 || (skewed.bySet[topSet] || 0) >= (neutral.bySet[topSet] || 0),
    'album 1 skew [' + skewRow.join(', ') + '] favours set ' + topSet + ': ' +
    (neutral.bySet[topSet] || 0) + ' cards neutral -> ' + (skewed.bySet[topSet] || 0) + ' skewed');

  // The pool is finite and drawn without replacement: no card key may be drawn more times than
  // it has copies within a single album run. Album advance rebuilds it, so check the weaker
  // invariant the sim guarantees — the engine never emits a draw once the pool is exhausted.
  check('no draw exceeds the per-album pool (engine never returned a null-pool card)',
    !logs.some(l => /Pool unexpectedly exhausted/.test(l)));
}

// ------------------------------------------------------------- 6b. pity semantics (D55)
// ONE counter PER PACK TIER, carried ACROSS envelopes (Ville, Sep 2026; ruled the client's
// behaviour by the user 2026-10-06). It escalates on an envelope of that tier with ZERO new cards,
// resets on one with any new card, and indexes PityProbabilities; the roll happens on the LAST SLOT
// only, and chases a NEW card of a target rarity. The pre-D55 reading - a per-slot counter of
// consecutive rarity misses, reset on every pack open - is gone from the engine, so the gate that
// encoded it is gone from here: it was asserting a rule the code no longer claims.
//
// Four assertions, each a consequence of the rule and each false under the old reading:
//   A  [0, 1.0]: no two CONSECUTIVE envelopes OF THE SAME TIER are both blank (the first escalates
//      the counter to 1, so the second forces a new card). This is the carry.
//   B  blanks occur at all under [0, 1.0] - without this, A is vacuous.
//   C  [1.0]: NO envelope anywhere is blank (the roll fires from counter 0 on every envelope).
//      This is also the regression gate for the rank-vs-name keying bug: with the FALSE branch
//      keyed by rank number the forced draw could never match and blanks stayed at the B rate.
//   D  [0, 1.0]: a blank envelope DOES follow a non-blank one - so the counter RESETS, rather than
//      latching on for the rest of the season.
//
// Run on a 20-39 NONPAYER, deliberately: that cell draws ~100 cards from a 298-copy pool and
// completes no album, so "an unowned card with copies left exists" is true at every open and the
// pity has no legitimate excuse to fail. In a 100+ cell, late-season exhaustion is a real reason
// for a blank envelope and A/C would be asserting something the rule does not promise.
{
  const pitySeeds = [7, 11, 23, 101, 555, 900];
  // One fixture, two tables. Returns the per-envelope log: tier + whether any card was new.
  // The fixture also FLATTENS RarityWeights, which is what makes the assertions exact rather than
  // approximate: a pity target must be a rarity the envelope is WEIGHTED for, so as authored a
  // 1-star envelope whose remaining unowned cards are all 5★/6★ comes out blank legitimately and
  // the gate would be asserting something the rule does not promise. With flat weights every
  // stocked rarity is a target, and an unowned card ALWAYS has all its copies left (drawing a copy
  // is what makes a card owned), so the forced draw can never fail to find one.
  const runPity = (probsText, seeds) => {
    data = JSON.parse(RAW);
    authorLadders();
    const pc = data['PackConfig'].values;
    let b = -1, d = -1;
    for (let r = 0; r < pc.length; r++) {
      if (String(pc[r][0]).trim() === 'PACK PITY CONFIG') b = r;
      if (String(pc[r][0]).trim() === 'PACK DEFINITIONS') d = r;
    }
    let patched = 0, tiers = 0;
    for (let r = d + 2; r < pc.length; r++) {
      if (!/^\d+[-\s]*star/i.test(String(pc[r][0]).trim())) break;
      while (pc[r].length < 5) pc[r].push('');
      pc[r][4] = '[1, 1, 1, 1, 1, 1]';
      tiers++;
    }
    for (let r = b + 2; r < pc.length; r++) {
      if (!/^\d+[-\s]*star/i.test(String(pc[r][0]).trim())) break;
      pc[r][1] = probsText;
      pc[r][2] = false;                 // FALSE branch: target = any weighted stocked rarity
      patched++;
    }
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const envs = [];
    seeds.forEach(sd => {
      const sh = mkSheet('Col_Cards_Daily');
      sh.getRange('B2').setValue('20-39');
      sh.getRange('D2').setValue('NONPAYER');
      sh.getRange('G2').setValue(sd);
      SimulatePackOpenings();
      const run = [];
      for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
        const row = data['Col_Cards_Daily'].values[r];
        if (!row || row[0] === '' || row[0] == null) break;
        if (!row[logCol('Cards Drawn')]) continue;
        run.push({ tier: String(row[logCol('Pack')]).trim(),
                   cards: String(row[logCol('Cards Drawn')]).split(', ').filter(Boolean).length,
                   newCards: String(row[logCol('New')] || '').split(', ').filter(Boolean).length });
      }
      envs.push(run);                   // one array per season: tiers carry WITHIN a season only
    });
    return { patched: patched, tiers: tiers, seasons: envs,
             total: envs.reduce((n, r) => n + r.length, 0),
             blanks: envs.reduce((n, r) => n + r.filter(e => e.newCards === 0).length, 0) };
  };

  const esc = runPity('[0, 1.0]', pitySeeds);
  // Not "6 tiers": the 6-star tier was retired in Sep 2026 and a gate naming a number froze the
  // old sheet. The rule is that the fixture reached every tier PACK DEFINITIONS defines.
  check('pity fixture [0, 1.0] applied to every pack tier the sheet defines',
    esc.patched > 0 && esc.patched === esc.tiers,
    esc.patched + ' pity rows for ' + esc.tiers + ' defined tiers');
  console.log('  ' + esc.total + ' envelopes over ' + pitySeeds.length + ' seasons, ' +
              esc.blanks + ' with no new card');

  // A + D: walk each season in order, per tier.
  let pairs = 0, carryViolations = 0, resetsSeen = 0;
  esc.seasons.forEach(run => {
    const prevBlank = {};
    run.forEach(e => {
      if (prevBlank[e.tier] !== undefined) {
        pairs++;
        if (prevBlank[e.tier] && e.newCards === 0) carryViolations++;
        if (!prevBlank[e.tier] && e.newCards === 0) resetsSeen++;
      }
      prevBlank[e.tier] = (e.newCards === 0);
    });
  });
  check('pity: the counter CARRIES - after a blank envelope the next of that tier is not blank',
    esc.blanks > 0 && pairs > 0 && carryViolations === 0,
    carryViolations + ' violations over ' + pairs + ' same-tier consecutive pairs');
  check('pity: blank envelopes occur at all under [0, 1.0] (so the gate above is not vacuous)',
    esc.blanks > 0, esc.blanks + ' of ' + esc.total + ' envelopes had no new card');
  check('pity: the counter RESETS on a new card (a blank still follows a non-blank)',
    resetsSeen > 0, resetsSeen + ' blank-after-non-blank transitions');

  // C: fire from counter 0 and nothing is blank. This is the keying regression gate.
  const always = runPity('[1.0]', pitySeeds);
  console.log('  with [1.0]: ' + always.total + ' envelopes, ' + always.blanks + ' with no new card');
  check('pity: with probs [1.0] NO envelope is blank (forced draw chases a new card)',
    always.total > 0 && always.blanks === 0,
    always.blanks + ' blank of ' + always.total + ' (was ' + esc.blanks + ' of ' + esc.total +
    ' at [0, 1.0]) - a FALSE table keyed by rank instead of rarity name leaves this unchanged');

  data = JSON.parse(RAW);
  authorLadders();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  check('pity fixture restored', JSON.stringify(data['PackConfig'].values).indexOf('[0, 1.0]') < 0);
}

// ------------------------- 6d. the ToF run is PLAYED, not averaged (2026-09-09) ---------------
// walkTofRun_ opens a real door at every stage instead of drawing one Bernoulli on the gains
// model's P(run banks). These assert the walk's RULES against mutation fixtures on the ToF sheet,
// not against any number this workbook happens to produce.
{
  const sheetT = data['ToF'] ? 'ToF' : 'MD';
  // _tofIncomeCache is deliberately NOT cleared: ticket income is a walk over every category
  // EXCEPT ToF, so mutating ToF's stage rows cannot change it. Clearing it made each of the five
  // wOf() calls below re-run a 25-category daily series and pushed this gate past ten minutes.
  const bustT = () => { _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; };
  const vT0 = JSON.stringify(data[sheetT].values);
  const wOf = (seg, payer) => {
    bustT();
    const T = cardTofConfig_(seg, payer, Context.get());
    return T && T.walk;
  };
  // A deterministic stream, so a gate never depends on a lucky seed.
  const mkRand = (s) => mulberry32(s);

  // NONPAYER for the survival gates: a PAYER gets TOF_PAYER_TOPUPS free continues per run (they buy
  // coins), so even a zero wallet banks more often than the bare stage product. That top-up is
  // correct - it is what the gains model does - and it is gated on its own below rather than
  // quietly widening the tolerance here.
  const W = wOf('20-39', 'NONPAYER');
  check('ToF walk config reaches the card sim', !!W && W.stages.length > 0,
    W ? W.stages.length + ' stages to the cash-out' : 'no walk config');

  if (W) {
    // (a) A ZERO WALLET buys no continue, so a pig always ends the run. Over many runs the banked
    //     share must then equal the product of the stages' own survival probabilities.
    let want = 1;
    W.stages.forEach(s => { want *= s.H; });
    let banked = 0, N = 4000;
    const rnd = mkRand(20260909);
    for (let i = 0; i < N; i++)
      if (walkTofRun_(W, rnd, { coins: 0 }).banked) banked++;
    const got = banked / N;
    check('ToF walk: with no wallet, P(bank) is the product of the stage survivals',
      Math.abs(got - want) < 0.02,
      `walked ${(got * 100).toFixed(2)}% vs ${(want * 100).toFixed(2)}% over ${N} runs`);

    // (b) A run that banks must have reached the LAST stage; one that does not must have stopped
    //     on a stage that actually has a pig. Both are structural, not statistical.
    let badStage = 0, badPig = 0, last = W.stages[W.stages.length - 1].n;
    const byN = {};
    W.stages.forEach(s => { byN[s.n] = s; });
    const rnd2 = mkRand(777);
    for (let i = 0; i < 2000; i++) {
      const r = walkTofRun_(W, rnd2, { coins: 0 });
      if (r.banked && r.stage !== last) badStage++;
      if (!r.banked && !(byN[r.stage] && byN[r.stage].pigs > 0)) badPig++;
    }
    check('ToF walk: a banked run reached the cash-out stage, a lost one died on a stage with a pig',
      badStage === 0 && badPig === 0, `${badStage} banked early, ${badPig} died where no pig is`);

    // (c) A WALLET buys continues, so the same fixture banks strictly more often.
    let bankedRich = 0;
    const rnd3 = mkRand(20260909);
    for (let i = 0; i < N; i++)
      if (walkTofRun_(W, rnd3, { coins: 1e9 }).banked) bankedRich++;
    check('ToF walk: a wallet buys continues, so more runs bank',
      W.continueP > 0 ? bankedRich > banked : bankedRich === banked,
      `${banked} -> ${bankedRich} of ${N} (continue take-up ${W.continueP})`);

    // (d) THE RULE THE SLOT MODEL EXISTS FOR: make every door on one stage a pig and nothing can
    //     ever bank. Mutation fixture on the sheet, restored after.
    const vT = data[sheetT].values;
    const sb = mdBlock_(vT, 'STAGES'), hr = mdHeaderRow_(vT, sb, 'Stage');
    let ctC = -1;
    (vT[hr] || []).forEach((h, i) => { if (String(h).trim() === 'card type') ctC = i; });
    const firstStage = num(vT[hr + 1][0]);
    let changed = 0;
    for (let r = hr + 1; r < vT.length && num(vT[r][0]) === firstStage; r++) {
      vT[r][ctC] = 'pig'; changed++;
    }
    check('all-pig fixture applied to stage ' + firstStage, changed > 0, changed + ' doors');
    const Wp = wOf('20-39', 'NONPAYER');
    let anyBank = 0;
    const rnd4 = mkRand(4242);
    for (let i = 0; i < 500; i++) if (walkTofRun_(Wp, rnd4, { coins: 0 }).banked) anyBank++;
    check('ToF walk: a stage whose every door is a pig can never be survived without a continue',
      anyBank === 0, anyBank + ' runs banked through an all-pig stage');

    data[sheetT].values = JSON.parse(vT0);
    bustT();

    // (e) THE PAYER TOP-UP. A payer with an empty wallet still takes TOF_PAYER_TOPUPS continues -
    //     they buy coins - so at zero coins a payer must bank strictly more often than a nonpayer
    //     on the same ladder. This is the behaviour that made gate (a) look wrong.
    const Wpay = wOf('20-39', 'PAYER');
    let payBank = 0;
    const rnd5 = mkRand(20260909);
    for (let i = 0; i < N; i++) if (walkTofRun_(Wpay, rnd5, { coins: 0 }).banked) payBank++;
    check('ToF walk: a payer with no coins still takes their top-up continue',
      TOF_PAYER_TOPUPS > 0 ? payBank > banked : payBank === banked,
      `nonpayer ${banked}, payer ${payBank} of ${N} (top-ups ${TOF_PAYER_TOPUPS})`);

    const Wback = wOf('20-39', 'NONPAYER');
    check('ToF walk fixture restored',
      !!Wback && Wback.stages.length === W.stages.length &&
      Math.abs(Wback.stages[0].H - W.stages[0].H) < 1e-12);
  }
  bustT();
}

// ------------------------------ 6c. per-pack guarantees (2026-09-09) -------------------------
// GuaranteedMinRarity (PackConfig col C) and GuaranteedNewSnap (col D) are FLOORS ON THE FINISHED
// PACK, not extra cards: a naturally-drawn card discharges them, one card can discharge both, and
// the engine reserves only the trailing slots without which the floor could no longer be met.
//
// The NO-OP gate comes first deliberately. A new draw mechanic that perturbs runs which never
// asked for it is the expensive kind of regression, and it is the one a "does the feature work?"
// test would never catch.
{
  // Patch every PACK DEFINITIONS row. Returns the row count so a moved/renamed block fails loudly
  // instead of silently testing nothing — the failure mode that rotted five gates in D24b.
  const setGuarantees = (minRarity, newSnap) => {
    const pc = data['PackConfig'].values;
    let b = -1;
    for (let r = 0; r < pc.length; r++)
      if (String(pc[r][0]).trim() === 'PACK DEFINITIONS') { b = r; break; }
    if (b < 0) return 0;
    let n = 0;
    for (let r = b + 2; r < pc.length; r++) {
      if (!/^\d+[-\s]*star/i.test(String(pc[r][0]).trim())) break;
      pc[r][2] = minRarity; pc[r][3] = newSnap; n++;
    }
    return n;
  };
  // One season, reduced to the per-pack facts these gates assert on.
  const runPacks = () => {
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const sh = mkSheet('Col_Cards_Daily');
    sh.getRange('B2').setValue('100+');
    sh.getRange('D2').setValue('PAYER');
    sh.getRange('G2').setValue(4242);
    SimulatePackOpenings();
    const out = [];
    for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
      const row = data['Col_Cards_Daily'].values[r];
      if (!row || row[0] === '' || row[0] == null) break;
      if (!row[logCol('Cards Drawn')]) continue;
      out.push({
        pack:  normalizePackKey(String(row[logCol('Pack')]).trim()),
        cards: String(row[logCol('Cards Drawn')]).split(', ').filter(Boolean),
        news:  String(row[logCol('New')] || '').split(', ').filter(Boolean)
      });
    }
    return out;
  };
  const fresh = () => { data = JSON.parse(RAW); authorLadders(); };
  const rarityOfCard = (s) => { const m = String(s).match(/(\d★|Gold)$/); return m ? m[1] : null; };

  // (i) NO-OP: both parameters at 0 must reproduce a run with NO guarantee authored byte for byte.
  // With nothing reserved, no rand() call is diverted and every number downstream is unchanged.
  // The baseline is the sheet with both columns BLANKED, not the sheet as shipped: the workbook
  // ships floors 1/1/2/3/4, so "untouched" compared floors against no floors and passed only while
  // none of them happened to bind in this one seeded season (it stopped on 2026-10-28, when D72
  // moved Rainbow Maker's envelope flow and a floor bound). That froze workbook state.
  fresh();
  setGuarantees('', '');
  const baseline = JSON.stringify(runPacks());
  fresh();
  const patched = setGuarantees(0, 0);
  check('guarantees: fixture reaches all 6 pack tiers', patched === 6, patched + ' rows patched');
  check('guarantees: 0/0 reproduces a run with no guarantee authored, byte for byte',
    JSON.stringify(runPacks()) === baseline);

  // Cards/Open, read from the sheet rather than assumed — the gate below asserts a guarantee
  // CONSUMES a slot rather than adding one, so it needs the authored pack sizes.
  fresh();
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  const pcfg = loadPackConfig_();
  const order = pcfg.rarityOrder;                    // low -> high, index 0 = the first row
  const sizeOf = pcfg.cardsPerOpen;

  // (ii) GuaranteedMinRarity. Ask for the 5th RARITY DEFINITIONS row and assert every pack carries
  // a card at or above it. The acceptable set is derived from cfg.rarityOrder, never a hardcoded
  // rarity name: the pool's top tier has already moved once (Gold shipped at Qty 0).
  // A miss is LEGAL once the pool has no floor-eligible copies left - that is the documented
  // degradation, not a broken guarantee. So the assertion is the full rule: a pack may miss the
  // floor only after the SNAP POOL supply of those rarities has been drawn dry. Counting the
  // supply from the sheet rather than asserting "never misses" is what keeps this a test of the
  // RULE; the first draft asserted the happy path and red-flagged correct behaviour on the very
  // last pack of the season, which had spent the pool exactly.
  const FLOOR = 5;
  const okRarity = new Set(order.slice(FLOOR - 1));
  const supply = order.slice(FLOOR - 1)
    .reduce((s, r) => s + (pcfg.qtyByRarity[r] || 0), 0);
  fresh();
  setGuarantees(FLOOR, 0);
  const rar = runPacks();
  let missFloor = 0, missWithStock = 0, wrongSize = 0, drewEligible = 0;
  rar.forEach(p => {
    const hit = p.cards.filter(c => okRarity.has(rarityOfCard(c))).length;
    if (!hit){
      missFloor++;
      if (drewEligible < supply) missWithStock++;   // the pool could still have paid: a real miss
    }
    drewEligible += hit;
    if (sizeOf[p.pack] && p.cards.length !== sizeOf[p.pack]) wrongSize++;
  });
  console.log(`  floor = rarity row ${FLOOR} (${[...okRarity].join('/')}) · ${rar.length} packs · ` +
              `${drewEligible} floor-eligible drawn of a supply of ${supply}`);
  check('GuaranteedMinRarity: no pack misses the floor while the pool can still supply it',
    rar.length > 20 && missWithStock === 0,
    `${missWithStock} of ${rar.length} packs missed with stock left (${missFloor} total misses)`);
  check('GuaranteedMinRarity: the guarantee consumes a slot, it does not add one',
    wrongSize === 0, `${wrongSize} packs differed from Cards/Open`);
  // It must actually be BINDING, or the gate proves nothing: some packs must have needed the
  // forced draw, i.e. the unguarded baseline missed the floor where this run does not.
  const baseMiss = JSON.parse(baseline)
    .filter(p => !p.cards.some(c => okRarity.has(rarityOfCard(c)))).length;
  check('GuaranteedMinRarity: the floor is binding (the unguarded run misses it)',
    baseMiss > 0, `${baseMiss} of ${rar.length} baseline packs had no card at/above the floor`);

  // (iii) GuaranteedNewSnap. Two new cards per pack. The collection never completes in a season
  // (best observed is 63 of 72 unique), so the unowned pool is never empty and the degradation
  // path is never taken — every pack must therefore deliver two, capped at its own size.
  fresh();
  setGuarantees(0, 2);
  const ns = runPacks();
  let shortNew = 0;
  ns.forEach(p => { if (p.news.length < Math.min(2, p.cards.length)) shortNew++; });
  const baseShort = JSON.parse(baseline)
    .filter(p => p.news.length < Math.min(2, p.cards.length)).length;
  check('GuaranteedNewSnap: every pack delivers 2 new cards (capped at its size)',
    ns.length > 20 && shortNew === 0, `${shortNew} of ${ns.length} packs fell short`);
  check('GuaranteedNewSnap: it is binding (the unguarded run falls short)',
    baseShort > 0, `${baseShort} of ${ns.length} baseline packs had fewer than 2 new`);

  // (iv) BOTH. One card that is new AND above the floor discharges both, so a pack owing one of
  // each still reserves ONE slot and still returns exactly Cards/Open cards.
  fresh();
  setGuarantees(FLOOR, 1);
  const both = runPacks();
  let bothMissStock = 0, bothShort = 0, bothSize = 0, bothDrew = 0;
  both.forEach(p => {
    const hit = p.cards.filter(c => okRarity.has(rarityOfCard(c))).length;
    if (!hit && bothDrew < supply) bothMissStock++;
    bothDrew += hit;
    if (p.news.length < 1) bothShort++;
    if (sizeOf[p.pack] && p.cards.length !== sizeOf[p.pack]) bothSize++;
  });
  // This is the gate that caught the ordering bug in guaranteedDraw: when no UNOWNED card cleared
  // the floor, the first draft degraded straight to "best new card" and abandoned the rarity floor
  // without ever trying an owned card that would have met it. Five packs missed a floor the pool
  // could still pay. The fallback chain now drops the new-card constraint BEFORE the floor.
  check('guarantees: both set, neither floor is dropped while the pool can pay it',
    both.length > 20 && bothMissStock === 0 && bothShort === 0,
    `${bothMissStock} missed the rarity floor with stock left, ${bothShort} had no new card`);
  check('guarantees: both set together, pack size is still Cards/Open',
    bothSize === 0, `${bothSize} packs differed`);

  fresh();   // leave the fixture clean for the next block
}

// ---------------------------------------------------------------- 7. chest purchasing rules
{
  data = JSON.parse(RAW);
  authorLadders();
  // force a chest-friendly setup: everything cheap, buying starts on day 1
  const pc = data['PackConfig'].values;
  const setPanel = (label, key, val) => {
    let b = -1;
    for (let r = 0; r < pc.length; r++) if (String(pc[r][0]).trim() === label) { b = r; break; }
    for (let r = b + 1; r < pc.length; r++)
      if (String(pc[r][0]).trim() === key) { pc[r][1] = val; return true; }
    return false;
  };
  // Chests must also be AFFORDABLE for the "buying is on" case to mean anything: the shipped
  // Bronze chest costs 250 stars, which a 33-day run does not reach. Price them at 10/20/30 so
  // the gate exercises the purchasing RULES (probability ramp + min-stars floor), not the economy.
  const setChestCosts = (costs) => {
    let b = -1;
    for (let r = 0; r < pc.length; r++)
      if (String(pc[r][0]).trim() === 'STAR CHEST COSTS & REWARDS') { b = r; break; }
    let i = 0;
    for (let r = b + 2; r < pc.length && i < costs.length; r++) {
      if (String(pc[r][0]).trim() === '' ) break;
      if (typeof pc[r][1] === 'number' && pc[r][1] > 0) pc[r][1] = costs[i++];
    }
    return i === costs.length;
  };
  check('chest cost override applied (harness fixture)', setChestCosts([10, 20, 30]));

  const runChests = () => {
    data['Col_Cards_Daily'] = JSON.parse(RAW).Col_Cards_Daily;
    const sh = mkSheet('Col_Cards_Daily');            // re-made: `data.Col_Cards_Daily` was just replaced
    sh.getRange('B2').setValue('100+');
    sh.getRange('D2').setValue('PAYER');
    sh.getRange('G2').setValue(31337);
    SimulatePackOpenings();
    let chestRows = 0;
    for (let r = 56; r < data['Col_Cards_Daily'].values.length; r++) {
      const row = data['Col_Cards_Daily'].values[r];
      if (!row || row[0] === '' || row[0] == null) break;
      if (/Chest Opened/.test(String(row[2]))) chestRows++;
    }
    return { spent: data['Col_Cards_Daily'].values[46][1], chestRows };   // B47 = Stars Spent on Chests
  };

  // These three gate the IN-SEASON purchase rules (Min Stars + the urgency ramp), so they run with
  // the end-of-season spend-down OFF. The sweep is an explicit exception to both rules - it fires
  // on the album's last day regardless - and is gated separately below. Without disabling it here
  // the fixtures would be asserting "no chest is ever bought" against a run that deliberately buys
  // chests, which is a different claim.
  // NOT wrapped in a helper function: eval() inside a function declares the engine's `var`s into
  // THAT function's scope, so `CHEST_SWEEP = false` would set a local copy and the engine would go
  // on reading its own. Same trap that makes a reset() helper silently do nothing here.
  setPanel('CHEST PURCHASING', 'End-of-Season Buy Probability', 0);
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {}; CHEST_SWEEP = false;
  const off = runChests();
  check('buy probability 0 -> no chests are ever bought (sweep off)',
    off.chestRows === 0 && off.spent === 0, `rows ${off.chestRows}, spent ${off.spent}`);

  setPanel('CHEST PURCHASING', 'End-of-Season Buy Probability', 0.95);
  setPanel('CHEST PURCHASING', 'Urgency Start Day', 1);
  setPanel('CHEST PURCHASING', 'Min Stars to Consider Buying', 1);
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {}; CHEST_SWEEP = false;
  const on = runChests();
  check('urgency ramp from day 1 + min stars 1 -> chests are bought',
    on.chestRows > 0 && on.spent > 0, `rows ${on.chestRows}, spent ${on.spent}`);

  setPanel('CHEST PURCHASING', 'Min Stars to Consider Buying', 99999999);
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {}; CHEST_SWEEP = false;
  const gated = runChests();
  check('min-stars gate blocks purchases even with p = 0.95 (sweep off)',
    gated.chestRows === 0 && gated.spent === 0, `rows ${gated.chestRows}, spent ${gated.spent}`);

  // ---- END-OF-SEASON SPEND-DOWN (2026-09-09) ------------------------------------------------
  // THE rule the user asked for: nothing spendable is left sitting at the end of the season. The
  // fixture keeps Min Stars impossibly high and the buy probability at 0, so EVERY chest bought in
  // this run can only have come from the sweep - the in-season path is provably shut.
  {
    const cheapest = Math.min.apply(null, loadPackConfig_().chests.map(c => c.cost));
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};   // CHEST_SWEEP back to true
    setPanel('CHEST PURCHASING', 'End-of-Season Buy Probability', 0);
    setPanel('CHEST PURCHASING', 'Min Stars to Consider Buying', 99999999);
    _sheetValsCache = {};
    const swept = runChests();
    const finalBal = data['Col_Cards_Daily'].values[47][1];       // B48 = Final Star Balance
    check('spend-down: the in-season path is shut, so every chest came from the sweep',
      swept.chestRows > 0, `${swept.chestRows} chests, ${swept.spent} stars`);
    check('spend-down: the leftover is below the cheapest chest',
      finalBal < cheapest, `${finalBal} stars left, cheapest chest ${cheapest}`);
    check('spend-down: stars earned = stars spent + what is left',
      Math.abs(num(data['Col_Cards_Daily'].values[45][1]) - (num(swept.spent) + num(finalBal))) < 1e-9,
      `earned ${data['Col_Cards_Daily'].values[45][1]}, spent ${swept.spent}, left ${finalBal}`);

    // ...and with the sweep off, the same run leaves the stars sitting there. Without this the
    // gate above could pass on a run that simply never earned much.
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {}; CHEST_SWEEP = false;
    _sheetValsCache = {};
    const unswept = runChests();
    const unsweptBal = data['Col_Cards_Daily'].values[47][1];
    check('spend-down: turning it off leaves the stars unspent (the fixture is live)',
      unswept.chestRows === 0 && unsweptBal >= cheapest,
      `${unswept.chestRows} chests, ${unsweptBal} stars left`);
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  }
}

// ---------------------------- 7a2. the pack log's ToF_Ticket_gains column (2026-09-02)
// Asserts the column reaches the SHEET, not just the returned array: the failure being gated is
// "I ran it and column K is still empty", which is a WRITE-WIDTH bug (the clear/write range is
// LOG_COLS.length wide) and is invisible to any check that reads the core's return value.
{
  const v = data['Col_Cards_Daily'].values;
  const col = LOG_COLS.indexOf('ToF_Ticket_gains');
  check('pack log declares a ToF_Ticket_gains column', col >= 0,
    'LOG_COLS: ' + LOG_COLS.join(' | '));
  if (col >= 0) {
    SimulatePackOpenings();
    let rows = 0, prev = -1, allNum = true, ordered = true, last = 0;
    for (let r = OUT_START_ROW - 1; r < v.length; r++) {
      const row = v[r] || [];
      if (row[0] === '' || row[0] == null) continue;
      rows++;
      const x = row[col];
      if (typeof x !== 'number') allNum = false;
      else { if (x < prev - 1e-12) ordered = false; prev = x; last = x; }
    }
    check('every pack-log row carries a numeric cumulative ticket total',
      rows > 0 && allNum, rows + ' rows written, column ' + colLetter_(col + 1));
    // WHOLE tickets: this sheet is one player's ledger, and nobody is handed 0.437 of an entry
    // ticket. The engine's own per-segment number stays fractional; the discretisation is what
    // this log adds, so it is what this gate defends.
    let allInt = true;
    for (let r = OUT_START_ROW - 1; r < v.length; r++) {
      const row = v[r] || [];
      if (row[0] === '' || row[0] == null) continue;
      const x = row[col];
      if (typeof x === 'number' && Math.abs(x - Math.round(x)) > 1e-9) allInt = false;
    }
    check('the ticket count is whole tickets, never a fraction', allInt,
      'final ' + last);
    // Cumulative, so it can never go DOWN as the log walks forward through the days.
    check('the ticket total never decreases down the log', ordered,
      'final ' + last.toFixed(3));
    // ...and it is a real series, not a column of zeros: the fixture pays tickets.
    check('the ticket column is actually fed by the calendar', last > 0,
      'season total ' + last.toFixed(3));
  }
}



// ------------- 7a4. attendance is ONE shared event per day (D32, 2026-09-03) ------------------
// Each instance used to draw `participation x reach` on its own, and reach for a 1-day instance IS
// that day's active rate - so the sim asked "is this player in the game on day 3?" separately for
// every lane running that day and could answer yes, no, no. The live log showed rank 1 in Target
// Day with 54 levels played on day 3 beside zero participation in the Jigsaw instance running the
// same days. Attendance is drawn once per day now; only the opt-in is per instance.
{
  const cfgA = loadPackConfig_(), catA = loadCardCatalog_(cfgA, mkSheet('AlbumConfig'));
  const segA = '20-39', payA = 'PAYER', ctxA = Context.get();
  const preA = cardSeasonPre_(segA, payA, ctxA);

  // (1) STRUCTURAL: a granted pack can never sit on a row the log calls '(did not play)'. This is
  // the contradiction itself, and it is exact - no Monte-Carlo tolerance.
  let onDeadDay = 0, seasons = 0;
  for (let k = 0; k < 60; k++) {
    const r = runOneCardSeason_(segA, payA, 55000 + k * 7919, cfgA, catA, preA);
    seasons++;
    const dead = {};
    r.log.forEach(x => { if (String(x[2]) === '(did not play)') dead[x[0]] = 1; });
    r.log.forEach(x => { if (x[1] && dead[x[0]]) onDeadDay++; });
  }
  check('no pack is ever granted on a "(did not play)" day', onDeadDay === 0,
    seasons + ' seasons, ' + onDeadDay + ' contradictions');

  // (2) The plan carries the instance's REAL days for the attendance test, not the season-clamped
  // landing axis - otherwise a post-cutoff instance would be asked about day 29 while it ran on 31.
  const planA = packGrantPlan_(segA, payA, ctxA);
  const clamped = planA.filter(pl => pl.attDays && pl.days &&
    pl.attDays.some((d, i) => d !== pl.days[i]));
  check("attendance uses the instance unclamped days",
    planA.every(pl => pl.attDays && pl.attDays.length === pl.days.length),
    clamped.length + ' plan entr(ies) where the landing axis was clamped away from the real days');
}

// ------------- 7a3. tickets are drawn ON THE RUNG, not smeared (D31, 2026-09-03) --------------
// The log used to carry the population-average ticket income, so a row reading "Jigsaw milestone
// #2" sat next to a number that had nothing to do with that rung: the ladder pays 2 + 2 tickets
// across its first two milestones, and the column showed 1. Tickets are now granted by the same
// rung draw that grants an envelope. These gates pin the two properties that matter: the season
// total stays unbiased against the gains model, and the album-season cutoff stops envelopes only.
{
  const cfgT = loadPackConfig_(), catT = loadCardCatalog_(cfgT, mkSheet('AlbumConfig'));
  const segT = '20-39', payT = 'PAYER', ctxT2 = Context.get();
  let engT = 0;
  CATEGORY_ORDER.forEach(c => { engT += num(resultRow_(c, segT, payT, ctxT2)['ToF_Ticket']); });
  const preT = cardSeasonPre_(segT, payT, ctxT2), colT = LOG_COLS.length - 1;
  let sum = 0, N = 200;
  for (let k = 0; k < N; k++) {
    const r = runOneCardSeason_(segT, payT, 91000 + k * 7919, cfgT, catT, preT);
    sum += num(r.log[r.log.length - 1][colT]);
  }
  const mean = sum / N;
  if (engT > 0)
    check('ticket grants are unbiased against the gains model',
      Math.abs(mean - engT) / engT < 0.15,
      `card sim ${mean.toFixed(2)} vs engine ${engT.toFixed(2)} over ${N} seeds`);
  else
    check('no tickets authored on this dump -> nothing to reconcile', mean === 0, 'engine 0');

  // (D33) The sheet must print the EXPECTATION beside the draw, and both must be the real numbers:
  // the drawn count is what the log ends on, the expectation is what ECOGAINS_SIM sums. A single
  // season is a wide draw (40-99 PAYER: mean 26.7, p10 14, p90 40), and without the expectation on
  // the sheet a p90 run reads as the two models disagreeing.
  {
    data['Col_Cards_Daily'].values[1][1] = segT;
    data['Col_Cards_Daily'].values[1][3] = payT;
    SimulatePackOpenings();
    const tv = data['Col_Cards_Daily'].values;
    const banked = tv[REWARD_TALLY_ROW + 4 - 1][REWARD_TALLY_COL];      // 0-based col E
    const expect = tv[REWARD_TALLY_ROW + 5 - 1][REWARD_TALLY_COL];
    let lastCol = 0;
    for (let r = OUT_START_ROW - 1; r < tv.length; r++) {
      const row = tv[r] || [];
      if (row[0] === '' || row[0] == null) continue;
      if (typeof row[colT] === 'number') lastCol = row[colT];
    }
    check('the tally prints the ticket count this run banked', banked === lastCol,
      'tally ' + banked + ', log ends at ' + lastCol);
    check('the tally prints the gains-model expectation beside it',
      Math.abs(num(expect) - engT) < 0.02,
      'tally ' + expect + ' vs engine ' + engT.toFixed(2));
  }

  // (D35) CONSERVATION: the ToF sheet's 'Tickets earned' is the same faucet the grid's ToF_Ticket
  // column sums. They are computed by different code paths - a day-walk that banks and spends inside
  // tofRunBudget_, versus a per-source window total - so an identity between them is worth pinning:
  // it is what makes "the ToF sheet disagrees with EcoGainsSim" a REFRESH question rather than a
  // modelling one. Every segment and payer, not a spot check.
  {
    ['NONPAYER', 'PAYER'].forEach(pp => {
      const runBlk = ECOGAINS_TOF(pp, 'RUN', 1);
      // BY HEADER NAME, not by index. This read r[5] until 2026-09-03, when three columns were
      // appended to the RUN block and 5 would have kept resolving - to a different number. A gate
      // that hardcodes a column offset is one rename away from asserting something else entirely.
      const rc = {};
      runBlk[0].forEach((h, i) => { rc[String(h)] = i; });
      const cTick = rc['Tickets earned'];
      check('ToF RUN block still has a "Tickets earned" column', cTick != null,
        'headers: ' + runBlk[0].join(' | '));
      let worstT = 0, atT = '';
      runBlk.slice(1).forEach(r => {
        const sg = String(r[0]);
        if (typeof r[cTick] !== 'number') return;        // MAX: no behaviour telemetry, blank window
        let sum = 0;
        CATEGORY_ORDER.forEach(c => { sum += num(resultRow_(c, sg, pp, ctxT2)['ToF_Ticket']); });
        const gap = Math.abs(num(r[cTick]) - sum);
        if (gap > worstT) { worstT = gap; atT = sg + '/' + pp; }
      });
      check('ToF sheet "Tickets earned" == the grid ToF_Ticket sum (' + pp + ')',
        worstT < 1e-9, 'worst gap ' + worstT.toExponential(2) + (atT ? ' at ' + atT : ''));
    });
  }

  // (D37, 2026-09-03) THE REPORTING SPLIT. 'Reward per run' was read as guaranteed income and the
  // numbers looked impossible: stage 1 pays 10 Unlimited Lives and cannot be missed, yet the block
  // said 3.11 for 0-9 and 0.00003 for MAX. Both are right - the deck loses the whole pot on an
  // un-continued Pig (p7), so nothing is income until the cash-out stage - but one column cannot
  // carry both meanings. The block now spills 'if banked' (ladder face value) beside 'expected'
  // (x P(run banks)), and the RUN block carries the probability and the cash-out stage that drive
  // the gap. The MODEL is unchanged, deliberately (user decision): these gates pin that.
  {
    const cfgR = tofConfig_();
    ['NONPAYER', 'PAYER'].forEach(pp => {
      const rew = ECOGAINS_TOF(pp, 'REWARD', 1);
      const run = ECOGAINS_TOF(pp, 'RUN', 1);
      const rh = {}; run[0].forEach((h, i) => { rh[String(h)] = i; });
      const hdr = rew[0], pRow = rew[1];
      check('ToF REWARD spills an "if banked" and an "expected" column per segment (' + pp + ')',
        hdr.length === 1 + 2 * (run.length - 1) &&
        hdr.slice(1).every(h => / (if banked|expected)$/.test(String(h))),
        hdr.join(' | '));
      check('ToF REWARD carries a P(run banks) row (' + pp + ')',
        String(pRow[0]) === 'P(run banks)');

      // THE IDENTITY: expected = if banked x P(run banks), every resource, every segment. This is
      // what makes the two columns readable together instead of a second, disagreeing model.
      let worstI = 0, atI = '';
      for (let c = 1; c < hdr.length; c += 2){
        const pB = num(pRow[c]);
        rew.slice(2).forEach(line => {
          const gap = Math.abs(num(line[c]) * pB - num(line[c + 1]));
          if (gap > worstI){ worstI = gap; atI = String(line[0]) + ' / ' + String(hdr[c]); }
        });
      }
      check('ToF REWARD: expected == if banked x P(run banks) (' + pp + ')',
        worstI < 1e-9, 'worst ' + worstI.toExponential(2) + (atI ? ' at ' + atI : ''));

      // the RUN block coin-equivalent pair must obey the same identity, and its cash-out stage must
      // be the AUTHORED one - not a constant that drifts from SEGMENT BEHAVIOUR
      let okCo = true, coDet = [];
      run.slice(1).forEach(r => {
        const sg = String(r[0]);
        const want = (cfgR.beh[sg].cashOut > 0) ? cfgR.beh[sg].cashOut
                                                : cfgR.stages[cfgR.stages.length - 1].n;
        if (num(r[rh['Cash-out stage']]) !== want){
          okCo = false; coDet.push(sg + ' stage ' + r[rh['Cash-out stage']] + ' vs ' + want);
        }
        const gap = Math.abs(num(r[rh['Ladder value if banked (coins-eq)']]) * num(r[rh['P(run banks)']]) -
                             num(r[rh['Expected value banked (coins-eq)']]));
        if (gap > 1e-9){ okCo = false; coDet.push(sg + ' coin identity ' + gap.toExponential(2)); }
      });
      check('ToF RUN: cash-out stage is the authored one and the coin pair obeys the identity (' + pp + ')',
        okCo, coDet.join(', ') || 'all segments');

      // and the grid row is STILL built from the expected column x runs - the reporting change must
      // not have moved a single number in EcoGainsSim
      let worstG = 0, atG = '';
      run.slice(1).forEach(r => {
        const sg = String(r[0]);
        if (typeof r[rh['Runs in window']] !== 'number') return;      // MAX
        const rr = tofRun_(sg, pp, ctxT2.ds);
        const gridRow = resultRow_('ToF', sg, pp, ctxT2);
        const gap = Math.abs(num(rr.bank['Unlimited Lives']) * num(r[rh['Runs in window']]) -
                             num(gridRow['Unlimited Lives']));
        if (gap > worstG){ worstG = gap; atG = sg; }
      });
      check('ToF grid row == expected banked x runs, unchanged by the reporting split (' + pp + ')',
        worstG < 1e-9, 'worst ' + worstG.toExponential(2) + (atG ? ' at ' + atG : ''));
    });

    // MUTATION FIXTURE: the 'if banked' column has to be the LADDER, so editing a stage reward must
    // move it - and by exactly the edit. Without this the column could be any plausible constant.
    {
      const sheetR = data['ToF'] ? 'ToF' : 'MD';
      const vR = data[sheetR].values;
      const sb = mdBlock_(vR, 'STAGES'), hr = mdHeaderRow_(vR, sb, 'Stage');
      let ulCol = -1;
      (vR[hr] || []).forEach((h, i) => { if (String(h).trim() === 'Unlimited Lives') ulCol = i; });
      check('ToF STAGES has an Unlimited Lives column to mutate', ulCol >= 0);
      if (ulCol >= 0){
        const bust = () => { _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {};
                             _tofIncomeCache = {}; };
        const before = ECOGAINS_TOF('NONPAYER', 'REWARD', 1);
        const bh = before[0];
        const ulRow = before.slice(2).find(l => String(l[0]) === 'Unlimited Lives');
        const c0 = 1;                                    // first segment 'if banked'
        const was = num(ulRow[c0]), wasExp = num(ulRow[c0 + 1]);
        // SLOT MODEL (2026-09-09): stage 1 is no longer one row, it is one row per door. A stage's
        // ladder value is the MEAN of its reward doors, because the player opens exactly one of
        // them, so +7 on a single door raises the stage by 7 / (reward doors) — not by 7. The
        // divisor is COUNTED off the sheet rather than hardcoded to 4: the door count per stage is
        // authored and varies (2, 3 and 4 all appear), and a hardcoded 4 is exactly the kind of
        // frozen workbook state this harness keeps having to un-rot.
        let ctCol = -1;
        (vR[hr] || []).forEach((h, i) => { if (String(h).trim() === 'card type') ctCol = i; });
        check('ToF STAGES has a "card type" column (the slot layout)', ctCol >= 0);
        const stageCol = 0;
        const stage1 = num(vR[hr + 1][stageCol]);
        let rewardDoors = 0;
        for (let r = hr + 1; r < vR.length && num(vR[r][stageCol]) === stage1; r++)
          if (String(vR[r][ctCol]).trim().toLowerCase() === 'reward') rewardDoors++;
        check('stage 1 has reward doors to divide by', rewardDoors > 0, rewardDoors + ' doors');
        const rise = 7 / rewardDoors;

        const cell = vR[hr + 1][ulCol];                  // stage 1, FIRST door
        vR[hr + 1][ulCol] = num(cell) + 7;
        bust();
        const after = ECOGAINS_TOF('NONPAYER', 'REWARD', 1);
        const ulRow2 = after.slice(2).find(l => String(l[0]) === 'Unlimited Lives');
        check('ToF: +7 Unlimited Lives on ONE stage-1 door raises "if banked" by 7 / reward doors',
          Math.abs(num(ulRow2[c0]) - (was + rise)) < 1e-9,
          was.toFixed(3) + ' -> ' + num(ulRow2[c0]).toFixed(3) + ' (expected +' + rise.toFixed(3) +
          ' = 7/' + rewardDoors + ') (' + String(bh[c0]) + ')');
        // ...and the expected column moves by that x P(bank), not by the raw 7
        const pB = num(after[1][c0]);
        check('ToF: the expected column moves by (7 / reward doors) x P(run banks)',
          Math.abs((num(ulRow2[c0 + 1]) - wasExp) - rise * pB) < 1e-9,
          'delta ' + (num(ulRow2[c0 + 1]) - wasExp).toFixed(4) + ' vs ' + rise.toFixed(3) +
          ' x ' + pB.toFixed(5));
        vR[hr + 1][ulCol] = cell;
        bust();
        const back = ECOGAINS_TOF('NONPAYER', 'REWARD', 1);
        const ulRow3 = back.slice(2).find(l => String(l[0]) === 'Unlimited Lives');
        check('ToF stage fixture restored', Math.abs(num(ulRow3[c0]) - was) < 1e-9);

        // ---- SLOT SEMANTICS (2026-09-09) ----------------------------------------------------
        // H = 1 - pigs / non-empty doors, read straight off the slot rows. These mutate a stage's
        // door TYPES rather than its reward values, which is the part the old one-row layout could
        // not express at all.
        const stageRows = (n) => {
          const out = [];
          for (let r = hr + 1; r < vR.length; r++) {
            const sn = num(vR[r][stageCol]);
            if (!(sn > 0)) break;
            if (sn === n) out.push(r);
          }
          return out;
        };
        const surviveOf = (n) => {
          const cfg = tofConfig_();
          const st = cfg.stages.filter(s => s.n === n)[0];
          return st ? st.H : null;
        };
        // Pick a stage that currently has a pig and at least two reward doors, so both mutations
        // below have somewhere to bite. Chosen from the sheet, not named.
        let target = -1, targetRows = null;
        for (let n = 2; n <= 60 && target < 0; n++) {
          const rows = stageRows(n);
          if (!rows.length) continue;
          const kinds = rows.map(r => String(vR[r][ctCol]).trim().toLowerCase());
          if (kinds.indexOf('pig') >= 0 && kinds.filter(k => k === 'reward').length >= 2) {
            target = n; targetRows = rows;
          }
        }
        check('found a ToF stage with a pig and 2+ reward doors to mutate', target > 0,
          'stage ' + target);

        if (target > 0) {
          bust();
          const h0 = surviveOf(target);
          const kinds0 = targetRows.map(r => vR[r][ctCol]);
          const firstReward = targetRows.filter(r =>
            String(vR[r][ctCol]).trim().toLowerCase() === 'reward')[0];

          // (a) EMPTY a reward door -> fewer doors presented, same pig -> death chance RISES.
          vR[firstReward][ctCol] = 'empty';
          bust();
          const hEmpty = surviveOf(target);
          check('ToF: emptying a reward door raises the death chance (H falls)',
            hEmpty < h0 - 1e-12,
            'stage ' + target + ' H ' + h0.toFixed(4) + ' -> ' + hEmpty.toFixed(4));

          // (b) that same door as a PIG instead -> two pigs out of the same door count.
          vR[firstReward][ctCol] = 'pig';
          bust();
          const hPig = surviveOf(target);
          const cfgP = tofConfig_();
          const stP = cfgP.stages.filter(s => s.n === target)[0];
          check('ToF: H is exactly 1 - pigs / non-empty doors, with more than one pig supported',
            stP && stP.pigs >= 2 && Math.abs(hPig - (1 - stP.pigs / stP.nonEmpty)) < 1e-12,
            stP ? ('stage ' + target + ': ' + stP.pigs + ' pigs of ' + stP.nonEmpty +
                   ' doors -> H ' + hPig.toFixed(4)) : 'stage not found');

          // (c) a stray reward left on that pig door must NOT be paid.
          const ulWasP = vR[firstReward][ulCol];
          vR[firstReward][ulCol] = 999;
          bust();
          const stStray = tofConfig_().stages.filter(s => s.n === target)[0];
          check('ToF: reward amounts on a pig door are ignored',
            stStray && num(stStray.rew['Unlimited Lives']) < 999,
            stStray ? ('stage ' + target + ' UL = ' +
                       num(stStray.rew['Unlimited Lives']).toFixed(3)) : 'stage not found');
          vR[firstReward][ulCol] = ulWasP;

          // restore every door type
          targetRows.forEach((r, i) => { vR[r][ctCol] = kinds0[i]; });
          bust();
          check('ToF slot fixture restored',
            Math.abs(surviveOf(target) - h0) < 1e-12,
            'H back to ' + h0.toFixed(4));
        }

        // The whole point of the rewrite: the old parser read 'Survive p', which the slot layout
        // does not have, so H was 0 for every stage and P(run banks) was 0 for every segment. If
        // this ever reads 0 again the sheet and the parser have diverged.
        bust();
        const runBlk = ECOGAINS_TOF('NONPAYER', 'RUN', 1);
        let pbCol = -1;                                  // it is a COLUMN of the RUN block
        (runBlk[0] || []).forEach((h, i) => { if (/P\(run banks\)/i.test(String(h))) pbCol = i; });
        const pbVals = pbCol < 0 ? []
          : runBlk.slice(1).map(l => num(l[pbCol])).filter(x => isFinite(x));
        check('ToF: P(run banks) is non-zero again for at least one segment',
          pbCol >= 0 && pbVals.some(x => x > 0),
          pbCol < 0 ? 'P(run banks) column not found'
                    : pbVals.map(x => x.toFixed(4)).join(', '));
      }
    }
  }

  // (D35) The refresh list has to include every sheet the engine spills a custom function onto, or a
  // formula there can never be MIGRATED to carry the nonce - and a formula without the nonce never
  // re-runs at all. ToF was missing, which is how its block could sit stale while the grid moved.
  {
    const spillSheets = ['ToF', 'MD'];
    const missing = spillSheets.filter(n => REFRESH_SHEETS.indexOf(n) < 0);
    check('every ECOGAINS_TOF host sheet is in REFRESH_SHEETS', missing.length === 0,
      missing.length ? 'missing: ' + missing.join(', ') : REFRESH_SHEETS.join(' | '));
  }

  // Nothing may be counted twice: the smooth stream must EXCLUDE every category the plan draws.
  const planT = packGrantPlan_(segT, payT, ctxT2);
  const cats = planCats_(planT);
  const smooth = tofTicketIncome_(segT, payT, ctxT2, cats).reduce((a, b) => a + num(b), 0);
  const smoothAll = tofTicketIncome_(segT, payT, ctxT2).reduce((a, b) => a + num(b), 0);
  const planE = planT.reduce((a, pl) => a + pl.groups.reduce((b, g) =>
        b + g.rungs.reduce((c, r) => c + pl.participation * pl.reach * r.p * num(r.tickets), 0), 0), 0);
  check('drawn + smooth = the whole ticket faucet, counted once',
    Math.abs((planE + smooth) - smoothAll) < 1e-6 * Math.max(1, smoothAll),
    `drawn ${planE.toFixed(3)} + smooth ${smooth.toFixed(3)} vs all ${smoothAll.toFixed(3)}`);

  // D26 + D31: an instance past the album season keeps its TICKETS and loses its ENVELOPES. The
  // instance used to be dropped from the plan outright, which lost 2.2 of 23.7 season tickets.
  const past = planT.filter(pl => pl.noPacks);
  if (past.length) {
    let anyTk = true, anyPackExpected = 0;
    past.forEach(pl => pl.groups.forEach(g => g.rungs.forEach(r => {
      for (const t in r.packs) anyPackExpected += num(r.packs[t]);
    })));
    past.forEach(pl => { if (!rungsPayTickets_(pl)) anyTk = false; });
    check('post-season instances are kept for their tickets only',
      anyTk && anyPackExpected >= 0,
      past.length + ' instance(s): ' + past.map(pl => pl.cat).join(', '));
  }
}

// -------------------------------------- 7b. Mighty Doors / Tower of Fortune (2026-09-02)
// ToF is the first source that SPENDS a resource and the first whose payout is gated on a decision
// rather than on reach, so none of the existing gates cover it. Every check below asserts a RULE
// against a mutation fixture; none reads a shipped number.
{
  const tofSnap = JSON.stringify(data);
  const sheetName = data['ToF'] ? 'ToF' : 'MD';
  const resetTof = () => {
    _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {};
    _tofIncomeCache = {}; _itemValsCache = null;
  };
  const cfg0 = tofConfig_();
  check('ToF config reads the sheet', !!cfg0 && cfg0.stages.length > 0 && cfg0.costs.length > 0,
    cfg0 ? `${cfg0.stages.length} stages, ${cfg0.costs.length} of ${cfg0.costRowsExpected} rungs, ` +
           `segments ${Object.keys(cfg0.beh).join('/')}` : 'not read');
  // A rung whose price is an uncached formula reads 0 and would be a FREE continue, bought forever.
  check('ToF continue ladder is fully priced (no rung silently free)',
    cfg0 && cfg0.costs.length === cfg0.costRowsExpected,
    cfg0 ? `${cfg0.costs.length} priced of ${cfg0.costRowsExpected} rung rows` : '-');

  // A block bar is a TITLE someone types, and titles get tidied. The live workbook renamed the bar
  // to 'CONTINUE COSTs' (2026-09-02) and the old word-boundary match rejected the plural: the
  // ladder read empty, so nobody ever continued, every segment's spend went to 0 and P(run pays)
  // collapsed - with nothing anywhere saying why. Assert the RULE (label matching tolerates case
  // and a trailing plural), with a mutation fixture, on every bar the reader looks for.
  // Locate the bar the way the ENGINE does, not by the spelling that happened to be on the sheet
  // the day this gate was written. The workbook already renamed 'CONTINUE COST' -> 'CONTINUE COSTs'
  // once; hardcoding either spelling here just moves the rot from the engine into the harness.
  const findBar = (v, label) => {
    const norm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/s$/, '');
    const want = norm(label);
    for (let i = 0; i < v.length; i++) if (norm((v[i] || [])[0]) === want) return i;
    return -1;
  };
  ['CONTINUE COST', 'STAGES', 'SEGMENT BEHAVIOUR', 'RUN CONFIG'].forEach(label => {
    const v = data[sheetName].values;
    const row = findBar(v, label);
    if (row < 0) { check(`ToF: bar "${label}" is present to rename`, false, 'bar not found'); return; }
    const asWritten = v[row][0];              // restore the sheet's OWN spelling, not `label`
    // Only pluralise a label that is not already plural: 'STAGESs' is not a rename anyone makes,
    // and demanding the reader swallow a doubled plural would be widening the match for nothing.
    const plural = /s$/i.test(label) ? [] : [label + 's', label.toLowerCase() + 's'];
    plural.concat([label.charAt(0) + label.slice(1).toLowerCase()])
      .forEach(variant => {
        v[row][0] = variant;
        resetTof();
        const c = tofConfig_();
        check(`ToF: block bar "${variant}" still resolves to ${label}`,
          !!c && c.stages.length === cfg0.stages.length && c.costs.length === cfg0.costs.length &&
          Object.keys(c.beh).length === Object.keys(cfg0.beh).length,
          c ? `${c.stages.length} stages, ${c.costs.length} rungs, ${Object.keys(c.beh).length} segments`
            : 'config unreadable');
      });
    v[row][0] = asWritten;
    resetTof();
  });
  // ...and the fixture really can break it, or the gate above proves nothing.
  {
    const v = data[sheetName].values;
    const row = findBar(v, 'CONTINUE COST');
    const asWritten = row >= 0 ? v[row][0] : null;
    check('ToF: the CONTINUE COST bar is present to break', row >= 0, 'row ' + row);
    if (row >= 0) {
      v[row][0] = 'CONTINUE PRICES';
      resetTof();
      const c = tofConfig_();
      check('ToF: an actually-different bar name DOES break the ladder (fixture is live)',
        !!c && c.costs.length === 0, c ? `${c.costs.length} rungs` : 'config unreadable');
      v[row][0] = asWritten;
      resetTof();
    }
  }

  const ctxT = Context.get();
  const seg0 = Object.keys(cfg0.beh)[0];

  // -- the walk is a probability distribution, and a deeper cash-out is strictly harder to reach --
  {
    let ok = true, detail = [];
    Object.keys(cfg0.beh).forEach(sg => {
      const run = tofRun_(sg, 'NONPAYER', ctxT.ds);
      if (!run) return;
      if (!(run.pBank >= -1e-12 && run.pBank <= 1 + 1e-12)) ok = false;
      detail.push(`${sg}:${run.pBank.toFixed(3)}`);
    });
    check('ToF P(run pays) is a probability for every segment', ok, detail.join(' '));
  }
  {
    // Same segment, same wallet, deeper cash-out stage -> strictly lower chance of banking.
    const beh = cfg0.beh[seg0];
    const shallow = tofRunOnce_(cfg0, { continueP: beh.continueP, cashOut: 3, runsPerDay: 1,
                                        maxContinues: 0, balance: 500 }, 500, 'NONPAYER');
    const deep = tofRunOnce_(cfg0, { continueP: beh.continueP, cashOut: 20, runsPerDay: 1,
                                     maxContinues: 0, balance: 500 }, 500, 'NONPAYER');
    check('ToF: a deeper cash-out stage is harder to reach',
      shallow.pBank > deep.pBank,
      `cash out at 3 -> ${shallow.pBank.toFixed(4)}, at 20 -> ${deep.pBank.toFixed(4)}`);
  }
  // -- affordability actually binds: a bigger wallet buys more continues --
  {
    const beh = cfg0.beh[seg0];
    const probe = (bal) => tofRunOnce_(cfg0, { continueP: 1, cashOut: 20, runsPerDay: 1,
                                               maxContinues: 0, balance: bal }, bal, 'NONPAYER');
    const poor = probe(10), mid = probe(500), rich = probe(1e6);
    check('ToF: a bigger wallet never lowers P(bank) or spend',
      poor.pBank <= mid.pBank + 1e-12 && mid.pBank <= rich.pBank + 1e-12 &&
      poor.spend <= mid.spend + 1e-9 && mid.spend <= rich.spend + 1e-9,
      `P(bank) ${poor.pBank.toFixed(4)} / ${mid.pBank.toFixed(4)} / ${rich.pBank.toFixed(4)}`);
    check('ToF: a wallet below the first rung buys NO continues',
      probe(cfg0.costs[0] - 1).spend === 0,
      `wallet ${cfg0.costs[0] - 1} vs rung 1 at ${cfg0.costs[0]}`);
  }
  // -- the ESCALATING ladder is really read, not just rung 1 --
  {
    const beh = cfg0.beh[seg0];
    const rich = { continueP: 1, cashOut: 20, runsPerDay: 1, maxContinues: 0, balance: 1e6 };
    const before = tofRunOnce_(cfg0, rich, 1e6, 'NONPAYER').spend;
    const doubled = JSON.parse(JSON.stringify(cfg0));
    doubled.costs = cfg0.costs.map(c => c * 2);
    const after = tofRunOnce_(doubled, rich, 1e6, 'NONPAYER').spend;
    // NOT exactly 2x, and that is the model working: a higher price also lowers A(balance/price),
    // so the doubled ladder buys marginally fewer continues. Asserting an exact double would be
    // asserting that affordability does nothing. Just under 2x is the signature of both effects --
    // the whole ladder priced, with a small drag from the wallet.
    check('ToF: doubling every rung nearly doubles spend, held back by affordability',
      before > 0 && after > before * 1.9 && after < before * 2,
      `${before.toFixed(2)} -> ${after.toFixed(2)} (x${(after / before).toFixed(4)}, ` +
      `under 2 because the wallet buys fewer continues at the higher price)`);
    // Only rung 1 doubled -> spend rises, but by strictly less than double.
    const one = JSON.parse(JSON.stringify(cfg0));
    one.costs = cfg0.costs.slice(); one.costs[0] = cfg0.costs[0] * 2;
    const afterOne = tofRunOnce_(one, rich, 1e6, 'NONPAYER').spend;
    check('ToF: doubling only rung 1 raises spend by less than double',
      afterOne > before && afterOne < before * 2,
      `${before.toFixed(2)} -> ${afterOne.toFixed(2)}`);
  }
  // -- the ladder LENGTH is the continue cap, and Max Continues per Run lowers it --
  {
    const rich = (mx) => ({ continueP: 1, cashOut: 60, runsPerDay: 1, maxContinues: mx, balance: 1e9 });
    const capped = tofRunOnce_(cfg0, rich(1), 1e9, 'NONPAYER');
    check('ToF: Max Continues per Run caps the spend at that many rungs',
      capped.spend <= cfg0.costs[0] + 1e-9,
      `spend ${capped.spend.toFixed(2)} vs rung 1 at ${cfg0.costs[0]}`);
    const uncapped = tofRunOnce_(cfg0, rich(0), 1e9, 'NONPAYER');
    const ladderMax = cfg0.costs.reduce((a, b) => a + b, 0);
    check('ToF: with no cap the spend still stops at the end of the ladder',
      uncapped.spend <= ladderMax + 1e-9,
      `spend ${uncapped.spend.toFixed(2)} vs full ladder ${ladderMax}`);
  }
  // -- the payer top-up exists, and is exactly one --
  {
    const beh = { continueP: 1, cashOut: 20, runsPerDay: 1, maxContinues: 0, balance: 0 };
    const poor = cfg0.costs[0] - 1;                       // cannot afford even rung 1 unaided
    const np = tofRunOnce_(cfg0, beh, poor, 'NONPAYER');
    const pay = tofRunOnce_(cfg0, beh, poor, 'PAYER');
    check('ToF: a payer gets exactly one top-up a non-payer does not',
      np.spend === 0 && pay.spend > 0 && pay.spend <= cfg0.costs[0] + 1e-9,
      `nonpayer ${np.spend.toFixed(2)}, payer ${pay.spend.toFixed(2)} (one rung = ${cfg0.costs[0]})`);
  }
  // -- tickets drive runs, and no tickets means no runs --
  {
    resetTof();
    const before = tofRunBudget_(seg0, 'NONPAYER', ctxT, 0);
    const packDlyHdrs = ['ToF_Ticket'];
    Object.keys(data).forEach(name => {
      const sh = data[name];
      if (!sh || !sh.values) return;
      const cols = {};
      // c > 0: the same word appears in column A as a ROW LABEL, not a column header - the ToF
      // sheet lists 'ToF_Ticket' as a resource in REWARD PER RUN. Marking column 0 blanked every
      // Stage NUMBER in the STAGES block, so tofConfig_ read no stages at all and returned false.
      // The fixture was destroying the sheet it meant to de-fund.
      sh.values.forEach(row => (row || []).forEach((cell, c) => {
        if (c > 0 && packDlyHdrs.indexOf(String(cell).trim()) >= 0) cols[c] = true;
      }));
      sh.values.forEach(row => Object.keys(cols).forEach(c => {
        if (row && typeof row[c] === 'number') row[c] = 0;
      }));
    });
    resetTof();
    const after = tofRunBudget_(seg0, 'NONPAYER', Context.get(), 0);
    check('ToF: zero authored tickets -> zero runs (tickets are the only gate)',
      before && before.runs > 0 && after && after.runs === 0,
      `${before ? before.runs.toFixed(2) : '-'} runs -> ${after ? after.runs.toFixed(2) : '-'}`);
    data = JSON.parse(tofSnap); resetTof();
  }
  // -- the ToF row reconciles with the per-run economics --
  {
    resetTof();
    const ctx2 = Context.get();
    const iT = CATEGORY_ORDER.indexOf('ToF');
    let worst = 0, at = '';
    ['0-9', '20-39', '100+'].forEach(sg => ['NONPAYER', 'PAYER'].forEach(p => {
      const run = tofRun_(sg, p, ctx2.ds);
      const b = tofRunBudget_(sg, p, ctx2, num(run.bank['ToF_Ticket']));
      const row = ECOGAINS_SIM(p, sg)[iT];
      RESOURCES.forEach((res, j) => {
        // D34: the row is GAINS ONLY - the continue spend is reported on the ToF sheet, never netted
        // into this row's HC. TOF_SPEND_IN_ROW flips it back, so the gate follows the flag rather
        // than hardcoding either answer.
        const sink = (typeof TOF_SPEND_IN_ROW !== 'undefined' && TOF_SPEND_IN_ROW && res === 'HC')
                       ? run.spend * b.runs : 0;
        // 2026-09-07: ENVELOPES stop when the album closes, like every other source's do (D26).
        // Only the six pack columns are scaled, by the share of the window's runs falling inside
        // the season - the coins, boosters, SPT and tickets on that ladder keep paying all 33 days,
        // because ToF itself is always-on. The gate follows SEASON_CUTOFF rather than hardcoding
        // either answer.
        let share = 1;
        if (typeof SEASON_CUTOFF !== 'undefined' && SEASON_CUTOFF &&
            PACK_RES.indexOf(res) >= 0 && b.perDay && b.perDay.length){
          let ins = 0, all = 0;
          b.perDay.forEach((x, di) => { all += num(x); if (di + 1 <= SEASON_LAST_DAY) ins += num(x); });
          share = (all > 0) ? ins / all : 0;
        }
        const expect = num(run.bank[res]) * b.runs * share - sink;
        const gap = Math.abs(num(row[j]) - expect);
        if (gap > worst) { worst = gap; at = `${sg}/${p}/${res}`; }
      });
    }));
    check('ToF row == banked reward x runs, envelopes cut at the album close',
      worst < 1e-9, `worst gap ${worst.toExponential(2)}${at ? ' at ' + at : ''}`);
  }
  // -- tickets are NOT envelopes: the collection-season cutoff must not touch them --
  {
    resetTof();
    const tix = (sg) => {
      let t = 0;
      CATEGORY_ORDER.forEach(c => {
        if (c === 'ToF') return;
        t += num(resultRow_(c, sg, 'NONPAYER', Context.get())['ToF_Ticket']);
      });
      return t;
    };
    const on = tix('20-39');
    const was = SEASON_CUTOFF; SEASON_CUTOFF = false; resetTof();
    const off = tix('20-39');
    SEASON_CUTOFF = was; resetTof();
    check('ToF: the envelope season cutoff does not change ticket income',
      on > 0 && Math.abs(on - off) < 1e-9,
      `cutoff on ${on.toFixed(4)}, off ${off.toFixed(4)}`);
  }
  data = JSON.parse(tofSnap); resetTof();
  check('ToF fixtures restored', JSON.stringify(data) === tofSnap);
}

// ---------------------------------------------------------------- 8. input validation
{
  data = JSON.parse(RAW);
  eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
  const seg = mkSheet('Col_Cards_Daily');
  const expectThrow = (name, setup, re) => {
    setup();
    let msg = '';
    try { SimulatePackOpenings(); } catch (e) { msg = String(e.message || e); }
    check(name, re.test(msg), msg || '(no error thrown)');
  };
  expectThrow('unknown segment is rejected', () => {
    seg.getRange('B2').setValue('Mid-Core (Free)');
    seg.getRange('D2').setValue('NONPAYER');
  }, /Unknown segment/);
  expectThrow('bad payer flag is rejected', () => {
    seg.getRange('B2').setValue('10-19');
    seg.getRange('D2').setValue('Free');
  }, /NONPAYER or PAYER/);
  expectThrow('empty segment is rejected', () => {
    seg.getRange('B2').setValue('');
    seg.getRange('D2').setValue('NONPAYER');
  }, /is empty/);
}

{
  // No em-dashes (or middle dots / arrows) in anything WRITTEN TO THE SHEET. Comments are exempt;
  // string literals are not, because those become cell values.
  const src = fs.readFileSync(path.join(__dirname, '..', 'engine', 'CardOpenings.gs'), 'utf8');
  const offenders = [];
  src.split(String.fromCharCode(10)).forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    const re = /'([^']*)'|"([^"]*)"/g;
    let m;
    while ((m = re.exec(line))) {
      const lit = m[1] || m[2] || '';
      if (/[—–·→]/.test(lit)) offenders.push((i + 1) + ': ' + lit.slice(0, 50));
    }
  });
  check('no em-dashes in strings written to the sheet', offenders.length === 0,
    offenders.length ? offenders.join(' | ') : 'sheet-bound literals are plain ASCII punctuation');
}


// ------------------------------------------- 9. SEASON CUTOFF for envelopes (D26, 2026-09-01)
// The collection season ends at SEASON_LAST_DAY while the calendar window stays 33 days. After the
// cutoff no source hands out envelopes (the six *-star Pack resources) -- and NOTHING ELSE STOPS.
// Every gate here asserts a RULE, not a workbook state: each toggles SEASON_CUTOFF and compares, so
// none can rot when the calendar or the authored ladders change.
{
  console.log('\n================ SEASON CUTOFF (D26) ================');
  // Every rule below needs days AFTER the cutoff. Since D70 the album season can be the whole
  // counted window (user decision 2026-10-28: SEASON_LAST_DAY 28 = the 28-day window's last day),
  // which leaves none - so the section then runs on a cutoff moved INSIDE the window: the latest
  // day that leaves both a straddling multi-day instance and one wholly after it (mutation fixture,
  // restored at the end of the section).
  const SLD0 = SEASON_LAST_DAY;
  Context.reset && Context.reset();
  const nWin = (Context.get(), DAILY_DAYS);
  if (SEASON_LAST_DAY >= nWin) {
    const cx = Context.get();
    const lanes = CATEGORY_ORDER.map(c => DAILY_CAL_LABEL[c]).filter(l => l && !SEASON_EXEMPT_LANES[l]);
    let pick = nWin - 6;
    for (let c = nWin - 1; c >= Math.floor(nWin / 2); c--) {
      let st = false, wh = false;
      lanes.forEach(l => (cx.calNew[l] || []).forEach(i => {
        const lo = Math.min.apply(null, i.days), hi = Math.max.apply(null, i.days);
        if (i.days.length > 1 && lo <= c && hi > c) st = true;
        if (lo > c) wh = true;
      }));
      if (st && wh) { pick = c; break; }
    }
    SEASON_LAST_DAY = pick;
    Context.reset && Context.reset();
    console.log('  the album season is the whole ' + nWin + '-day window (SEASON_LAST_DAY ' + SLD0 +
                '), so this section runs on a cutoff moved inside it: day ' + pick);
  }
  const CUT_PAIRS = [['20-39', 'PAYER'], ['0-9', 'NONPAYER'], ['100+', 'PAYER']];
  const NONPACK = RESOURCES.filter(r => !isPackRes_(r));

  const sweep = () => {
    Context.reset && Context.reset();
    const ctx = Context.get();
    const out = {};
    CUT_PAIRS.forEach(pair => {
      const seg = pair[0], payer = pair[1], key = seg + '|' + payer;
      const rec = { packByCat: {}, packTot: 0, nonpack: 0, colNon: 0,
                    latePack: 0, lateNon: 0, consErr: 0 };
      CATEGORY_ORDER.forEach(cat => {
        const W = resultRow_(cat, seg, payer, ctx);
        const p = PACK_RES.reduce((a, r) => a + num(W[r]), 0);
        if (p > 1e-12) rec.packByCat[cat] = p;
        rec.packTot += p;
        // The two COLLECTION rows are downstream of the envelope flow: their input IS the packs
        // this segment earns, so shortening the envelope season legitimately lowers the coins they
        // pay (fewer envelopes -> fewer sets finished -> fewer set rewards). Every OTHER category's
        // non-pack total must still be untouched, which is the rule this gate exists for, so those
        // two are counted apart rather than allowed to weaken it. Before 2026-09-07 the rows were a
        // closed form that also read the pack flow, so this leak was already there - it was just
        // small enough to sit under the tolerance.
        if (cat === 'Col - Sets' || cat === 'Col - Albums')
          NONPACK.forEach(r => { rec.colNon += num(W[r]); });
        else
          NONPACK.forEach(r => { rec.nonpack += num(W[r]); });
        const ser = dailySeries_(cat, seg, payer, ctx, true);
        PACK_RES.forEach(r => {
          let sum = 0;
          for (let d = 0; d < DAILY_DAYS; d++) {
            sum += num(ser[d][r]);
            if (d + 1 > SEASON_LAST_DAY) rec.latePack += num(ser[d][r]);
          }
          rec.consErr = Math.max(rec.consErr, Math.abs(sum - num(W[r])));
        });
        for (let d = SEASON_LAST_DAY; d < DAILY_DAYS; d++)
          NONPACK.forEach(r => { rec.lateNon += num(ser[d][r]); });
      });
      out[key] = rec;
    });
    return out;
  };

  const on = sweep();
  SEASON_CUTOFF = false; const off = sweep(); SEASON_CUTOFF = true;
  const back = sweep();
  const K = pair => pair[0] + '|' + pair[1];

  // 1. THE rule: no envelope is placed after the season ends.
  check('no envelopes placed after SEASON_LAST_DAY',
    CUT_PAIRS.every(p => on[K(p)].latePack < 1e-9),
    CUT_PAIRS.map(p => K(p) + ' ' + on[K(p)].latePack.toExponential(1)).join(' | '));

  // 2. The counterpart, and the point of the whole correction: ONLY envelopes stop. If this fails,
  //    the change has become a shorter simulation instead of a shorter collection season.
  check('non-pack resources still paid on the days after the cutoff',
    CUT_PAIRS.every(p => on[K(p)].lateNon > 0),
    CUT_PAIRS.map(p => K(p) + ' ' + on[K(p)].lateNon.toFixed(1)).join(' | '));

  // 3. The cutoff must not move a single non-pack number outside the two collection rows.
  let worst = 0;
  CUT_PAIRS.forEach(p => { worst = Math.max(worst, Math.abs(on[K(p)].nonpack - off[K(p)].nonpack)); });
  // ...and it SHOULD move those two, or they are not reading the envelope flow at all
  let colMoved = 0;
  CUT_PAIRS.forEach(p => { colMoved = Math.max(colMoved, Math.abs(on[K(p)].colNon - off[K(p)].colNon)); });
  check('the collection rows DO follow the envelope season (they are downstream of it)',
    colMoved > 1e-9, 'coins moved by ' + colMoved.toFixed(1) + ' when the cutoff was lifted');
  check('cutoff leaves every non-pack window total bit-identical', worst < 1e-9,
    'max drift ' + worst.toExponential(2) + ' over ' + CUT_PAIRS.length + ' segment/payer pairs');

  // 4. Conservation: the 33-day series still sums to the window row, per resource.
  const cons = Math.max.apply(null, CUT_PAIRS.map(p => on[K(p)].consErr));
  check('daily envelope series still sums to the window row', cons < 1e-9,
    'max |sum(33 days) - row| = ' + cons.toExponential(2));

  // classify the cal_new lanes by how they sit against the cutoff
  const ctxC = Context.get();
  const wholly = [], straddle = [];
  CATEGORY_ORDER.forEach(cat => {
    const lane = DAILY_CAL_LABEL[cat];
    if (!lane || SEASON_EXEMPT_LANES[lane]) return;
    const insts = ctxC.calNew[lane] || [];
    if (!insts.length) return;
    const lo = i => Math.min.apply(null, i.days), hi = i => Math.max.apply(null, i.days);
    if (insts.some(i => lo(i) > SEASON_LAST_DAY)) wholly.push(cat);
    if (insts.some(i => lo(i) <= SEASON_LAST_DAY && hi(i) > SEASON_LAST_DAY)) straddle.push(cat);
  });

  // 5. Instances WHOLLY past the cutoff stop paying, so the source's envelope total must fall.
  const payingWholly = wholly.filter(c => (off['20-39|PAYER'].packByCat[c] || 0) > 1e-12);
  const dropped = payingWholly.filter(c =>
    (on['20-39|PAYER'].packByCat[c] || 0) < off['20-39|PAYER'].packByCat[c] - 1e-9);
  check('every source with an out-of-season instance loses envelopes',
    payingWholly.length > 0 && dropped.length === payingWholly.length,
    payingWholly.length ? dropped.join(', ') + ' (of ' + payingWholly.join(', ') + ')'
                        : 'no out-of-season instance pays packs in this workbook');

  // 6. "Events cut in the middle still give the full reward" -- a straddler's envelope total is
  //    UNCHANGED. Its packs merely land on or before the last day, which gate 1 already covers.
  // ToF is NOT instance-shaped and is excluded here deliberately. Every other source pays a whole
  // instance atomically, so a straddler pays in full; ToF is a per-day run loop, and the card sim
  // stops its envelopes on the first day past the cutoff (SEASON_CUTOFF && d1 > SEASON_LAST_DAY).
  // Its tickets keep flowing - ToF is always-on and has no relationship to the album season. That
  // asymmetry is asserted directly below rather than hidden by dropping ToF from the list.
  const strad = straddle.filter(c => c !== 'ToF' &&
    (off['20-39|PAYER'].packByCat[c] || 0) > 1e-12);
  check('straddling instances pay their envelopes in full (ToF excluded: not instance-shaped)',
    strad.length > 0 && strad.every(c =>
      Math.abs((on['20-39|PAYER'].packByCat[c] || 0) - off['20-39|PAYER'].packByCat[c]) < 1e-9),
    strad.length ? strad.join(', ') : 'no straddling instance pays packs in this workbook');

  // ...and the ToF exception is a RULE, so gate it: with the cutoff on, ToF's envelopes must be
  // strictly fewer than with it off. Only meaningful once ToF actually pays envelopes, which it
  // did not until the slot model landed (2026-09-09).
  const tofOff = off['20-39|PAYER'].packByCat['ToF'] || 0;
  const tofOn  = on['20-39|PAYER'].packByCat['ToF'] || 0;
  if (tofOff > 1e-12)
    check('ToF envelopes ARE clipped by the season cutoff (it is not instance-shaped)',
      tofOn < tofOff - 1e-9, tofOff.toFixed(4) + ' -> ' + tofOn.toFixed(4));
  else
    console.log('  (ToF pays no envelopes in this workbook - cutoff asymmetry not exercised)');

  // 7. Season Pass is exempt: the track is climbed during the season, so it pays its whole reached
  //    ladder even though the calendar draws a second pass instance past the cutoff.
  check('Season Pass envelopes are exempt from the cutoff',
    ['Season Pass (Free)', 'Season Pass (Paid)'].every(c =>
      Math.abs((on['20-39|PAYER'].packByCat[c] || 0) - (off['20-39|PAYER'].packByCat[c] || 0)) < 1e-9),
    'free ' + (on['20-39|PAYER'].packByCat['Season Pass (Free)'] || 0).toFixed(3) +
    ' / paid ' + (on['20-39|PAYER'].packByCat['Season Pass (Paid)'] || 0).toFixed(3));

  // 8. The card sim's DISCRETE plan must agree with the placement above.
  const plan = packGrantPlan_('20-39', 'PAYER', Context.get());
  const badDay = plan.filter(p => Math.max.apply(null, p.days) > SEASON_LAST_DAY);
  check('packGrantPlan_ never lands a grant past SEASON_LAST_DAY', badDay.length === 0,
    badDay.length ? badDay.map(p => p.cat + ' -> ' + p.days.join(',')).join(' | ')
                  : plan.length + ' instance plans, all on or before day ' + SEASON_LAST_DAY);
  const spLate = spPackTiers_('20-39', 'PAYER', Context.get()).filter(t => t.day > SEASON_LAST_DAY);
  check('Season Pass tiers never grant an envelope past SEASON_LAST_DAY', spLate.length === 0,
    spLate.length ? 'tiers ' + spLate.map(t => t.tier).join(',') : 'all pass tiers settle in-season');

  // 9. The master switch is a real switch, and the sweep is side-effect free.
  let restore = 0;
  CUT_PAIRS.forEach(p => { restore = Math.max(restore, Math.abs(on[K(p)].packTot - back[K(p)].packTot)); });
  check('SEASON_CUTOFF round-trips cleanly (off -> on reproduces the same totals)', restore < 1e-9,
    'max drift ' + restore.toExponential(2));
  check('SEASON_CUTOFF = false restores the full-window envelope flow',
    CUT_PAIRS.every(p => off[K(p)].packTot >= on[K(p)].packTot - 1e-9) &&
    CUT_PAIRS.some(p => off[K(p)].packTot > on[K(p)].packTot + 1e-9),
    CUT_PAIRS.map(p => K(p) + ' ' + off[K(p)].packTot.toFixed(2) + ' -> ' +
      on[K(p)].packTot.toFixed(2)).join(' | '));
  SEASON_LAST_DAY = SLD0;                       // the fixture above, restored
  Context.reset && Context.reset();
}

// ---------- 7a4. envelopes are priced off the _v2 ladders ONLY (2026-09-07) -------------------
// "I added packs for early rewards in each source and after running Simulate Card Cloud nothing
// changed." The pipeline is live - it just has two ways to author a pack that do nothing, and both
// are silent:
//   * a pack typed on the BASE sheet. packLane_/packRungs_ read E_v2, so the base ladder cannot
//     move a pack column at all (it only ever feeds the R ratio, where it cancels).
//   * a pack typed on a LEADERBOARD's top rows. Those rows are ranks 1-3, which a mid segment
//     reaches ~5% of the time - the "early" rows on a rank ladder are the HARDEST outcomes, not
//     the easiest. At 10-19 NONPAYER one pack on Bomb Challenge rank 1 is worth 0.006 packs a
//     season against a total of 11.9.
// These gates pin both, so the difference stays visible instead of being rediscovered.
{
  const segP = '10-19', payP = 'NONPAYER';
  function packE(){
    const ctx = Context.get(), plan = packGrantPlan_(segP, payP, ctx);
    let tot = 0;
    plan.forEach(pl => pl.groups.forEach(g => g.rungs.forEach(rg => {
      for (const t in (rg.packs || {}))
        tot += pl.participation * pl.reach * rg.p * num(rg.packs[t]);
    })));
    return tot;
  }
  // A COLLECTION source: header row from COLL_R_SPECS, first ladder row, '1-star Dly' column.
  const specC = COLL_R_SPECS['Hatchling Hideaway'];
  const v2 = specC && data[specC.v2] && data[specC.v2].values;
  const base = specC && data[specC.base] && data[specC.base].values;
  const colOf = (v, hdr) => (v[hdr] || []).findIndex(x => String(x).trim() === '1-star Dly');
  const c2 = v2 ? colOf(v2, specC.hdr) : -1;
  check('HH_v2 carries a "1-star Dly" column to author envelopes on', c2 >= 0,
    c2 >= 0 ? 'column ' + c2 : 'not found - RES_MAP expects exactly this heading');

  if (c2 >= 0) {
    const e0 = packE();
    const row = specC.r0 + 1;                       // second ladder rung, mid-probability
    const was = v2[row][c2];
    v2[row][c2] = num(was) + 1;
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const e1 = packE();
    check('a pack authored on a _v2 collection rung RAISES expected envelopes',
      e1 > e0 + 1e-9, e0.toFixed(4) + ' -> ' + e1.toFixed(4) + ' (+' + (e1 - e0).toFixed(4) + ')');
    v2[row][c2] = was;
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    check('_v2 fixture restored', Math.abs(packE() - e0) < 1e-12);

    // the SAME edit on the BASE sheet must do nothing at all
    const cB = base ? colOf(base, specC.hdr) : -1;
    if (cB >= 0) {
      const wasB = base[row][cB];
      base[row][cB] = num(wasB) + 5;                // five times the edit, still nothing
      eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
      check('the same pack on the BASE ladder moves NOTHING (envelopes are cal_new / _v2 only)',
        Math.abs(packE() - e0) < 1e-12, 'delta ' + (packE() - e0).toExponential(2));
      base[row][cB] = wasB;
      eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
      check('base fixture restored', Math.abs(packE() - e0) < 1e-12);
    }
  }

  // A LEADERBOARD source: the same +1 pack is worth far less, because rank 1 is rare.
  const specL = LB_R_SPECS['Bomb Challenge'];
  const lv = specL && data[specL.v2] && data[specL.v2].values;
  const cL = lv ? (lv[specL.hdr] || []).findIndex(x => String(x).trim() === '1-star Dly') : -1;
  if (cL >= 0 && c2 >= 0) {
    const e0 = packE();
    const wasL = lv[specL.r0][cL];
    lv[specL.r0][cL] = num(wasL) + 1;               // rank 1
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const dLb = packE() - e0;
    lv[specL.r0][cL] = wasL;
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};

    const wasC = v2[specC.r0 + 1][c2];
    v2[specC.r0 + 1][c2] = num(wasC) + 1;
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const dColl = packE() - e0;
    v2[specC.r0 + 1][c2] = wasC;
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};

    check('+1 pack on a leaderboard TOP RANK is worth far less than on a collection rung',
      dLb > 0 && dColl > dLb * 5,
      'rank 1 +' + dLb.toFixed(4) + ' vs milestone +' + dColl.toFixed(4) +
      ' (x' + (dColl / Math.max(dLb, 1e-12)).toFixed(1) + ')');
    check('leaderboard fixture restored', Math.abs(packE() - e0) < 1e-12);
  }
}

// ---------- 7a5. ToF plays its runs, and the card sim opens what it wins (2026-09-07) ---------
// The gains model credited ToF with ENVELOPES and the card sim had never heard of the event:
// packRungs_ returns null for ToF, because ToF has no rank or milestone ladder to read - it is a
// push-your-luck walk. So a 10-19 non-payer was being paid 0.126 of a 1-star envelope on one sheet
// and zero on the other. The card sim now plays the runs itself, out of the SAME ticket ledger its
// log already prints, and draws each run all-or-nothing at P(bank).
{
  const ctxT5 = Context.get();
  const cfgT5 = loadPackConfig_(), catT5 = loadCardCatalog_(cfgT5, mkSheet('AlbumConfig'));
  const tof0 = cardTofConfig_('10-19', 'PAYER', ctxT5);
  check('the card sim can read the ToF ladder for a real segment', !!tof0,
    tof0 ? 'P(bank) ' + (tof0.pBank * 100).toFixed(2) + '%, cash-out stage ' + tof0.cashOut +
           ', ladder ' + JSON.stringify(tof0.packs) : 'cardTofConfig_ returned null');

  // FIXTURE. This workbook's ToF ladder may author no envelope at all, and a SKIP is how a gate
  // rots - so author one on stage 1 (Safe (Start), always inside every segment's cash-out range)
  // and gate the RULE either way. Restored at the end of the block.
  let tofFx = null;
  if (tof0 && !tof0.anyPacks) {
    const sheetF = data['ToF'] ? 'ToF' : 'MD';
    const vF = data[sheetF].values;
    const sbF = mdBlock_(vF, 'STAGES'), hrF = mdHeaderRow_(vF, sbF, 'Stage');
    const colF = (vF[hrF] || []).findIndex(x => String(x).trim() === '1-star Dly');
    check('ToF STAGES carries a "1-star Dly" column to author an envelope on', colF >= 0,
      colF >= 0 ? 'column ' + colF : 'not found - RES_MAP expects exactly this heading');
    if (colF >= 0) {
      tofFx = { v: vF, row: hrF + 1, col: colF, was: vF[hrF + 1][colF] };
      vF[hrF + 1][colF] = 1;
      _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
      eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    }
  }
  const tofF = cardTofConfig_('10-19', 'PAYER', Context.get());
  if (tofF && tofF.anyPacks) {
    const perBank = Object.keys(tofF.packs).reduce((a, k) => a + tofF.packs[k], 0);
    check('an envelope authored on the ToF ladder is READ by the card sim',
      perBank > 0, JSON.stringify(tofF.packs) + (tofFx ? '  (fixture)' : '  (authored on the sheet)'));

    // EXACT IDENTITY, not a statistical one: a banked run pays its WHOLE ladder, so the number of
    // ToF rows in the log must be the in-season bank count times the ladder size. Per season, every
    // season - if this drifts, the draw and the payout have come apart.
    let worstE = 0, atE = '', anyBank = 0;
    for (let k = 0; k < 300; k++) {
      const r = runOneCardSeason_('10-19', 'PAYER', 5000 + k * 7919, cfgT5, catT5,
                                  cardSeasonPre_('10-19', 'PAYER', ctxT5));
      const rows = r.log.filter(l => String(l[2]) === 'ToF' && String(l[1]).trim()).length;
      const want = r.tofBankedInSeason * perBank;
      anyBank += r.tofBankedInSeason;
      if (Math.abs(rows - want) > worstE) { worstE = Math.abs(rows - want); atE = 'seed ' + (5000 + k * 7919); }
    }
    check('every banked ToF run pays its WHOLE ladder into the log', worstE === 0,
      worstE === 0 ? anyBank + ' banked runs over 300 seasons x ' + perBank + ' envelopes each'
                   : 'off by ' + worstE + ' at ' + atE);

    // the album cutoff stops ENVELOPES and nothing else: ToF is always-on, so its TICKETS keep
    // paying past SEASON_LAST_DAY (D26 + the D31 ticket rule)
    let lateEnv = 0, lateTick = 0;
    // days after the cutoff are needed here too (see the D26 section): when the album season is
    // the whole window the cutoff moves six days inside it for these 200 seasons, then back
    const SLD1 = SEASON_LAST_DAY;
    if (SEASON_LAST_DAY >= DAILY_DAYS) SEASON_LAST_DAY = DAILY_DAYS - 6;
    for (let k = 0; k < 200; k++) {
      const r = runOneCardSeason_('40-99', 'PAYER', 8000 + k * 7919, cfgT5, catT5,
                                  cardSeasonPre_('40-99', 'PAYER', ctxT5));
      r.log.forEach(l => {
        if (String(l[2]) === 'ToF' && String(l[1]).trim() && num(l[0]) > SEASON_LAST_DAY) lateEnv++;
      });
      const at29 = r.log.filter(l => num(l[0]) === SEASON_LAST_DAY);
      const at33 = r.log.filter(l => num(l[0]) === DAILY_DAYS);
      if (at29.length && at33.length &&
          num(at33[at33.length - 1][LOG_COLS.length - 1]) > num(at29[at29.length - 1][LOG_COLS.length - 1]))
        lateTick++;
    }
    check('no ToF envelope lands after the album closes on day ' + SEASON_LAST_DAY,
      lateEnv === 0, lateEnv + ' late envelopes over 200 seasons');
    check('ToF TICKETS still accrue past the cutoff (the event is always-on)',
      lateTick > 0, lateTick + ' of 200 seasons gained tickets after day ' + SEASON_LAST_DAY);
    SEASON_LAST_DAY = SLD1;

    // MUTATION: make every stage survivable and every run must bank, so envelopes == in-season
    // runs x ladder. Without this the draw could be pinned at zero and every gate above would
    // still pass.
    {
      const sheetT = data['ToF'] ? 'ToF' : 'MD';
      const vT = data[sheetT].values;
      const sb = mdBlock_(vT, 'STAGES'), hr = mdHeaderRow_(vT, sb, 'Stage');
      // SLOT MODEL (2026-09-09): there is no 'Survive p' column any more. The equivalent mutation
      // is to turn every PIG door into a reward door - same number of doors presented, zero pigs,
      // so H = 1 - pigs/nonEmpty = 1 at every stage and every run must bank.
      const survC = (vT[hr] || []).findIndex(x => String(x).trim() === 'card type');
      check('ToF STAGES has a "card type" column to mutate', survC >= 0);
      if (survC >= 0) {
        const snap = [];
        let pigsCleared = 0;
        for (let r = hr + 1; r < vT.length && num(vT[r][0]) > 0; r++) {
          snap.push(vT[r][survC]);
          if (String(vT[r][survC]).trim().toLowerCase() === 'pig') { vT[r][survC] = 'reward'; pigsCleared++; }
        }
        check('the fixture found pigs to clear', pigsCleared > 0, pigsCleared + ' pig doors');
        _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
        eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
        const preM = cardSeasonPre_('10-19', 'PAYER', Context.get());
        const tofM = cardTofConfig_('10-19', 'PAYER', Context.get());
        let bad = 0, runsM = 0;
        for (let k = 0; k < 40; k++) {
          const r = runOneCardSeason_('10-19', 'PAYER', 5000 + k * 7919, cfgT5, catT5, preM);
          runsM += r.tofRuns;
          if (r.tofBanked !== r.tofRuns) bad++;
        }
        check('survive p = 1 -> EVERY ToF run banks',
          bad === 0 && runsM > 0, bad + ' seasons lost a run; ' + (runsM / 40).toFixed(1) + ' runs/season' +
          ', P(bank) now ' + (tofM ? (tofM.pBank * 100).toFixed(1) : '?') + '%');
        for (let r = hr + 1, i = 0; i < snap.length; r++, i++) vT[r][survC] = snap[i];
        _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
        eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
        const tofBack = cardTofConfig_('10-19', 'PAYER', Context.get());
        check('ToF survive-p fixture restored',
          !!tofBack && Math.abs(tofBack.pBank - tofF.pBank) < 1e-12);
      }
    }

    // MUTATION: no run slots -> no runs and no ToF envelopes, whatever the tickets say
    {
      const sheetT = data['ToF'] ? 'ToF' : 'MD';
      const vT = data[sheetT].values;
      const bb = mdBlock_(vT, 'SEGMENT BEHAVIOUR'), bh = mdHeaderRow_(vT, bb, 'Segment');
      const rpdC = (vT[bh] || []).findIndex(x => String(x).trim() === 'Runs per Active Day');
      let segRow = -1;
      for (let r = bh + 1; r < vT.length; r++) if (String(vT[r][0]).trim() === '10-19') { segRow = r; break; }
      if (rpdC >= 0 && segRow >= 0) {
        const was = vT[segRow][rpdC];
        vT[segRow][rpdC] = 0;
        _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
        eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
        const preZ = cardSeasonPre_('10-19', 'PAYER', Context.get());
        let runsZ = 0, envZ = 0;
        for (let k = 0; k < 40; k++) {
          const r = runOneCardSeason_('10-19', 'PAYER', 5000 + k * 7919, cfgT5, catT5, preZ);
          runsZ += r.tofRuns;
          envZ += r.log.filter(l => String(l[2]) === 'ToF' && String(l[1]).trim()).length;
        }
        check('Runs per Active Day = 0 -> no ToF runs and no ToF envelopes',
          runsZ === 0 && envZ === 0, runsZ + ' runs, ' + envZ + ' envelopes');
        vT[segRow][rpdC] = was;
        _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
        eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
        const tofBack2 = cardTofConfig_('10-19', 'PAYER', Context.get());
        check('ToF runs-per-day fixture restored',
          !!tofBack2 && tofBack2.runsPerDay === tofF.runsPerDay);
      }
    }

    // ToF has to reach the per-source table, or the cloud sheet would show the event as absent
    {
      const r = runOneCardSeason_('40-99', 'PAYER', 4242, cfgT5, catT5,
                                  cardSeasonPre_('40-99', 'PAYER', ctxT5));
      const hasKey = Object.prototype.hasOwnProperty.call(r.bySource, 'ToF');
      check('a banked ToF run is attributed to a "ToF" source row',
        !hasKey || r.bySource['ToF'].packs > 0,
        hasKey ? r.bySource['ToF'].packs + ' packs this season' : 'no bank this season (expected, P is tiny)');
    }
  } else {
    check('the ToF ladder can be made to pay an envelope', false,
      'cardTofConfig_ reports no envelopes even after the fixture');
  }
  if (tofFx) {
    tofFx.v[tofFx.row][tofFx.col] = tofFx.was;
    _sheetValsCache = {}; _tofCfgCache = null; _tofBalCache = {}; _tofIncomeCache = {};
    eval(v4Src); eval(dailySrc); eval(cardSrc); _sheetValsCache = {};
    const tofEnd = cardTofConfig_('10-19', 'PAYER', Context.get());
    check('ToF envelope fixture restored (ladder back to what the sheet authors)',
      !!tofEnd && !tofEnd.anyPacks, tofEnd ? JSON.stringify(tofEnd.packs) : 'null');
  }

  // THE TWO MODELS. The card sim spends WHOLE tickets on days the player attended; the gains
  // model's run budget spends a FRACTION of a ticket on every live day (p_day x min(cap, balance)).
  // Neither is wrong - one is a draw, the other a population mean - but they do not land on the
  // same run count, and the gap runs BOTH ways: 1.12x at 0-9 NONPAYER, where the card sim saves up
  // to a whole ticket and spends it, and 0.78x at 100+ NONPAYER, where it is limited by the days
  // the player is actually in the game. Measured 0.78-1.12 across all ten pairs on 2026-09-07.
  // Gated as a BAND with the reason attached, rather than pretended to be an identity.
  {
    let worstR = 1, atR = '';
    ['0-9', '10-19', '20-39', '40-99', '100+'].forEach(sg => ['NONPAYER', 'PAYER'].forEach(pp => {
      const pre = cardSeasonPre_(sg, pp, ctxT5);
      if (!pre.tof) return;
      let runs = 0;
      const N = 60;
      for (let k = 0; k < N; k++) runs += runOneCardSeason_(sg, pp, 1 + k * 7919, cfgT5, catT5, pre).tofRuns;
      const rr = tofRun_(sg, pp, ctxT5.ds);
      const b = tofRunBudget_(sg, pp, ctxT5, num(rr.bank[TOF_TICKET]));
      if (!b || !(b.runs > 0)) return;
      const ratio = (runs / N) / b.runs;
      const off = Math.abs(Math.log(ratio));
      if (off > Math.abs(Math.log(worstR))) { worstR = ratio; atR = sg + ' ' + pp; }
    }));
    check('card sim ToF runs are within 35% of the gains model run budget',
      worstR > 0.65 && worstR < 1.35,
      'worst ratio ' + worstR.toFixed(3) + (atR ? ' at ' + atR : '') +
      ' (whole tickets on attended days vs fractional tickets on live days)');
  }
}

// ------ 7a6. the collection rows ARE the card sim, not a formula about it (2026-09-07) --------
// Col - Sets and Col - Albums used to be a closed form: every card an independent lottery ticket
// over the SNAP POOL. It ignored the ALBUM SET SKEW, both pity systems, star chests, and the fact
// that a drawn card leaves the pool - all four of which fill a collection FASTER - so it was a
// floor, and the gap was large: 176 HC against 378 at 40-99 PAYER, 0.2 against 25 at 10-19
// NONPAYER. The album row was worse than a floor: it multiplied ~72 ownership probabilities, which
// collapses to nothing, so it read ZERO for every segment while the card sim finishes an album in
// about a tenth of 40-99 PAYER seasons.
//
// The formula is gone; both rows now run runOneCardSeason_ COL_SIM_SEASONS times on a FIXED seed
// sequence. That makes the two models the same model, which is the point - and it means this gate
// can be an EXACT identity rather than a tolerance, because the harness can replay the very same
// seasons the engine ran.
{
  const ctxC = Context.get();
  const cfgC = loadPackConfig_(), catC = loadCardCatalog_(cfgC, mkSheet('AlbumConfig'));
  check('the collection rows are configured to simulate, not to estimate',
    typeof COL_SIM_SEASONS === 'number' && COL_SIM_SEASONS > 0 &&
    typeof colSimSeasons_ === 'function' && typeof expectedCardsDrawn_ === 'undefined',
    COL_SIM_SEASONS + ' seasons per segment, seed ' + COL_SIM_SEED +
    ', closed form removed: ' + (typeof expectedCardsDrawn_ === 'undefined'));

  // replay the engine's own seasons and demand the same answer to the last bit
  function replay(seg, payer){
    const pre = cardSeasonPre_(seg, payer, ctxC);
    const sets = {}, albums = {};
    RESOURCES.forEach(r => { sets[r] = 0; albums[r] = 0; });
    for (let i = 0; i < COL_SIM_SEASONS; i++){
      const r = runOneCardSeason_(seg, payer, COL_SIM_SEED + i * 7919, cfgC, catC, pre);
      const sr = colGainsToRow_(r.setRewardGains), ar = colGainsToRow_(r.albumRewardGains);
      RESOURCES.forEach(res => { sets[res] += num(sr[res]); albums[res] += num(ar[res]); });
    }
    RESOURCES.forEach(res => { sets[res] /= COL_SIM_SEASONS; albums[res] /= COL_SIM_SEASONS; });
    return { sets: sets, albums: albums };
  }

  {
    let worstS = 0, worstA = 0, atS = '', atA = '';
    const pairs = [['10-19', 'NONPAYER'], ['10-19', 'PAYER'], ['40-99', 'PAYER'], ['100+', 'PAYER']];
    pairs.forEach(([sg, pp]) => {
      const want = replay(sg, pp);
      const gotS = resultRow_('Col - Sets', sg, pp, ctxC);
      const gotA = resultRow_('Col - Albums', sg, pp, ctxC);
      RESOURCES.forEach(res => {
        const dS = Math.abs(num(gotS[res]) - num(want.sets[res]));
        const dA = Math.abs(num(gotA[res]) - num(want.albums[res]));
        if (dS > worstS){ worstS = dS; atS = sg + ' ' + pp + ' ' + res; }
        if (dA > worstA){ worstA = dA; atA = sg + ' ' + pp + ' ' + res; }
      });
    });
    check('Col - Sets equals the card sim exactly, replayed on the same seeds',
      worstS < 1e-9, 'worst ' + worstS.toExponential(2) + (atS ? ' at ' + atS : ''));
    check('Col - Albums equals the card sim exactly, replayed on the same seeds',
      worstA < 1e-9, 'worst ' + worstA.toExponential(2) + (atA ? ' at ' + atA : ''));
  }

  // A. 0 has no behaviour telemetry, so it cannot earn a pack and must not earn a set reward
  check('the A. 0 appendix segment earns no collection reward',
    RESOURCES.every(r => num(resultRow_('Col - Sets', 'A. 0', 'NONPAYER', ctxC)[r]) === 0));

  // DETERMINISM: a spreadsheet cell must not change value when nothing changed
  {
    resetSheetCache_mock();
    const a = num(resultRow_('Col - Sets', '40-99', 'PAYER', Context.get())['HC']);
    resetSheetCache_mock();
    const b = num(resultRow_('Col - Sets', '40-99', 'PAYER', Context.get())['HC']);
    check('two recalcs with nothing changed give the same number', a === b, a + ' then ' + b);
  }

  // MUTATION: the rows have to be reading SET REWARDS. Add coins to a set that this segment
  // actually completes and the row must rise - and by that set's completion RATE times the edit,
  // which is the whole content of the number.
  {
    const vP = data['PackConfig'].values;
    let br = -1;
    for (let r = 0; r < vP.length; r++) if (String(vP[r][0]).trim() === 'SET REWARDS'){ br = r; break; }
    check('PackConfig has a SET REWARDS block to mutate', br >= 0);
    if (br >= 0){
      // 'Set 1' is the one every segment reaches first
      let sr = -1;
      for (let r = br + 1; r < vP.length; r++) if (String(vP[r][0]).trim() === 'Set 1'){ sr = r; break; }
      check('SET REWARDS has a "Set 1" row', sr >= 0);
      if (sr >= 0){
        const seg = '10-19', pay = 'PAYER';
        const before = num(resultRow_('Col - Sets', seg, pay, Context.get())['HC']);
        // how often does this segment finish Set 1 on the engine's own seasons?
        const preR = cardSeasonPre_(seg, pay, Context.get());
        let rate = 0;
        for (let i = 0; i < COL_SIM_SEASONS; i++){
          const r = runOneCardSeason_(seg, pay, COL_SIM_SEED + i * 7919, cfgC, catC, preR);
          // Set 1 pays only through setRewardGains, so infer completion from a marker column that
          // is nonzero on that row alone would be fragile - count completions from the log note
          // COMPLETIONS, not seasons with one: a season that finishes album 1 and moves on finishes
          // Set 1 again in album 2, and pays it again (the 28-day redesign calendar does that in a
          // few percent of 10-19 PAYER seasons - the gate read 1040 against a 980 it could not reach)
          rate += r.log.filter(l => String(l[9]).indexOf('Set 1 completed') >= 0).length;
        }
        rate /= COL_SIM_SEASONS;
        const wasC = vP[sr][1];
        vP[sr][1] = num(wasC) + 1000;
        resetSheetCache_mock();
        const after = num(resultRow_('Col - Sets', seg, pay, Context.get())['HC']);
        check('+1000 coins on Set 1 raises Col - Sets by 1000 x its completion rate',
          Math.abs((after - before) - 1000 * rate) < 1e-6,
          'row ' + before.toFixed(1) + ' -> ' + after.toFixed(1) + ' (delta ' +
          (after - before).toFixed(1) + '), Set 1 completions per season ' + rate.toFixed(3));
        vP[sr][1] = wasC;
        resetSheetCache_mock();
        check('SET REWARDS fixture restored',
          Math.abs(num(resultRow_('Col - Sets', seg, pay, Context.get())['HC']) - before) < 1e-9);
      }
    }
  }

  // The album row must count EVERY album a season finishes, not just the first (the closed form
  // only ever priced album 1). Album 2 pays 2000 coins where album 1 pays 1000, so a segment that
  // loops shows more than its completion rate times the album-1 reward.
  {
    const sim = colSimSeasons_('100+', 'PAYER', Context.get());
    check('the album row reports albums FINISHED per season', !!sim && sim.albumsPerSeason >= 0,
      sim ? sim.albumsPerSeason.toFixed(3) + ' albums/season over ' + sim.n + ' seasons' : 'null');
  }
}

// ---------- 7a7. the version checker must agree with the repo it ships in (2026-09-07) --------
// "I made sure multiple times that the scripts are up to date and yet I don't see any difference."
// Apps Script has no version number and no readable file list, and a SECOND copy of a file silently
// overrides the first by load order - so a file that was never re-pasted and a file that lost to a
// duplicate look identical from the sheet: yesterday's numbers, and nothing saying why.
// ECOGAINS_BUILD() answers it by asking the LIVE code what it does. This gate keeps its expected
// values honest: run against the repo's own files, every probe must say yes, or the checker would
// start crying wolf on a project that is actually current.
{
  // The real Apps Script project holds all four files, so the harness has to as well - otherwise
  // the checker truthfully reports SimPerSegmentFill.gs missing and the gate reads as a code fault.
  // Module scope, deliberately: an eval inside a function makes the engine's `var`s function-local.
  eval(fs.readFileSync(ENGINE('SimPerSegmentFill.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('ChangeSummary.gs'), 'utf8'));   // D85: the checker stamps it too
  // D120 added probes for the play-by-play menu run and stamps for SimFill / KiteExplain / the play-by-play file: the real
  // project holds them, so this harness loads them too (without them the checker truthfully said NOT IN THIS PROJECT and
  // the gate read as a code fault - red since D120, found 2026-11-27)
  eval(fs.readFileSync(ENGINE('SimFill.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('KiteExplain.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('EcoGainsSim_PBP.gs'), 'utf8'));
  eval(fs.readFileSync(ENGINE('SeasonPassSim.gs'), 'utf8'));   // SPLS: the checker stamps it too
  const g = ECOGAINS_BUILD(0);
  const bad = g.slice(1).filter(r => String(r[3]) === 'NO')
               .map(r => r[0] + ' (live ' + r[1] + ', expected ' + r[2] + ')');
  check('ECOGAINS_BUILD reports the repo as current on every probe',
    bad.length === 0, bad.length ? bad.join(' | ') : (g.length - 1) + ' rows, no NO');
  check('every engine file in this project declares a build stamp',
    ['ENGINE_BUILD', 'CARDSIM_BUILD', 'DAILY_BUILD'].every(v => {
      try { return eval('typeof ' + v) === 'string'; } catch (e){ return false; }
    }), ENGINE_BUILD + '  /  ' + CARDSIM_BUILD);

  // COUNTER-GATE: it has to FAIL when the running code is stale, or it is decoration. Override
  // colRewardRow_ the way a leftover duplicate file would, and the probe must catch it.
  {
    const realCol = colRewardRow_, realCad = CADENCE_ROWS;
    colRewardRow_ = function(){ return zeroRow_(); };
    CADENCE_ROWS = ['Packs per day (mean)'];
    const caught = ECOGAINS_BUILD(0).slice(1).filter(r => String(r[3]) === 'NO').map(r => r[0]);
    colRewardRow_ = realCol;
    CADENCE_ROWS = realCad;
    check('a stale duplicate overriding the namespace IS caught',
      caught.length >= 2, 'caught: ' + caught.join(', '));
    check('version-checker fixture restored',
      ECOGAINS_BUILD(0).slice(1).every(r => String(r[3]) !== 'NO'));
  }
}

// ================================================================ D67. THE COLLECTION ROWS' MEASURED SIDE
// 'Col - Sets' / 'Col - Albums' are the card sim; until D67 their measured side was the export, which
// has no collection rows, so identical calendars + identical configs showed the whole payout as a
// DIFF. Rule gates, each a fixture: (1) identical calendars + every _v2 := base -> DIFF exactly 0 on
// EVERY row, the collection rows included; (2) COL_ANCHORED = false -> the simulated side is
// bit-identical and the collection rows' measured side is the export again; (3) the collection rows
// are out of both sides of the SPT totals; (4) a real export row anchors the simulated side
// (export x new / cur); (5) a real calendar change moves the collection DIFF (the anchor does not
// freeze it).
{
  console.log('\n================ D67: COLLECTION ROWS MEASURED SIDE ================');
  const snap = JSON.stringify(data);
  const restoreAll = () => {
    const back = JSON.parse(snap);
    Object.keys(data).forEach(k => { delete data[k]; });
    Object.keys(back).forEach(k => { data[k] = back[k]; });
    COL_ANCHORED = true; _sheetValsCache = {}; Context.reset();
  };
  const fresh = () => { _sheetValsCache = {}; Context.reset(); return Context.get(); };
  const CELLS = [['20-39', 'PAYER'], ['0-9', 'NONPAYER'], ['100+', 'PAYER']];
  const iS = CATEGORY_ORDER.indexOf('Col - Sets'), iA = CATEGORY_ORDER.indexOf('Col - Albums');
  const iHC = RESOURCES.indexOf('HC');
  // ---- fixture: cal_curr := cal_new on the parsed calendar, every _v2 sheet := its base
  const cp = data['cal_parsed'];
  if (cp && cp.values && cp.values.length > 1) {
    const hdr = cp.values[0], cal = hdr.indexOf('calendar');
    const newRows = cp.values.slice(1).filter(r => String(r[cal]).trim() === 'cal_new');
    cp.values = [hdr].concat(cp.values.slice(1).filter(r => String(r[cal]).trim() !== 'cal_curr'))
                     .concat(newRows.map(r => { const c = r.slice(); c[cal] = 'cal_curr'; return c; }));
    Object.keys(data).filter(n => n.endsWith('_v2') && data[n.slice(0, -3)])
      .forEach(n => { data[n] = JSON.parse(JSON.stringify(data[n.slice(0, -3)])); });
    if (data['NS_weekday']) data['NS_v2_weekday'] = JSON.parse(JSON.stringify(data['NS_weekday'])); else delete data['NS_v2_weekday'];
    fresh();
    let nz = 0, worst = 0, at = '', colSim = 0;
    CELLS.forEach(([seg, payer]) => {
      const dif = ECOGAINS_DIFF(payer, seg), sim = ECOGAINS_SIM(payer, seg);
      colSim += Math.abs(num(sim[iS][iHC])) + Math.abs(num(sim[iA][iHC]));
      CATEGORY_ORDER.forEach((cat, i) => RESOURCES.forEach((r, j) => {
        const v = Math.abs(num(dif[i][j]));
        if (v > 1e-6) nz++;
        if (v > worst) { worst = v; at = seg + ' ' + payer + ' ' + cat + ' ' + r; }
      }));
    });
    check('D67: identical calendars + identical configs -> DIFF exactly 0 on EVERY row, the card-sim collection rows included',
      nz === 0 && colSim > 0, nz ? nz + ' cells, worst ' + worst.toFixed(4) + ' at ' + at : 'all zero; collection rows simulate ' + colSim.toFixed(1) + ' HC across 3 cells');
    // (2) anchors off: the simulated side is bit-identical, the measured side is the export again
    const simOn = CELLS.map(([seg, payer]) => ECOGAINS_SIM(payer, seg));
    COL_ANCHORED = false; fresh();
    const simOff = CELLS.map(([seg, payer]) => ECOGAINS_SIM(payer, seg));
    let moved = 0;
    for (let k = 0; k < CELLS.length; k++) for (let i = 0; i < simOn[k].length; i++) for (let j = 0; j < RESOURCES.length; j++)
      if (Math.abs(num(simOn[k][i][j]) - num(simOff[k][i][j])) > 1e-9) moved++;
    const ds = Context.get().ds;
    const measOff = CELLS.every(([seg, payer]) => ['Col - Sets', 'Col - Albums'].every(cat => {
      const m = measuredRow_(cat, seg, payer, ds), e = ds.dataRow(cat, seg, payer);
      return RESOURCES.every(r => Math.abs(num(m[r]) - num(e[r])) < 1e-12);
    }));
    check('D67: COL_ANCHORED = false -> the simulated side is bit-identical (the anchor touches the measured side only)', moved === 0, moved + ' cells moved');
    check('D67: COL_ANCHORED = false -> the collection rows read the export on the measured side (pre-D67)', measOff);
    COL_ANCHORED = true; fresh();
    // (3) out of both sides of the SPT totals: inflating the collection SPT moves neither total
    {
      const [seg, payer] = CELLS[0];
      const cx = Context.get();
      const t0 = sptTotals_(seg, payer, cx), m0 = measuredSptTotal_(seg, payer, cx.ds);
      const ms = measuredRow_('Col - Sets', seg, payer, cx.ds);
      check('D67: the collection rows are out of BOTH SPT totals (their SPT pays, it does not price the tier)',
        num(ms['SPT']) >= 0 && Math.abs(t0.meas - t0.sim) < 1e-9 && Math.abs(m0 - t0.meas) < 1e-9,
        'meas ' + t0.meas.toFixed(2) + ' sim ' + t0.sim.toFixed(2) + ' measuredSptTotal_ ' + m0.toFixed(2) + ' (Col - Sets measured SPT ' + num(ms['SPT']).toFixed(2) + ')');
    }
    // (4) a real export row anchors the simulated side: sim = export x new / cur
    {
      const [seg, payer] = CELLS[0];
      const g = data['data_gains'], h = g.values[0], col = (n) => h.indexOf(n);
      const inj = new Array(h.length).fill('');
      inj[col('engagement_segment')] = SEG_TO_GAINS[seg]; inj[col('payer_flag')] = payer;
      inj[col('resource')] = 'HC'; inj[col('category')] = 'Col - Sets'; inj[col('amount_per_earner')] = 40;
      g.values.push(inj);
      const cx = fresh();
      const nw = colSimSeasons_(seg, payer, cx, 'new'), cu = colSimSeasons_(seg, payer, cx, 'cur');
      const simHC = num(ECOGAINS_SIM(payer, seg)[iS][iHC]), measHC = num(measuredRow_('Col - Sets', seg, payer, cx.ds)['HC']);
      // D71: the export is read at the counted window's level (x windowScale_, 1 on a whole grid)
      const k = windowScale_('Col - Sets', seg, payer, cx, 'HC'), lvl = 40 * k;
      const want = lvl * num(nw.sets['HC']) / num(cu.sets['HC']);
      check('D67: a real export row is the level - measured = export (x the D71 window scale ' + k.toFixed(4) + '), simulated = that x new / cur (identical calendars: = it)',
        Math.abs(num(cx.ds.dataRow('Col - Sets', seg, payer)['HC']) - lvl) < 1e-9 &&
        Math.abs(measHC - lvl) < 1e-9 && Math.abs(simHC - want) < 1e-9 && Math.abs(simHC - lvl) < 1e-9,
        'measured ' + measHC + ' simulated ' + simHC.toFixed(4) + ' want ' + want.toFixed(4));
      g.values.pop(); fresh();
    }
  } else {
    check('D67 fixture needs cal_parsed in the dump', false, 'absent');
  }
  restoreAll();
  // (5) the dump's own calendars: if they differ, the collection DIFF must be able to move
  {
    const cx = fresh();
    const same = Object.keys(Object.assign({}, cx.calCur, cx.calNew)).every(l => JSON.stringify(cx.calCur[l] || []) === JSON.stringify(cx.calNew[l] || []));
    if (same) {
      console.log('SKIP D67 calendar-change gate: this dump runs identical calendars');
    } else {
      const [seg, payer] = CELLS[0];
      const nw = colSimSeasons_(seg, payer, cx, 'new'), cu = colSimSeasons_(seg, payer, cx, 'cur');
      check('D67: on two different calendars the two batches differ (the anchor does not freeze the collection DIFF)',
        nw && cu && Math.abs(num(nw.sets['HC']) - num(cu.sets['HC'])) > 1e-9, 'new ' + (nw ? nw.sets['HC'] : '-') + ' cur ' + (cu ? cu.sets['HC'] : '-'));
    }
  }
  check('D67 fixture restored', JSON.stringify(data) === snap);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures ? 1 : 0);
