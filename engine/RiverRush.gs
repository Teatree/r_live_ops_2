/************************************************************************************************
 * RiverRush.gs - River Rush, a streak race brought back as a NEW event (D113, 2026-11-19).
 * ---------------------------------------------------------------------------------------------
 * REQUIRES EcoGainsSim_v4.gs in the same project (sheetVals_, segCanon_, segCfgPick_, segMembers_, segLabel_,
 * rewCols_, rewRow_, micValue_, wagerLabel_, nsHdr_, nsNumOrNull_, num). Standalone like KiteExplain.gs, so an
 * engine rewrite cannot delete it. This file is the event's MODEL: the config reader, the replay and the
 * per-round reward; today it feeds the Ri local sim. The calendar lane (cal_new instances x reach, the change
 * summary, the card sim's rungs) will call the same functions - see SIMULATION_PLAN.md D113.
 *
 *   menu EcoGainsSim > Fill River Rush local sim (D115, 2026-11-23): writes VALUES (and the formatting) at AI6 (one
 *   row per segment) and AI16 (one row per round of the 'Rounds of' segment) on Ri, and on Ri_v2 when it exists, off
 *   the Payer / Percentile / Rounds of cells at AJ2:AJ4. It replaced the ECOGAINS_RR / ECOGAINS_RR_ROUNDS custom
 *   functions, which re-ran on every recalculation (the user: 'it keeps regenerating').
 *
 * The event (design_pdfs/River Rush.md): a round needs 'Levels Req' WINS IN A ROW; a lost level sends the player
 * back to the start of the same round (no checkpoint inside a round, rounds already cleared stay cleared); after the
 * last round the event loops back to the round marked Loopback (cycleRounds). Five players start a round together;
 * the order in which they finish is the order in which they pick one of the round's bundles.
 *
 * The model (user decisions 2026-11-19):
 *   rounds cleared  = the measured win sequences of each participant (data_rr_runs: runs of consecutive wins in
 *                     play order, per instance day) REPLAYED on the segment's ladder for EventDuration days -
 *                     exact for any ladder, no streak model; the play is held as it was
 *   place           = data_rr_places (round finishes by place, per cell and round; a cell with too few finishes
 *                     reads the cell over all rounds, then both payers, then its parent segment, then ALL)
 *   bundle taken    = D117 (2026-11-23, user): the finishers pick in place order from the bundles left; each takes the
 *                     most valuable one left (item_vals) 3x as often as the next, that one 3x the one after, etc.
 *                     (rrPickMatrix_; the table is a note on the Ri block headers). data_rr_picks is not read
 *   reward of a clear = SUM_p P(place p) x the bundle place p takes; a participant's payout = the sum over their
 *                     clears. Value = item_vals row 3 (envelopes priced, tickets at ToF_Value).
 * Until data_rr_runs lands the local sim shows the ladder and says what it is waiting for (PROMPT_rr_data.md).
 * NOT modelled: a ladder edit changing how much people play, +5 moves bought to save a round, two players taking
 * the same bundle (design doc edge case 1).
 ************************************************************************************************/
var RRX_BUILD = 'RiverRush.gs D120  2026-11-25';
var RR_SHEET = 'Ri', RR_ASRAN_LABEL = 'AS RAN';
// D115: Ri is the current config, Ri_v2 (when the workbook has one) the redesign's - the base / _v2 rule of every other
// source. RR_SHEET is the sheet being read right now (rrOn_ switches it); every config memo is keyed by it.
var RR_BASE_SHEET = 'Ri', RR_V2_SHEET = 'Ri_v2';
/** Run fn with RR_SHEET = name, then put it back. */
function rrOn_(name, fn){
  var prev = RR_SHEET;
  RR_SHEET = name;
  try { return fn(); } finally { RR_SHEET = prev; }
}
/** The sheet a side reads: Ri on the current side, Ri_v2 on the redesign side when it carries a block, else Ri. */
function rrSideSheet_(base){
  if (base) return RR_BASE_SHEET;
  var k = 'hasV2';
  if (_rrCache[k] === undefined)
    _rrCache[k] = rrOn_(RR_V2_SHEET, function(){
      return Object.keys(rrBlocks_()).some(function(l){ return l !== RR_ASRAN_LABEL; }); });
  return _rrCache[k] ? RR_V2_SHEET : RR_BASE_SHEET;
}
var RR_LBL_DUR = 'EventDuration', RR_LBL_CYCLE = 'cycleRounds', RR_LBL_PART = 'Participation override (all segments)';
var RR_RUNS = 'data_rr_runs', RR_DAYS = 'data_rr_days', RR_PLACES = 'data_rr_places';
var RR_MIN_FINISHES = 30;          // a place distribution on fewer round finishes reads the next, wider pool
var RR_PLACES_N = 5;               // groupSize: places per round
// D113b: index columns a pull may fill with something else (an item id, a date, a 0-based index). A value past
// these bounds is SKIPPED and counted on the Status column - growing an array to it is what threw 'Invalid array
// length' (V8's limit on an array's size) and took the whole local sim down with it.
var RR_MAX_ROUND = 200, RR_MAX_PLACE = 20, RR_MAX_SLOT = 20, RR_MAX_DAY = 60;
var _rrSkips = {};
function rrSkip_(sheet, what){ var k = sheet + ': ' + what; _rrSkips[k] = (_rrSkips[k] || 0) + 1; }
/** The rows skipped for out-of-range indexes, as one line ('' when none). */
function rrSkipNote_(){
  var o = [];
  for (var k in _rrSkips) o.push(k + ' x' + _rrSkips[k]);
  return o.length ? 'data repairs / rows skipped: ' + o.join('; ') : '';
}
/** A stack line for an error message (Apps Script names the file and line). */
function rrErr_(name, e){
  var st = String((e && e.stack) || '').split(/\r?\n/).filter(function(l){ return /RiverRush|EcoGainsSim/.test(l); })[0] || '';
  return [[name + ' error: ' + (e && e.message ? e.message : e) + (st ? ' (' + st.trim() + ')' : '')]];
}
var RR_BOOSTERS = ['Red', 'Chuck', 'Bomb', 'Slingshot', 'Shuffle', 'Comet'];
var RR_UNLIMITED = ['Unlimited Lives', 'UL Red', 'UL Chuck', 'UL Bomb'];
var _rrCache = {};
/** Clears every River Rush memo (called by resetModuleCaches_; a custom function execution starts empty anyway). */
function rrReset_(){ _rrCache = {}; _rrSkips = {}; }

// ---- config: the Ri sheet ----------------------------------------------------------------------
/** Every block on Ri: { label: { label, rounds: [{k, req, loop, bundles: [{res: amt}]}], lb, row } }. A block = a
 *  label in column A with a header row under it holding Round / Bundle / Levels Req; its rows run while Round is a
 *  number. A round's requirement is the first non-zero Levels Req among its rows (bundle 1 holds it, the other rows
 *  repeat it); a round with Levels Req 0 is not part of the ladder. */
function rrBlocks_(){
  var bk = 'blocks|' + RR_SHEET;
  if (_rrCache[bk]) return _rrCache[bk];
  var v = sheetVals_(RR_SHEET) || [], out = {};
  for (var r = 0; r + 1 < v.length; r++){
    var lab = String((v[r] || [])[0] == null ? '' : v[r][0]).trim();
    if (!lab) continue;
    var h = nsHdr_(v[r + 1]);
    if (h['round'] == null || h['bundle'] == null || h['levels req'] == null) continue;
    var cols = rewCols_(v, r + 1, 0, (v[r + 1] || []).length - 1);
    var rounds = {}, ks = [], q;
    for (q = r + 2; q < v.length; q++){
      var row = v[q] || [], k = nsNumOrNull_(row[h['round']]);
      if (k == null) break;
      k = Math.round(k);
      var s = Math.max(1, Math.round(num(row[h['bundle']])));
      if (!(k >= 1 && k <= RR_MAX_ROUND) || s > RR_MAX_SLOT){ rrSkip_(RR_SHEET + ' ' + lab, 'round ' + k + ' bundle ' + s); continue; }
      if (!rounds[k]){ rounds[k] = { k: k, req: 0, loop: 0, bundles: [] }; ks.push(k); }
      var R = rounds[k];
      if (!(R.req > 0)) R.req = num(row[h['levels req']]);
      if (h['loopback'] != null && num(row[h['loopback']]) > 0) R.loop = 1;
      R.bundles[s - 1] = rewRow_(v, q, cols);
    }
    var list = ks.sort(function(a, b){ return a - b; }).map(function(k){ return rounds[k]; })
      .filter(function(R){ return R.req > 0; });
    list.forEach(function(R){ for (var i = 0; i < R.bundles.length; i++) if (!R.bundles[i]) R.bundles[i] = {}; });
    var lb = -1;
    list.forEach(function(R, i){ if (R.loop && lb < 0) lb = i; });
    if (!out[lab]) out[lab] = { label: lab, rounds: list, lb: lb, row: r };
    r = q - 1;
  }
  return (_rrCache[bk] = out);
}
/** The ladder a segment plays: its own block, else its parent's (250+ reads 100+), else null. ALL has none. */
function rrLadder_(seg){
  var B = rrBlocks_(), labs = Object.keys(B).filter(function(l){ return l !== RR_ASRAN_LABEL; });
  var i = segCfgPick_(labs, seg);
  return (i >= 0) ? B[labs[i]] : null;
}
// D115: a Ri_v2 without its own AS RAN block reads Ri's (the ladder the data was measured on is one ladder)
function rrAsRan_(){
  return rrBlocks_()[RR_ASRAN_LABEL] ||
         (RR_SHEET !== RR_BASE_SHEET ? rrOn_(RR_BASE_SHEET, function(){ return rrBlocks_()[RR_ASRAN_LABEL]; }) : null) || null;
}
/** { dur, cycle, part } off the config panel (part = null when the override cell is blank). */
function rrCfg_(){
  var ck = 'cfg|' + RR_SHEET;
  if (_rrCache[ck]) return _rrCache[ck];
  var d = nsNumOrNull_(wagerLabel_(RR_SHEET, RR_LBL_DUR));
  var cy = wagerLabel_(RR_SHEET, RR_LBL_CYCLE), cs = String(cy == null ? '' : cy).trim().toUpperCase();
  var part = nsNumOrNull_(wagerLabel_(RR_SHEET, RR_LBL_PART));
  return (_rrCache[ck] = { dur: (d != null && d >= 1) ? Math.round(d) : 7,
                           cycle: !(cs === '0' || cs === 'FALSE' || cs === 'NO'),
                           part: (part != null && part >= 0) ? Math.min(1, part) : null });
}
function rrLadderLevels_(lad){
  var first = 0, loop = 0;
  (lad ? lad.rounds : []).forEach(function(R, i){ first += R.req; if (lad.lb >= 0 && i >= lad.lb) loop += R.req; });
  return { first: first, loop: loop };
}
function rrBundleKey_(b){
  var ks = Object.keys(b || {}).filter(function(r){ return num(b[r]) !== 0; }).sort();
  return ks.map(function(r){ return r + ':' + num(b[r]); }).join('|');
}
// ---- data ----------------------------------------------------------------------------------------
function rrRead_(name, need){
  var v = sheetVals_(name);
  if (!v || v.length < 2) return null;
  var h = nsHdr_(v[0]);
  for (var i = 0; i < need.length; i++) if (h[need[i]] == null) return null;
  return { v: v, h: h };
}
function rrPay_(x){ var s = String(x == null ? '' : x).trim().toUpperCase(); return s || 'ALL'; }
/** A day's cell of data_rr_runs -> [{r, open}] (null = the day was not played). '12+' = a run still open at the
 *  day's end; the first number of the next day the player plays continues it (0 if that day starts with a loss). */
// D113c (2026-11-20): what the first pull (LiveOpsCal_NS_HH_segs (6)) showed.
//  * a day not played reads 'n/a' (the prompt says blank): read as not played, like a blank.
//  * Sheets turns a day cell such as '9,101' (runs of 9 and 101 wins) into the NUMBER 9101 when the pull is
//    pushed, because the text looks like a thousands-formatted number. 91 runs of 2,000+ wins came out of that
//    (up to 3,278,185,104 = runs 3, 278, 185, 104), and replaying one of them looped the ladder until the array
//    broke ('Invalid array length'). A row whose runs do not add up to its own 'wins' has every numeric day
//    cell of 1,000+ split back into its 3-digit groups; the split is kept only when the runs then add up.
//  * any run still over RR_MAX_RUN (the prompt's cap) is cut to it, and both repairs are counted on Status.
var RR_MAX_RUN = 2000;
function rrTokens_(x){
  var s = String(x == null ? '' : x).trim();
  if (!s || /^n\/?a$/i.test(s)) return null;
  return s.split(/[,;\s]+/).filter(function(t){ return t !== ''; }).map(function(t){
    var r = parseFloat(t);
    return { r: isNaN(r) ? 0 : Math.max(0, r), open: /\+$/.test(t) };
  });
}
/** The runs of one data_rr_runs row, repaired in place where Sheets merged a day's runs into one number. */
function rrSumRuns_(days){
  var s = 0;
  days.forEach(function(tk){ (tk || []).forEach(function(z){ s += z.r; }); });
  return s;
}
function rrFixRow_(row, dc, days, wins){
  if (Math.abs(rrSumRuns_(days) - wins) > 0.5){
    var alt = days.slice(), changed = false;
    dc.forEach(function(x){
      var v = row[x.c];
      if (typeof v !== 'number' || !(v >= 1000) || Math.floor(v) !== v) return;
      var g = [], n = v;
      while (n >= 1000){ g.unshift(n % 1000); n = Math.floor(n / 1000); }
      g.unshift(n);
      alt[x.d] = g.map(function(r){ return { r: r, open: false }; });
      changed = true;
    });
    if (changed && Math.abs(rrSumRuns_(alt) - wins) <= 0.5){
      dc.forEach(function(x){ days[x.d] = alt[x.d]; });
      rrSkip_(RR_RUNS, 'a day cell read as one number by Sheets, split back into its runs');
    }
  }
  days.forEach(function(tk){ (tk || []).forEach(function(z){
    if (z.r > RR_MAX_RUN){ z.r = RR_MAX_RUN; rrSkip_(RR_RUNS, 'a run over ' + RR_MAX_RUN + ' wins cut to ' + RR_MAX_RUN); } }); });
}
/** data_rr_runs -> { cells: { seg: { payer: [{w, days: [d -> tokens]}] } }, days: the last day column } or null. */
function rrRuns_(){
  if (_rrCache.runs !== undefined) return _rrCache.runs;
  var t = rrRead_(RR_RUNS, ['segment', 'payer_flag', 'participant_instances']);
  if (!t) return (_rrCache.runs = null);
  var dc = [];
  for (var key in t.h){ var m = /^d(\d+)$/.exec(key); if (m && +m[1] >= 1 && +m[1] <= RR_MAX_DAY) dc.push({ d: +m[1], c: t.h[key] }); }
  dc.sort(function(a, b){ return a.d - b.d; });
  if (!dc.length) return (_rrCache.runs = null);
  var out = {}, n = 0;
  for (var j = 1; j < t.v.length; j++){
    var row = t.v[j] || [], seg = segCanon_(row[t.h['segment']]);
    if (!seg || seg === SEG_ALL) continue;                       // ALL is the members pooled, never its own rows
    var w = num(row[t.h['participant_instances']]);
    if (!(w > 0)) continue;
    var days = [];
    dc.forEach(function(x){ days[x.d] = rrTokens_(row[x.c]); });
    if (t.h['wins'] != null) rrFixRow_(row, dc, days, num(row[t.h['wins']]));
    var pay = rrPay_(row[t.h['payer_flag']]);
    var jd = (t.h['join_day'] != null) ? nsNumOrNull_(row[t.h['join_day']]) : null;     // D114: who had joined by day L
    ((out[seg] = out[seg] || {})[pay] = out[seg][pay] || []).push({ w: w, days: days, join: jd });
    n++;
  }
  return (_rrCache.runs = n ? { cells: out, days: dc[dc.length - 1].d } : null);
}
/** data_rr_days -> { 'seg|payer|day': row } and the last day, or null. */
function rrDays_(){
  if (_rrCache.days !== undefined) return _rrCache.days;
  var t = rrRead_(RR_DAYS, ['segment', 'payer_flag', 'instance_day']);
  if (!t) return (_rrCache.days = null);
  var out = { rows: {}, h: t.h, last: 0 };
  for (var j = 1; j < t.v.length; j++){
    var row = t.v[j] || [], seg = segCanon_(row[t.h['segment']]), d = Math.round(num(row[t.h['instance_day']]));
    if (!seg || !(d >= 1)) continue;
    if (d > RR_MAX_DAY){ rrSkip_(RR_DAYS, 'instance_day ' + d); continue; }
    out.rows[seg + '|' + rrPay_(row[t.h['payer_flag']]) + '|' + d] = row;
    if (d > out.last) out.last = d;
  }
  return (_rrCache.days = out);
}
/** A data_rr_days value for a cell on day d (the last day the sheet carries when d is past it), or null. */
function rrDayVal_(seg, payer, d, col){
  var D = rrDays_();
  if (!D || D.h[col] == null) return null;
  var row = D.rows[segCanon_(seg) + '|' + rrPay_(payer) + '|' + Math.min(d, D.last)];
  return row ? nsNumOrNull_(row[D.h[col]]) : null;
}
/** data_rr_places -> { 'seg|payer|round': [finishes by place] }, with '*' rounds (all rounds), 'ALL' payers (both)
 *  and '*' segments (every segment) pooled. */
function rrPlaces_(){
  if (_rrCache.places !== undefined) return _rrCache.places;
  var t = rrRead_(RR_PLACES, ['segment', 'round', 'place', 'finishes']);
  if (!t) return (_rrCache.places = null);
  var M = {};
  var add = function(key, p, f){ var a = (M[key] = M[key] || []); while (a.length < p) a.push(0); a[p - 1] += f; };
  for (var j = 1; j < t.v.length; j++){
    var row = t.v[j] || [], seg = segCanon_(row[t.h['segment']]);
    var k = Math.round(num(row[t.h['round']])), p = Math.round(num(row[t.h['place']])), f = num(row[t.h['finishes']]);
    if (!seg || !(f > 0)) continue;
    if (!(k >= 1 && k <= RR_MAX_ROUND) || !(p >= 1 && p <= RR_MAX_PLACE)){ rrSkip_(RR_PLACES, 'round ' + k + ' place ' + p); continue; }
    var pay = (t.h['payer_flag'] != null) ? rrPay_(row[t.h['payer_flag']]) : 'ALL';
    var segs = (seg === SEG_ALL) ? [SEG_ALL] : [seg, '*'];
    var pays = (pay === 'ALL') ? ['ALL'] : [pay, 'ALL'];
    segs.forEach(function(s){ pays.forEach(function(py){ [k, '*'].forEach(function(kk){ add(s + '|' + py + '|' + kk, p, f); }); }); });
  }
  return (_rrCache.places = M);
}
/** P(place) for a clear of round k: { p: [..], src } off the narrowest pool with RR_MIN_FINISHES finishes, or null. */
function rrPlaceP_(seg, payer, k){
  var M = rrPlaces_();
  if (!M) return null;
  var c = segCanon_(seg), py = rrPay_(payer), tries = [];
  var chain = [c], par = SEG_PARENT[c];
  while (par && chain.indexOf(par) < 0){ chain.push(par); par = SEG_PARENT[par]; }
  chain.forEach(function(s){ tries.push([s, py, k], [s, py, '*'], [s, 'ALL', k], [s, 'ALL', '*']); });
  [SEG_ALL, '*'].forEach(function(s){ tries.push([s, py, k], [s, py, '*'], [s, 'ALL', k], [s, 'ALL', '*']); });
  for (var i = 0; i < tries.length; i++){
    var a = M[tries[i].join('|')];
    if (!a) continue;
    var tot = a.reduce(function(x, y){ return x + y; }, 0);
    if (tot < RR_MIN_FINISHES) continue;
    var T = tries[i];
    return { p: a.map(function(x){ return x / tot; }),
             src: (T[0] === '*' ? 'every segment' : segLabel_(T[0])) + (T[1] === 'ALL' ? ', both payers' : '') +
                  (T[2] === '*' ? ', all rounds' : ', round ' + T[2]) };
  }
  return null;
}
// ---- the model -------------------------------------------------------------------------------------
/** The rounds one participant clears on `lad` over instance days 1..D: round positions (0-based) in order, with
 *  out.dayOf[j] = the instance day of the j-th clear. D114 (user decision 2026-11-23): `last` = the last day the pull
 *  carries; a day past it replays the participant's day-`last` runs again (an instance longer than the measured one). */
function rrReplay_(rec, lad, D, cycle, last){
  var R = lad.rounds, n = R.length, out = [], dayOf = [];
  out.dayOf = dayOf;
  if (!n) return out;
  var i = 0, p = 0, done = false;
  for (var d = 1; d <= D && !done; d++){
    var toks = rec.days[(last && d > last) ? last : d];
    if (!toks) continue;
    for (var t = 0; t < toks.length && !done; t++){
      var w = toks[t].r;
      while (w > 0 && !done){
        var need = R[i].req - p;
        if (w >= need){
          w -= need; out.push(i); dayOf.push(d); p = 0; i++;
          if (i >= n){ if (cycle) i = (lad.lb >= 0) ? lad.lb : 0; else done = true; }
        } else { p += w; w = 0; }
      }
      if (!toks[t].open) p = 0;                                  // the run ended on a loss: back to the round's start
    }
  }
  return out;
}
/** What one clear of round position i pays a participant of the cell: { e: {res: amt}, w: [take chance by bundle],
 *  place: [P(place)], how, src, value } or null (no place data). */
function rrRoundE_(seg, payer, lad, i){
  var key = 'E|' + RR_SHEET + '|' + lad.label + '|' + segCanon_(seg) + '|' + rrPay_(payer) + '|' + i;
  if (_rrCache[key] !== undefined) return _rrCache[key];
  var R = lad.rounds[i], P = rrPlaceP_(seg, payer, R.k);
  if (!P) return (_rrCache[key] = null);
  var nb = R.bundles.length, vals = R.bundles.map(function(b){ return micValue_(b); });
  var order = rrValueOrder_(vals), M = rrPickMatrix_(nb, P.p.length), w = [], s;
  for (s = 0; s < nb; s++) w.push(0);
  P.p.forEach(function(pp, pi){
    if (!(pp > 0) || !M[pi]) return;
    for (var rk = 0; rk < nb; rk++) w[order[rk]] += pp * M[pi][rk];   // past the last bundle: nothing left to take
  });
  var e = {}, value = 0;
  for (s = 0; s < nb; s++){
    for (var r in R.bundles[s]) e[r] = num(e[r]) + w[s] * num(R.bundles[s][r]);
    value += w[s] * vals[s];
  }
  var how = 'most valuable left, ' + RR_PICK_RATIO + 'x the next (item_vals)';
  return (_rrCache[key] = { e: e, w: w, place: P.p, how: how, src: P.src, value: value });
}

// ---- D117 (2026-11-23, user): THE BUNDLE PICK ---------------------------------------------------------
// The finishers of a round pick in place order from the bundles still left. Each one takes the most valuable bundle
// left (item_vals row 3) RR_PICK_RATIO times as often as the next most valuable, that one RR_PICK_RATIO times as often
// as the one after, and so on. Not a sheet input (user decision): the probabilities are on a note on the 'Bundle'
// header of every Ri / Ri_v2 block and on 'Bundle chosen by' (rrPickNote_, written by Fill River Rush local sim).
// It replaces D113's measured picks (data_rr_picks while a round was as ran, else greedy), which is no longer read.
var RR_PICK_RATIO = 3;
/** Slots of a round's bundles, most valuable first (ties: the lower slot first). */
function rrValueOrder_(vals){
  return vals.map(function(v, s){ return s; }).sort(function(a, b){ return (vals[b] - vals[a]) || (a - b); });
}
/** M[p][r]: the chance the finisher at place p+1 takes the (r+1)-th most valuable of n bundles, the places before
 *  them having picked by the same rule (exact, over the sets of bundles left). A place past the n-th gets nothing. */
function rrPickMatrix_(n, places){
  var key = 'pickM|' + n + '|' + places;
  if (_rrCache[key] !== undefined) return _rrCache[key];
  var out = [], st = {}, p, r;
  for (p = 0; p < places; p++){ var row = []; for (r = 0; r < n; r++) row.push(0); out.push(row); }
  if (n > 0) st[(1 << n) - 1] = 1;
  for (p = 0; p < places; p++){
    var nx = {};
    for (var m in st){
      var mk = +m, pr = st[m], rem = [], W = 0;
      for (r = 0; r < n; r++) if (mk & (1 << r)) rem.push(r);
      rem.forEach(function(x, j){ W += Math.pow(RR_PICK_RATIO, -j); });
      rem.forEach(function(x, j){
        var q = pr * Math.pow(RR_PICK_RATIO, -j) / W, k = mk & ~(1 << x);
        out[p][x] += q; nx[k] = (nx[k] || 0) + q;
      });
    }
    st = nx;
  }
  return (_rrCache[key] = out);
}
/** D118: a round's bundles in the order the pick rule ranks them, with their item_vals value -
 *  'item_vals, 3x rule: 5 (122) > 3 (67) > 4 (67) > 1 (30) > 2 (6)'. */
function rrOrderText_(R){
  var vals = R.bundles.map(function(b){ return micValue_(b); });
  return 'item_vals, ' + RR_PICK_RATIO + 'x rule: ' + rrValueOrder_(vals).map(function(s){
    return (s + 1) + ' (' + Math.round(vals[s]) + ')'; }).join(' > ');
}
/** The note text: the pick probabilities by place, for n bundles. */
function rrPickNote_(n, places){
  n = n || RR_PLACES_N; places = places || RR_PLACES_N;
  var M = rrPickMatrix_(n, places), pad = function(s, w){ s = String(s); while (s.length < w) s = ' ' + s; return s; };
  var lines = ['Bundle choice (D117): each finisher picks from the bundles still left and takes the most valuable one',
               '(item_vals row 3) ' + RR_PICK_RATIO + 'x as often as the next most valuable, that one ' + RR_PICK_RATIO +
               'x as often as the one after, etc.', '',
               'Chance by finishing place (rows) of taking the k-th most valuable of the ' + n + ' bundles (columns):', '',
               pad('', 8) + M[0].map(function(x, r){ return pad('#' + (r + 1), 7); }).join('')];
  M.forEach(function(row, p){
    lines.push(pad('Place ' + (p + 1), 8) + row.map(function(x){ return pad((100 * x).toFixed(1) + '%', 7); }).join(''));
  });
  lines.push('', '#1 = the most valuable bundle. Equal values: the lower bundle number counts as more valuable.');
  return lines.join('\n');
}
/** D114: had this participant joined by instance day L? Its join_day when the pull carries one, else its first
 *  played day (a participant who joined and never played a level has join_day and no played day). */
function rrJoinedBy_(rec, L){
  if (rec.join != null) return rec.join <= L;
  for (var d = 1; d <= L; d++) if (rec.days[d]) return true;
  return false;
}
function rrQuant_(pairs, q){
  var a = pairs.slice().sort(function(x, y){ return x[0] - y[0]; }), W = 0, c = 0;
  a.forEach(function(x){ W += x[1]; });
  if (!(W > 0)) return null;
  for (var i = 0; i < a.length; i++){ c += a[i][1]; if (c >= q * W - 1e-9) return a[i][0]; }
  return a[a.length - 1][0];
}
/** 'p50' / '50' / 0.5 -> { key: 'p50', q: 0.5 }. */
function rrPct_(x){
  var s = String(x == null ? '' : x).trim().toLowerCase().replace(/^p/, ''), n = parseFloat(s);
  if (isNaN(n)) n = 50;
  if (n > 0 && n <= 1 && s.indexOf('.') >= 0) n = n * 100;
  n = Math.max(1, Math.min(99, Math.round(n)));
  return { key: 'p' + n, q: n / 100 };
}
/** One cell (or ALL = the member segments pooled, each on its own ladder) over D days. */
function rrCell_(seg, payer, D, cycle, pct, ds){
  var RN = rrRuns_(), isAll = segCanon_(seg) === SEG_ALL, py = rrPay_(payer);
  var members = isAll ? segMembers_(ds) : [segCanon_(seg)], groups = [], miss = [];
  members.forEach(function(m){
    var lad = rrLadder_(m), rows = (RN && RN.cells[m]) ? (RN.cells[m][py] || []) : [];
    if (!lad){ miss.push('no ladder block for ' + segLabel_(m, ds)); return; }
    groups.push({ seg: m, lad: lad, rows: rows });
  });
  var out = { groups: groups, miss: miss, W: 0 };
  if (!RN){ out.status = 'waiting for ' + RR_RUNS + ' (PROMPT_rr_data.md)'; return out; }
  var clr = [], val = [], loops = 0, e = {}, noPlace = 0, W = 0, last = RN.days;
  groups.forEach(function(g){
    var n = g.lad.rounds.length, E = g.lad.rounds.map(function(R, i){ return rrRoundE_(g.seg, py, g.lad, i); });
    g.rows.forEach(function(rec){
      if (!rrJoinedBy_(rec, Math.min(D, last))) return;          // D114: the participants of a D-day instance
      var seq = rrReplay_(rec, g.lad, D, cycle, last), v = 0;
      seq.forEach(function(i){
        if (!E[i]){ noPlace++; return; }
        v += E[i].value;
        for (var r in E[i].e) e[r] = num(e[r]) + rec.w * E[i].e[r];
      });
      clr.push([seq.length, rec.w]); val.push([v, rec.w]);
      loops += rec.w * Math.max(0, seq.length - n);
      W += rec.w;
    });
  });
  out.W = W;
  if (!(W > 0)){ out.status = 'no ' + RR_RUNS + ' rows for this cell'; return out; }
  for (var r in e) e[r] /= W;
  out.e = e; out.loops = loops / W;
  out.clrMean = clr.reduce(function(a, x){ return a + x[0] * x[1]; }, 0) / W;
  out.clrQ = rrQuant_(clr, pct.q);
  out.valMean = val.reduce(function(a, x){ return a + x[0] * x[1]; }, 0) / W; out.valQ = rrQuant_(val, pct.q);
  out.status = noPlace ? 'no ' + RR_PLACES + ' rows: clears priced at 0' : '';
  return out;
}
/** A cell's participation through day D: the override cell, else data_rr_days participation_cum (ALL: its own row,
 *  else the members weighted by players_active_cum). */
function rrPart_(seg, payer, D, ds){
  var o = rrCfg_().part;
  if (o != null) return o;
  var x = rrDayVal_(seg, payer, D, 'participation_cum');
  if (x != null || segCanon_(seg) !== SEG_ALL) return x;
  var s = 0, w = 0;
  segMembers_(ds).forEach(function(m){
    var p = rrDayVal_(m, payer, D, 'participation_cum'), n = rrDayVal_(m, payer, D, 'players_active_cum');
    if (p != null && n > 0){ s += p * n; w += n; }
  });
  return (w > 0) ? s / w : null;
}
function rrSum_(e, list){ return list.reduce(function(a, r){ return a + num((e || {})[r]); }, 0); }
// D114: the local sim plays EventDuration days; past the pull's last day it repeats that day's play (rrReplay_)
function rrDays4_(){ return rrCfg_().dur; }

/** River Rush's local sim (Ri): one row per segment for `payer` - the ladder, the share who join, the rounds cleared
 *  (the measured win sequences replayed on the ladder) and what they pay, over EventDuration days. */
function rrLocalTable_(payer, percentile){
  try {
    var ds = Context.get().ds, py = rrPay_(payer || 'NONPAYER'), pct = rrPct_(percentile);
    var cfg = rrCfg_(), D = rrDays4_(), RN = rrRuns_();
    var P = pct.key;
    // D118 (user): no ladder size / loop levels / participants replayed / as-ran / SPTx2 / boosters / Unlimited columns
    var out = [['Segment', 'Ladder (block)', 'Levels to finish the first pass',
                'Participation (share of active)', 'Levels played (' + P + ')',
                'Rounds completed (' + P + ')', 'Rounds completed (mean)', 'Loop rounds (mean)',
                'Coins (mean)', 'SPT (mean)', 'VALUE per participant (mean)', 'VALUE per participant (' + P + ')',
                'VALUE per player online', 'Status']];
    if (!Object.keys(rrBlocks_()).length) return [['No River Rush block on ' + RR_SHEET + ' (a segment label in column A over a Round / Bundle / Levels Req header).']];
    var segs = segMembers_(ds).concat(ds.segs().indexOf(SEG_ALL) >= 0 ? [SEG_ALL] : []);
    segs.forEach(function(sg){
      var isAll = segCanon_(sg) === SEG_ALL, lad = isAll ? null : rrLadder_(sg), lv = rrLadderLevels_(lad);
      var c = rrCell_(sg, py, D, cfg.cycle, pct, ds), part = rrPart_(sg, py, D, ds);
      var blank = function(x){ return (x == null) ? '' : x; };
      var has = c.W > 0;
      var st = [c.status].concat(c.miss).filter(function(x){ return x; }).join('; ');
      if (RN && D > RN.days) st = (st ? st + '; ' : '') + 'days ' + (RN.days + 1) + '-' + D + ' repeat day ' + RN.days + ' play (the data carries ' + RN.days + ' days)';
      var sk = rrSkipNote_(); if (sk) st = (st ? st + '; ' : '') + sk;
      out.push([segLabel_(sg, ds), isAll ? 'each segment\'s own' : (lad ? lad.label : 'none'),
                lad ? lv.first : '', blank(part), blank(rrDayVal_(sg, py, D, 'levels_cum_' + P)),
                has ? c.clrQ : '', has ? c.clrMean : '', has ? c.loops : '',
                has ? num(c.e['HC']) : '', has ? num(c.e['SPT']) : '',
                has ? c.valMean : '', has ? c.valQ : '', (has && part != null) ? c.valMean * part : '', st]);
    });
    return out;
  } catch (e){ return rrErr_('River Rush local sim', e); }
}

/** River Rush, one row per round of a segment's ladder for `payer`: who clears it, the places, which bundle each
 *  place takes and what one clear pays. */
function rrRoundsTable_(payer, segment){
  try {
    var ds = Context.get().ds, py = rrPay_(payer || 'NONPAYER'), sg = segCanon_(segment || '40-99');
    if (sg === SEG_ALL) return [['Pick one segment: ALL plays each member segment\'s own ladder.']];
    var lad = rrLadder_(sg);
    if (!lad) return [['No River Rush block for ' + segLabel_(sg, ds) + ' on ' + RR_SHEET + '.']];
    var cfg = rrCfg_(), D = rrDays4_(), RN = rrRuns_(), n = lad.rounds.length;
    var rows = (RN && RN.cells[sg]) ? (RN.cells[sg][py] || []) : [], W = 0, once = [], times = [], i;
    for (i = 0; i < n; i++){ once.push(0); times.push(0); }
    rows.forEach(function(rec){
      if (!rrJoinedBy_(rec, Math.min(D, RN.days))) return;       // D114
      var seq = rrReplay_(rec, lad, D, cfg.cycle, RN.days), seen = {};
      seq.forEach(function(x){ times[x] += rec.w; if (!seen[x]){ seen[x] = 1; once[x] += rec.w; } });
      W += rec.w;
    });
    var out = [['Round', 'Levels Req', 'Loopback', 'Share of participants who clear it', 'Clears per participant (mean)',
                'Place 1', 'Place 2', 'Place 3', 'Place 4', 'Place 5', 'Bundle chosen by', 'Takes bundle 1', 'Takes bundle 2',
                'Takes bundle 3', 'Takes bundle 4', 'Takes bundle 5', 'Value per clear', 'Coins per clear']];
    lad.rounds.forEach(function(R, i){
      var E = rrRoundE_(sg, py, lad, i), pl = [], tk = [];
      for (var p = 0; p < RR_PLACES_N; p++) pl.push(E && E.place[p] != null ? E.place[p] : '');
      for (var s = 0; s < RR_PLACES_N; s++) tk.push(E && E.w[s] != null ? E.w[s] : '');
      out.push([R.k, R.req, R.loop, (W > 0) ? once[i] / W : '', (W > 0) ? times[i] / W : ''].concat(pl)
               .concat([E ? rrOrderText_(R) + ' | places: ' + E.src : 'no ' + RR_PLACES + ' rows']).concat(tk)
               .concat([E ? E.value : '', E ? num(E.e['HC']) : '']));
    });
    if (!RN) out.push(['Waiting for ' + RR_RUNS + ' (PROMPT_rr_data.md): the clear shares fill in when it lands.']);
    var w = out.reduce(function(a, r){ return Math.max(a, r.length); }, 0);
    return out.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; });
  } catch (e){ return rrErr_('River Rush rounds', e); }
}

// ================================================================================================
// D114 (2026-11-23, user decisions): RIVER RUSH ON THE CALENDAR - a NEW source, priced bottom-up
// ------------------------------------------------------------------------------------------------
// cal_new carries River Rush (LiveOpsCal_NS_HH_segs (9): two 1-day instances on row 14); cal_curr runs none.
// Per cal_new instance of L days, per player of the cell:
//     part(L) x reach(instance) x e(L)
//   e(L)    = the mean payout per participant of an L-day instance: the measured participants who had JOINED by
//             day L (join_day, data_rr_runs), their real win runs of days 1..L replayed on the segment's ladder
//             (rrReplay_), every clear paid SUM_p P(place p) x the bundle place p takes (rrRoundE_). A 1-day
//             instance is day 1 of a measured one, a 3-day one days 1..3 (user: as measured on day L). Past the
//             pull's last day (7) each extra day REPEATS the participant's last-day runs (user decision).
//   part(L) = data_rr_days participation_cum at day min(L, 7) (participants / players active so far) - or the
//             Ri 'Participation override' cell. reach = 1 - PROD(1 - p_day) over the instance's days.
// Envelopes / ToF tickets go through packLane_ (the album cutoff applies to envelopes, not tickets). TODAY is
// the same walk over cal_curr (0 while it runs none), and the trace River Rush rows data_gains carries for
// a calendar that runs no River Rush are not read (DataStore ignore, newSrcIgnore_ in EcoGainsSim_v4.gs):
// 10-30 recipients per cell of an event that is not on the calendar. Once cal_curr runs it and the export
// carries it, the export is the level and the walk the change (anchorOne_, the D82 rule).
// The card sim draws per instance HOW MANY rounds the player clears (the exact shares of the replay) and pays
// the expected envelopes of that many clears (rrRungs_; user decision), so its mean equals the gains model.
// A cut-off instance (straddling the window's edge) is priced on its days inside the window (flagged).
// RR_LANE_ON = false (EcoGainsSim_v4.gs) restores D113c: the old collection path and the export trace.
var RR_CAT = 'River Rush', RR_LANE = 'River Rush';
/** The data_rr_runs rows of a cell: its own, else its parent's (250+ -> 100-249). */
function rrCellRows_(seg, payer){
  var RN = rrRuns_();
  if (!RN) return null;
  var c = segCanon_(seg), py = rrPay_(payer), hops = 0;
  while (c && hops++ < 4){
    var rows = RN.cells[c] && RN.cells[c][py];
    if (rows && rows.length) return { seg: c, rows: rows };
    c = SEG_PARENT[c];
  }
  return null;
}
/** Participation through day L of an instance: the override, else the cell's data_rr_days row, else its parent's. */
function rrPartL_(seg, payer, L){
  var c = segCanon_(seg), hops = 0, x = null;
  while (c && hops++ < 4){
    x = rrPart_(c, payer, L);
    if (x != null) return x;
    c = SEG_PARENT[c];
  }
  return null;
}
/** An instance's length for pricing: its days inside the window. */
function rrInstLen_(x){ return Math.max(1, ((x && x.days) || []).length || num(x && x.dur) || 1); }
/** Everything one cell's L-day instance pays, per participant, or null (no ladder / no runs):
 *  { L, part, W, e: {res: mean}, value, dist: [{n, p}], cum(n): {res} for the first n clears, dayW: [share by day],
 *    ext: L past the data, src: the cell the runs came from }. */
function rrLenOut_(seg, payer, L){
  L = Math.max(1, Math.round(num(L)));
  var key = 'L|' + RR_SHEET + '|' + segCanon_(seg) + '|' + rrPay_(payer) + '|' + L;
  if (_rrCache[key] !== undefined) return _rrCache[key];
  var RN = rrRuns_(), lad = rrLadder_(seg), cr = rrCellRows_(seg, payer);
  if (!RN || !lad || !cr || !lad.rounds.length) return (_rrCache[key] = null);
  var cfg = rrCfg_(), last = RN.days, Lj = Math.min(L, last), py = rrPay_(payer), nR = lad.rounds.length;
  var E = lad.rounds.map(function(R, i){ return rrRoundE_(seg, py, lad, i); });
  var W = 0, e = {}, dist = {}, dayV = [], val = 0, maxN = 0, d;
  for (d = 0; d < L; d++) dayV.push(0);
  cr.rows.forEach(function(rec){
    if (!rrJoinedBy_(rec, Lj)) return;
    var seq = rrReplay_(rec, lad, L, cfg.cycle, last);
    W += rec.w;
    dist[seq.length] = (dist[seq.length] || 0) + rec.w;
    if (seq.length > maxN) maxN = seq.length;
    seq.forEach(function(i, j){
      if (!E[i]) return;
      for (var r in E[i].e) e[r] = num(e[r]) + rec.w * num(E[i].e[r]);
      val += rec.w * E[i].value;
      dayV[seq.dayOf[j] - 1] += rec.w * E[i].value;
    });
  });
  if (!(W > 0)) return (_rrCache[key] = null);
  for (var r0 in e) e[r0] /= W;
  // the n-th clear of any participant is the same round (the ladder is climbed in order)
  var pos = [], i = 0;
  for (var n = 0; n < maxN; n++){
    pos.push(i); i++;
    if (i >= nR){ if (cfg.cycle) i = (lad.lb >= 0) ? lad.lb : 0; else break; }
  }
  var cumT = [{}];
  for (var k = 0; k < pos.length; k++){
    var prev = cumT[k], nx = {};
    for (var q in prev) nx[q] = prev[q];
    if (E[pos[k]]) for (var q2 in E[pos[k]].e) nx[q2] = num(nx[q2]) + num(E[pos[k]].e[q2]);
    cumT.push(nx);
  }
  var dl = Object.keys(dist).map(function(x){ return +x; }).sort(function(a, b){ return a - b; })
    .map(function(x){ return { n: x, p: dist[x] / W }; });
  var dsum = dayV.reduce(function(a, b){ return a + b; }, 0);
  var out = { L: L, part: rrPartL_(seg, payer, L), W: W, e: e, value: val / W, dist: dl,
              cum: function(nn){ return cumT[Math.min(nn, cumT.length - 1)] || {}; },
              dayW: (dsum > 0) ? dayV.map(function(x){ return x / dsum; }) : null,
              ext: L > last, last: last, src: cr.seg, ladder: lad.label };
  return (_rrCache[key] = out);
}
/** e(L) x part(L): per player who is online during the instance, or null. */
function rrInstE_(seg, payer, x){
  var o = rrLenOut_(seg, payer, rrInstLen_(x));
  if (!o || !(o.part > 0)) return null;
  var m = {};
  for (var r in o.e) m[r] = o.part * num(o.e[r]);
  return m;
}
/** The bottom-up payout of River Rush over ctx.calNew (cal_curr on the anchor side), per player of the cell. */
/** D115: on the side's sheet (Ri current, Ri_v2 redesign). */
function rrWalk_(seg, payer, ctx){ var self = this, a = arguments; return rrOn_(rrSideSheet_(_baseSide), function(){ return rrWalkOn_.apply(self, a); }); }
function rrWalkOn_(seg, payer, ctx){
  var out = zeroRow_();
  if (!ctx || !ctx.calNewOk) return out;
  var all = ctx.calNew[RR_LANE] || [];
  if (!all.length) return out;
  var b = ctx.ds.beh(seg, payer) || {}, pWd = num(b.weekday_active_rate), pWe = num(b.weekend_active_rate);
  if (!(pWd > 0) && !(pWe > 0)) return out;               // no activity telemetry (A. 0): nothing to price
  all.forEach(function(x){
    var ex = rrInstE_(seg, payer, x);
    if (!ex) return;
    var q = laneReach_(RR_LANE, x, pWd, pWe, seg, payer);
    RESOURCES.forEach(function(r){ if (BOTTOMUP_RES.indexOf(r) < 0) out[r] += q * num(ex[r]); });
  });
  return overlayPacks_(out, packLane_(RR_LANE, seg, payer, ctx, function(x){ return rrInstE_(seg, payer, x) || {}; }, null, RR_CAT));
}
/** TODAY: the same walk over cal_curr, memoised per cell. */
function rrAnchor_(seg, payer){
  var key = 'A|' + segCanon_(seg) + '|' + rrPay_(payer);
  if (_rrCache[key] !== undefined) return _rrCache[key];
  var ctx;
  try { ctx = Context.get(); } catch (e){ return null; }
  if (!ctx || !ctx.calCurOk) return (_rrCache[key] = null);
  var bctx = baseCtx_(ctx), row = null, was = _baseSide;
  _baseSide = true;
  try { row = rrWalk_(seg, payer, bctx); } finally { _baseSide = was; }
  return (_rrCache[key] = row);
}
/** The simulated River Rush row (simRiverRush calls it): the walk, or export x walk_new / walk_cur when the export
 *  carries the event (cal_curr runs it). */
function rrSim_(seg, payer, ctx){
  var meas = measuredRowCore_(RR_CAT, seg, payer, ctx.ds);
  var walk = rrWalk_(seg, payer, ctx);
  if (_baseSide || _cardModelLevel || !anyAmount_(meas)) return walk;
  var cur = rrAnchor_(seg, payer);
  if (!cur) return walk;
  var out = zeroRow_();
  RESOURCES.forEach(function(r){ out[r] = anchorOne_(num(meas[r]), num(cur[r]), num(walk[r])); });
  return out;
}
/** The card sim's rungs for the instOrdinal-th River Rush instance (start-sorted): ONE exclusive group, a rung per
 *  number of rounds cleared at its replay share, paying the expected envelopes / tickets of that many clears.
 *  E = part x reach x SUM_n P(n) x cum(n) = the gains model's pack lane, instance by instance. ALL = the member
 *  segments' rungs weighted by their players (a single ALL player stands in one segment). */
/** D115: on the side's sheet (Ri current, Ri_v2 redesign). */
function rrRungs_(seg, payer, ctx, instOrdinal, prof){ var self = this, a = arguments; return rrOn_(rrSideSheet_(_baseSide), function(){ return rrRungsOn_.apply(self, a); }); }
function rrRungsOn_(seg, payer, ctx, instOrdinal, prof){
  var insts = ((ctx.calNew && ctx.calNew[RR_LANE]) || []).slice().sort(function(a, b){ return a.start - b.start; });
  if (!insts.length) return null;
  if (segIsAll_(seg)){
    var allR = [];
    segMix_(payer, ctx.ds).forEach(function(m){
      var one = rrRungs_(m.seg, payer, ctx, instOrdinal, prof);
      if (!one) return;
      one.groups[0].rungs.forEach(function(rg){
        allR.push({ label: rg.label + ' [' + segLabel_(m.seg, ctx.ds) + ']', p: rg.p * num(one.participation) * m.w,
                    packs: rg.packs, tickets: rg.tickets });
      });
    });
    return allR.length ? { participation: 1, groups: [{ exclusive: true, rungs: allR }] } : null;
  }
  var x = insts[Math.max(0, Math.min(instOrdinal || 0, insts.length - 1))], L = rrInstLen_(x);
  var o = rrLenOut_(seg, payer, L);
  if (!o || !(o.part > 0)) return null;
  var packsOf = function(c){
    var p = null;
    PACK_RES.forEach(function(r){ if (num(c[r]) > 0){ p = p || {}; p[r] = num(c[r]); } });
    return p;
  };
  var dist = o.dist;
  if (prof && prof.allRungs && dist.length) dist = [{ n: dist[dist.length - 1].n, p: 1 }];   // MAX: the most clears measured
  var rungs = dist.filter(function(d){ return d.n > 0 && d.p > 0; }).map(function(d){
    var c = o.cum(d.n);
    return { label: d.n + ' round' + (d.n === 1 ? '' : 's') + ' cleared (' + L + '-day instance)', p: d.p,
             packs: packsOf(c), tickets: num(c[TOF_TICKET]) };
  }).filter(function(rg){ return rg.packs || rg.tickets > 0; });
  if (!rungs.length) return null;
  return { participation: profPart_(prof, o.part), groups: [{ exclusive: true, rungs: rungs }] };
}
/** The landing days inside an L-day instance: each day's share of the replay's clears (by value), or null. */
/** D115: on the side's sheet (Ri current, Ri_v2 redesign). */
function rrDayW_(seg, payer, L){ var self = this, a = arguments; return rrOn_(rrSideSheet_(_baseSide), function(){ return rrDayWOn_.apply(self, a); }); }
function rrDayWOn_(seg, payer, L){
  var o = rrLenOut_(seg, payer, L);
  return (o && o.dayW && o.dayW.length === L) ? o.dayW.slice() : null;
}
/** The daily view's weight of one instance against the lane's others (x its reach): part(L) x value per participant. */
/** D115: on the side's sheet (Ri current, Ri_v2 redesign). */
function rrDailyInstW_(seg, payer, x){ var self = this, a = arguments; return rrOn_(rrSideSheet_(_baseSide), function(){ return rrDailyInstWOn_.apply(self, a); }); }
function rrDailyInstWOn_(seg, payer, x){
  var o = rrLenOut_(seg, payer, rrInstLen_(x));
  return (o && o.part > 0) ? o.part * o.value : 0;
}

// ---- the play-by-play view (EcoGainsSim_PBP.gs, family 'rr') ---------------------------------------
// Expected mode: the participant at the luck quantile of rounds cleared through today (among those who play today),
// THEIR real day-k runs replayed - each clear of the day is one claim on the day-end row. Sampled mode: the session
// trace itself climbs the ladder (a loss sends the player back to the start of the round), from the round the
// luck-quantile participant had reached by yesterday; each clear is a claim on the play that made it. Place: the
// luck quantile of P(place) (p25 = a better place, as the leaderboards of this view) in Expected mode, drawn in
// Sampled mode; the bundle that place takes (D117): drawn from the place's pick distribution when Sampled, its most
// likely bundle when Expected.
/** D115: base = the play-by-play runs cal_curr (Ri), else Ri_v2 when it exists. */
function rrPbp_(seg, payer, k, plays, sampled, luck, rng, base){
  var a = arguments;
  return rrOn_(rrSideSheet_(!!base), function(){ return rrPbpOn_.apply(null, a); });
}
function rrPbpOn_(seg, payer, k, plays, sampled, luck, rng){
  var out = { play: [], end: [], note: '' };
  var RN = rrRuns_(), lad = rrLadder_(seg), cr = rrCellRows_(seg, payer);
  if (!RN || !lad || !cr){ out.note = !lad ? 'no Ri block' : 'waiting for ' + RR_RUNS; return out; }
  var cfg = rrCfg_(), last = RN.days, py = rrPay_(payer), nR = lad.rounds.length;
  var lq = { p25: .25, p50: .5, p75: .75 }[luck] || .5;
  var tok = function(rec, d){ return rec.days[(d > last) ? last : d]; };
  var pairs = [];
  cr.rows.forEach(function(rec){
    if (!rrJoinedBy_(rec, Math.min(k, last))) return;
    if (!sampled && !tok(rec, k)) return;                    // Expected: a participant who plays today
    var seq = rrReplay_(rec, lad, k, cfg.cycle, last), before = 0;
    seq.dayOf.forEach(function(d){ if (d < k) before++; });
    pairs.push({ w: rec.w, all: seq.length, before: before, seq: seq });
  });
  if (!pairs.length){ out.note = 'no participant plays day ' + k; return out; }
  pairs.sort(function(a, b){ return sampled ? (a.before - b.before) : (a.all - b.all); });
  var W = pairs.reduce(function(a, x){ return a + x.w; }, 0), acc = 0, pick = pairs[pairs.length - 1];
  for (var i = 0; i < pairs.length; i++){ acc += pairs[i].w; if (acc >= lq * W - 1e-9){ pick = pairs[i]; break; } }
  var posAfter = function(n){
    var p = 0;
    for (var j = 0; j < n; j++){ p++; if (p >= nR){ if (cfg.cycle) p = (lad.lb >= 0) ? lad.lb : 0; else return -1; } }
    return p;
  };
  var claim = function(posI, n){
    var R = lad.rounds[posI], E = rrRoundE_(seg, py, lad, posI);
    if (!E) return { rew: {}, note: 'round ' + R.k + ' cleared (no place data)' };
    var place = E.place.length, c = 0, p;
    var x = sampled ? rng() : lq;
    for (p = 0; p < E.place.length; p++){ c += E.place[p]; if (x <= c + 1e-9){ place = p + 1; break; } }
    // D117: the place's pick distribution - drawn when Sampled, its most likely bundle when Expected
    var vals = R.bundles.map(function(b){ return micValue_(b); }), order = rrValueOrder_(vals);
    var Mp = rrPickMatrix_(R.bundles.length, Math.max(place, E.place.length))[place - 1] || [], slot = -1, rk, best = 0;
    if (sampled){
      var y = rng(), c3 = 0;
      for (rk = 0; rk < Mp.length; rk++){ c3 += Mp[rk]; if (y <= c3 + 1e-12){ slot = order[rk]; break; } }
    } else for (rk = 0; rk < Mp.length; rk++) if (Mp[rk] > best + 1e-12){ best = Mp[rk]; slot = order[rk]; }
    var rew = {};
    if (slot >= 0 && R.bundles[slot]) for (var r in R.bundles[slot]) if (num(R.bundles[slot][r])) rew[r] = num(R.bundles[slot][r]);
    return { rew: rew, note: 'round ' + R.k + ' (' + R.req + ' wins in a row; clear ' + n + ' of the instance) - place ' + place +
                             (slot >= 0 ? ', bundle ' + (slot + 1) + ' (' + (sampled ? 'drawn' : 'most likely') + ', ' +
                                          RR_PICK_RATIO + 'x rule)' : ', nothing left') };
  };
  // D120: the round the player is working on and the wins in a row inside it - the play-by-play's bar.
  // s0 = at session start, state[n] = after play n (Sampled), e1 = at day end.
  var barAt = function(pI, pr){
    return (pI < 0) ? { n: nR, max: true } : { n: lad.rounds[pI].k, done: pr, req: lad.rounds[pI].req };
  };
  out.s0 = barAt(posAfter(pick.before), 0);
  if (!sampled){
    var n0 = pick.before;
    pick.seq.forEach(function(posI, j){ if (pick.seq.dayOf[j] === k) out.end.push(claim(posI, ++n0)); });
    out.note = 'the ' + luck + ' participant of day ' + k + ': ' + pick.before + ' rounds before today, ' +
               (pick.all - pick.before) + ' today (their measured runs)';
    out.e1 = barAt(posAfter(n0), 0);
    return out;
  }
  var posI = posAfter(pick.before), startPos = posI, prog = 0, n = pick.before;
  out.state = [];
  plays.forEach(function(pl){
    if (posI >= 0){
      if (!pl.win) prog = 0;
      else {
        prog++;
        if (prog >= lad.rounds[posI].req){
          var g = claim(posI, ++n); g.n = pl.n; out.play.push(g);
          prog = 0; posI++;
          if (posI >= nR) posI = cfg.cycle ? ((lad.lb >= 0) ? lad.lb : 0) : -1;
        }
      }
    }
    out.state[pl.n] = barAt(posI, prog);
  });
  out.e1 = barAt(posI, prog);
  out.note = 'starts at round ' + (startPos >= 0 ? lad.rounds[startPos].k : '-') + ' (' + pick.before +
             ' cleared before today, ' + luck + '); a loss sends the trace back to the start of the round';
  return out;
}

// ================================================================================================
// D115 (2026-11-23, user): THE LOCAL SIM IS A MENU RUN - EcoGainsSim > Fill River Rush local sim
// ------------------------------------------------------------------------------------------------
// The ECOGAINS_RR / ECOGAINS_RR_ROUNDS custom functions re-ran on every recalculation. This run reads the inputs once
// (Payer / Percentile / Rounds of, the cells to the right of those labels under the 'Player Progress' bar), computes
// both tables (rrLocalTable_ / rrRoundsTable_, the same code the formulas ran) and writes VALUES with their formatting,
// on Ri and on Ri_v2 when the workbook has one (each on its own ladder). Anything left from a formula or an older
// fill in the two table areas is cleared first. Re-run it after editing a ladder, an input cell or a data_rr_* pull.
var RR_LS_BAR = 'Player Progress (bottom-up)', RR_LS_ROUNDS_BAR = 'Rounds of the segment';
var RR_LS_DEFAULT = { barRow: 1, col: 35 };             // AI1 (the Ri builder's layout)
// number formats by column, in the tables' own column order; '@' = text (a '10-19' would otherwise read as a date)
var RR_LS_SEG_NF = ['@', '@', '#,##0', '0.00%', '#,##0', '0.0', '0.00', '0.00', '0.0', '0.0', '0.0', '0.0', '0.0', '@'];
var RR_LS_RND_NF = ['0', '0', '0', '0.00%', '0.00', '0.00%', '0.00%', '0.00%', '0.00%', '0.00%', '@',
                    '0.00%', '0.00%', '0.00%', '0.00%', '0.00%', '0.0', '0.0'];
var RR_LS_HDR_BG = '#D9D9D9', RR_LS_DATA_BG = '#EFEFEF', RR_LS_ZEBRA_BG = '#F7F7F7', RR_LS_BAR_BG = '#000000';

/** MENU: EcoGainsSim > Fill River Rush local sim. */
function fillRiverRushLocalSim(){
  var ss = SpreadsheetApp.getActiveSpreadsheet(), lines = [];
  rrReset_();
  [RR_BASE_SHEET, RR_V2_SHEET].forEach(function(name){
    var sh = ss.getSheetByName(name);
    if (!sh){ if (name === RR_BASE_SHEET) lines.push(name + ': no such sheet'); return; }
    lines.push(rrOn_(name, function(){ return rrFillOne_(sh, name); }));
  });
  var msg = 'River Rush local sim (' + RRX_BUILD + ') - ' + lines.join(' | ');
  try { ss.toast(msg, 'EcoGainsSim', 10); } catch (e){}
  Logger.log(msg);
  return msg;
}
/** Where the local sim sits on a sheet's values (0-based rows / cols). */
function rrLsLayout_(v){
  var bar = null, rb = null;
  for (var r = 0; r < v.length && !bar; r++)
    for (var c = 0; c < (v[r] || []).length; c++)
      if (String(v[r][c] == null ? '' : v[r][c]).indexOf(RR_LS_BAR) === 0){ bar = { r: r, c: c }; break; }
  if (!bar) bar = { r: RR_LS_DEFAULT.barRow - 1, c: RR_LS_DEFAULT.col - 1 };
  for (var r2 = bar.r + 1; r2 < v.length && !rb; r2++)
    if (String(((v[r2] || [])[bar.c]) == null ? '' : v[r2][bar.c]).indexOf(RR_LS_ROUNDS_BAR) === 0) rb = r2;
  var inp = {};
  for (var r3 = bar.r + 1; r3 <= bar.r + 4 && r3 < v.length; r3++){
    var lab = String(((v[r3] || [])[bar.c]) == null ? '' : v[r3][bar.c]).trim().toLowerCase();
    if (lab) inp[lab] = { r: r3, val: (v[r3] || [])[bar.c + 1] };
  }
  return { bar: bar, segRow: bar.r + 5, roundsBar: rb, inp: inp };
}
/** The contiguous rows under row r0 (inclusive) that hold anything in columns c0..c0+w-1, as a count. */
function rrLsUsedRows_(v, r0, c0, w, stopAt){
  var n = 0;
  for (var r = r0; r < v.length && (stopAt == null || r < stopAt); r++){
    var row = v[r] || [], any = false;
    for (var c = c0; c < c0 + w; c++) if (row[c] !== '' && row[c] != null){ any = true; break; }
    if (!any) break;
    n++;
  }
  return n;
}
/** The used width of a header row from column c0 (at least `min`). */
function rrLsWidth_(v, r, c0, min){
  var row = v[r] || [], w = 0;
  for (var c = c0; c < row.length; c++){ if (row[c] === '' || row[c] == null) break; w++; }
  return Math.max(w, min || 0);
}
/** Write one table (header row + data rows) at 1-based (row, col) with the local sim's formatting. */
function rrLsWrite_(sh, row, col, table, nf){
  var w = table.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
  var grid = table.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; });
  var one = (w === 1 && grid.length <= 2);                    // a message, not a table
  var fmt = [], bg = [], fw = [], al = [];
  grid.forEach(function(r, i){
    var f = [], b = [], k = [], a = [];
    for (var j = 0; j < w; j++){
      f.push(i === 0 || one ? '@' : ((nf && nf[j]) || 'General'));
      b.push(one ? '#FFFFFF' : (i === 0 ? RR_LS_HDR_BG : (i % 2 ? RR_LS_DATA_BG : RR_LS_ZEBRA_BG)));
      k.push(i === 0 && !one ? 'bold' : 'normal');
      a.push(one ? 'left' : 'center');
    }
    fmt.push(f); bg.push(b); fw.push(k); al.push(a);
  });
  var rng = sh.getRange(row, col, grid.length, w);
  rng.setNumberFormats(fmt);                                   // formats BEFORE values
  rng.setValues(grid);
  rng.setBackgrounds(bg);
  rng.setFontWeights(fw);
  rng.setHorizontalAlignments(al);
  rng.setFontFamily('Arial');
  rng.setFontSize(10);
  rng.setVerticalAlignment('middle');
  if (!one){
    sh.getRange(row, col, 1, w).setFontSize(9).setWrap(true);
    sh.getRange(row + grid.length - 1, col, 1, w).setBorder(null, null, true, null, null, null, '#999999',
      SpreadsheetApp.BorderStyle.SOLID);
  }
  return { rows: grid.length, cols: w };
}
/** Blank a rectangle: contents and the formats a fill writes. */
function rrLsBlank_(sh, row, col, nr, nc){
  if (!(nr > 0) || !(nc > 0)) return;
  var rng = sh.getRange(row, col, nr, nc);
  rng.clearContent();
  rng.setBackground(null);
  rng.setNumberFormat('General');
  rng.setFontWeight('normal');
  if (rng.setBorder) rng.setBorder(false, false, false, false, false, false);
}
/** One sheet: read the inputs, compute both tables, clear the old areas, write values + formats, stamp. */
function rrFillOne_(sh, name){
  if (!Object.keys(rrBlocks_()).some(function(l){ return l !== RR_ASRAN_LABEL; }))
    return name + ': no River Rush block (a segment label in column A over a Round / Bundle / Levels Req header)';
  var v = sh.getDataRange().getValues(), L = rrLsLayout_(v), c0 = L.bar.c;
  var inp = function(k, d){ var x = L.inp[k]; var s = x ? String(x.val == null ? '' : x.val).trim() : ''; return s || d; };
  var payer = inp('payer', 'NONPAYER'), pct = inp('percentile', 'p50'), seg = inp('rounds of', '40-99');
  var segT = rrLocalTable_(payer, pct), rndT = rrRoundsTable_(payer, seg);
  var segW = segT.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
  var rndW = rndT.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
  // the segment table: clear what sits there now (a spill, an older fill) down to the rounds bar
  var oldSegW = rrLsWidth_(v, L.segRow, c0, segW);
  var oldSegN = rrLsUsedRows_(v, L.segRow, c0, oldSegW, L.roundsBar);
  rrLsBlank_(sh, L.segRow + 1, c0 + 1, oldSegN, oldSegW);
  var sw = rrLsWrite_(sh, L.segRow + 1, c0 + 1, segT, RR_LS_SEG_NF);
  // the rounds bar: where it is, or moved down when the segment table now reaches it
  var rb = L.roundsBar, need = L.segRow + sw.rows + 1;      // 0-based: one blank row between
  var oldRndW = 0, oldRndN = 0;
  if (rb != null){
    oldRndW = rrLsWidth_(v, rb + 1, c0, rndW);
    oldRndN = rrLsUsedRows_(v, rb + 1, c0, oldRndW);
  }
  if (rb == null || rb < need){
    if (rb != null){ rrLsBlank_(sh, rb + 1, c0 + 1, 1, oldRndW); rrLsBlank_(sh, rb + 2, c0 + 1, oldRndN, oldRndW); oldRndN = 0; }
    rb = need;
    var barR = sh.getRange(rb + 1, c0 + 1, 1, rndW);
    barR.setValues([[RR_LS_ROUNDS_BAR + ' in "Rounds of" - SIMULATED'].concat(new Array(rndW - 1).fill(''))]);
    barR.setBackground(RR_LS_BAR_BG); barR.setFontColor('#FFFFFF'); barR.setFontWeight('bold'); barR.setFontFamily('Arial');
  }
  rrLsBlank_(sh, rb + 2, c0 + 1, oldRndN, Math.max(oldRndW, rndW));
  var rw = rrLsWrite_(sh, rb + 2, c0 + 1, rndT, RR_LS_RND_NF);
  // the stamp: on the 'Rounds of' input row, right of the inputs
  var stampRow = (L.inp['rounds of'] ? L.inp['rounds of'].r : L.bar.r + 3) + 1;
  var st = sh.getRange(stampRow, c0 + 4);
  st.setValue('Filled ' + stampNow_() + ' by ' + RRX_BUILD + ' (' + payer + ', ' + pct + ', rounds of ' + seg + '). Values: re-run EcoGainsSim > ' +
              'Fill River Rush local sim after editing a ladder, these inputs or a data_rr_* pull.');
  st.setFontSize(9); st.setFontColor('#808080'); st.setFontFamily('Arial');
  var nNotes = rrSetPickNotes_(sh, v, rndT, rb + 2, c0 + 1);
  return name + ': ' + (sw.rows - 1) + ' segments, ' + (rw.rows - 1) + ' rounds of ' + seg + ' (' + payer + ', ' + pct + ')' +
         (nNotes ? ', pick note on ' + nNotes + ' headers' : '');
}
/** D117: the pick-probability note on the 'Bundle' header of every block (for the block's bundle count) and on the
 *  rounds table's 'Bundle chosen by' header. Returns how many notes were written. */
function rrSetPickNotes_(sh, v, rndT, rndRow, rndCol){
  var n = 0, B = rrBlocks_();
  Object.keys(B).forEach(function(lab){
    var hr = B[lab].row + 1, h = nsHdr_(v[hr]), nb = 0;
    if (h['bundle'] == null) return;
    B[lab].rounds.forEach(function(R){ nb = Math.max(nb, R.bundles.length); });
    var c = sh.getRange(hr + 1, h['bundle'] + 1);
    if (c.setNote){ c.setNote(rrPickNote_(nb || RR_PLACES_N, RR_PLACES_N)); n++; }
  });
  var j = (rndT[0] || []).indexOf('Bundle chosen by');
  if (j >= 0){
    var c2 = sh.getRange(rndRow, rndCol + j);
    if (c2.setNote){ c2.setNote(rrPickNote_(RR_PLACES_N, RR_PLACES_N)); n++; }
  }
  return n;
}
