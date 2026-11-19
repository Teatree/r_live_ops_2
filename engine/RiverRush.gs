/************************************************************************************************
 * RiverRush.gs - River Rush, a streak race brought back as a NEW event (D113, 2026-11-19).
 * ---------------------------------------------------------------------------------------------
 * REQUIRES EcoGainsSim_v4.gs in the same project (sheetVals_, segCanon_, segCfgPick_, segMembers_, segLabel_,
 * rewCols_, rewRow_, micValue_, wagerLabel_, nsHdr_, nsNumOrNull_, num). Standalone like KiteExplain.gs, so an
 * engine rewrite cannot delete it. This file is the event's MODEL: the config reader, the replay and the
 * per-round reward; today it feeds the Ri local sim. The calendar lane (cal_new instances x reach, the change
 * summary, the card sim's rungs) will call the same functions - see SIMULATION_PLAN.md D113.
 *
 *   =ECOGAINS_RR(payer, percentile, sim_refresh!$A$1)          one row per segment: ladder, progress, payout
 *   =ECOGAINS_RR_ROUNDS(payer, segment, sim_refresh!$A$1)      one row per round of that segment's ladder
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
 *   bundle taken    = while a round's bundles all equal the AS RAN block (the ladder the data was measured on) the
 *                     measured picks (data_rr_picks, ALL segments); otherwise - or where a place has no measured
 *                     pick - the finisher at place p takes the p-th most valuable bundle on item_vals (greedy)
 *   reward of a clear = SUM_p P(place p) x the bundle place p takes; a participant's payout = the sum over their
 *                     clears. Value = item_vals row 3 (envelopes priced, tickets at ToF_Value).
 * Until data_rr_runs lands the local sim shows the ladder and says what it is waiting for (PROMPT_rr_data.md).
 * NOT modelled: a ladder edit changing how much people play, +5 moves bought to save a round, two players taking
 * the same bundle (design doc edge case 1).
 ************************************************************************************************/
var RRX_BUILD = 'RiverRush.gs D113c  2026-11-20';
var RR_SHEET = 'Ri', RR_ASRAN_LABEL = 'AS RAN';
var RR_LBL_DUR = 'EventDuration', RR_LBL_CYCLE = 'cycleRounds', RR_LBL_PART = 'Participation override (all segments)';
var RR_RUNS = 'data_rr_runs', RR_DAYS = 'data_rr_days', RR_PLACES = 'data_rr_places', RR_PICKS = 'data_rr_picks';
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
  if (_rrCache.blocks) return _rrCache.blocks;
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
  return (_rrCache.blocks = out);
}
/** The ladder a segment plays: its own block, else its parent's (250+ reads 100+), else null. ALL has none. */
function rrLadder_(seg){
  var B = rrBlocks_(), labs = Object.keys(B).filter(function(l){ return l !== RR_ASRAN_LABEL; });
  var i = segCfgPick_(labs, seg);
  return (i >= 0) ? B[labs[i]] : null;
}
function rrAsRan_(){ return rrBlocks_()[RR_ASRAN_LABEL] || null; }
/** { dur, cycle, part } off the config panel (part = null when the override cell is blank). */
function rrCfg_(){
  if (_rrCache.cfg) return _rrCache.cfg;
  var d = nsNumOrNull_(wagerLabel_(RR_SHEET, RR_LBL_DUR));
  var cy = wagerLabel_(RR_SHEET, RR_LBL_CYCLE), cs = String(cy == null ? '' : cy).trim().toUpperCase();
  var part = nsNumOrNull_(wagerLabel_(RR_SHEET, RR_LBL_PART));
  return (_rrCache.cfg = { dur: (d != null && d >= 1) ? Math.round(d) : 7,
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
/** True when round k of `lad` pays the same bundles, slot for slot, as round k of the AS RAN block. */
function rrAsRanRound_(lad, R){
  var A = rrAsRan_();
  if (!A) return false;
  var a = A.rounds.filter(function(x){ return x.k === R.k; })[0];
  if (!a || a.bundles.length !== R.bundles.length) return false;
  for (var s = 0; s < R.bundles.length; s++) if (rrBundleKey_(a.bundles[s]) !== rrBundleKey_(R.bundles[s])) return false;
  return true;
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
    ((out[seg] = out[seg] || {})[pay] = out[seg][pay] || []).push({ w: w, days: days });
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
/** data_rr_picks -> { 'round|place': [picks by slot] }: the ALL rows when the sheet has them, else every row pooled. */
function rrPicks_(){
  if (_rrCache.picks !== undefined) return _rrCache.picks;
  var t = rrRead_(RR_PICKS, ['round', 'place', 'slot', 'picks']);
  if (!t) return (_rrCache.picks = null);
  var hasAll = false, sc = t.h['segment'];
  if (sc != null) for (var i = 1; i < t.v.length; i++) if (segCanon_((t.v[i] || [])[sc]) === SEG_ALL){ hasAll = true; break; }
  var M = {}, zero = false, top = 0;
  for (var z = 1; z < t.v.length; z++){
    var zs = nsNumOrNull_((t.v[z] || [])[t.h['slot']]);
    if (zs === 0) zero = true; if (zs > top) top = zs;
  }
  var base0 = zero && top <= RR_MAX_SLOT - 1;      // a 0-based slot (m_item as logged): shift to 1-based
  for (var j = 1; j < t.v.length; j++){
    var row = t.v[j] || [];
    if (sc != null && hasAll && segCanon_(row[sc]) !== SEG_ALL) continue;
    var k = Math.round(num(row[t.h['round']])), p = Math.round(num(row[t.h['place']]));
    var s = Math.round(num(row[t.h['slot']])) + (base0 ? 1 : 0), n = num(row[t.h['picks']]);
    if (!(n > 0)) continue;
    if (!(k >= 1 && k <= RR_MAX_ROUND) || !(p >= 1 && p <= RR_MAX_PLACE) || !(s >= 1 && s <= RR_MAX_SLOT)){
      rrSkip_(RR_PICKS, 'round ' + k + ' place ' + p + ' slot ' + s); continue; }
    var a = (M[k + '|' + p] = M[k + '|' + p] || []);
    while (a.length < s) a.push(0);
    a[s - 1] += n;
  }
  return (_rrCache.picks = M);
}

// ---- the model -------------------------------------------------------------------------------------
/** The rounds one participant clears on `lad` over instance days 1..D: round positions (0-based) in order. */
function rrReplay_(rec, lad, D, cycle){
  var R = lad.rounds, n = R.length, out = [];
  if (!n) return out;
  var i = 0, p = 0, done = false;
  for (var d = 1; d <= D && !done; d++){
    var toks = rec.days[d];
    if (!toks) continue;
    for (var t = 0; t < toks.length && !done; t++){
      var w = toks[t].r;
      while (w > 0 && !done){
        var need = R[i].req - p;
        if (w >= need){
          w -= need; out.push(i); p = 0; i++;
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
  var key = 'E|' + lad.label + '|' + segCanon_(seg) + '|' + rrPay_(payer) + '|' + i;
  if (_rrCache[key] !== undefined) return _rrCache[key];
  var R = lad.rounds[i], P = rrPlaceP_(seg, payer, R.k);
  if (!P) return (_rrCache[key] = null);
  var nb = R.bundles.length, vals = R.bundles.map(function(b){ return micValue_(b); });
  var order = vals.map(function(v, s){ return s; }).sort(function(a, b){ return (vals[b] - vals[a]) || (a - b); });
  var picks = rrAsRanRound_(lad, R) ? rrPicks_() : null, w = [], meas = false, greedy = false, s;
  for (s = 0; s < nb; s++) w.push(0);
  P.p.forEach(function(pp, pi){
    if (!(pp > 0)) return;
    var a = picks ? picks[R.k + '|' + (pi + 1)] : null, tot = a ? a.reduce(function(x, y){ return x + y; }, 0) : 0;
    if (tot > 0){ meas = true; for (var q = 0; q < Math.min(nb, a.length); q++) w[q] += pp * a[q] / tot; }
    else { greedy = true; if (order[pi] != null) w[order[pi]] += pp; }   // past the last bundle: nothing left to take
  });
  var e = {}, value = 0;
  for (s = 0; s < nb; s++){
    for (var r in R.bundles[s]) e[r] = num(e[r]) + w[s] * num(R.bundles[s][r]);
    value += w[s] * vals[s];
  }
  var how = (meas && !greedy) ? 'measured picks' : meas ? 'measured picks + most valuable left' : 'most valuable left (item_vals)';
  return (_rrCache[key] = { e: e, w: w, place: P.p, how: how, src: P.src, value: value });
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
  var A = rrAsRan_(), clr = [], asr = [], val = [], loops = 0, e = {}, noPlace = 0, W = 0;
  groups.forEach(function(g){
    var n = g.lad.rounds.length, E = g.lad.rounds.map(function(R, i){ return rrRoundE_(g.seg, py, g.lad, i); });
    g.rows.forEach(function(rec){
      var seq = rrReplay_(rec, g.lad, D, cycle), v = 0;
      seq.forEach(function(i){
        if (!E[i]){ noPlace++; return; }
        v += E[i].value;
        for (var r in E[i].e) e[r] = num(e[r]) + rec.w * E[i].e[r];
      });
      clr.push([seq.length, rec.w]); val.push([v, rec.w]);
      loops += rec.w * Math.max(0, seq.length - n);
      if (A) asr.push([rrReplay_(rec, A, D, cycle).length, rec.w]);
      W += rec.w;
    });
  });
  out.W = W;
  if (!(W > 0)){ out.status = 'no ' + RR_RUNS + ' rows for this cell'; return out; }
  for (var r in e) e[r] /= W;
  out.e = e; out.loops = loops / W;
  out.clrMean = clr.reduce(function(a, x){ return a + x[0] * x[1]; }, 0) / W;
  out.clrQ = rrQuant_(clr, pct.q); out.asrQ = asr.length ? rrQuant_(asr, pct.q) : null;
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
function rrDays4_(){
  var RN = rrRuns_(), cfg = rrCfg_(), D = cfg.dur;
  if (RN) D = Math.min(D, RN.days);
  return D;
}

/** @customfunction
 *  River Rush's local sim (Ri): one row per segment for `payer` - the ladder, the share who join, the rounds cleared
 *  (the measured win sequences replayed on the ladder) and what they pay, over EventDuration days. */
function ECOGAINS_RR(payer, percentile, nonce){
  try {
    var ds = Context.get().ds, py = rrPay_(payer || 'NONPAYER'), pct = rrPct_(percentile);
    var cfg = rrCfg_(), D = rrDays4_(), RN = rrRuns_();
    var P = pct.key;
    var out = [['Segment', 'Ladder (block)', 'Rounds in the ladder', 'Levels to finish the first pass', 'Levels per loop',
                'Participation (share of active)', 'Participants replayed', 'Levels played (' + P + ')',
                'Rounds completed (' + P + ')', 'Rounds completed (mean)', 'Loop rounds (mean)', 'As ran: replay (' + P + ')',
                'As ran: measured (' + P + ')', 'Coins (mean)', 'SPT (mean)', 'SPT x2 minutes (mean)', 'Boosters (mean)',
                'Unlimited minutes (mean)', 'VALUE per participant (mean)', 'VALUE per participant (' + P + ')',
                'VALUE per player online', 'Status']];
    if (!Object.keys(rrBlocks_()).length) return [['No River Rush block on ' + RR_SHEET + ' (a segment label in column A over a Round / Bundle / Levels Req header).']];
    var segs = segMembers_(ds).concat(ds.segs().indexOf(SEG_ALL) >= 0 ? [SEG_ALL] : []);
    segs.forEach(function(sg){
      var isAll = segCanon_(sg) === SEG_ALL, lad = isAll ? null : rrLadder_(sg), lv = rrLadderLevels_(lad);
      var c = rrCell_(sg, py, D, cfg.cycle, pct, ds), part = rrPart_(sg, py, D, ds);
      var blank = function(x){ return (x == null) ? '' : x; };
      var has = c.W > 0;
      var st = [c.status].concat(c.miss).filter(function(x){ return x; }).join('; ');
      if (RN && D < cfg.dur) st = (st ? st + '; ' : '') + 'the data carries ' + D + ' days';
      var sk = rrSkipNote_(); if (sk) st = (st ? st + '; ' : '') + sk;
      out.push([segLabel_(sg, ds), isAll ? 'each segment\'s own' : (lad ? lad.label : 'none'),
                lad ? lad.rounds.length : '', lad ? lv.first : '', lad ? lv.loop : '',
                blank(part), has ? c.W : '', blank(rrDayVal_(sg, py, D, 'levels_cum_' + P)),
                has ? c.clrQ : '', has ? c.clrMean : '', has ? c.loops : '', has ? blank(c.asrQ) : '',
                blank(rrDayVal_(sg, py, D, 'rounds_cum_' + P)),
                has ? num(c.e['HC']) : '', has ? num(c.e['SPT']) : '', has ? num(c.e['SPTx2']) : '',
                has ? rrSum_(c.e, RR_BOOSTERS) : '', has ? rrSum_(c.e, RR_UNLIMITED) : '',
                has ? c.valMean : '', has ? c.valQ : '', (has && part != null) ? c.valMean * part : '', st]);
    });
    return out;
  } catch (e){ return rrErr_('ECOGAINS_RR', e); }
}

/** @customfunction
 *  River Rush, one row per round of a segment's ladder for `payer`: who clears it, the places, which bundle each
 *  place takes and what one clear pays. */
function ECOGAINS_RR_ROUNDS(payer, segment, nonce){
  try {
    var ds = Context.get().ds, py = rrPay_(payer || 'NONPAYER'), sg = segCanon_(segment || '40-99');
    if (sg === SEG_ALL) return [['Pick one segment: ALL plays each member segment\'s own ladder.']];
    var lad = rrLadder_(sg);
    if (!lad) return [['No River Rush block for ' + segLabel_(sg, ds) + ' on ' + RR_SHEET + '.']];
    var cfg = rrCfg_(), D = rrDays4_(), RN = rrRuns_(), n = lad.rounds.length;
    var rows = (RN && RN.cells[sg]) ? (RN.cells[sg][py] || []) : [], W = 0, once = [], times = [], i;
    for (i = 0; i < n; i++){ once.push(0); times.push(0); }
    rows.forEach(function(rec){
      var seq = rrReplay_(rec, lad, D, cfg.cycle), seen = {};
      seq.forEach(function(x){ times[x] += rec.w; if (!seen[x]){ seen[x] = 1; once[x] += rec.w; } });
      W += rec.w;
    });
    var out = [['Round', 'Levels Req', 'Loopback', 'Share of participants who clear it', 'Clears per participant (mean)',
                'Place 1', 'Place 2', 'Place 3', 'Place 4', 'Place 5', 'Bundle chosen by', 'Takes bundle 1', 'Takes bundle 2',
                'Takes bundle 3', 'Takes bundle 4', 'Takes bundle 5', 'Value per clear', 'Coins per clear', 'SPT per clear']];
    lad.rounds.forEach(function(R, i){
      var E = rrRoundE_(sg, py, lad, i), pl = [], tk = [];
      for (var p = 0; p < RR_PLACES_N; p++) pl.push(E && E.place[p] != null ? E.place[p] : '');
      for (var s = 0; s < RR_PLACES_N; s++) tk.push(E && E.w[s] != null ? E.w[s] : '');
      out.push([R.k, R.req, R.loop, (W > 0) ? once[i] / W : '', (W > 0) ? times[i] / W : ''].concat(pl)
               .concat([E ? E.how + ' (places: ' + E.src + ')' : 'no ' + RR_PLACES + ' rows']).concat(tk)
               .concat([E ? E.value : '', E ? num(E.e['HC']) : '', E ? num(E.e['SPT']) : '']));
    });
    if (!RN) out.push(['Waiting for ' + RR_RUNS + ' (PROMPT_rr_data.md): the clear shares fill in when it lands.']);
    var w = out.reduce(function(a, r){ return Math.max(a, r.length); }, 0);
    return out.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; });
  } catch (e){ return rrErr_('ECOGAINS_RR_ROUNDS', e); }
}
