/************************************************************************************************
 * CalStats.gs — standalone calendar instance / event-day counts for the cal_new summary block.
 * ---------------------------------------------------------------------------------------------
 * DELIBERATELY SEPARATE from EcoGainsSim_v4.gs: this is the "instances / event-days per source"
 * summary that used to live on EcoGainsSim_HC (columns AB:AF via the old ECOGAINS_CAL_STATS).
 * Keeping it in its own file means edits/replacements of the main engine will NOT remove it.
 *
 * It REUSES two stable engine globals — Context (parsed cal_curr + cal_new) and CATEGORY_ORDER —
 * but keeps its OWN category->calendar-label map (CALSTATS_LABEL) so the mapping travels with this
 * file. Do NOT redefine any engine name here (all .gs files share one global namespace; a dup name
 * silently overrides the engine — see CLAUDE.md).
 *
 * PLACEMENT — cal_new, summary block at the bottom (headers already present):
 *   row 36:  E36 'old'              H36 'new'              K36 'diff'
 *   row 37:  E37 'instances'  F37 'event-days'   H37 'instances'  I37 'event-days'   K37 'instances'
 *   C38:C62: the 25 source labels, in CATEGORY_ORDER (== the order this function returns).
 *
 * Put ONE formula in E38:
 *     =ECOGAINS_CAL_COUNTS(sim_refresh!$A$1)
 * (the argument is the engine's refresh NONCE — it is ignored by the function, but Google only
 * re-runs a custom function when its arguments change, so the nonce is what makes refresh work;
 * a bare =ECOGAINS_CAL_COUNTS() also works and refreshSims_ will rewrite it with the nonce.)
 * It spills 25 rows x 7 cols -> E38:K62, laid out to match the headers (G and J left blank):
 *     E = old instances   F = old event-days   [G blank]
 *     H = new instances    I = new event-days   [J blank]
 *     K = diff (% change in instance count, new vs old; "new" if old had none, blank if neither)
 *
 * "old" = cal_curr, "new" = cal_new. Non-scheduled categories (Ads, Core, Other, Season Pass,
 * Team Event/Race, FlowerCoop, IAPs) have no calendar label -> all cells blank (same as the old
 * ECOGAINS_CAL_STATS behaviour). Event-days count REAL days (a window-clipped instance counts only
 * the days that fall inside the 33-day grid).
 *
 * REFRESH: via the nonce argument above. 'cal_new' is on the engine's REFRESH_SHEETS list, so a
 * calendar/input edit (or Precompute) bumps sim_refresh!A1 and re-runs E38 — no formula clearing
 * (the old clear->restore refresh is what made E38 vanish periodically). Manual refresh: menu
 * EcoGainsSim > Refresh simulations.
 ************************************************************************************************/

// category -> calendar row label. Own copy (kept in sync with the calendars, not with the engine).
// Matches EcoGainsSim_v4.gs CAL_LABEL; edit here if a calendar label changes.
var CALSTATS_LABEL = {
  'Bomb Challenge':"Bomb's Challenge", 'Chuck Challenge':"Chuck's Challenge",
  'Red Challenge':"Red's Challenge", 'Level Race':'Level Race', 'Flash Race':'Flash Race',
  'Target Day':'Target Day', 'Kite Festival':'Kite Festival',
  'Hatchling Hideaway':'Hatchling Hideaway', "Bomb's Ballet":"Bomb's Ballet Show",
  'Jigsaw':'Jigsaw Puzzle', 'Photoshoot':'Photoshoot', 'Rainbow Maker':'Rainbow Maker',
  'River Rush':'River Rush', 'Daily Night Sky Prize':'Night Sky', 'Flock Flurry':'Flock Flurry',
  'Mighty Ice Cream':'Mighty Ice Cream'   // D102
};

/**
 * Per-source instance + event-day counts for cal_curr (old) and cal_new (new), plus an instance
 * diff. Spills 25 rows x 7 cols; drop it at cal_new!E38 (see the header block for the layout).
 * Accepts (and ignores) the engine's refresh nonce as an argument — see REFRESH above.
 * @customfunction
 */
function ECOGAINS_CAL_COUNTS(){
  var ctx = Context.get();                 // engine's shared parsed calendars (prefers cal_parsed)
  var cur = ctx.calCur, nw = ctx.calNew;
  return CATEGORY_ORDER.map(function(cat){
    var label = CALSTATS_LABEL[cat];
    if (!label) return ['', '', '', '', '', '', ''];         // non-scheduled -> blank row
    var o = calstatsCount_(cur[label]), n = calstatsCount_(nw[label]);
    var diff;
    if (o.inst > 0)       diff = (n.inst >= o.inst ? '+' : '') + Math.round((n.inst - o.inst) / o.inst * 100) + '%';
    else if (n.inst > 0)  diff = 'new';                       // added on the new calendar
    else                  diff = '';                          // scheduled label, no instances either side
    return [o.inst, o.days, '', n.inst, n.days, '', diff];
  });
}

// {inst: instance count, days: total REAL event-days} for one event's parsed instance list.
function calstatsCount_(list){
  list = list || [];
  var days = 0;
  list.forEach(function(x){ days += ((x && x.days) || []).length; });
  return { inst: list.length, days: days };
}

// ---- D116 (2026-11-23): Precompute calendars refreshes the summary block too ------------------------------
// The 'Summary of old vs new' block on cal_new holds VALUES (Fill all sims writes ECOGAINS_CAL_COUNTS there by
// label, D65/D68), so a calendar edit + Precompute left it showing the previous calendar until the next full fill
// (River Rush read 0 -> 0 on LiveOpsCal_NS_HH_segs (9) after it was added). precomputeCalendars now calls this:
// the same counts, written row by row onto the rows whose 'source' label is a category, from the first
// 'instances' column (7 columns: old inst | old days | . | new inst | new days | . | diff). A row holding a
// formula, or a label the engine does not know, is left alone. Returns a one-line note.
function calSummaryRefresh_(){
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('cal_new');
  if (!sh) return 'no cal_new sheet';
  var v = sh.getDataRange().getValues(), hr = -1, inst = -1, src = -1;
  for (var r = 0; r < v.length && hr < 0; r++){
    var i0 = -1, s0 = -1;
    for (var c = 0; c < (v[r] || []).length; c++){
      var t = String(v[r][c] == null ? '' : v[r][c]).trim().toLowerCase();
      if (t === 'instances' && i0 < 0) i0 = c;
      if (t === 'source' && s0 < 0) s0 = c;
    }
    if (i0 >= 0 && s0 >= 0){ hr = r; inst = i0; src = s0; }
  }
  if (hr < 0) return "cal_new has no 'source | instances | event-days' summary";
  var counts = ECOGAINS_CAL_COUNTS(), at = {};
  CATEGORY_ORDER.forEach(function(cat, i){ at[cat] = counts[i]; });
  var f = sh.getRange(hr + 2, inst + 1, Math.max(1, v.length - hr - 1), 7).getFormulas(), n = 0;
  for (var q = hr + 1; q < v.length; q++){
    var lab = String((v[q] || [])[src] == null ? '' : v[q][src]).trim();
    if (!lab) break;                                             // the block ends at the first blank label
    var row = at[lab];
    if (!row || (f[q - hr - 1] || []).some(function(x){ return String(x == null ? '' : x).charAt(0) === '='; })) continue;
    sh.getRange(q + 1, inst + 1, 1, 7).setValues([row]);
    n++;
  }
  return 'cal_new summary: ' + n + ' sources refreshed';
}
