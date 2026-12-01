// =====================================================================================================
// SeasonPassSim.gs - THE SEASON PASS LOCAL SIM (SPLS, 2026-12-01, user decisions)
// -----------------------------------------------------------------------------------------------------
// Menu EcoGainsSim > Fill Season Pass local sim. Writes VALUES to the right of the SP_v2 ladder, under the bar
//   'Player Progress (bottom-up) - Season Pass local sim'   (AW1 on the builder's sheet, display/SP_v2_LocalSim_v1.xlsx)
// and answers two questions per engagement segment, by WEEK of the season and at its end:
//   1. where the segment's players land on the pass - CURRENT = the base ladder 'SP' on today's SPT faucet,
//      NEW = the 'SP_v2' ladder on the redesign's SPT faucet (the SPT change included, user decision);
//   2. how much value the pass hands them - the Free track per player, the Paid track per PASS BUYER (user decision).
//
// HOW A PLAYER'S POINTS ARE BUILT (the interim model, until data_sp_progress lands)
//   points(player, day d) = SPT per active day of the cell  x  the days that player has played by day d
//   - SPT per active day = the engine's own season SPT of the cell (sptTotals_: every source, measured side for
//     CURRENT, simulated side for NEW - the number the Season Pass rows and the card sim price the tier on) divided by
//     the cell's expected active days (data_seg_beh weekday / weekend rates over the window). The same rule as the
//     play-by-play's session start (D120 / D124), so the cell's MEAN player lands where the change summary says.
//   - the days played: each simulated player draws an activity level off the cell's active-day percentile curve
//     (data_seg_beh active_days_p25..p98, the card sim's D48 draw: attendanceCurve_ / attendanceScale_), then each
//     season day is played or not on that player's weekday / weekend rates (seeded; the same players on both sides).
//   ASSUMPTION, FLAGGED on the sheet: every active day earns the cell's AVERAGE SPT. A heavy player also plays more
//   levels per day, so the model under-states the spread at the top (and over-states it at the bottom). Only the
//   measured distribution can say by how much - that is what PROMPT_sp_progression.md asks for.
// WHEN THE MEASURED DISTRIBUTION EXISTS ('data_sp_progress', schema in PROMPT_sp_progression.md)
//   CURRENT = the measured season points at the end of that day (players_zero + points_p10..p98, any points_p<Q>
//   read by header, piecewise linear between them), NEW = the same players x the cell's SPT change (NEW / CURRENT of
//   sptTotals_). A row says which it shows ('data' / 'model'); a week the pull does not reach yet stays on the model.
//   The pass-buyer rows (group = pass_buyers) give the Paid track's distribution and the buyer share.
// SEGMENTS: every member segment of data_seg_beh, then ALL = the members' players pooled (a tier is a per-player
//   threshold, D94 - the ALL row's own average SPT would put its average player on one tier). Payer 'All' pools the
//   NONPAYER and PAYER cells by players (data_gains' players_in_cell, the change summary's weights).
// =====================================================================================================
var SPLS_BUILD = 'SPLS 2026-12-01 v1';
var SPLS_BAR = 'Player Progress (bottom-up) - Season Pass local sim';
var SPLS_BAR_PREFIX = 'Player Progress (bottom-up)';      // V2Diff and readSPTrack_ stop at a bar starting with this
var SPLS_DEFAULT = { row: 1, col: 49 };                    // AW1
var SPLS_SHEETS = ['SP_v2', 'SP'];                         // the first that carries the bar (else SP_v2, else SP)
var SPLS_DATA_SHEET = 'data_sp_progress';
var SPLS_N_DEFAULT = 2000, SPLS_SEED_DEFAULT = 1, SPLS_N_MAX = 20000;
var SPLS_WIDTH = 40;                                       // columns the fill owns from the bar's column
var SPLS_TABLES_OFFSET = 8;                                // first table bar: 8 rows under the bar (inputs + status above)
var SPLS_PCTS = [0.10, 0.25, 0.50, 0.75, 0.90];
var SPLS_HDR_BG = '#D9D9D9', SPLS_DATA_BG = '#EFEFEF', SPLS_ZEBRA_BG = '#F7F7F7';

/** MENU: EcoGainsSim > Fill Season Pass local sim. */
function fillSeasonPassLocalSim(){
  var r = splsFill_({});
  var msg = 'Season Pass local sim (' + SPLS_BUILD + ') - ' + r.msg;
  try { SpreadsheetApp.getActiveSpreadsheet().toast(msg, 'EcoGainsSim', 10); } catch (e){}
  Logger.log(msg);
  return msg;
}

/** The sheet the sim sits on: the first of SPLS_SHEETS carrying the bar, else the first that exists. */
function splsSheet_(ss){
  var first = null;
  for (var i = 0; i < SPLS_SHEETS.length; i++){
    var sh = ss.getSheetByName(SPLS_SHEETS[i]);
    if (!sh) continue;
    if (!first) first = sh;
    if (splsBarAt_(sh.getDataRange().getValues())) return sh;
  }
  return first;
}
/** {r, c} (0-based) of the bar in the first rows, or null. */
function splsBarAt_(v){
  for (var r = 0; r < Math.min(3, v.length); r++)
    for (var c = 0; c < (v[r] || []).length; c++)
      if (String(v[r][c] == null ? '' : v[r][c]).indexOf(SPLS_BAR) === 0) return { r: r, c: c };
  return null;
}
/** The inputs under the bar: label in the bar's column, value right of it (rows bar+1 .. bar+6). */
function splsLayout_(v){
  var bar = splsBarAt_(v) || { r: SPLS_DEFAULT.row - 1, c: SPLS_DEFAULT.col - 1 }, inp = {};
  for (var r = bar.r + 1; r <= bar.r + 6 && r < v.length; r++){
    var lab = String(((v[r] || [])[bar.c]) == null ? '' : v[r][bar.c]).trim().toLowerCase();
    if (lab) inp[lab] = { r: r, val: (v[r] || [])[bar.c + 1] };
  }
  return { bar: bar, inp: inp, found: !!splsBarAt_(v) };
}
/** Read the inputs of a layout: by the label's first words (a reworded '(...)' tail is fine). */
function splsInputs_(L){
  var get = function(key){
    var ks = Object.keys(L.inp);
    for (var i = 0; i < ks.length; i++) if (ks[i] === key || ks[i].indexOf(key + ' (') === 0 || ks[i].indexOf(key) === 0) return L.inp[ks[i]].val;
    return '';
  };
  var payer = String(get('payer') || 'All').trim();
  payer = /^non/i.test(payer) ? 'NONPAYER' : (/^pay/i.test(payer) ? 'PAYER' : 'All');
  var det = String(get('tier detail of') == null ? '' : get('tier detail of'));
  if (Object.prototype.toString.call(get('tier detail of')) === '[object Date]' && typeof segCanon_ === 'function') det = segCanon_(get('tier detail of'));
  var n = Math.round(num(get('players per cell'))) || SPLS_N_DEFAULT;
  var seed = Math.round(num(get('seed'))) || SPLS_SEED_DEFAULT;
  var sh = get('pass buyer share'), share = (sh === '' || sh == null || isNaN(parseFloat(sh))) ? null : parseFloat(sh);
  if (share != null && share > 1) share = share / 100;
  return { payer: payer, detail: String(det).trim() || '20-39', n: Math.max(100, Math.min(SPLS_N_MAX, n)), seed: seed, share: share };
}

/** One fill: inputs -> tables -> values on the sheet. Returns {ok, msg}. */
function splsFill_(opt){
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = splsSheet_(ss);
  if (!sh) return { ok: false, msg: 'no SP_v2 or SP sheet' };
  var v = sh.getDataRange().getValues(), L = splsLayout_(v), inp = splsInputs_(L);
  var ctx = Context.get(), res = splsCompute_(ctx, inp);
  var r0 = L.bar.r + 1, c0 = L.bar.c + 1;                    // 1-based
  if (!L.found){
    var b = sh.getRange(r0, c0, 1, 12);
    b.setValues([[SPLS_BAR].concat(new Array(11).fill(''))]);
    b.setBackground('#000000'); b.setFontColor('#FFFFFF'); b.setFontWeight('bold'); b.setFontFamily('Arial');
  }
  // the status lines, right of the inputs
  var status = [['Filled ' + (typeof stampNow_ === 'function' ? stampNow_() : new Date()) + ' by ' + SPLS_BUILD +
                 ' (payer ' + inp.payer + ', ' + inp.n + ' players per cell, seed ' + inp.seed + ', tier detail of ' + res.detailLabel + ').' +
                 ' Values: re-run EcoGainsSim > Fill Season Pass local sim after editing SP / SP_v2, these inputs or a data_* pull.']]
    .concat(res.status.map(function(s){ return [s]; }));
  var stCol = c0 + 3, stN = 6;
  sh.getRange(r0 + 1, stCol, stN, 1).clearContent();
  status.slice(0, stN).forEach(function(s, i){
    var c = sh.getRange(r0 + 1 + i, stCol);
    c.setValue(s[0]); c.setFontSize(9); c.setFontColor(i === 0 ? '#808080' : (/^WARNING|^ASSUMPTION/.test(s[0]) ? '#C00000' : '#404040'));
    c.setFontFamily('Arial');
  });
  if (res.err){
    return { ok: false, msg: sh.getName() + ': ' + res.err };
  }
  // clear what an older fill left, then write the tables one under the other
  var top = r0 + SPLS_TABLES_OFFSET, last = Math.max(sh.getLastRow(), top);
  splsBlank_(sh, top, c0, last - top + 1, SPLS_WIDTH);
  var row = top;
  res.tables.forEach(function(t){
    var w = t.rows.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
    var bar = sh.getRange(row, c0, 1, w);
    bar.setValues([[t.title].concat(new Array(w - 1).fill(''))]);
    bar.setBackground('#000000'); bar.setFontColor('#FFFFFF'); bar.setFontWeight('bold'); bar.setFontFamily('Arial');
    var head = sh.getRange(row, c0);
    if (t.note && head.setNote) head.setNote(t.note);
    row += 1;
    var wr = splsWrite_(sh, row, c0, t.rows, t.nf, t.text);
    row += wr.rows + 1;
  });
  return { ok: true, msg: sh.getName() + ': ' + res.summary };
}
/** Write a table (header row + data rows) at 1-based (row, col): grey header, zebra rows, formats BEFORE values. */
function splsWrite_(sh, row, col, table, nf, text){
  var w = table.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
  var grid = table.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; });
  var fmt = [], bg = [], fw = [], al = [];
  grid.forEach(function(r, i){
    var f = [], b = [], k = [], a = [];
    for (var j = 0; j < w; j++){
      f.push(text || i === 0 ? '@' : ((nf && nf[j]) || 'General'));
      b.push(text ? '#FFFFFF' : (i === 0 ? SPLS_HDR_BG : (i % 2 ? SPLS_DATA_BG : SPLS_ZEBRA_BG)));
      k.push(i === 0 && !text ? 'bold' : 'normal');
      a.push(text ? 'left' : 'center');
    }
    fmt.push(f); bg.push(b); fw.push(k); al.push(a);
  });
  var rng = sh.getRange(row, col, grid.length, w);
  rng.setNumberFormats(fmt);
  rng.setValues(grid);
  rng.setBackgrounds(bg);
  rng.setFontWeights(fw);
  rng.setHorizontalAlignments(al);
  rng.setFontFamily('Arial');
  rng.setFontSize(10);
  if (!text) sh.getRange(row, col, 1, w).setFontSize(9).setWrap(true);
  return { rows: grid.length, cols: w };
}
function splsBlank_(sh, row, col, nr, nc){
  if (!(nr > 0) || !(nc > 0)) return;
  var rng = sh.getRange(row, col, nr, nc);
  rng.clearContent();
  rng.setBackground(null);
  rng.setNumberFormat('General');
  rng.setFontWeight('normal');
  rng.setFontColor('#000000');
  if (rng.clearNote) rng.clearNote();
}

function splsHash_(s){
  var h = 2166136261;
  s = String(s);
  for (var i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function splsRng_(seed){
  var t = seed >>> 0;
  return function(){
    t = (t + 0x6D2B79F5) >>> 0;
    var x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** The season's checkpoints: the end of every week, and the season's last day when it is not one. */
function splsCheckpoints_(len){
  var out = [];
  for (var d = 7; d < len; d += 7) out.push(d);
  out.push(len);
  return out;
}
/** Tier bands for an n-tier ladder: 0, then fives (1-5, 6-10, ...) up to n-1, then n (finished). */
function splsBands_(n){
  var out = [[0, 0]];
  for (var a = 1; a <= n - 1; a += 5) out.push([a, Math.min(a + 4, n - 1)]);
  out.push([n, n]);
  return out;
}
/** resource -> coin price: the change summary's own (item_vals row 3, tickets at ToF_Value). */
function splsPrices_(){
  if (typeof csPrices_ === 'function') return csPrices_();
  return (typeof itemVals_ === 'function') ? itemVals_() : {};
}
function splsValue_(row, prices){
  var s = 0;
  RESOURCES.forEach(function(r){ s += num(row[r]) * num(prices[r]); });
  return s;
}
/** Per tier T = 0..n of a track: cumulative Free value, Paid value (the paid track alone), Free coins, Free envelopes,
 *  and the value of tier T's own Free / Paid reward. */
function splsTrackValues_(track, prices){
  var n = track.cum.length, out = { free: [0], paid: [0], coins: [0], env: [0], freeAt: [0], paidAt: [0] };
  var f = zeroRow_(), p = zeroRow_();
  for (var t = 0; t < n; t++){
    var fr = track.free[t] || {}, pr = track.paid[t] || {}, r;
    for (r in fr) f[r] = num(f[r]) + num(fr[r]);
    for (r in pr) p[r] = num(p[r]) + num(pr[r]);
    out.free.push(splsValue_(f, prices));
    out.paid.push(splsValue_(p, prices));
    out.coins.push(num(f.HC));
    out.env.push(PACK_RES.reduce(function(a, k){ return a + num(f[k]); }, 0));
    out.freeAt.push(splsValue_(fr, prices));
    out.paidAt.push(splsValue_(pr, prices));
  }
  return out;
}

// ---------------------------------------------------------------- the measured distribution (when pulled)
/** data_sp_progress -> { cells: {seg|payer|group|day: {players, zero, mean, buyers, q: [[u, pts]...]}}, lastDay: {seg|payer|group: d} }
 *  or null when the sheet is absent / empty / lacks its key columns. Rows of another arm than ANCHOR_ARM are skipped. */
function splsData_(){
  var v = sheetVals_(SPLS_DATA_SHEET);
  if (!v || v.length < 2) return null;
  var h = headerIndex_(v[0]);
  var cSeg = h['segment'] != null ? h['segment'] : h['engagement_segment'];
  var cPay = h['payer_flag'], cDay = h['season_day'];
  if (cSeg == null || cPay == null || cDay == null) return null;
  var cArm = h['config_arm'] != null ? h['config_arm'] : h['ab_variant'];
  var qCols = [];
  v[0].forEach(function(name, j){
    var m = /^points_p(\d+(?:\.\d+)?)$/i.exec(String(name).trim());
    if (m) qCols.push([parseFloat(m[1]) / 100, j]);
  });
  qCols.sort(function(a, b){ return a[0] - b[0]; });
  if (!qCols.length) return null;
  var out = { cells: {}, lastDay: {} };
  for (var i = 1; i < v.length; i++){
    var r = v[i];
    if (typeof ANCHOR_ARM !== 'undefined' && ANCHOR_ARM && cArm != null && String(r[cArm] || '').trim().indexOf(ANCHOR_ARM) !== 0) continue;
    var seg = segCanon_(r[cSeg]), pay = String(r[cPay] == null ? '' : r[cPay]).trim().toUpperCase();
    var grp = h['group'] != null ? String(r[h['group']] || 'all').trim().toLowerCase() : 'all';
    var day = Math.round(num(r[cDay]));
    if (!seg || !pay || !(day > 0)) continue;
    var players = num(r[h['players']]);
    if (!(players > 0)) continue;
    var zero = h['players_zero'] != null ? num(r[h['players_zero']]) / players : 0;
    var q = [[0, 0]];
    if (zero > 0) q.push([Math.min(zero, qCols[0][0]), 0]);
    qCols.forEach(function(qc){ if (qc[0] > q[q.length - 1][0]) q.push([qc[0], num(r[qc[1]])]); });
    // the tail past the last percentile: the slope of the last two points, to u = 1
    var a = q[q.length - 2], b = q[q.length - 1];
    if (b[0] < 1) q.push([1, b[1] + (b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * (1 - b[0]) : 0)]);
    for (var k = 1; k < q.length; k++) if (q[k][1] < q[k - 1][1]) q[k][1] = q[k - 1][1];
    var key = seg + '|' + pay + '|' + grp;
    out.cells[key + '|' + day] = { players: players, zero: zero, q: q,
      mean: h['points_mean'] != null ? num(r[h['points_mean']]) : null,
      buyers: h['pass_buyers'] != null ? num(r[h['pass_buyers']]) : null };
    out.lastDay[key] = Math.max(out.lastDay[key] || 0, day);
  }
  return Object.keys(out.cells).length ? out : null;
}
function splsQ_(q, u){
  for (var i = 1; i < q.length; i++){
    if (u > q[i][0]) continue;
    var u0 = q[i - 1][0], x0 = q[i - 1][1], u1 = q[i][0], x1 = q[i][1];
    return (u1 === u0) ? x1 : x0 + (x1 - x0) * (u - u0) / (u1 - u0);
  }
  return q[q.length - 1][1];
}

// ---------------------------------------------------------------- one segment x payer cell
/** The cell's players on both sides: per checkpoint day, the CURRENT and NEW points of N players (or N quantiles of
 *  the measured distribution), plus the buyers' season-end points when data_sp_progress carries them. */
function splsCell_(seg, payer, ctx, inp, days, data){
  var ds = ctx.ds, W = windowDays_();
  var b = ds.beh(seg, payer) || {}, wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
  var exp = pDaySum_(1, W, wd, we), tot = sptTotals_(seg, payer, ctx);
  var meas = num(tot.meas), sim = num(tot.sim);
  var cell = { seg: seg, payer: payer, players: num(ds.players(seg, payer)), exp: exp, meas: meas, sim: sim,
               perCur: exp > 0 ? meas / exp : 0, perNew: exp > 0 ? sim / exp : 0, R: meas > 0 ? sim / meas : 1,
               at: {}, src: {}, buyers: null, share: null, curve: false };
  var N = inp.n;
  // the model: N players, each an activity level off the cell's curve, each day played or not (seeded, both sides)
  var curve = (typeof attendanceCurve_ === 'function') ? attendanceCurve_(b, W) : null;
  cell.curve = !!curve;
  var rs = splsRng_(splsHash_(['spls', inp.seed, seg, payer].join('|')));
  var last = days[days.length - 1], played = [];
  days.forEach(function(d){ played.push(new Array(N)); });
  for (var i = 0; i < N; i++){
    var pw = wd, pe = we;
    if (curve && typeof attendanceScale_ === 'function'){
      var s = attendanceScale_(wd, we, W, curveAt_(curve, rs()));
      pw = Math.min(1, s * wd); pe = Math.min(1, s * we);
    } else rs();
    var n = 0, k = 0;
    for (var d = 1; d <= last; d++){
      if (rs() < (isWeekend_(d) ? pe : pw)) n++;
      while (k < days.length && days[k] === d){ played[k][i] = n; k++; }
    }
  }
  days.forEach(function(d, k){
    var key = seg + '|' + payer + '|all|' + d, row = data && data.cells[key];
    if (row){
      var cur = [], nw = [];
      for (var i2 = 0; i2 < N; i2++){ var x = splsQ_(row.q, (i2 + 0.5) / N); cur.push(x); nw.push(x * cell.R); }
      cell.at[d] = { cur: cur, nw: nw };
      cell.src[d] = 'data';
    } else {
      cell.at[d] = { cur: played[k].map(function(n2){ return n2 * cell.perCur; }),
                     nw: played[k].map(function(n2){ return n2 * cell.perNew; }) };
      cell.src[d] = 'model';
    }
  });
  if (data){
    var bk = seg + '|' + payer + '|pass_buyers', bd = data.lastDay[bk];
    var allRow = data.cells[seg + '|' + payer + '|all|' + (data.lastDay[seg + '|' + payer + '|all'] || 0)];
    if (bd){
      var br = data.cells[bk + '|' + bd], bc = [], bn = [];
      for (var j = 0; j < N; j++){ var y = splsQ_(br.q, (j + 0.5) / N); bc.push(y); bn.push(y * cell.R); }
      cell.buyers = { cur: bc, nw: bn, day: bd, players: br.players };
      if (allRow && allRow.players > 0) cell.share = br.players / allRow.players;
    }
    if (cell.share == null && allRow && allRow.buyers != null && allRow.players > 0) cell.share = allRow.buyers / allRow.players;
  }
  return cell;
}

// ---------------------------------------------------------------- statistics over weighted players
/** [{c, n, w}] samples -> sorted copies per side. c / n = CURRENT / NEW points, w = weight. */
function splsPool_(cells, d, side){
  var out = [];
  cells.forEach(function(cell){
    var a = cell.at[d];
    if (!a || !(cell.players > 0)) return;
    var w = cell.players / a.cur.length;
    for (var i = 0; i < a.cur.length; i++) out.push({ c: a.cur[i], n: a.nw[i], w: w });
  });
  return out;
}
function splsWPct_(list, key, u){
  var s = list.slice().sort(function(a, b){ return a[key] - b[key]; }), tot = 0, acc = 0;
  s.forEach(function(x){ tot += x.w; });
  if (!(tot > 0)) return 0;
  for (var i = 0; i < s.length; i++){ acc += s[i].w; if (acc >= u * tot - 1e-12) return s[i][key]; }
  return s.length ? s[s.length - 1][key] : 0;
}
function splsStats_(list, cumCur, cumNew){
  var tot = 0, mC = 0, mN = 0, fC = 0, fN = 0, ptsC = 0, ptsN = 0;
  list.forEach(function(x){
    x.tc = spTier_(x.c, cumCur); x.tn = spTier_(x.n, cumNew);
    tot += x.w; mC += x.w * x.tc; mN += x.w * x.tn; ptsC += x.w * x.c; ptsN += x.w * x.n;
    if (x.tc >= cumCur.length) fC += x.w;
    if (x.tn >= cumNew.length) fN += x.w;
  });
  var o = { tot: tot, list: list };
  if (!(tot > 0)) return o;
  o.meanTierC = mC / tot; o.meanTierN = mN / tot; o.finC = fC / tot; o.finN = fN / tot;
  o.meanPtsC = ptsC / tot; o.meanPtsN = ptsN / tot;
  o.ptsC = SPLS_PCTS.map(function(u){ return splsWPct_(list, 'c', u); });
  o.ptsN = SPLS_PCTS.map(function(u){ return splsWPct_(list, 'n', u); });
  o.tierC = SPLS_PCTS.map(function(u){ return splsWPct_(list, 'tc', u); });
  o.tierN = SPLS_PCTS.map(function(u){ return splsWPct_(list, 'tn', u); });
  o.bandsC = splsBands_(cumCur.length).map(function(bd){ return splsShare_(list, 'tc', bd[0], bd[1], tot); });
  o.bandsN = splsBands_(cumNew.length).map(function(bd){ return splsShare_(list, 'tn', bd[0], bd[1], tot); });
  return o;
}
function splsShare_(list, key, a, b, tot){
  var s = 0;
  list.forEach(function(x){ if (x[key] >= a && x[key] <= b) s += x.w; });
  return tot > 0 ? s / tot : 0;
}
function splsMeanOf_(list, key, arr){
  var s = 0, t = 0;
  list.forEach(function(x){ s += x.w * num(arr[Math.min(arr.length - 1, x[key])]); t += x.w; });
  return t > 0 ? s / t : 0;
}

// ---------------------------------------------------------------- the tables
function splsCompute_(ctx, inp){
  var ds = ctx.ds, sp = (typeof spPaidTracks_ === 'function') ? spPaidTracks_() : null;
  var out = { tables: [], status: [], summary: '', detailLabel: inp.detail };
  if (!sp || !sp.base.cum.length) { out.err = 'no Season Pass ladder: SP has no Tier | Incr real | Cumul header'; return out; }
  var cumC = sp.base.cum, cumN = sp.v2.cum, lenC = sp.daysBase, lenN = sp.daysV2;
  // the checkpoints of BOTH seasons (a shorter season reads its own last day at the longer one's later weeks)
  var days = splsCheckpoints_(lenC).concat(splsCheckpoints_(lenN)).filter(function(d, i, a){ return a.indexOf(d) === i; })
               .sort(function(a, b){ return a - b; });
  var data = splsData_(), prices = splsPrices_();
  var valC = splsTrackValues_(sp.base, prices), valN = splsTrackValues_(sp.v2, prices);
  var members = segMembers_(ds), payers = inp.payer === 'All' ? ['NONPAYER', 'PAYER'] : [inp.payer];
  var cells = {};
  members.forEach(function(s){
    ['NONPAYER', 'PAYER'].forEach(function(p){ cells[s + '|' + p] = splsCell_(s, p, ctx, inp, days, data); });
  });
  var groups = members.map(function(s){ return { seg: s, label: segLabel_(s, ds), cells: payers.map(function(p){ return cells[s + '|' + p]; }),
                                                  payerCells: [cells[s + '|PAYER']] }; });
  groups.push({ seg: SEG_ALL, label: 'ALL (members pooled)', cells: [], payerCells: [] });
  members.forEach(function(s){
    payers.forEach(function(p){ groups[groups.length - 1].cells.push(cells[s + '|' + p]); });
    groups[groups.length - 1].payerCells.push(cells[s + '|PAYER']);
  });
  var weekLabel = function(d, k){ return (d % 7 === 0 ? 'Week ' + (d / 7) : 'Season end') + (k === days.length - 1 && d % 7 === 0 ? ' (end)' : ''); };
  var srcOf = function(g, d){
    var s = {}; g.cells.forEach(function(c){ s[c.src[d]] = 1; });
    return Object.keys(s).join(' + ') || 'model';
  };
  // the day each side reads at a checkpoint: a side whose season is shorter reads its own last day
  var at = function(d, lenSide){ return Math.min(d, lenSide); };

  // 1. WHERE PLAYERS LAND, BY WEEK
  var t1 = [['Segment', 'Payer', 'Week', 'Season day', 'Source',
             'CUR points p25', 'CUR points p50', 'CUR points p75', 'CUR points p90',
             'CUR tier p10', 'CUR tier p25', 'CUR tier p50', 'CUR tier p75', 'CUR tier p90', 'CUR mean tier', 'CUR finished',
             'NEW points p25', 'NEW points p50', 'NEW points p75', 'NEW points p90',
             'NEW tier p10', 'NEW tier p25', 'NEW tier p50', 'NEW tier p75', 'NEW tier p90', 'NEW mean tier', 'NEW finished',
             'Mean tier change', 'Finished change (pp)']];
  var t2 = [['Segment', 'Payer', 'Week', 'Season day'].concat(
             splsBands_(cumC.length).map(function(b){ return 'CUR tier ' + (b[0] === b[1] ? b[0] + (b[0] === cumC.length ? ' (finished)' : '') : b[0] + '-' + b[1]); }),
             splsBands_(cumN.length).map(function(b){ return 'NEW tier ' + (b[0] === b[1] ? b[0] + (b[0] === cumN.length ? ' (finished)' : '') : b[0] + '-' + b[1]); }))];
  var endStats = {};
  groups.forEach(function(g){
    days.forEach(function(d, k){
      // CURRENT reads the day on its own season, NEW on its own (identical when both seasons are as long)
      var dc = at(d, lenC), dn = at(d, lenN);
      var lc = splsPool_(g.cells, dc), ln = splsPool_(g.cells, dn);
      var list = lc.map(function(x, i){ return { c: x.c, n: (ln[i] || x).n, w: x.w }; });
      var st = splsStats_(list, cumC, cumN);
      if (!(st.tot > 0)) return;
      if (k === days.length - 1) endStats[g.seg] = st;
      var pr = function(a){ return [a[1], a[2], a[3], a[4]]; };
      t1.push([g.label, inp.payer, weekLabel(d, k), d, srcOf(g, d)]
        .concat(pr(st.ptsC), st.tierC, [st.meanTierC, st.finC], pr(st.ptsN), st.tierN, [st.meanTierN, st.finN],
                [st.meanTierN - st.meanTierC, (st.finN - st.finC) * 100]));
      t2.push([g.label, inp.payer, weekLabel(d, k), d].concat(st.bandsC, st.bandsN));
    });
  });
  var nf1 = ['@', '@', '@', '0', '@', '#,##0', '#,##0', '#,##0', '#,##0', '0', '0', '0', '0', '0', '0.0', '0.0%',
             '#,##0', '#,##0', '#,##0', '#,##0', '0', '0', '0', '0', '0', '0.0', '0.0%', '+0.0;-0.0;0.0', '+0.0;-0.0;0.0'];
  var nf2 = ['@', '@', '@', '0'];
  for (var j = 4; j < t2[0].length; j++) nf2.push('0.0%');

  // 3. SEASON VALUE (season end)
  var t3 = [['Segment', 'Payer', 'Players', 'Active days (expected)', 'CUR SPT per active day', 'NEW SPT per active day', 'SPT change',
             'CUR Free value per player', 'NEW Free value per player', 'Free value change',
             'CUR Free coins per player', 'NEW Free coins per player', 'CUR Free envelopes per player', 'NEW Free envelopes per player',
             'CUR Paid value per pass buyer', 'NEW Paid value per pass buyer', 'Paid value change', 'Paid priced on',
             'Pass buyer share', 'CUR value per player (Free + share x Paid)', 'NEW value per player (Free + share x Paid)', 'Source']];
  groups.forEach(function(g){
    var st = endStats[g.seg];
    if (!st) return;
    var players = 0, expW = 0, curW = 0, newW = 0, shareW = 0, shareN = 0;
    g.cells.forEach(function(c){ players += c.players; expW += c.players * c.exp; curW += c.players * c.exp * c.perCur; newW += c.players * c.exp * c.perNew;
                                 if (c.share != null){ shareW += c.players * c.share; shareN += c.players; } });
    var exp = players > 0 ? expW / players : 0;
    var perC = expW > 0 ? curW / expW : 0, perN = expW > 0 ? newW / expW : 0;
    var fC = splsMeanOf_(st.list, 'tc', valC.free), fN = splsMeanOf_(st.list, 'tn', valN.free);
    // the Paid track per pass buyer: the buyers' own distribution when data_sp_progress carries it, else the segment's PAYERS
    var bl = [], fromData = g.payerCells.every(function(c){ return c.buyers; });
    g.payerCells.forEach(function(c){
      if (!(c.players > 0)) return;
      if (fromData){
        var w = c.buyers.players / c.buyers.cur.length;
        c.buyers.cur.forEach(function(x, i){ bl.push({ c: x, n: c.buyers.nw[i], w: w }); });
      } else {
        var a = c.at[at(days[days.length - 1], lenC)], an = c.at[at(days[days.length - 1], lenN)], w2 = c.players / a.cur.length;
        a.cur.forEach(function(x, i){ bl.push({ c: x, n: an.nw[i], w: w2 }); });
      }
    });
    var bst = splsStats_(bl, cumC, cumN);
    var pC = bst.tot > 0 ? splsMeanOf_(bst.list, 'tc', valC.paid) : 0, pN = bst.tot > 0 ? splsMeanOf_(bst.list, 'tn', valN.paid) : 0;
    var share = shareN > 0 ? shareW / shareN : inp.share;
    t3.push([g.label, inp.payer, players, exp, perC, perN, perC > 0 ? perN / perC - 1 : '',
             fC, fN, fC > 0 ? fN / fC - 1 : '',
             splsMeanOf_(st.list, 'tc', valC.coins), splsMeanOf_(st.list, 'tn', valN.coins),
             splsMeanOf_(st.list, 'tc', valC.env), splsMeanOf_(st.list, 'tn', valN.env),
             pC, pN, pC > 0 ? pN / pC - 1 : '', fromData ? 'pass buyers (data)' : 'PAYER players (model)',
             share == null ? 'no data' : share,
             share == null ? '' : fC + share * pC, share == null ? '' : fN + share * pN,
             srcOf(g, days[days.length - 1])]);
  });
  var nf3 = ['@', '@', '#,##0', '0.0', '#,##0', '#,##0', '+0.0%;-0.0%;0.0%', '#,##0', '#,##0', '+0.0%;-0.0%;0.0%',
             '#,##0', '#,##0', '0.00', '0.00', '#,##0', '#,##0', '+0.0%;-0.0%;0.0%', '@', '0.0%', '#,##0', '#,##0', '@'];

  // 4. TIER DETAIL of one segment: share of its players at or past each tier, by week
  var dseg = String(inp.detail).toUpperCase() === 'ALL' ? SEG_ALL : segCanon_(inp.detail);
  var dg = groups.filter(function(g){ return g.seg === dseg; })[0] || groups.filter(function(g){ return g.seg === segCanon_('20-39'); })[0] || groups[0];
  out.detailLabel = dg.label;
  var nT = Math.max(cumC.length, cumN.length);
  var t4h = ['Tier', 'CUR Cumul', 'NEW Cumul', 'CUR Free reward value', 'NEW Free reward value', 'CUR Paid reward value', 'NEW Paid reward value'];
  days.forEach(function(d, k){ t4h.push('CUR reached by ' + weekLabel(d, k).toLowerCase()); });
  days.forEach(function(d, k){ t4h.push('NEW reached by ' + weekLabel(d, k).toLowerCase()); });
  var t4 = [t4h], perDay = days.map(function(d){
    var lc = splsPool_(dg.cells, at(d, lenC)), ln = splsPool_(dg.cells, at(d, lenN));
    return splsStats_(lc.map(function(x, i){ return { c: x.c, n: (ln[i] || x).n, w: x.w }; }), cumC, cumN);
  });
  for (var T = 1; T <= nT; T++){
    var r = [T, T <= cumC.length ? cumC[T - 1] : '', T <= cumN.length ? cumN[T - 1] : '',
             T <= cumC.length ? valC.freeAt[T] : '', T <= cumN.length ? valN.freeAt[T] : '',
             T <= cumC.length ? valC.paidAt[T] : '', T <= cumN.length ? valN.paidAt[T] : ''];
    perDay.forEach(function(st){ r.push(T <= cumC.length && st.tot > 0 ? splsShare_(st.list, 'tc', T, 1e9, st.tot) : ''); });
    perDay.forEach(function(st){ r.push(T <= cumN.length && st.tot > 0 ? splsShare_(st.list, 'tn', T, 1e9, st.tot) : ''); });
    t4.push(r);
  }
  var nf4 = ['0', '#,##0', '#,##0', '#,##0', '#,##0', '#,##0', '#,##0'];
  for (var q = 0; q < 2 * days.length; q++) nf4.push('0.0%');

  // 5. HOW THIS IS COMPUTED (text)
  var anyData = !!data, t5 = [[
    'Points of a player by day d = SPT per active day of the cell x the days that player has played by day d (model), ' +
    'or the measured season points at day d (data_sp_progress, when the workbook carries it).'],
    ['SPT per active day = the engine\'s season SPT of the cell (every source: measured side for CURRENT, the redesign\'s simulated side for NEW - ' +
     'the totals the Season Pass rows and the card sim use) / the cell\'s expected active days (data_seg_beh weekday / weekend rates).'],
    ['Days played: every simulated player draws an activity level off the cell\'s active-day percentiles (data_seg_beh active_days_p25..p98, ' +
     'as the card sim does), then plays each season day or not on that level\'s weekday / weekend rates. The same players on both sides.'],
    ['Tier = the last tier whose Cumul the points reach (SP for CURRENT, SP_v2 for NEW). Value = item_vals row 3 (envelopes priced, ToF tickets at ToF_Value), ' +
     'summed over the tiers reached.'],
    ['Free value: every player of the segment. Paid value: per PASS BUYER, priced on the pass buyers\' own distribution when data_sp_progress carries them, ' +
     'else on the segment\'s PAYER players (ASSUMPTION: a buyer plays like the segment\'s payers).'],
    ['ALL = the member segments\' players pooled by their player counts (data_gains players_in_cell); payer All = NONPAYER + PAYER pooled the same way.'],
    ['ASSUMPTION (model rows): every active day earns the cell\'s AVERAGE SPT, so the spread at the top is under-stated (heavy players also play more ' +
     'levels a day). The measured distribution replaces it: PROMPT_sp_progression.md.'],
    ['NEW with data = the measured players x the cell\'s SPT change (NEW / CURRENT season SPT of the engine): everyone\'s points move by the same factor.']];

  var weeksTxt = days.join(' / ');
  out.tables.push({ title: 'WHERE PLAYERS LAND - points and tier at each percentile of the segment, by week (CUR = SP on today\'s SPT, NEW = SP_v2 on the redesign\'s SPT)',
                    rows: t1, nf: nf1,
                    note: 'p10 / p25 / ... = the player at that percentile of the segment (players with 0 points included). Finished = at the last tier.' });
  out.tables.push({ title: 'TIER BANDS - share of the segment\'s players in each band, by week', rows: t2, nf: nf2,
                    note: 'Each side\'s bands are its own ladder\'s tiers: 0, 1-5, 6-10, ... , the last tier (finished).' });
  out.tables.push({ title: 'SEASON VALUE - at season end, per player of the segment (Free) and per pass buyer (Paid)', rows: t3, nf: nf3,
                    note: 'Pass buyer share: data_sp_progress (group = pass_buyers) when present, else the "Pass buyer share" input, else no data. ' +
                          'Value per player = Free + share x Paid.' });
  out.tables.push({ title: 'TIER DETAIL of ' + dg.label + ' (' + inp.payer + ') - share of the players at or past each tier by the end of each week',
                    rows: t4, nf: nf4, note: 'Tier detail of: type a segment (or ALL) in the input cell. Reward values are each tier\'s own reward, not cumulative.' });
  out.tables.push({ title: 'HOW THIS IS COMPUTED', rows: t5, text: true });

  out.status.push('Source: ' + (anyData ? SPLS_DATA_SHEET + ' (measured) where it reaches the week, the model elsewhere - see the Source column.'
                                        : 'MODEL for every row - ' + SPLS_DATA_SHEET + ' is not in the workbook (PROMPT_sp_progression.md asks for it).'));
  out.status.push('Season: CURRENT ' + lenC + ' days on SP (' + cumC.length + ' tiers, Cumul ' + cumC[cumC.length - 1] + '), NEW ' + lenN +
                  ' days on SP_v2 (' + cumN.length + ' tiers, Cumul ' + cumN[cumN.length - 1] + '); checkpoints on days ' + weeksTxt + '.');
  var noCurve = Object.keys(cells).filter(function(k){ return !cells[k].curve; });
  if (noCurve.length) out.status.push('WARNING: no active-day percentiles for ' + noCurve.join(', ') + ' - their players share one activity level (spread under-stated).');
  if (!anyData) out.status.push('ASSUMPTION: every active day earns the cell\'s average SPT (no per-player intensity spread) until the measured distribution lands.');
  var rr = Object.keys(cells).map(function(k){ return cells[k]; }).filter(function(c){ return c.meas > 0; });
  if (rr.length){
    var lo = Math.min.apply(null, rr.map(function(c){ return c.R; })), hi = Math.max.apply(null, rr.map(function(c){ return c.R; }));
    out.status.push('SPT change per cell (NEW / CURRENT season SPT of the engine): x' + lo.toFixed(2) + ' .. x' + hi.toFixed(2) + '.');
  }
  out.summary = (groups.length) + ' segments x ' + days.length + ' checkpoints (' + inp.payer + ', ' + (anyData ? 'data + model' : 'model') + ')';
  return out;
}
