/************************************************************************************************
 * EcoGainsSim_PBP.gs - play-by-play session simulation (EcoGainsSim_PlybyPly sheet).
 * ---------------------------------------------------------------------------------------------
 * REQUIRES EcoGainsSim_v4.gs in the same Apps Script project (Context, DataStore, RESOURCES,
 * CAL_CUR/CAL_NEW, RES_MAP, LB_R_SPECS / COLL_R_SPECS and their readers, the Night Sky and Rainbow
 * Maker readers, sheetVals_, num, zeroRow_). CardOpenings.gs is needed for the album columns and
 * RiverRush.gs for River Rush; without them those parts are left out and named.
 *
 * ONE player, ONE calendar day, play by play: how a typical (segment x payer) player moves
 * through every event running that day.
 *
 * D120 (2026-11-25, user decisions): THE SHEET IS A MENU RUN - EcoGainsSim > Fill play-by-play
 *   (fillPlayByPlay). It reads the inputs, plays the day (pbpDay_) and writes values:
 *     - the ledger: play | what happened | SINGLE-PLAYER GOALS | LEADERBOARDS | ALBUM | inventory.
 *       Every single-player goal keeps three cells in a fixed place on every row: the number of the
 *       goal being worked on (node / tier / set / round / milestone / gate), a SPARKLINE progress
 *       bar inside that goal, and done/required. The bar's colour is the ACTIVITY that fills it
 *       (PBP_SPEC.activities). A leaderboard shows the projected final place and the board size.
 *     - the ALBUM: the same player's card-sim season (same segment, payer, Seed) is played up to
 *       yesterday (runOneCardSeason_ with stopBeforeDay), then every envelope today's ledger grants
 *       is opened on its own row by the card core's own routine; set and album completions pay
 *       into the inventory. Col_Cards_Daily is not touched.
 *     - Season Pass tier claims, on the player's own SPT (the card sim's per-player rule, D79).
 *     - the Player Profile, Today's table, the Session Summary, the notes under the ledger and the
 *       CHART DATA block the sheet's charts read.
 *   builders/_build_pbp_v7.py builds the frame (inputs, bars, conditional formats, charts) from
 *   PBP_SPEC below - it parses the JSON between the two markers, so there is one list.
 *
 * LEGACY CUSTOM FUNCTIONS (still here: the offline gates and an old v6 sheet use them; they show
 * the day WITHOUT the album openings and the Season Pass tier claims):
 *   =ECOGAINS_PBP(calendar, day, segment, payer, mode, luck, seed, [levels], [startLevel])
 *   =ECOGAINS_PBP_EVENTS(calendar, day, segment, payer, luck)
 *   =ECOGAINS_PBP_PROFILE(segment, payer)
 *   calendar 'cal_curr'|'cal_new'; day 1..window; segment any data_seg_beh segment ('100+' =
 *   100-249); payer NONPAYER|PAYER; mode 'Expected'|'Sampled'; luck 'p25'|'p50'|'p75'; seed any
 *   integer; levels overrides N plays; startLevel = the saga level the player walks in on.
 *
 * MODEL (the sheet's notes are PBP_NOTES below - keep the two in sync):
 *   1. SAMPLED (D121): the day is one REAL player-day of data_ns_runs (the ladder the segment plays, its
 *      payer, the day's type), drawn by player-days with the seed: its levels, wins and runs of consecutive
 *      wins in play order. The pull does not say where the losses fall: one sits between two runs, the rest
 *      are dropped at random into the gaps (before the first run, between runs, after the last). Without
 *      rows for the cell (or with 'Levels Played' typed) the old chain runs: N plays / win rate / streak
 *      persistence from data_streaks, P(W|W) = p_continue_after_win, P(W|L) solved so the stationary rate
 *      = win_rate_mean. EXPECTED: one representative day laid out from data_streaks' means.
 *      The sim CONDITIONS on the player being active AND participating.
 *   2. Session-start event progress = measured final_balance_p25/50/75 (Luck) x accrual share
 *      (cum_token_share_mean curves; Kite has its own sheet). Milestones banked before today
 *      never appear in the ledger.
 *   3. Per-win token earning is MECHANICAL where the design docs give a rule:
 *        - Hatchling Hideaway: flat 1.5 tokens / win (config 1/2/3 by difficulty, mix ~1.5).
 *        - Bomb's Ballet: tokensPerLevel (config, 5) on FIRST-TRY wins only.
 *        - Jigsaw: Completion Bonus tiers 3/5/7/10 (win steps the tier up, loss down).
 *        - Photoshoot: first-try streak multiplier ladder from config, level calibrated to the
 *          measured day total.
 *        - Rainbow Maker: measured matchables spread over the instance, whole matchables per win.
 *   4. Score events (Kite, Target Day) are STREAK-driven off their config ladders, per-play
 *      increments scaled so the day total hits the measured target.
 *   5. LEADERBOARDS: the place is the Luck percentile of data_event_inst position_p25/50/75
 *      (Sampled: +/-0.25 quantile jitter on the event's OWN seeded stream), read through the
 *      DataStore so an event the pull has no rows for borrows its proxy's (Bomb -> Red, Mighty Ice
 *      Cream -> its 'Places from' event). It is shown on every row and pays on the row E of the
 *      instance's last day.
 *   6. Daily Gift is ALWAYS claimed at S (one concrete config variant, never an average).
 *   7. NIGHT SKY (D111 rule): a cleared round is a CHECKPOINT. Progress = the last cleared round's
 *      requirement + the current run of wins; a lost level drops back to the last cleared round.
 *      Sampled: the trace is replayed on the ladder and a round pays ON THE PLAY that clears it
 *      (claims are automatic). Expected: the rounds at least half of the cell's player-days clear
 *      (the window sim's chance per round) pay at day end; the bar follows the representative trace.
 *      PBP_NS_REPLAY = false restores the old Sampled rule (best run x 1.25 against Cum Streak Req,
 *      at day end). The ladder is the day's own on BOTH calendars (weekday / weekend sheets).
 *   8. Saga pays the FULL node bundle at node boundaries anchored to the ABSOLUTE level.
 *   9. LADDERS ARE READ FOR THE CALENDAR'S SIDE (D120): cal_curr reads the BASE config sheets,
 *      cal_new the _v2 ones - through the engine's own specs (LB_R_SPECS / COLL_R_SPECS, block
 *      readers, requirement helpers), so a sheet the engine reads by header is read by header here.
 *      Until D120 every event bar Saga / Daily Gift / Night Sky / Season Pass read _v2 on both.
 *  10. SPT: Core level completions pay E_SPT per win (the difficulty mix priced off SP / SP_v2), on
 *      the win in the sheet view and as one day-end claim in the legacy spill. SPTx2 is MINUTES of
 *      doubled completions (D54), cashed at day end, capped at the day's wins.
 *  11. SEASON PASS (sheet view): points at session start = the cell's SPT per active day (the
 *      engine's window total / expected active days, measured side on cal_curr) x the days this
 *      player played before today; every tier crossed during the day pays its FREE reward, and the
 *      PAID one for payers. D124: 'this player' is a player of the SEGMENT (pbpSegDaysBefore_),
 *      never the album player whose season the album block replays.
 *  12. River Rush (RiverRush.gs): Sampled = the trace climbs the ladder, claims on the plays;
 *      Expected = the luck participant's own measured runs of the day, claims at day end.
 *  13. PLAYER LEVEL (D122): the player starts the pull at the Luck percentile of the cell's players by level
 *      (data_ply_lvl: a real player's level and XP inside it), is carried to the morning of the day on the
 *      share of that player's XP the days before it hold, then earns 'Xp per Level' per completed level;
 *      filling the level's requirement on ply_lvl (cal_curr) / ply_lvl_v2 (cal_new) pays its row on that play.
 ************************************************************************************************/

var PBP_BUILD = 'EcoGainsSim_PBP.gs  D124 2026-11-30';
var PBP_SHEET = 'EcoGainsSim_PlybyPly';
var PBP_FF_JOIN_UL = 60;   // min Unlimited Lives on opt-in (Flock Flurry design PDF)
var PBP_HH_TOKENS_PER_WIN = 1.5;  // HH config 1/2/3 by difficulty, level mix ~1.5 (note 3)
var PBP_JIGSAW_TIERS = [3, 5, 7, 10];  // Valentine's doc Copper/Bronze/Silver/Gold (note 3)
var PBP_PROGRESS_SLOTS = 4;       // legacy spill only
var PBP_SHOW_ACTIVITY_RATES = false;  // TRUE -> profile also shows p(active weekday/weekend)
var PBP_NS_REPLAY = true;         // note 7: Sampled Night Sky replays the trace on the checkpoint ladder
var PBP_SIDE_LADDERS = true;      // note 9: cal_curr reads the base sheets (false: _v2 on both, pre-D120)
var PBP_MAX_ROWS = 1300;          // the sheet's ledger never grows past this many rows (clipped + named)
// D121 (2026-11-26, user decision): a SAMPLED day is a REAL player-day of data_ns_runs - one row of the cell's
// ladder / payer / day type, drawn by its player-days: that day's levels, wins and runs of wins in play order.
// The 2-state chain it replaces played every day on the cell's mean rates, which gives the median best streak
// and far too little spread (20-39 NONPAYER: Night Sky round 2 on 9% of sampled days against 23%). false, no
// rows for the cell, or 'Levels Played' typed -> the chain.
var PBP_RUNS_TRACE = true;

// display names for bundles (engine resource -> sheet vocabulary)
var PBP_RES_DISPLAY = {'HC':'Coins','UL Red':'Unlimited Red','UL Chuck':'Unlimited Chuck',
                       'UL Bomb':'Unlimited Bomb','SPTx2':'SPT x2'};
// the sheet view (D120) also names the six pack tiers the way the game does: envelopes
function pbpResName_(r){ return PBP_RES_DISPLAY[r] || String(r).replace(/-star Pack$/, '-star envelope'); }

// ---- THE SHEET'S LAYOUT (D120). STRICT JSON between the two markers: builders/_build_pbp_v7.py parses
// it, so the builder's frame and the fill's writes come from ONE list. goals / boards are the fixed
// column blocks of the ledger, in order; `key` is the engine category. Colours: one per ACTIVITY.
var PBP_SPEC = /*PBP_SPEC_JSON*/{
  "activities": {
    "wins":     {"label": "Level wins",         "color": "#6AA84F"},
    "streak":   {"label": "Win streak",         "color": "#E69138"},
    "firstTry": {"label": "First-try wins",     "color": "#3D85C6"},
    "match":    {"label": "Matchables",         "color": "#C27BA0"},
    "spt":      {"label": "Season Pass tokens", "color": "#8E7CC3"},
    "cards":    {"label": "New cards",          "color": "#BF9000"},
    "red":      {"label": "Red birds",          "color": "#CC0000"},
    "chuck":    {"label": "Chuck birds",        "color": "#D4A017"},
    "bomb":     {"label": "Bomb birds",         "color": "#434343"},
    "score":    {"label": "Score",              "color": "#45818E"}
  },
  "goals": [
    {"key": "Saga",                  "title": "Saga",               "n": "node",      "unit": "levels",        "activity": "wins"},
    {"key": "Season Pass",           "title": "Season Pass",        "n": "tier",      "unit": "SPT",           "activity": "spt"},
    {"key": "Album",                 "title": "Album",              "n": "set",       "unit": "cards",         "activity": "cards"},
    {"key": "Daily Night Sky Prize", "title": "Night Sky",          "n": "round",     "unit": "wins in a row", "activity": "streak"},
    {"key": "Player Level",          "title": "Player level",       "n": "level",     "unit": "XP",            "activity": "wins"},
    {"key": "River Rush",            "title": "River Rush",         "n": "round",     "unit": "wins in a row", "activity": "streak"},
    {"key": "Rainbow Maker",         "title": "Rainbow Maker",      "n": "milestone", "unit": "matchables",    "activity": "match"},
    {"key": "Hatchling Hideaway",    "title": "Hatchling Hideaway", "n": "gate",      "unit": "tokens",        "activity": "wins"},
    {"key": "Bomb's Ballet",         "title": "Bomb's Ballet",      "n": "milestone", "unit": "notes",         "activity": "firstTry"},
    {"key": "Jigsaw",                "title": "Jigsaw",             "n": "milestone", "unit": "pieces",        "activity": "wins"},
    {"key": "Photoshoot",            "title": "Photoshoot",         "n": "milestone", "unit": "tokens",        "activity": "firstTry"}
  ],
  "boards": [
    {"key": "Kite Festival",    "title": "Kite Festival",     "activity": "streak"},
    {"key": "Target Day",       "title": "Target Day",        "activity": "streak"},
    {"key": "Red Challenge",    "title": "Red's Challenge",   "activity": "red"},
    {"key": "Chuck Challenge",  "title": "Chuck's Challenge", "activity": "chuck"},
    {"key": "Bomb Challenge",   "title": "Bomb's Challenge",  "activity": "bomb"},
    {"key": "Level Race",       "title": "Level Race",        "activity": "wins"},
    {"key": "Flash Race",       "title": "Flash Race",        "activity": "wins"},
    {"key": "Flock Flurry",     "title": "Flock Flurry",      "activity": "score"},
    {"key": "Mighty Ice Cream", "title": "Mighty Ice Cream",  "activity": "streak"}
  ],
  "playCols":   ["Play", "Level", "Result", "Streak", "Mult", "What happened (one reward or envelope per row)"],
  "albumCols":  ["Envelope", "Cards drawn", "New", "Duplicates", "Stars", "Cards owned"],
  "chartPlay":  ["Play", "Win streak", "Value earned (coins)", "Value this play", "Rewards this play",
                 "Plays since the last reward", "Closest goal: % left", "Rewards so far"],
  "chartSource": ["Source", "Value (coins)"],
  "chartAlbum": ["Day", "Cards owned", "Stars"],
  "barOptions": ["Bar option", "Value"],
  "todayCols":  ["Event", "Kind", "Day of event", "Activity", "At session start", "Today"],
  "inputs":     ["Calendar", "Day to Simulate", "Player Segment", "Payer", "Mode", "Luck", "Seed",
                 "Levels Played", "Starting Saga Level", "Open envelopes", "Hide goals not running"],
  "bars":       {"config": "Config Panel", "profile": "Player Profile", "today": "Today",
                 "ledger": "Play-by-Play", "chart": "Chart data", "summary": "Session Summary",
                 "notes": "Assumptions & flags"},
  "groups":     {"goals": "SINGLE-PLAYER GOALS: the goal being worked on | progress inside it | done / required",
                 "boards": "LEADERBOARDS: projected final place",
                 "album": "ALBUM: envelopes opened on this row",
                 "inv": "RUNNING INVENTORY: everything earned so far today"},
  "track": "#EDEDED", "unpaid": "#B7B7B7",
  "chartPlayRows": 1100, "chartSourceRows": 30, "chartAlbumRows": 40
}/*PBP_SPEC_END*/;

// The notes written under the ledger (one line each).
var PBP_NOTES = [
  '1. One player, one day. Sampled: a REAL player-day of data_ns_runs for this segment\'s ladder, payer and day type, drawn with Seed - its levels, wins and runs of wins in play order (where the losses fall between the runs is drawn; the pull does not say). Expected: one representative day laid out from data_streaks\' means. The Player Profile\'s first line says which was used. The player is active today and takes part in every event running.',
  '2. The player is NOT fresh: they walk in at the Starting Saga Level and mid-way through every event. Progress at session start = the measured final balance at the Luck percentile x the accrual share of the days before today.',
  '3. GOAL CELLS: the number of the goal being worked on | a bar of the progress INSIDE that goal | done / required. The bar colour is the activity that fills it (the legend row above the ledger). A goal that is not running today stays blank.',
  '4. Per-win earning is mechanical where documented: Hatchling 1.5 tokens per win, Bomb\'s Ballet 5 notes on first-try wins, Jigsaw 3/5/7/10 by completion tier, Photoshoot by first-try streak multiplier (level calibrated to the measured day), Rainbow Maker whole matchables per win.',
  '5. LEADERBOARDS show the projected FINAL place (Luck percentile of the measured places; Sampled adds a +/-0.25 quantile jitter) out of the board size on the config sheet. The model has no opponents during the day, so the place does not move between rows. Rewards land on row E of the instance\'s last day.',
  '6. NIGHT SKY: a cleared round is a checkpoint. A lost level drops the bar to the start of the round being worked on, never further. Sampled: a round pays on the play that clears it. Expected: the rounds at least half of the cell\'s player-days clear pay at day end, and the bar follows the representative trace.',
  '7. RIVER RUSH: a round needs its wins in a row. Sampled: the trace climbs the ladder. Expected: the Luck participant\'s own measured runs of the day, paid at day end; the bar then shows the start of the day on every play and the end of the day on row E.',
  '8. SEASON PASS: points at session start = the cell\'s SPT per active day x the days a player of this SEGMENT played before today (Sampled: one player drawn with Seed from data_seg_beh\'s active-day spread; Expected: the segment\'s average days). It is not the album player of the album block, who plays about twice as many days. Every tier crossed today pays its free reward (and the paid one for payers). Core level completions pay the difficulty-mix SPT on each win; SPT x2 minutes are cashed at day end, capped at the day\'s wins.',
  '9. ALBUM: the same player\'s card-sim season (same segment, payer, Seed) is played up to yesterday. Every envelope today\'s ledger grants is opened on its own row by the card sim\'s own rules; set and album completions pay into the inventory. The album always uses Seed, also in Expected mode. Col_Cards_Daily is a separate run of the whole season and can show other envelopes for this day.',
  '10. PLAYER LEVEL: the player starts where a real player of the cell stood (the Luck percentile by level, data_ply_lvl), carried to the morning of the day; every completed level gives the sheet\'s Xp per Level, and filling the level\'s XP req on ply_lvl (cal_curr) or ply_lvl_v2 (cal_new) pays its row on that play. Past the table\'s last level the last row repeats unless the sheet says stop.',
  '11. NOT IN THIS VIEW: Mighty Doors runs (tickets are counted, runs are not played, so their envelopes are missing), team events, offers and purchases, the envelopes the album calibration carries per active day.',
  '12. cal_curr reads the base config sheets, cal_new the _v2 ones. Saga pays the full node bundle at node boundaries of the absolute level. Daily Gift is always claimed at session start (one config variant, never an average).'
];

// calendar label -> event spec. The LADDERS come from the engine's specs (LB_R_SPECS / COLL_R_SPECS);
// what is left here is how the play-by-play EARNS: family, the data_event_inst name, the earn rule.
// cfg = the _v2 sheet (fallback when the engine has no spec). steps / multCell: the score-per-streak
// tables (0-based rows on the config sheet). lb: pays a rank ladder.
var PBP_EVENTS = {
  'Jigsaw Puzzle': {cat:'Jigsaw', family:'token', inst:'Jigsaw', cfg:'J_v2', earn:'tiers'},
  'Hatchling Hideaway': {cat:'Hatchling Hideaway', family:'token', inst:'Hatchling Hideaway',
    cfg:'HH_v2', earn:'flat'},
  "Bomb's Ballet Show": {cat:"Bomb's Ballet", family:'token', inst:'Bombs Ballet', cfg:'BB_v2',
    earn:'firstTry', completion:true},
  'Photoshoot': {cat:'Photoshoot', family:'token', inst:'Photoshoot', cfg:'Ph_v2', earn:'streakmult'},
  'Rainbow Maker': {cat:'Rainbow Maker', family:'rm'},
  'Kite Festival': {cat:'Kite Festival', family:'score', inst:'Kite Festival', cfg:'Ki_v2',
    kite:true, steps:{r0:13,r1:18}, msReqHdr:'Score Req', lb:true},
  'Target Day': {cat:'Target Day', family:'score', inst:'Target Day', cfg:'TaD_v2',
    multCell:[2,1],   // B3 'winStreakMultipliers'
    lb:true},
  "Red's Challenge":   {cat:'Red Challenge',   family:'lb', inst:'Red',        cfg:'Race_v2', lb:true},
  "Chuck's Challenge": {cat:'Chuck Challenge', family:'lb', inst:'Chuck',      cfg:'Race_v2', lb:true},
  "Bomb's Challenge":  {cat:'Bomb Challenge',  family:'lb', inst:'Bomb',       cfg:'Race_v2', lb:true},
  'Level Race':        {cat:'Level Race',      family:'lb', inst:'Level Race', cfg:'Race_v2', lb:true},
  'Flash Race':        {cat:'Flash Race',      family:'lb', inst:'Flash Race', cfg:'Race_v2', lb:true},
  'Flock Flurry':      {cat:'Flock Flurry',    family:'lb', inst:'Flock Flurry', cfg:'F_v2',
    joinUL:true, lb:true},
  // D102: a new race (Mic_v2). Its places come from the event in Mic_v2's 'Places from' cell
  // (Red's Challenge) through the DataStore's proxy, as in the gains model.
  'Mighty Ice Cream':  {cat:'Mighty Ice Cream', family:'lb', inst:'Mighty Ice Cream', cfg:'Mic_v2', lb:true},
  'Night Sky':         {cat:'Daily Night Sky Prize', family:'nightsky'},
  // D114: River Rush (Ri + data_rr_*, RiverRush.gs rrPbp_): Expected = the luck participant's own measured runs of
  // the day (claims on the day-end row); Sampled = the session trace climbs the ladder (claims on the plays)
  'River Rush':        {cat:'River Rush', family:'rr'}
};

// ============================== CUSTOM FUNCTIONS (legacy spill) ===============================
/** @customfunction */
function ECOGAINS_PBP(calendar, day, segment, payer, mode, luck, seed, levels, startLevel){
  try { return pbpLedger_(pbpArgs_(calendar, day, segment, payer, mode, luck, seed, levels, startLevel)); }
  catch(e){ return [['ECOGAINS_PBP error: ' + e.message]]; }
}
/** @customfunction */
function ECOGAINS_PBP_EVENTS(calendar, day, segment, payer, luck){
  try { return pbpEventsTable_(pbpArgs_(calendar, day, segment, payer, 'Expected', luck, 0, 0)); }
  catch(e){ return [['ECOGAINS_PBP_EVENTS error: ' + e.message]]; }
}
/** @customfunction */
function ECOGAINS_PBP_PROFILE(segment, payer){
  try { return pbpProfile_(String(segment||'0-9').trim(), String(payer||'NONPAYER').trim()); }
  catch(e){ return [['ECOGAINS_PBP_PROFILE error: ' + e.message]]; }
}

function pbpArgs_(calendar, day, segment, payer, mode, luck, seed, levels, startLevel){
  var cal = String(calendar||CAL_NEW).trim();
  if (cal !== CAL_CUR && cal !== CAL_NEW) throw new Error('calendar must be cal_curr / cal_new');
  var lk = String(luck||'p50').trim().toLowerCase();
  if (['p25','p50','p75'].indexOf(lk) < 0) throw new Error('luck must be p25 / p50 / p75');
  return { cal: cal, day: Math.max(1, Math.min((typeof windowDays_ === 'function') ? windowDays_() : 33, Math.round(num(day)||1))),
           seg: String(segment||'0-9').trim(), payer: String(payer||'NONPAYER').trim(),
           sampled: String(mode||'Expected').trim().toLowerCase() === 'sampled',
           luck: lk, seed: Math.round(num(seed)) || 42, levels: Math.round(num(levels)) || 0,
           startLevel: Math.round(num(startLevel)) || 0 };
}

// ============================== SIMULATION CORE ==============================================
function pbpSimulate_(a){
  var ctx = Context.get();
  var st = PBPData.streaks(a.seg, a.payer);
  if (!st) throw new Error('no data_streaks row for ' + a.seg + ' ' + a.payer);
  var beh = ctx.ds.beh(a.seg, a.payer);
  var base = PBP_SIDE_LADDERS && (a.cal !== CAL_NEW);      // note 9: which side's config sheets
  var N = a.levels > 0 ? a.levels : Math.max(1, Math.round(num(st.attempts_per_day_mean)));
  var p = Math.min(.99, Math.max(.01, num(st.win_rate_mean)));
  var q = Math.min(.99, Math.max(.01, num(st.p_continue_after_win)));
  var pWL = Math.min(.99, Math.max(0, p*(1-q)/(1-p)));   // stationary win rate = p
  var rng = mulberry32_(mixSeed_(a));
  // D94: the per-segment configs (the saga coin ladder, the Night Sky ladder) are read for the segment's
  // CONFIG segment - itself, its parent's block for 250+, and for ALL the member segment its own weekly saga
  // pace falls in (segCfgRep_): one simulated player has to stand on one ladder.
  var cfgSeg = (typeof segCfgRep_ === 'function') ? segCfgRep_(a.seg, a.payer, ctx.ds) : a.seg;
  // D121: a sampled day is a real player-day of data_ns_runs when the pull carries the cell's ladder
  var trace = (a.sampled && PBP_RUNS_TRACE && !(a.levels > 0)) ? pbpRunsDay_(a, cfgSeg) : null;
  if (trace) N = trace.seq.length;

  // starting saga level: input, or seeded random 100-400. In Expected mode the draw must be
  // seed-independent (own PRNG keyed without the seed), so Expected output never varies by seed.
  var startLevel = a.startLevel > 0 ? a.startLevel
    : 100 + Math.floor(mulberry32_(mixSeed_({cal:a.cal, day:a.day, seg:a.seg, payer:a.payer,
        luck:a.luck, seed: a.sampled ? a.seed : 0}))() * 301);

  // --- win/streak trace (pass 1) ---
  // Sampled: 2-state Markov chain (P(W|W)=q, P(W|L)=pWL) with the seeded PRNG.
  // Expected: deterministic representative day - win quota = round(N x p) laid out as streak
  // runs of the measured mean streak length, single losses between runs, losses padded at end.
  var winPlan = null;
  if (!a.sampled){
    winPlan = [];
    var winsLeft = Math.round(N * p), runLen = Math.max(1, Math.round(num(st.mean_streak_len)) || 1);
    while (winPlan.length < N){
      var run = Math.min(runLen, winsLeft);
      for (var w = 0; w < run && winPlan.length < N; w++) winPlan.push(true);
      winsLeft -= run;
      if (winPlan.length < N) winPlan.push(false);
      if (winsLeft <= 0) while (winPlan.length < N) winPlan.push(false);
    }
  }
  var plays = [], streak = 0, level = startLevel;
  for (var i = 1; i <= N; i++){
    var win = trace ? trace.seq[i-1]
            : winPlan ? winPlan[i-1]
                      : rng() < ((i === 1) ? p : (streak > 0 ? q : pWL));
    streak = win ? streak + 1 : 0;
    plays.push({ n: i, level: level, win: win, streak: streak });
    if (win) level++;
  }
  var wins = plays.filter(function(x){ return x.win; }).length;

  // --- active events on this day ---
  var parsed = (a.cal === CAL_CUR) ? ctx.calCur : ctx.calNew;
  var active = [], grantsS = [], grantsE = [], skipped = [];
  Object.keys(PBP_EVENTS).forEach(function(label){
    var spec = PBP_EVENTS[label], insts = parsed[label] || [];
    for (var j = 0; j < insts.length; j++){
      var inst = insts[j];
      if (a.day < inst.start || a.day > inst.start + inst.dur - 1) continue;
      var ev = pbpEventState_(spec, label, inst, a, ctx, st, wins, base);
      if (ev.skip) skipped.push({ cat: spec.cat, why: ev.skip });   // a config sheet the workbook lacks: named, not thrown
      else active.push(ev);
      break;                                              // one instance per event per day
    }
  });

  // --- session-start claims (Daily Gift is ALWAYS claimed: a login is a claim) ---
  grantsS.push(pbpDailyGift_(a, beh, rng));
  active.forEach(function(ev){
    if (ev.spec.joinUL) grantsS.push({ cat: ev.cat, rew: {'Unlimited Lives': PBP_FF_JOIN_UL},
                                       note: 'opt-in grant (1h UL, design-PDF constant)' });
  });

  // --- per-play increments (pass 2: scale calibrated events to their measured day target) ---
  // Saga node ladder ({levels, rew} per node, cycled every sum(levels) levels): a node pays its
  // FULL bundle on the win whose ABSOLUTE level lands on that node's cumulative boundary.
  var sagaNodes = pbpSagaNodes_(a.cal, cfgSeg);
  var ply = pbpPlyStart_(a, ctx, base);                    // D122: null when the ladder or the players' data is missing
  var plySnap = function(){
    var row = plyRowAt_(ply.lad, ply.lvl);
    return row ? { n: ply.lvl, done: Math.min(ply.xp, row.req), req: row.req } : { n: ply.lvl, max: true };
  };
  if (ply.ok) ply.s0 = plySnap();
  var sagaEnds = [], sagaCycle = 0;
  sagaNodes.forEach(function(n){ sagaCycle += Math.max(1, n.levels); sagaEnds.push(sagaCycle); });
  var progress = active.filter(function(ev){ return ev.family === 'token' || ev.family === 'rm' || ev.family === 'score'; });
  progress.forEach(function(ev){
    if (ev.family === 'score' || ev.earn === 'streakmult'){
      var raw = 0, fn = ev.family === 'score' ? ev.stepFn : ev.multFn;
      plays.forEach(function(pl){ if (pl.win) raw += fn(pl.streak); });
      ev.scale = raw > 0 ? ev.todayTarget / raw : 0;
    }
    if (ev.earn === 'tiers') ev.tierIdx = 0;   // session starts at Copper (flagged assumption)
  });
  plays.forEach(function(pl){
    pl.inc = {}; pl.grants = [];
    if (ply.ok && pl.win){                                  // D122: a completed level's XP, and every level it fills
      ply.xp += ply.xpPer;
      for (var guard = 0, prow; guard < 50 && (prow = plyRowAt_(ply.lad, ply.lvl)) && ply.xp + 1e-9 >= prow.req; guard++){
        ply.xp -= prow.req;
        pl.grants.push({ cat: 'Player Level', rew: prow.rew, note: 'level ' + ply.lvl + ' completed (' + pbpNum_(prow.req) + ' XP)' });
        ply.lvl++;
      }
    }
    if (ply.ok) pl.ply = plySnap();
    if (!pl.win){
      progress.forEach(function(ev){                       // a loss steps completion tiers down
        if (ev.earn === 'tiers') ev.tierIdx = Math.max(0, ev.tierIdx - 1);
      });
      return;
    }
    if (sagaNodes.length){
      var posInCycle = ((pl.level - 1) % sagaCycle) + 1;   // pl.level = level completed by this win
      var nodeIdx = sagaEnds.indexOf(posInCycle);
      if (nodeIdx >= 0 && hasKeys_(sagaNodes[nodeIdx].rew))
        pl.grants.push({ cat: 'Saga', rew: sagaNodes[nodeIdx].rew,
                         note: 'node ' + (nodeIdx + 1) + ' at level ' + pl.level });
    }
    var firstTry = pl.n === 1 || plays[pl.n - 2].win;      // no failed attempt at this level
    progress.forEach(function(ev){
      var inc;
      if (ev.family === 'score')          inc = ev.stepFn(pl.streak) * ev.scale;
      else if (ev.earn === 'streakmult')  inc = ev.multFn(pl.streak) * ev.scale;
      else if (ev.earn === 'tiers'){      inc = ev.tierPts[ev.tierIdx];
                                          ev.tierIdx = Math.min(ev.tierPts.length - 1, ev.tierIdx + 1); }
      else if (ev.earn === 'firstTry')    inc = firstTry ? ev.tokensPerLevel : 0;
      else if (ev.earn === 'flat')        inc = ev.flatPerWin;
      else                                inc = ev.perWin;
      var before = ev.cum; ev.cum += inc; pl.inc[ev.cat] = ev.cum;
      (ev.ladder || []).forEach(function(ms, mi){
        if (ms.req > before + 1e-9 && ms.req <= ev.cum + 1e-9){
          pl.grants.push({ cat: ev.cat, rew: ms.rew, note: 'm' + (mi+1) + ' @ ' + pbpNum_(ms.req) });
          if (ev.spec.completion && mi === ev.ladder.length - 1 && ev.completionRew)
            pl.grants.push({ cat: ev.cat, rew: ev.completionRew, note: 'completion bonus' });
        }
      });
    });
  });

  // --- River Rush (D114): the round claims of the day, on its own random stream ---
  active.forEach(function(ev){
    if (ev.family !== 'rr' || typeof rrPbp_ !== 'function' || !RR_LANE_ON) return;
    var rrRng = mulberry32_((mixSeed_(a) ^ 0x2545F491) >>> 0);
    var rp = rrPbp_(cfgSeg, a.payer, ev.k, plays, a.sampled, a.luck, rrRng, a.cal !== CAL_NEW);   // D115: Ri / Ri_v2
    ev.rrNote = rp.note; ev.rr = rp;                       // D120: rp.s0 / rp.state / rp.e1 = the round bar
    rp.play.forEach(function(g){ plays[g.n - 1].grants.push({ cat: 'River Rush', rew: g.rew, note: g.note }); });
    rp.end.forEach(function(g){ grantsE.push({ cat: 'River Rush', rew: g.rew, note: g.note }); });
    if (!rp.play.length && !rp.end.length) grantsE.push({ cat: 'River Rush', rew: {}, note: 'no round cleared today - ' + rp.note });
  });

  // --- leaderboards: ONE projected place per board (shown on every row, paid on the last day) ---
  active.forEach(function(ev){
    if (!ev.spec.lb) return;
    ev.place = pbpPlacement_(ev, a);
    ev.paid = !!(ev.place != null && ev.lbLadder && ev.lbLadder[ev.place] && hasKeys_(ev.lbLadder[ev.place]));
    if (!ev.endsToday) return;
    if (ev.place == null){ grantsE.push({ cat: ev.cat, rew: {}, note: 'rank n/a (no position data)' }); return; }
    var rew = ev.paid ? ev.lbLadder[ev.place] : null;
    grantsE.push({ cat: ev.cat, rew: rew || {},
                   note: 'rank ' + ev.place + (rew ? '' : ' (below ladder / pays nothing)') });
  });

  // --- Night Sky (note 7) -----------------------------------------------------------------------
  // The ladder of the DAY on both calendars: NS / NS_weekday on cal_curr (nsBaseLadderForDay_), NS_v2 /
  // NS_v2_weekday on cal_new (nsLadderForDay_). The replay state (rounds cleared, progress inside the round
  // being worked on) is recorded on every play for the bar, in both modes.
  // NS_SIMULATE (v4 master switch) off -> no NS claims and no bar: all three views stay consistent.
  var nsEv = null;
  active.forEach(function(ev){ if (ev.family === 'nightsky') nsEv = ev; });
  if (NS_SIMULATE && nsEv){
    var nsSeg = cfgSeg;
    var nsLad = (a.cal === CAL_NEW) ? nsLadderForDay_(nsSeg, a.day)
              : ((typeof nsBaseLadderForDay_ === 'function') ? nsBaseLadderForDay_(nsSeg, a.day) : readNSLadder_(nsSeg, 'NS'));
    nsLad = nsLad || [];
    nsEv.ladder = nsLad;
    // the checkpoint replay of the trace: progress = the last cleared requirement at the start of the run + the run
    var nk = 0, lastCleared = 0, runBase = 0, runLen2 = 0, nsClears = [];
    plays.forEach(function(pl){
      if (pl.win){
        runLen2++;
        while (nk < nsLad.length && num(nsLad[nk].req) <= runBase + runLen2 + 1e-9){
          lastCleared = Math.max(lastCleared, num(nsLad[nk].req));
          nsClears.push({ k: nk, n: pl.n, wins: runLen2 });
          nk++;
        }
      } else { runLen2 = 0; runBase = lastCleared; }
      pl.ns = { k: nk, prog: Math.max(lastCleared, runBase + runLen2) };
    });
    nsEv.cleared = nk;
    var bestRun = 0;
    plays.forEach(function(pl){ if (pl.streak > bestRun) bestRun = pl.streak; });
    // D106: with the pull's Night Sky round data, Expected mode is the median player-day: a round pays when
    // at least half of the cell's player-days clear it, at the chance the window sim prices that round
    // (measured claims, changes on the replay / the progress curve).
    if (!a.sampled && typeof nsDataFor_ === 'function' && nsDataFor_(nsSeg, a.payer)){
      var nsDR = nsDayRounds_(nsSeg, a.payer, ctx.ds, a.day, a.cal !== CAL_NEW);   // base side: NS / NS_weekday
      var paidN = 0;
      nsDR.ladder.forEach(function(ms, mi){
        if (num(nsDR.p[mi]) >= 0.5){
          paidN = mi + 1;
          grantsE.push({ cat: 'Daily Night Sky Prize', rew: ms.rew,
            note: 'round ' + (mi + 1) + ' @ ' + ms.req + ' (P(clear) ' + (Math.round(num(nsDR.p[mi]) * 1000) / 10) +
                  '% >= 50% of ' + nsDR.dayType + ' player-days)' });
        }
      });
      nsEv.cleared = paidN;                               // row E shows what was paid
      // ...and no play shows a round cleared that the day end does not pay (the representative trace is
      // a layout of the day's wins, not this cell's streak distribution)
      plays.forEach(function(pl){
        if (pl.ns.k > paidN) pl.ns = { k: paidN, prog: Math.min(pl.ns.prog, num(nsLad[paidN].req) - 1) };
      });
    } else if (a.sampled && PBP_NS_REPLAY){
      // Sampled: a round pays ON THE PLAY that clears it (claims are automatic, D111)
      nsClears.forEach(function(c){
        var ms = nsLad[c.k];
        plays[c.n - 1].grants.push({ cat: 'Daily Night Sky Prize', rew: ms.rew,
          note: 'round ' + (c.k + 1) + ' cleared (' + pbpNum_(ms.req) + ' with checkpoints; this run ' + c.wins + ' wins)' });
      });
    } else {
      // the old rule: effective streak = base x NS_STREAK_N (Expected without round data: the p50 best
      // streak of data_streaks; Sampled with PBP_NS_REPLAY off: the trace's best run), paid at day end
      var baseStreak = a.sampled ? bestRun : num(st.max_streak_per_day_p50);
      var effStreak = baseStreak * NS_STREAK_N, paidO = 0;
      nsLad.forEach(function(ms, mi){
        if (ms.req <= effStreak + 1e-9){
          paidO = mi + 1;
          grantsE.push({ cat: 'Daily Night Sky Prize', rew: ms.rew,
            note: 'm' + (mi + 1) + ' @ ' + ms.req + ' (eff streak ' + Math.round(effStreak*100)/100 +
                  ' = ' + (a.sampled ? 'best run ' + bestRun : 'p50 ' + baseStreak) +
                  ' x ' + NS_STREAK_N + ')' });
        }
      });
      nsEv.cleared = paidO;
    }
  }

  // --- Core level-completion SPT (D17): every win completes a level worth E_SPT expected tokens
  // (sum of mix x reward, difficulty-weighted; per-level reward = the two season-half cells averaged
  // since D18 - the shared coreSptE_ reads both). cal_curr prices off SP (live rewards), cal_new off
  // SP_v2 (redesign). ONE aggregate day-end claim in the legacy spill; the sheet view (pbpDay_) pays
  // E_SPT on each win instead (perWin below) so the Season Pass bar can move with the plays.
  var coreSheet = (a.cal === CAL_NEW) ? spV2Sheet_('SP') : 'SP';
  var eSPT = coreSptE_(coreSheet, coreSptMix_('SP')), winCount = 0;
  plays.forEach(function(pl){ if (pl.win) winCount++; });
  if (eSPT > 1e-9 && winCount > 0)
    grantsE.push({ cat: 'Core', rew: { 'SPT': Math.round(eSPT * winCount * 100) / 100 }, perWin: eSPT,
                   note: winCount + ' level completions x ' + (Math.round(eSPT * 100) / 100) +
                         ' SPT (difficulty mix)' });

  // --- SPTx2: MINUTES of doubled level-completion SPT (D54) -----------------------------------
  // Every buff minute granted today - at session start, on a play, or at day end - converts into
  // extra completions at this segment's own MEASURED tempo, each worth one more E_SPT, CAPPED at the
  // day's wins; the surplus is reported as expiring.
  var x2min = 0;
  grantsS.forEach(function(g){ x2min += num((g.rew || {})['SPTx2']); });
  plays.forEach(function(pl){
    (pl.grants || []).forEach(function(g){ x2min += num((g.rew || {})['SPTx2']); });
  });
  grantsE.forEach(function(g){ x2min += num((g.rew || {})['SPTx2']); });
  var mpl = minutesPerLevel_(a.seg, a.payer, ctx.ds);
  if (SPTX2_AS_MINUTES && x2min > 0 && eSPT > 1e-9 && mpl > 0){
    var want = (x2min / mpl) * sptx2Util_(), got = Math.min(want, winCount);
    var r2 = function(x){ return Math.round(x * 100) / 100; };
    grantsE.push({ cat: 'Core', rew: got > 0 ? { 'SPT': r2(eSPT * got) } : {},
                   note: r2(x2min) + ' min SPTx2 / ' + r2(mpl) + ' min per completion = ' +
                         r2(want) + ' doubled completions' +
                         (got > 0 ? ' x ' + r2(eSPT) + ' SPT' : '') +
                         (want > got + 1e-9 ? ' (' + r2(want - got) + ' expired unused - only ' +
                          winCount + ' completions today)' : '') });
  }

  return { N: N, p: p, q: q, startLevel: startLevel, plays: plays, active: active,
           progress: progress, grantsS: grantsS, grantsE: grantsE, beh: beh, st: st,
           base: base, cfgSeg: cfgSeg, skipped: skipped, eSPT: eSPT, wins: winCount, trace: trace, ply: ply,
           traceRow: pbpTraceRow_(a, trace, N, winCount),
           sagaNodes: sagaNodes, sagaEnds: sagaEnds, sagaCycle: sagaCycle };
}

/** D122: the simulated player's level on the morning of a.day - { ok, lad, lvl, xp, xpPer, from } - or { ok: false,
 *  why } (why = '' when the workbook has no ply_lvl sheet at all: an older workbook, nothing to say). */
function pbpPlyStart_(a, ctx, base){
  if (typeof plySideLadder_ !== 'function' || typeof PLY_LVL_ON === 'undefined' || !PLY_LVL_ON) return { ok: false, why: '' };
  var lad = plySideLadder_(base);
  if (!lad) return { ok: false, why: '' };
  if (!(lad.xpPer > 0)) return { ok: false, why: 'no "Xp per Level" value on ' + lad.sheet };
  var cell = plyCell_(a.seg, a.payer);
  if (!cell) return { ok: false, why: 'no ' + PLY_DATA_SHEET + ' rows for this cell yet (the player\'s level and XP at the start): PROMPT_player_level.md' };
  // the Luck percentile of the cell's players, ordered by level then by XP inside it
  var list = cell.list.slice().sort(function(x, y){ return (x.L - y.L) || (x.x0 - y.x0); });
  var q = { p25: .25, p50: .5, p75: .75 }[a.luck] || .5, acc = 0, pick = list[list.length - 1];
  for (var i = 0; i < list.length; i++){ acc += list[i].w; if (acc >= q * cell.W - 1e-9){ pick = list[i]; break; } }
  // carried to the morning of the day: the share of that player's XP the days before it hold (by activity)
  var b = ctx.ds.beh(a.seg, a.payer) || {}, wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
  var sp = ctx.dataSpan, d0 = sp ? sp.first : 1, d1 = sp ? sp.last : windowDays_();
  var den = pDaySum_(d0, d1, wd, we), frac = (den > 0) ? pDaySum_(d0, a.day - 1, wd, we) / den : 0;
  var lb = plySideLadder_(true), kx = (!base && lb && lb.xpPer > 0) ? lad.xpPer / lb.xpPer : 1;
  // D123: a pull that does not measure the XP inside the starting level -> the middle of that level (the mean of the spread)
  var x0 = (typeof plyStartOne_ === 'function') ? plyStartOne_(pick) : pick.x0;
  var assumed = (typeof plyStartSpread_ === 'function') && plyStartSpread_();
  var st = plyReplay_(lad, pick.L, x0, ((pick.X - pick.Xlv) + pick.Xlv * kx) * Math.max(0, frac));
  return { ok: true, lad: lad, lvl: st.lvl, xp: st.xp, xpPer: lad.xpPer,
           from: 'the ' + a.luck + ' player of the cell by level (level ' + pick.L + ', ' + pbpNum_(x0) + ' XP at the pull\'s start' +
                 (assumed ? ' - ASSUMED the middle of the level, the pull does not measure it' : '') + '), ' +
                 'plus ' + Math.round(frac * 100) + '% of the ' + pbpNum_(pick.X) + ' XP they earned in the pull for the days before today' };
}
/** D121: one real player-day for a Sampled run - { seq: [true|false per play], rec, shapes, weight, key } - or
 *  null when data_ns_runs has no rows for the ladder the segment plays. The day is drawn by player-days on its
 *  own seeded stream (so the rest of the session's draws do not move with it); the same stream places the
 *  losses the pull does not locate. */
function pbpRunsDay_(a, cfgSeg){
  if (typeof nsRunsFor_ !== 'function' || typeof isWeekend_ !== 'function') return null;
  var RN = null;
  try { RN = nsRunsFor_(cfgSeg, a.payer, isWeekend_(a.day) ? 'weekend' : 'weekday'); } catch (e){ RN = null; }
  if (!RN || !RN.list || !RN.list.length) return null;
  var list = RN.list, W = 0, i;
  for (i = 0; i < list.length; i++) W += num(list[i].w);
  if (!(W > 0)) return null;
  var rs = mulberry32_((mixSeed_(a) ^ pbpHash_('runs-day')) >>> 0);
  var x = rs() * W, acc = 0, rec = list[list.length - 1];
  for (i = 0; i < list.length; i++){ acc += num(list[i].w); if (x < acc){ rec = list[i]; break; } }
  var runs = (rec.runs || []).map(function(r){ return Math.round(num(r)); }).filter(function(r){ return r > 0; });
  var wins = 0; runs.forEach(function(r){ wins += r; });
  var between = Math.max(0, runs.length - 1);                 // one loss ends a run before the next can start
  var levels = Math.max(Math.round(num(rec.levels)), wins + between, 1);
  var gaps = [], g;
  for (g = 0; g <= runs.length; g++) gaps.push((g > 0 && g < runs.length) ? 1 : 0);
  for (var e = levels - wins - between; e > 0; e--) gaps[Math.floor(rs() * gaps.length)]++;
  var seq = [];
  for (g = 0; g < gaps.length; g++){
    for (i = 0; i < gaps[g]; i++) seq.push(false);
    if (g < runs.length) for (i = 0; i < runs[g]; i++) seq.push(true);
  }
  return { seq: seq, rec: rec, runs: runs, levels: levels, wins: wins, shapes: list.length, weight: W,
           key: RN.key, dayTyped: !!RN.dayTyped };
}
/** The Player Profile's line on where the day's plays came from. */
function pbpTraceRow_(a, trace, N, wins){
  if (!a.sampled)
    return ['The day\'s plays', 'representative day', 'Expected mode: ' + N + ' plays, the win quota laid out in runs of the mean streak length (data_streaks)'];
  if (trace){
    var k = String(trace.key || '').split('|');
    return ['The day\'s plays', 'a real player-day',
            'data_ns_runs, ladder ' + k[0] + ' / ' + (k[1] === 'ALL' ? 'both payer groups' : k[1]) + ' / ' +
            (trace.dayTyped ? k[2] + 's' : 'all days') + ': one of ' + trace.shapes + ' day shapes (' +
            Math.round(trace.weight) + ' player-days), drawn by Seed: ' + trace.levels + ' levels, ' + trace.wins +
            ' wins in ' + trace.runs.length + ' run' + (trace.runs.length === 1 ? '' : 's') +
            (trace.runs.length ? ' (' + trace.runs.slice(0, 12).join(', ') + (trace.runs.length > 12 ? ', ...' : '') + ')' : '') +
            '. Where the losses fall between the runs is drawn, the pull does not say'];
  }
  return ['The day\'s plays', '2-state chain',
          (a.levels > 0 ? '\'Levels Played\' is typed, so the day is drawn by the chain'
                        : 'data_ns_runs has no rows for this segment\'s ladder, so the day is drawn by the chain') +
          ' on data_streaks\' mean rates: ' + N + ' plays, ' + wins + ' wins. Its best streaks vary too little'];
}

// the engine's leaderboard spec of a category (Flock Flurry keeps its spec when it is routed as carried)
function pbpLbSpec_(cat){
  if (typeof LB_R_SPECS !== 'undefined' && LB_R_SPECS[cat]) return LB_R_SPECS[cat];
  if (cat === 'Flock Flurry' && typeof FLOCK_LB_SPEC !== 'undefined') return FLOCK_LB_SPEC;
  return null;
}
// the event's data_event_inst row through the DataStore: arm-filtered, a segment's parent row when the
// pull has none, and the proxy of an event the pull has no rows for (Bomb -> Red, Mighty Ice Cream)
function pbpInst_(ctx, name, seg, payer){
  if (ctx && ctx.ds && typeof ctx.ds.eventInst === 'function') return ctx.ds.eventInst(name, seg, payer) || null;
  return PBPData.inst(name, seg, payer);
}
// players on one board: the config's own size label, else the lowest place the ladder lists
function pbpBoardSize_(sheet, lbS, ladder){
  var n = (typeof lbSize_ === 'function') ? lbSize_(sheet, lbS.hdr) : 0, mx = 0;
  if (!n) ['Total Players', 'Leaderboard Size'].some(function(l){
    var x = num(readSPLabel_(sheet, l));
    if (x > 0){ n = Math.round(x); return true; }
    return false;
  });
  for (var k in ladder) if (+k > mx) mx = +k;
  return Math.max(n, mx);
}

// one active-event state record
function pbpEventState_(spec, label, inst, a, ctx, st, expWins, base){
  var k = a.day - inst.start + 1 + Math.max(0, num(inst.clipStart));   // D70: a start cut-off is further in
  var ev = { spec: spec, cat: spec.cat, family: spec.family, earn: spec.earn || '', label: label,
             inst: inst, k: k, len: num(inst.fullDur) || num(inst.dur),
             endsToday: (a.day === inst.start + inst.dur - 1) && !(num(inst.clipEnd) > 0),
             cum: 0, perWin: 0, todayTarget: 0 };
  if (spec.family === 'rr' || spec.family === 'nightsky') return ev;   // rrPbp_ / the Night Sky block do the rest

  // ---- the config sheet of the calendar's side, off the engine's own spec (note 9) ----
  var lbS = spec.lb ? pbpLbSpec_(spec.cat) : null;
  var collS = (typeof COLL_R_SPECS !== 'undefined' && spec.family === 'token') ? (COLL_R_SPECS[spec.cat] || null) : null;
  if (inst && inst.variant && typeof variantSpec_ === 'function'){       // D73 / D99: the variant's own sheets
    if (lbS) lbS = variantSpec_(lbS, inst.variant);
    if (collS) collS = variantSpec_(collS, inst.variant);
  }
  var es = lbS || collS;
  if (es){
    var side = base ? ((lbS && typeof lbBaseSheet_ === 'function') ? lbBaseSheet_(lbS) : es.base) : es.v2;
    if (!sheetVals_(side).length) side = sheetVals_(es.v2).length ? es.v2 : es.base;   // one side missing: the other's
    if (!sheetVals_(side).length){ ev.skip = 'no ' + es.v2 + ' sheet in this workbook'; return ev; }
    ev.cfg = side; ev.lbSpec = lbS; ev.collSpec = collS;
  } else if (spec.cfg){
    if (!sheetVals_(spec.cfg).length){ ev.skip = 'no ' + spec.cfg + ' sheet in this workbook'; return ev; }
    ev.cfg = spec.cfg;
  }
  if (spec.inst) ev.instRow = pbpInst_(ctx, spec.inst, a.seg, a.payer);
  if (lbS){
    ev.lbLadder = pbpPaying_(lbLadder_(ev.cfg, lbS));
    ev.lbSize = pbpBoardSize_(ev.cfg, lbS, lbLadder_(ev.cfg, lbS));
  }
  if (spec.family === 'lb') return ev;

  if (spec.family === 'rm'){
    // D72: the instance's own config by the window's halves (rmConfigForInst_; the BASE ladder on cal_curr);
    // a cut-off instance keeps the linear duration scale here - the session view does not model claim pace
    var rmCfg = (typeof rmConfigForInst_ === 'function') ? rmConfigForInst_(inst, base) : rmConfigFor_(0, base);
    var pct = ctx.ds.rmPct(a.seg, a.payer);
    var cfgDur = (typeof rmMatchDays_ === 'function') ? rmMatchDays_(ctx, rmCfg) : rmCfg.cfgDur;   // D72c
    var fbR = (pct ? num(pct[a.luck]) : 0) * Math.min(1, inst.dur / cfgDur);
    // D77: the live distribution at the end of the instance, at this luck's quantile
    var liveRM = (typeof rmLive_ === 'function') ? rmLive_(a.seg, a.payer) : null;
    if (liveRM){
      var qd = liveRM.at(inst.dur, inst.dur), lu = { p25: .25, p50: .5, p75: .75 }[a.luck] || .5;
      fbR = qd ? rmLiveQuantile_(qd, lu) : 0;
    }
    ev.ladder = rmCfg.ladder;
    ev.rmSheet = rmCfg.sheet;
    ev.start = fbR * (k - 1) / inst.dur;
    ev.today = fbR / inst.dur;
    ev.cum = ev.start;
    ev.perWin = Math.round(ev.today / Math.max(1, expWins));   // whole matchables per win
    return ev;
  }
  // token / score: session-start progress = measured final balance x accrual share
  var fb = ev.instRow ? num(ev.instRow['final_balance_' + a.luck]) : 0;
  var share = PBPData.shareFn(spec.inst, a.seg, a.payer, !!spec.kite);
  ev.start = fb * share(k - 1);
  ev.today = Math.max(0, fb * (share(k) - share(k - 1)));
  ev.cum = ev.start;
  if (spec.family === 'token'){
    var cl = pbpCollLadder_(ev, a.seg, base);
    ev.ladder = cl.ladder;
    if (spec.completion) ev.completionRew = cl.completion;
    if (spec.earn === 'flat')       ev.flatPerWin = PBP_HH_TOKENS_PER_WIN;
    else if (spec.earn === 'firstTry') ev.tokensPerLevel = pbpCfgNum_(ev.cfg, 'tokensPerLevel') || 5;
    else if (spec.earn === 'tiers') ev.tierPts = PBP_JIGSAW_TIERS.slice();
    else if (spec.earn === 'streakmult'){ ev.multFn = pbpPhMultFn_(ev.cfg); ev.todayTarget = ev.today; }
    else ev.perWin = ev.today / Math.max(1, expWins);
  } else {                                                  // score
    ev.todayTarget = ev.today;
    ev.stepFn = pbpStepFn_(spec, ev.cfg);
    ev.ladder = spec.msReqHdr ? readLadder_(sheetVals_(ev.cfg), spec.msReqHdr) : [];
  }
  return ev;
}

// ============================== CLAIMS =======================================================
// Daily Gift: always claimed at S. ONE concrete config variant (never an average): Expected
// mode uses Variant 1, Sampled mode picks a variant with the seeded PRNG.
function pbpDailyGift_(a, beh, rng){
  var day = ((Math.max(1, Math.round(num(beh.login_streak_p50))) - 1) % 7) + 1;
  var blocks = pbpGiftVariants_(a.cal === CAL_NEW ? 'c_day_v2' : 'c_day');
  if (!blocks.length) return { cat: 'Daily Gift', rew: {}, note: 'no variant blocks found' };
  var vi = a.sampled ? Math.floor(rng() * blocks.length) : 0;
  var hdr = blocks[vi].hdr, row = blocks[vi].rows[day - 1] || [], rew = {};
  for (var c in hdr){ var amt = num(row[c]); if (amt) rew[hdr[c]] = amt; }
  return { cat: 'Daily Gift', rew: rew,
           note: 'cycle day ' + day + ' (login streak p50), variant ' + (vi + 1) };
}
// variant blocks in c_day / c_day_v2: each 'Day'|'Coin' header row + the 7 rows under it
function pbpGiftVariants_(sheet){
  var v = sheetVals_(sheet), blocks = [];
  for (var r = 0; r < v.length; r++){
    if (String(v[r][11]).trim() !== 'Day' || String(v[r][12]).trim() !== 'Coin') continue;
    var hdr = {};
    for (var c = 12; c < v[r].length; c++){
      var name = String(v[r][c] || '').trim();
      var res = (name === 'Coin') ? 'HC' : RES_MAP[name];
      if (res) hdr[c] = res;
    }
    blocks.push({ hdr: hdr, rows: v.slice(r + 1, r + 8) });
  }
  return blocks;
}

// ============================== LADDER / PLACEMENT HELPERS ===================================
// Saga node ladder with FULL bundles. c_saga (cal_curr): header row has 'Node', HC at
// 'HC Reward', resource columns matched by RES_MAP names on the same header row.
// c_saga_v2 (cal_new): per-segment 'Levels Req'/'HC Reward' pairs under the segment label row,
// shared resource columns matched by RES_MAP names on the header row.
function pbpSagaNodes_(cal, seg){
  var name = (cal === CAL_NEW) ? 'c_saga_v2' : 'c_saga';
  var v = sheetVals_(name), hdrRow = -1;
  for (var r = 0; r < v.length; r++)
    if (String(v[r][0]).trim() === 'Node'){ hdrRow = r; break; }
  if (hdrRow < 0) return [];
  var lvCol = 1, hcCol = 2;
  // D94: the block the segment's config labels name ('100-249' reads '100+', '250+' its parent's), on
  // EITHER sheet - the base sheet is segmented too since workbook (15) - and its HC column by HEADER:
  // the next 'HC Reward' right of the block's 'Levels Req'. The old `HC = levels column + 1` read the
  // RewardChestId column of the triple layout (Levels Req | RewardChestId | HC Reward) as coins.
  var segRow = v[hdrRow - 1] || [];
  var pc = (typeof segCfgPick_ === 'function') ? segCfgPick_(segRow, seg) : -1;
  if (pc < 0 && cal === CAL_NEW) for (var c = 0; c < segRow.length; c++)
    if (String(segRow[c]).trim() === seg){ pc = c; break; }
  if (pc >= 0) lvCol = pc;
  for (var ch = lvCol + 1; ch < v[hdrRow].length; ch++){
    var hs = String(v[hdrRow][ch] == null ? '' : v[hdrRow][ch]).trim();
    if (hs === 'HC Reward'){ hcCol = ch; break; }
    if (hs === 'Levels Req') break;
  }
  var resCols = {};
  for (var c2 = 0; c2 < v[hdrRow].length; c2++){
    var res = RES_MAP[String(v[hdrRow][c2] || '').trim()];
    if (res && res !== 'HC') resCols[c2] = res;            // HC comes from the per-seg column
  }
  var out = [];
  for (var r2 = hdrRow + 1; r2 < v.length; r2++){
    var node = num(v[r2][0]);
    if (!(node > 0)) break;
    var rew = {}, hc = num(v[r2][hcCol]);
    if (hc) rew['HC'] = hc;
    for (var c3 in resCols){ var amt = num(v[r2][c3]); if (amt) rew[resCols[c3]] = amt; }
    out.push({ levels: Math.max(1, num(v[r2][lvCol])), rew: rew });
  }
  return out;
}
// A collection's milestone ladder on the event's side sheet, the way the ENGINE reads it (D120): the
// segment's own block where the sheet has blocks (D108 / D112), else the engine's requirement axis for
// that side (collReqs_ / collReqsV2_ - header-located, D80) paired with reward row r0 + i as collE_
// pairs them. Until D120 this file kept its own fixed coordinates, and Photoshoot's requirement column
// had been reading the milestone NUMBERS (1..30) since the helper block moved one column right.
function pbpCollLadder_(ev, seg, base){
  var coll = ev.collSpec, sheet = ev.cfg, out = { ladder: [], completion: null };
  if (!coll) return out;
  var other = (sheet === coll.base) ? coll.v2 : coll.base;
  if (coll.blocks && typeof collBlockLadder_ === 'function'){
    var bl = collBlockLadder_(sheet, coll, seg, other);
    if (bl){
      bl.reqs.forEach(function(req, i){ if (req > 0) out.ladder.push({ req: req, rew: bl.rews[i] || {} }); });
      return out;
    }
  }
  var reqs = base ? collReqs_(coll) : collReqsV2_(coll, collReqs_(coll));
  var v = sheetVals_(sheet), cols = rewCols_(v, coll.hdr, coll.c0, coll.c1);
  for (var i = 0; i < reqs.length; i++)
    if (reqs[i] > 0) out.ladder.push({ req: reqs[i], rew: rewRow_(v, coll.r0 + i, cols) });
  if (coll.completionRow != null) out.completion = rewRow_(v, coll.completionRow, cols);
  return out;
}
// the places of a rank ladder that pay something (lbLadder_ keeps all-zero rows: they are places, not rewards)
function pbpPaying_(ladder){
  var out = {};
  for (var k in ladder) if (hasKeys_(ladder[k])) out[k] = ladder[k];
  return out;
}
function pbpStepFn_(spec, sheet){
  var v = sheetVals_(sheet || spec.cfg);
  if (spec.steps){                                          // Kite: streak-step score ladder
    var steps = [];
    for (var r = spec.steps.r0; r <= spec.steps.r1; r++)
      steps.push(num(v[r] && v[r][1]));
    return function(streak){ return steps[Math.min(Math.max(streak,1), steps.length) - 1] || 0; };
  }
  var raw = String((v[spec.multCell[0]] || [])[spec.multCell[1]] || '');
  var mult = raw.split(/[,;]/).map(function(x){ return num(x); }).filter(function(x){ return x > 0; });
  if (!mult.length) mult = [1];
  return function(streak){ return mult[Math.min(Math.max(streak,1), mult.length) - 1]; };
}
// Photoshoot first-try streak multiplier ladder: 'Tier'|'Token Multiplier' table ('1x'..'10x')
function pbpPhMultFn_(cfg){
  var v = sheetVals_(cfg), mult = [];
  for (var r = 0; r < v.length; r++){
    if (String(v[r][0]).trim() !== 'Tier') continue;
    for (var r2 = r + 1; r2 < v.length; r2++){
      var m = parseFloat(String(v[r2][1] || ''));
      if (!(m > 0)) break;
      mult.push(m);
    }
    break;
  }
  if (!mult.length) mult = [1];
  return function(streak){ return mult[Math.min(Math.max(streak,1), mult.length) - 1]; };
}
// numeric config-panel value by row label (col 0 label, col 1 value)
function pbpCfgNum_(cfg, label){
  var v = sheetVals_(cfg);
  for (var r = 0; r < v.length; r++)
    if (String(v[r][0]).trim() === label) return num(v[r][1]);
  return 0;
}
// placement: Luck quantile of position_p25/50/75; Sampled adds a +/-0.25-quantile jitter drawn on the
// EVENT'S OWN seeded stream (D120: it shared the session's stream, so the place of one board depended on
// how many other boards ended that day).
function pbpPlacement_(ev, a){
  var row = ev.instRow;
  if (!row) return null;
  var pts = [[.25, num(row.position_p25)], [.5, num(row.position_p50)], [.75, num(row.position_p75)]]
            .filter(function(x){ return x[1] > 0; });
  if (!pts.length) return null;
  var uq = {p25:.25, p50:.5, p75:.75}[a.luck];
  if (a.sampled){
    var r1 = mulberry32_((mixSeed_(a) ^ pbpHash_('place|' + ev.cat)) >>> 0);
    uq = Math.min(.75, Math.max(.25, uq + (r1() - .5) * .5));
  }
  var pos = pts[0][1];
  if (uq <= pts[0][0]) pos = pts[0][1];
  else if (uq >= pts[pts.length-1][0]) pos = pts[pts.length-1][1];
  else for (var i = 1; i < pts.length; i++){
    if (uq <= pts[i][0]){
      var A = pts[i-1], B = pts[i];
      pos = A[1] + (B[1] - A[1]) * (uq - A[0]) / (B[0] - A[0]);
      break;
    }
  }
  return Math.max(1, Math.round(pos));
}

// ============================== LEGACY OUTPUT BUILDERS (the custom functions) ================
var PBP_SLOT_SUFFIX = { token: ' tokens', score: ' score', rm: ' matchables' };
function pbpLedger_(a){
  var sim = pbpSimulate_(a);
  var slots = sim.progress.slice(0, PBP_PROGRESS_SLOTS);
  var header = ['Row','Play #','Level','Win?','Streak','Mult',
                'Claims (milestones & rewards landing on this play)'];
  for (var s = 0; s < PBP_PROGRESS_SLOTS; s++)
    header.push(slots[s] ? slots[s].cat + (PBP_SLOT_SUFFIX[slots[s].family] || '') : '');
  header = header.concat(RESOURCES);
  var W = header.length;
  var inv = zeroRow_();
  var rows = [header];
  // Emit ONE ROW PER CLAIM: the first claim rides on the play row, every further claim gets
  // its own continuation row (blank play cells) so each grant is readable on its own line.
  function emitRows_(tag, playCells, grants, cums){
    var slotCells = [];
    for (var s2 = 0; s2 < PBP_PROGRESS_SLOTS; s2++)
      slotCells.push(slots[s2] ? Math.round(num(cums && cums[slots[s2].cat] != null ? cums[slots[s2].cat] : slots[s2].cum) * 10) / 10 : '');
    var list = (grants || []).filter(function(g){ return g; });
    var count = Math.max(1, list.length);
    for (var gi = 0; gi < count; gi++){
      var g = list[gi];
      if (g) for (var r in g.rew) inv[r] = num(inv[r]) + num(g.rew[r]);
      var row = (gi === 0) ? [tag].concat(playCells)
                           : ['', '', '', '', '', ''];
      row.push(g ? (g.cat + (g.note ? ' ' + g.note : '') + ' -> ' + fmtBundle_(g.rew)) : '');
      for (var s3 = 0; s3 < PBP_PROGRESS_SLOTS; s3++) row.push(gi === 0 ? slotCells[s3] : '');
      RESOURCES.forEach(function(r2){ row.push(Math.round(num(inv[r2]) * 100) / 100); });
      rows.push(row);
    }
  }
  // S row (progress shows session-start states)
  var startCums = {};
  slots.forEach(function(ev){ if (ev) startCums[ev.cat] = ev.start || 0; });
  emitRows_('S', [0, sim.startLevel, 'session start', '', ''], sim.grantsS, startCums);
  // play rows
  var runCums = {};
  slots.forEach(function(ev){ if (ev) runCums[ev.cat] = ev.start || 0; });
  sim.plays.forEach(function(pl){
    slots.forEach(function(ev){ if (ev && pl.inc[ev.cat] != null) runCums[ev.cat] = pl.inc[ev.cat]; });
    var snapshot = {};
    slots.forEach(function(ev){ if (ev) snapshot[ev.cat] = runCums[ev.cat]; });
    emitRows_(pl.n, [pl.n, pl.level, pl.win ? 'WIN' : 'LOSS', pl.streak, pbpMult_(sim, pl) || '-'],
              pl.grants, snapshot);
  });
  // E row
  emitRows_('E', ['-', '-', 'day end', '', ''], sim.grantsE, runCums);
  // summary
  var totals = {}, order = [];
  function addTot(grants){ (grants || []).forEach(function(g){
    if (!totals[g.cat]){ totals[g.cat] = zeroRow_(); order.push(g.cat); }
    for (var r in g.rew) totals[g.cat][r] = num(totals[g.cat][r]) + num(g.rew[r]);
  }); }
  addTot(sim.grantsS); sim.plays.forEach(function(pl){ addTot(pl.grants); }); addTot(sim.grantsE);
  var pad = function(row){ while (row.length < W) row.push(''); return row; };
  rows.push(pad(['']));
  rows.push(pad(['Session Summary','Source'].concat(RESOURCES)));
  var grand = zeroRow_();
  order.forEach(function(cat){
    var line = ['', cat];
    RESOURCES.forEach(function(r){ var x = Math.round(num(totals[cat][r])*100)/100;
      grand[r] = num(grand[r]) + x; line.push(x); });
    rows.push(pad(line));
  });
  rows.push(pad(['', 'TOTAL'].concat(RESOURCES.map(function(r){ return Math.round(num(grand[r])*100)/100; }))));
  return rows;
}
// the streak multipliers a win carried, e.g. 'Kx100 Tx5'
function pbpMult_(sim, pl){
  var mult = '';
  if (pl.win) sim.progress.forEach(function(ev){
    if (ev.family === 'score') mult += (mult ? ' ' : '') + ev.cat.charAt(0) + 'x' + ev.stepFn(pl.streak);
    else if (ev.earn === 'streakmult') mult += (mult ? ' ' : '') + ev.cat.charAt(0) + 'x' + ev.multFn(pl.streak);
  });
  return mult;
}

function pbpEventsTable_(a){
  var sim = pbpSimulate_(a);
  var rows = [['Event','Ends today?','Progress @ start','Accrual today','Next milestone','End-of-day payout']];
  sim.active.forEach(function(ev){
    var nextMs = '-';
    (ev.ladder || []).some(function(ms, mi){
      if (ms.req > (ev.start || 0)){ nextMs = 'm' + (mi+1) + ' @ ' + pbpNum_(ms.req) + ' -> ' + fmtBundle_(ms.rew); return true; }
      return false;
    });
    var payout = '-';
    if ((ev.spec.lb && ev.endsToday) || ev.family === 'nightsky' || ev.family === 'rr'){
      var gs = sim.grantsE.filter(function(x){ return x.cat === ev.cat; });
      if (gs.length) payout = gs.map(function(g){ return fmtBundle_(g.rew) + ' (' + g.note + ')'; }).join('; ');
    }
    rows.push([ev.cat, ev.endsToday ? 'YES' : 'no',
               Math.round(num(ev.start)*10)/10, pbpAccrualText_(ev), nextMs, payout]);
  });
  sim.grantsS.forEach(function(g){
    rows.push([g.cat, 'claim @ S', '-', '-', '-', fmtBundle_(g.rew) + ' (' + g.note + ')']);
  });
  return rows;
}
function pbpAccrualText_(ev){
  if (ev.family === 'score')            return 'target +' + Math.round(ev.todayTarget);
  if (ev.earn === 'tiers')              return '+' + ev.tierPts.join('/') + ' per win (completion tier)';
  if (ev.earn === 'flat')               return '+' + ev.flatPerWin + ' / win';
  if (ev.earn === 'firstTry')           return '+' + ev.tokensPerLevel + ' / first-try win';
  if (ev.earn === 'streakmult')         return 'streak x-mult, target +' + Math.round(ev.todayTarget);
  if (ev.perWin)                        return '+' + Math.round(ev.perWin*100)/100 + ' / win';
  if (ev.family === 'rr')               return ev.rrNote || '-';                                  // D114
  return '-';
}

// Player Profile: parameter, value, what it represents (source in the note).
function pbpProfile_(seg, payer){
  var st = PBPData.streaks(seg, payer);
  if (!st) return [['no data_streaks row for ' + seg + ' ' + payer]];
  var beh = Context.get().ds.beh(seg, payer);
  var rows = [
    ['Attempts / active day', Math.round(num(st.attempts_per_day_mean)*10)/10,
     'How many level attempts this player makes on a day they play (data_streaks) = the number of plays'],
    ['Win rate', Math.round(num(st.win_rate_mean)*1000)/10 + '%',
     'Share of attempts that complete the level (data_streaks)'],
    ['P(win | prev win)', Math.round(num(st.p_continue_after_win)*1000)/10 + '%',
     'Chance to win again right after a win: streak persistence incl. OOM saves (data_streaks)'],
    ['Max win streak / day (p50)', num(st.max_streak_per_day_p50),
     'Median best win streak within a day (data_streaks)'],
    ['Mean streak length', Math.round(num(st.mean_streak_len)*10)/10,
     'Average length of a win run; shapes the Expected-mode win layout (data_streaks)'],
    ['Login streak (p50)', num(beh.login_streak_p50),
     'Median consecutive-day login run; sets the Daily Gift cycle day (data_seg_beh)'],
    ['NS effective streak (p50 x ' + NS_STREAK_N + ')',
     Math.round(num(st.max_streak_per_day_p50) * NS_STREAK_N * 100) / 100,
     'Night Sky streak budget of the OLD rule (best streak x ' + NS_STREAK_N + '); read only when the pull has no ' +
     'Night Sky round data and the mode is Expected (data_streaks)']
  ];
  if (PBP_SHOW_ACTIVITY_RATES)
    rows.push(['P(active weekday / weekend)', Math.round(num(beh.weekday_active_rate)*1000)/10 + '% / ' +
       Math.round(num(beh.weekend_active_rate)*1000)/10 + '%',
       'Chance this cohort plays at all on a given day; the sim already conditions on playing (data_seg_beh)']);
  // D94: which per-segment ladders this player stands on, when they are not a block of their own name
  if (typeof segCfgRep_ === 'function'){
    var cs = segCanon_(seg), rep = segCfgRep_(seg, payer, Context.get().ds);
    if (cs === SEG_ALL)
      rows.push(['Config ladders (saga coins, Night Sky)', segLabel_(rep),
                 'ALL has no ladder of its own: one simulated player stands on the ladders of the segment their ' +
                 'weekly saga pace falls in. The window sims pool every segment instead (D94)']);
    else if (SEG_PARENT[cs])
      rows.push(['Config ladders (saga coins, Night Sky)', segLabel_(SEG_PARENT[cs]),
                 'No ' + cs + ' block on the config sheets yet: this segment reads the block of its parent segment (100+)']);
  }
  return rows;
}

// ================================================================================================
// D120: THE DAY, ROW BY ROW (the sheet view)
// ================================================================================================
// pbpDay_(a, opts) -> { args, sim, rows, plays, summary, goalsRun, boards, today, albumDays, album, sp, notes }
//   rows   one per ledger row: { tag, level, result, streak, mult, text, goals{key -> state|null},
//          album[6]|null, inv{res}, value }
//          goal state = { n, done, req } inside the goal being worked on, or { n, max: true }
//   plays  one per play (S, 1..N, E): the chart-data rows
// opts.album === false leaves the album out (envelopes are then counted, not opened).
function pbpDay_(a, opts){
  opts = opts || {};
  var ctx = Context.get(), sim = pbpSimulate_(a), base = sim.base, notes = [];
  sim.skipped.forEach(function(s){ notes.push(s.cat + ' is on the calendar today but not simulated: ' + s.why); });

  // ---- the album: this player's season up to yesterday (card sim, same segment / payer / seed) ----
  var album = (opts.album === false) ? { ok: false, note: 'album switched off' } : pbpAlbum_(a, ctx);
  if (!album.ok) notes.push('Album not simulated (' + album.note + '): envelopes are counted in the inventory but not opened.');
  else if (!album.resume.state().inSeason){
    notes.push('Day ' + a.day + ' is after the album season\'s last day: envelopes are not opened.');
    album = { ok: false, note: 'after the album season' };
  }

  // ---- Season Pass: the track of the side, points at session start ----
  // D124: the days played before today are a SEGMENT player's (pbpSegDaysBefore_), not the album season's -
  // with data_col_beh the album player is an album player (20-39 PAYER: 18 days of 27 against the cell's 11)
  var segDays = PBP_SP_SEGMENT_DAYS ? pbpSegDaysBefore_(a, ctx) : null;
  var playedBefore = PBP_SP_SEGMENT_DAYS ? (segDays ? segDays.days : null) : (album.ok ? album.resume.state().playedBefore : null);
  var sp = pbpSeasonPass_(a, ctx, base, playedBefore);
  if (sp) sp.daysFrom = !PBP_SP_SEGMENT_DAYS ? (sp.own ? 'album' : 'expected') : (segDays ? 'segment' : 'expected');

  // ---- goal trackers: key -> function() -> state ----
  var T = {}, completed = sim.startLevel - 1, cum = {}, nsNow = null, rrNow = null;
  if (sim.sagaNodes.length) T['Saga'] = function(){
    var pos = completed % sim.sagaCycle, k = 0;
    while (k < sim.sagaEnds.length - 1 && sim.sagaEnds[k] <= pos) k++;
    return { n: k + 1, done: pos - (k ? sim.sagaEnds[k - 1] : 0), req: Math.max(1, sim.sagaNodes[k].levels) };
  };
  if (sp) T['Season Pass'] = function(){
    var t = sp.tier;
    if (t >= sp.cum.length) return { n: sp.cum.length, max: true };
    var prev = t ? sp.cum[t - 1] : 0;
    // a row can hold more SPT than the tier needs: the tier claim is the NEXT row, so the bar reads full here
    return { n: t + 1, done: Math.max(0, Math.min(sp.cum[t], sp.points) - prev), req: sp.cum[t] - prev };
  };
  if (album.ok) T['Album'] = function(){
    var s = album.resume.state();
    if (!s.bestSet) return { n: s.setsDone, max: true };
    return { n: s.setsDone + 1, done: s.bestSet.owned, req: s.bestSet.size };
  };
  var plyNow = (sim.ply && sim.ply.ok) ? sim.ply.s0 : null;   // D122
  if (plyNow) T['Player Level'] = function(){ return plyNow; };
  else if (sim.ply && sim.ply.why) notes.push('Player level not shown: ' + sim.ply.why + '.');
  var boards = {};
  sim.active.forEach(function(ev){
    if (ev.family === 'token' || ev.family === 'rm'){
      cum[ev.cat] = num(ev.start);
      var lad = (ev.ladder || []).filter(function(ms){ return num(ms.req) > 0; });
      if (lad.length) T[ev.cat] = function(){ return pbpLadderState_(lad, num(cum[ev.cat])); };
    } else if (ev.family === 'nightsky' && ev.ladder && ev.ladder.length){
      nsNow = { k: 0, prog: 0 };
      T[ev.cat] = function(){
        var L = ev.ladder, k = nsNow.k;
        if (k >= L.length) return { n: L.length, max: true };
        var prev = k ? num(L[k - 1].req) : 0;
        return { n: k + 1, done: Math.max(0, nsNow.prog - prev), req: num(L[k].req) - prev };
      };
    } else if (ev.family === 'rr' && ev.rr && ev.rr.s0){
      rrNow = ev.rr.s0;
      T[ev.cat] = function(){ return rrNow; };
    }
    if (ev.spec.lb && ev.place != null)
      boards[ev.cat] = { place: ev.place, size: Math.max(num(ev.lbSize), ev.place), paid: !!ev.paid,
                         endsToday: ev.endsToday, k: ev.k, len: ev.len };
  });

  // ---- the rows ----
  var rows = [], plays = [], inv = zeroRow_(), totals = {}, order = [], cur = null;
  var stat = { rewards: 0, since: 0, env: 0, total: 0 };
  function snapshot(){
    var g = {};
    PBP_SPEC.goals.forEach(function(G){ g[G.key] = T[G.key] ? T[G.key]() : null; });
    return g;
  }
  function invCopy(){ var o = {}; RESOURCES.forEach(function(r){ o[r] = num(inv[r]); }); return o; }
  function emit(text, albumCells){
    var first = !cur.used;
    rows.push({ tag: first ? cur.tag : '', level: first ? cur.level : '', result: first ? cur.result : '',
                streak: first ? cur.streak : '', mult: first ? cur.mult : '', text: text || '',
                goals: snapshot(), album: albumCells || null, inv: invCopy(), value: micValue_(inv) });
    cur.used = true;
  }
  function credit(cat, rew){
    if (!totals[cat]){ totals[cat] = zeroRow_(); order.push(cat); }
    for (var r in rew){
      if (!num(rew[r]) || inv[r] == null) continue;
      totals[cat][r] = num(totals[cat][r]) + num(rew[r]);
      inv[r] = num(inv[r]) + num(rew[r]);
    }
  }
  function spCheck(){
    if (!sp) return;
    while (sp.tier < sp.cum.length && sp.cum[sp.tier] <= sp.points + 1e-9){
      var t = sp.tier++;
      happen({ cat: 'Season Pass (Free)', rew: sp.free[t] || {}, note: 'tier ' + (t + 1) + ' reached (' + pbpNum_(sp.cum[t]) + ' SPT)' });
      if (a.payer === 'PAYER' && hasKeys_(sp.paid[t] || {}))
        happen({ cat: 'Season Pass (Paid)', rew: sp.paid[t], note: 'tier ' + (t + 1) + ', paid track' });
    }
  }
  function openEnv(tier, g){
    var evs = album.resume.open(tier, g.cat, g.note || '');
    evs.forEach(function(e){
      var row = e.row, st = album.resume.state();
      var env = pbpEnvName_(row[1]);
      var text = e.chest ? (e.chest.tier + ' chest bought with ' + e.chest.cost + ' stars -> ' + env + ' opened')
                         : ('opened the ' + env + ' from ' + g.cat);
      stat.env++;
      emit(text, [env, String(row[5] || ''), pbpListLen_(row[6]), pbpListLen_(row[7]), num(row[8]),
                  st.owned + '/' + st.totalUnique]);
      var noteTxt = String(row[9] || '');
      if (e.setRew) happen({ cat: 'Col - Sets', rew: pbpColRew_(e.setRew),
                             note: (noteTxt.match(/Set \d+ completed/g) || ['set completed']).join(', ') });
      if (e.albumRew) happen({ cat: 'Col - Albums', rew: pbpColRew_(e.albumRew), note: 'album completed' });
    });
  }
  // one thing that happens: a reward lands (inventory, the Season Pass points), its row is written, the
  // envelopes it carried are opened one row each, then every Season Pass tier it crossed is claimed
  function happen(g){
    var rew = g.rew || {};
    credit(g.cat, rew);
    if (sp) sp.points += num(rew['SPT']);
    if (!g.silent){
      emit(g.cat + (g.note ? ' ' + g.note : '') + ' -> ' + pbpBundle_(rew));
      if (hasKeys_(rew)){ stat.rewards++; stat.total++; }
    }
    if (album.ok) PACK_RES.forEach(function(tier){
      var n = Math.floor(num(rew[tier]) + 1e-9);
      for (var i = 0; i < n; i++) openEnv(tier, g);
    });
    spCheck();
  }
  function begin(tag, level, result, streak, mult){
    cur = { tag: tag, level: level, result: result, streak: streak, mult: mult, used: false, value0: micValue_(inv) };
    stat.rewards = 0;
  }
  function end(label, streak){
    if (!cur.used) emit('');
    stat.since = stat.rewards > 0 ? 0 : stat.since + 1;
    var last = rows[rows.length - 1], closest = null;
    PBP_SPEC.goals.forEach(function(G){
      var s = last.goals[G.key];
      if (!s || s.max || !(s.req > 0)) return;
      var left = Math.max(0, 1 - s.done / s.req);
      if (closest == null || left < closest) closest = left;
    });
    plays.push([label, streak, Math.round(last.value * 10) / 10, Math.round((last.value - cur.value0) * 10) / 10,
                stat.rewards, (label === 'S') ? 0 : stat.since, closest == null ? '' : Math.round(closest * 1000) / 10,
                stat.total]);
  }

  // S: session start
  begin('S', sim.startLevel, 'session start', '', '');
  sim.grantsS.forEach(happen);
  end('S', '');
  stat.since = 0;
  // the plays
  sim.plays.forEach(function(pl){
    completed = pl.win ? pl.level : pl.level - 1;
    sim.progress.forEach(function(ev){ if (pl.inc[ev.cat] != null) cum[ev.cat] = pl.inc[ev.cat]; });
    if (nsNow && pl.ns) nsNow = pl.ns;
    if (plyNow && pl.ply) plyNow = pl.ply;
    sim.active.forEach(function(ev){ if (ev.family === 'rr' && ev.rr && ev.rr.state && ev.rr.state[pl.n]) rrNow = ev.rr.state[pl.n]; });
    begin(pl.n, pl.level, pl.win ? 'WIN' : 'LOSS', pl.streak, pbpMult_(sim, pl));
    if (pl.win && sim.eSPT > 1e-9) happen({ cat: 'Core', rew: { 'SPT': sim.eSPT }, silent: true });   // note 10
    pl.grants.forEach(happen);
    end(pl.n, pl.streak);
  });
  // E: day end
  begin('E', '', 'day end', '', '');
  sim.active.forEach(function(ev){
    if (ev.family === 'nightsky' && nsNow && ev.cleared != null && ev.cleared > nsNow.k)
      nsNow = { k: ev.cleared, prog: num(ev.ladder[ev.cleared - 1].req) };      // Expected: what day end paid
    if (ev.family === 'rr' && ev.rr && ev.rr.e1) rrNow = ev.rr.e1;
  });
  sim.grantsE.forEach(function(g){
    if (g.perWin){ emit('Core ' + g.note + ' = ' + pbpNum_(num(g.rew['SPT'])) + ' SPT, already paid on the wins above'); return; }
    happen(g);
  });
  if (album.ok) album.resume.sweep().forEach(function(e){
    var st = album.resume.state(), env = pbpEnvName_(e.row[1]);
    stat.env++;
    emit((e.chest ? e.chest.tier + ' chest' : 'chest') + ' bought at the end of the album season -> ' + env + ' opened',
         [env, String(e.row[5] || ''), pbpListLen_(e.row[6]), pbpListLen_(e.row[7]), num(e.row[8]), st.owned + '/' + st.totalUnique]);
    if (e.setRew) happen({ cat: 'Col - Sets', rew: pbpColRew_(e.setRew), note: 'set completed' });
    if (e.albumRew) happen({ cat: 'Col - Albums', rew: pbpColRew_(e.albumRew), note: 'album completed' });
  });
  end('E', '');

  // ---- summary by source ----
  var summary = order.map(function(cat){ return { cat: cat, row: totals[cat], value: micValue_(totals[cat]) }; });

  // ---- the album by day (chart): the season so far, then today ----
  var albumDays = [];
  if (album.ok){
    (album.res.daily || []).forEach(function(d){ albumDays.push([d[0], d[2], d[1]]); });
    var stE = album.resume.state();
    albumDays.push([a.day, stE.owned, stE.balance]);
  }
  return { args: a, sim: sim, rows: rows, plays: plays, summary: summary, inv: inv, boards: boards,
           goalsRun: (function(){ var o = {}; for (var k in T) o[k] = true; return o; })(),
           album: album, albumDays: albumDays, envelopes: stat.env, sp: sp, notes: notes,
           today: pbpToday_(a, sim, sp, album, boards) };
}
// the state inside a milestone ladder at a cumulative balance
function pbpLadderState_(lad, cumNow){
  var n = 0;
  while (n < lad.length && num(lad[n].req) <= cumNow + 1e-9) n++;
  if (n >= lad.length) return { n: lad.length, max: true };
  var prev = n ? num(lad[n - 1].req) : 0;
  return { n: n + 1, done: Math.max(0, cumNow - prev), req: num(lad[n].req) - prev };
}
function pbpEnvName_(pack){ return String(pack || '').replace(/\s*Pack\b/i, ' envelope').replace(/\s+/g, ' ').trim(); }
function pbpListLen_(s){ s = String(s == null ? '' : s).trim(); return s ? s.split(',').length : 0; }
// a set / album reward (config column names) as engine resources, zero entries dropped
function pbpColRew_(gains){
  var row = (typeof colGainsToRow_ === 'function') ? colGainsToRow_(gains) : {}, out = {};
  for (var r in row) if (num(row[r])) out[r] = num(row[r]);
  return out;
}

/** This player's album on the morning of a.day: { ok, res, resume } or { ok: false, note }. cal_curr plays
 *  the current season (cal_curr on both calendar slots, the base card sheets), cal_new the redesign. */
function pbpAlbum_(a, ctx){
  if (typeof runOneCardSeason_ !== 'function' || typeof loadPackConfig_ !== 'function')
    return { ok: false, note: 'CardOpenings.gs is not in this project' };
  var wasBase = (typeof _baseSide !== 'undefined') ? _baseSide : false;
  try {
    var runCtx = ctx;
    if (a.cal !== CAL_NEW){
      if (!ctx.calCurOk) return { ok: false, note: 'cal_curr could not be read' };
      runCtx = baseCtx_(ctx); _baseSide = true;
    }
    if (typeof cardSegKnown_ === 'function' && !cardSegKnown_(a.seg)) return { ok: false, note: 'the card sim has no segment ' + a.seg };
    var cfg = loadPackConfig_();
    var albumName = (typeof cardSheet_ === 'function') ? cardSheet_('AlbumConfig') : 'AlbumConfig';
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(albumName);
    if (!sh) return { ok: false, note: 'no ' + albumName + ' sheet' };
    var cat = loadCardCatalog_(cfg, sh);
    var pre = cardSeasonPre_(a.seg, a.payer, runCtx);
    var res = runOneCardSeason_(a.seg, a.payer, a.seed, cfg, cat, pre, { stopBeforeDay: a.day });
    if (!res || !res.resume) return { ok: false, note: 'this CardOpenings.gs has no stop-before-day hook (re-paste it)' };
    return { ok: true, res: res, resume: res.resume };
  } catch (e){
    return { ok: false, note: String(e && e.message || e) };
  } finally {
    if (typeof _baseSide !== 'undefined') _baseSide = wasBase;
  }
}

// D124 (2026-11-30, user decision): whose days the Season Pass bar counts. Reported: 20-39 PAYER, seven seeds, none
// under tier 28 and five finished, against a measured segment average of tier 22 on day 13. The points were the CELL's
// SPT per active day x the days of the album block's player - and since data_col_beh (D97) that player is an ALBUM
// player: 18.1 days played of 27 over 60 seeds against the cell's 10.8 (median 21 against 7), so 67-77% started day
// 28 with the pass finished. The pass is not an album feature: its days are now a player of the SEGMENT.
//   Sampled   one player drawn with Seed off data_seg_beh's active-day curve (the card sim's own D48 draw:
//             attendanceCurve_ / attendanceScale_ on the CELL's row), then each earlier window day played or not
//             on that player's rates. The stream depends on Seed, segment and payer only, so the same Seed is
//             the same player on every day and their days only grow with the day.
//   Expected  the segment's expected days (the sum of the daily activity rates).
// The album block keeps the album player's season. PBP_SP_SEGMENT_DAYS = false restores the album player's days.
// ONLY the play-by-play: the card sim's own Season Pass climb (CARD_SP_PER_PLAYER) is untouched.
var PBP_SP_SEGMENT_DAYS = true;
/** { days, target } - the days a player of the segment played before a.day - or null (Expected mode, or no
 *  active-day curve to draw from: the caller then uses the segment's expected days). */
function pbpSegDaysBefore_(a, ctx){
  if (!a.sampled) return null;
  var b = ctx.ds.beh(a.seg, a.payer) || {}, wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
  if (!(wd > 0 || we > 0)) return null;
  var W = windowDays_(), target = null;
  var rs = mulberry32_((pbpHash_(['sp-days', a.seg, a.payer, a.seed].join('|'))) >>> 0);
  var curve = (typeof attendanceCurve_ === 'function') ? attendanceCurve_(b, W) : null;
  if (curve && typeof curveAt_ === 'function' && typeof attendanceScale_ === 'function'){
    target = curveAt_(curve, rs());
    var s = attendanceScale_(wd, we, W, target);
    wd = Math.min(1, wd * s); we = Math.min(1, we * s);
  } else rs();                                              // the draw is spent either way: the days below do not shift
  var n = 0;
  for (var d = 1; d < a.day; d++) if (rs() < (isWeekend_(d) ? we : wd)) n++;
  return { days: n, target: target };
}

/** The Season Pass of the calendar's side on a.day: the track and this player's points at session start
 *  (note 11), or null when no Season Pass runs that day / the track cannot be read. */
function pbpSeasonPass_(a, ctx, base, playedBefore){
  if (typeof spPaidTracks_ !== 'function' || typeof sptTotals_ !== 'function') return null;
  var cal = (a.cal === CAL_CUR) ? ctx.calCur : ctx.calNew, inst = null;
  ((cal && cal['Season Pass']) || []).forEach(function(x){ if (a.day >= x.start && a.day <= x.start + x.dur - 1) inst = x; });
  if (!inst) return null;
  var sp = spPaidTracks_();
  if (!sp) return null;
  var track = base ? sp.base : sp.v2;
  if (!track || !track.cum.length) return null;
  var tot = sptTotals_(a.seg, a.payer, ctx), total = base ? num(tot.meas) : num(tot.sim);
  var b = ctx.ds.beh(a.seg, a.payer), wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
  var W = windowDays_(), exp = pDaySum_(1, W, wd, we);
  var before = (playedBefore != null) ? playedBefore : pDaySum_(1, a.day - 1, wd, we);
  if (num(inst.clipStart) > 0 && W > 0) before += num(inst.clipStart) * exp / W;   // season days before the window
  var perDay = exp > 0 ? total / exp : 0, pts = perDay * before;
  return { cum: track.cum, free: track.free, paid: track.paid, points: pts, start: pts, tier: spTier_(pts, track.cum),
           tier0: spTier_(pts, track.cum), perDay: perDay, before: before, total: total,
           own: playedBefore != null };
}

/** Today's table: one row per running goal, leaderboard and session-start claim (PBP_SPEC.todayCols). */
function pbpToday_(a, sim, sp, album, boards){
  var out = [], act = PBP_SPEC.activities;
  var A = function(key){ return (act[key] || {}).label || ''; };
  var st0 = function(s, G){ return !s ? '-' : (s.max ? 'all ' + s.n + ' done' : G.n + ' ' + s.n + ': ' + pbpNum_(s.done) + '/' + pbpNum_(s.req) + ' ' + G.unit); };
  var G = {}; PBP_SPEC.goals.forEach(function(g){ G[g.key] = g; });
  // always-on goals
  if (sim.sagaNodes.length){
    var c0 = sim.startLevel - 1, pos = c0 % sim.sagaCycle, k = 0;
    while (k < sim.sagaEnds.length - 1 && sim.sagaEnds[k] <= pos) k++;
    out.push(['Saga', 'goal', 'always on', A('wins'),
              st0({ n: k + 1, done: pos - (k ? sim.sagaEnds[k - 1] : 0), req: sim.sagaNodes[k].levels }, G['Saga']) + ' (level ' + sim.startLevel + ')',
              'next: ' + pbpBundle_(sim.sagaNodes[k].rew)]);
  }
  if (sp){
    var t = sp.tier0, prev = t ? sp.cum[t - 1] : 0;
    out.push(['Season Pass', 'goal', 'day ' + a.day, A('spt'),
              (t >= sp.cum.length) ? 'all ' + sp.cum.length + ' tiers done'
                                   : 'tier ' + (t + 1) + ': ' + pbpNum_(sp.start - prev) + '/' + pbpNum_(sp.cum[t] - prev) + ' SPT',
              pbpNum_(sp.perDay) + ' SPT per active day x ' + pbpNum_(sp.before) + ' days played before today' +
              (sp.daysFrom === 'segment' ? ' (a player of the segment, drawn with Seed from data_seg_beh\'s active days)'
               : sp.daysFrom === 'album' ? ' (this player\'s card-sim season)' : ' (the segment\'s expected days)') +
              (t < sp.cum.length ? '; next: ' + pbpBundle_(sp.free[t] || {}) : '')]);
  }
  if (sim.ply && sim.ply.ok){
    var ps = sim.ply.s0, prow = plyRowAt_(sim.ply.lad, ps.n);
    out.push(['Player level', 'goal', 'always on', A('wins'), st0(ps, G['Player Level']),
              (prow ? 'next: ' + pbpBundle_(prow.rew) + '; ' : '') + '+' + pbpNum_(sim.ply.xpPer) + ' XP per completed level (' + sim.ply.lad.sheet + '); ' + sim.ply.from]);
  }
  if (album && album.ok){
    var d0 = album.res.daily || [], last = d0.length ? d0[d0.length - 1] : null;
    out.push(['Album', 'goal', 'season day ' + a.day, A('cards'),
              last ? (last[2] + ' cards owned, ' + last[4] + ' sets done, ' + last[1] + ' stars, ' + last[6] + ' envelopes opened so far')
                   : 'nothing opened yet',
              'the card-sim season of seed ' + a.seed + ' up to yesterday; today\'s envelopes are opened in the ledger']);
  }
  sim.active.forEach(function(ev){
    var dayTxt = 'day ' + ev.k + ' of ' + ev.len + (ev.endsToday ? ' (last day)' : '');
    if (boards[ev.cat]){
      var b = boards[ev.cat], brd = null;
      PBP_SPEC.boards.forEach(function(x){ if (x.key === ev.cat) brd = x; });
      var pay = sim.grantsE.filter(function(g){ return g.cat === ev.cat; });
      out.push([brd ? brd.title : ev.cat, 'leaderboard', dayTxt, brd ? A(brd.activity) : '',
                'place ' + b.place + ' of ' + b.size + (b.paid ? ' (a paying place)' : ' (pays nothing)'),
                ev.endsToday ? ('pays today: ' + (pay.length ? pbpBundle_(pay[0].rew) : '{}')) : 'pays on its last day']);
      return;
    }
    var g = G[ev.cat];
    if (!g){ if (ev.spec.lb) out.push([ev.cat, 'leaderboard', dayTxt, '', 'no place data for this cell', '-']); return; }
    var startTxt = '-', next = '-';
    if (ev.family === 'token' || ev.family === 'rm'){
      var lad = (ev.ladder || []).filter(function(ms){ return num(ms.req) > 0; });
      var s0 = lad.length ? pbpLadderState_(lad, num(ev.start)) : null;
      startTxt = st0(s0, g) + ' (' + pbpNum_(ev.start) + ' ' + g.unit + ' so far)';
      if (s0 && !s0.max) next = 'next: ' + pbpBundle_(lad[s0.n - 1].rew) + '; ' + pbpAccrualText_(ev);
    } else if (ev.family === 'nightsky'){
      var L = ev.ladder || [];
      startTxt = L.length ? 'round 1: 0/' + pbpNum_(L[0].req) + ' wins in a row' : 'no ladder for this segment';
      next = L.length ? L.length + ' rounds at ' + L.map(function(ms){ return pbpNum_(ms.req); }).join(' / ') + ' (cumulative, checkpoints)' : '-';
    } else if (ev.family === 'rr'){
      startTxt = (ev.rr && ev.rr.s0) ? st0(ev.rr.s0, g) : '-';
      next = ev.rrNote || '-';
    }
    out.push([g.title, 'goal', dayTxt, A(g.activity), startTxt, next]);
  });
  sim.grantsS.forEach(function(gr){
    out.push([gr.cat, 'claim at session start', '-', 'Login', '-', pbpBundle_(gr.rew) + ' (' + gr.note + ')']);
  });
  sim.skipped.forEach(function(sk){ out.push([sk.cat, 'NOT SIMULATED', '-', '', '-', sk.why]); });
  return out;
}

// ================================================================================================
// D120: THE MENU RUN - EcoGainsSim > Fill play-by-play
// ================================================================================================
/** Column geometry of the ledger, 1-based, from PBP_SPEC (the builder computes the same). */
function pbpGeom_(){
  var P = PBP_SPEC.playCols.length, G = PBP_SPEC.goals.length, B = PBP_SPEC.boards.length, A = PBP_SPEC.albumCols.length;
  var g = { play0: 1, goal0: P + 1 };
  g.board0 = g.goal0 + 3 * G;
  g.album0 = g.board0 + 2 * B;
  g.value = g.album0 + A;
  g.inv0 = g.value + 1;
  g.cols = g.inv0 + RESOURCES.length - 1;
  g.chart0 = g.cols + 3;
  g.chartSrc0 = g.chart0 + PBP_SPEC.chartPlay.length + 1;
  g.chartAlb0 = g.chartSrc0 + PBP_SPEC.chartSource.length + 1;
  g.opt0 = g.chartAlb0 + PBP_SPEC.chartAlbum.length + 1;           // the bars' SPARKLINE option blocks (2 columns)
  g.chartCols = g.opt0 + PBP_SPEC.barOptions.length - g.chart0;
  g.optTop = 4;                                                   // first option row; pbpFill_ sets it off the chart bar
  return g;
}
function pbpTxt_(x){ return String(x == null ? '' : x).trim(); }
/** Where everything is on the sheet, read off its own labels. { err } when it is not the D120 layout. */
function pbpLocate_(v){
  var L = { inputs: {}, rows: v.length }, bars = PBP_SPEC.bars, r, c;
  for (r = 0; r < v.length; r++){
    var aTxt = pbpTxt_((v[r] || [])[0]), low = aTxt.toLowerCase();
    if (!aTxt) continue;
    if (L.ledger == null) PBP_SPEC.inputs.forEach(function(lab){
      if (L.inputs[lab] == null && low.indexOf(lab.toLowerCase()) === 0) L.inputs[lab] = r;
    });
    if (L.profile == null && low.indexOf(bars.profile.toLowerCase()) === 0) L.profile = r;
    else if (L.today == null && L.profile != null && low.indexOf(bars.today.toLowerCase()) === 0) L.today = r;
    else if (L.ledger == null && low.indexOf(bars.ledger.toLowerCase()) === 0) L.ledger = r;
  }
  for (r = 0; r < Math.min(4, v.length) && L.chartRow == null; r++)
    for (c = 0; c < (v[r] || []).length; c++)
      if (pbpTxt_(v[r][c]).toLowerCase().indexOf(bars.chart.toLowerCase()) === 0){ L.chartRow = r; L.chartCol = c; break; }
  if (L.ledger == null || L.profile == null || L.today == null || L.chartRow == null)
    L.err = 'the sheet is not the D120 layout (' +
            ['profile', 'today', 'ledger'].filter(function(k){ return L[k] == null; }).map(function(k){ return 'no "' + bars[k] + '" bar in column A'; })
              .concat(L.chartRow == null ? ['no "' + bars.chart + '" block in the first rows'] : []).join(', ') +
            '). Import display/EcoGainsSim_PlybyPly_v7.xlsx.';
  return L;
}
/** true when the sheet values are the D120 layout (Fill all sims asks before choosing how to fill it). */
function pbpIsNewLayout_(v){ return !pbpLocate_(v || []).err; }

function pbpNum_(x){
  x = num(x);
  var r = Math.round(x * 10) / 10;
  return (Math.abs(r) >= 100 || Math.abs(r - Math.round(r)) < 1e-9) ? String(Math.round(r)) : String(r);
}
/** The bar colours in use, in a fixed order: one per activity, then the 'pays nothing' grey. Each has a
 *  four-row SPARKLINE option block (charttype / max / color1 / color2) in the chart-data area. */
function pbpBarColors_(){
  var out = [];
  for (var k in PBP_SPEC.activities){ var c = PBP_SPEC.activities[k].color; if (out.indexOf(c) < 0) out.push(c); }
  if (out.indexOf(PBP_SPEC.unpaid) < 0) out.push(PBP_SPEC.unpaid);
  return out;
}
function pbpColA1_(c){ var s = ''; while (c > 0){ var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; }
/** A progress bar as a SPARKLINE formula: `done` of `req` in `color`, the rest in the track colour.
 *  LOCALE-PROOF on purpose: the two segments are WHOLE per-mille numbers in a one-column array ({600;400} -
 *  no decimal mark, and ';' separates rows in every locale) and the options are a RANGE (the colour's block
 *  in the chart-data area), not an array literal - a literal needs the column separator, which is ',' in one
 *  locale and '\' in another, and a formula that parses in only one of them draws nothing in the other. */
function pbpBar_(done, req, color, g){
  if (!(req > 0)) return '';
  var d = Math.round(1000 * Math.max(0, Math.min(req, num(done))) / req);
  var i = Math.max(0, pbpBarColors_().indexOf(color)), r0 = g.optTop + 5 * i;
  return '=SPARKLINE({' + d + ';' + (1000 - d) + '},$' + pbpColA1_(g.opt0) + '$' + r0 + ':$' + pbpColA1_(g.opt0 + 1) + '$' + (r0 + 3) + ')';
}
/** The three header rows of the ledger (group bar, names, columns) + their colours, from PBP_SPEC. */
function pbpHeader_(){
  var g = pbpGeom_(), act = PBP_SPEC.activities, n = g.cols, i;
  var blank = function(){ var x = []; for (var q = 0; q < n; q++) x.push(''); return x; };
  var h0 = blank(), h1 = blank(), h2 = blank(), bg = [blank(), blank(), blank()], fc = [blank(), blank(), blank()];
  for (i = 0; i < n; i++){ bg[0][i] = '#548235'; fc[0][i] = '#FFFFFF'; bg[1][i] = '#D9EAD3'; fc[1][i] = '#000000'; bg[2][i] = '#E2EFDA'; fc[2][i] = '#000000'; }
  PBP_SPEC.playCols.forEach(function(name, j){ h2[j] = name; });
  h0[g.goal0 - 1] = PBP_SPEC.groups.goals; h0[g.board0 - 1] = PBP_SPEC.groups.boards;
  h0[g.album0 - 1] = PBP_SPEC.groups.album; h0[g.value - 1] = PBP_SPEC.groups.inv;
  PBP_SPEC.goals.forEach(function(G, j){
    var c = g.goal0 - 1 + 3 * j, a = act[G.activity] || {};
    h1[c] = G.title; h1[c + 1] = a.label || '';
    h2[c] = G.n; h2[c + 1] = 'progress'; h2[c + 2] = G.unit;
    for (var q = 0; q < 3; q++){ bg[1][c + q] = a.color || '#999999'; fc[1][c + q] = '#FFFFFF'; }
  });
  PBP_SPEC.boards.forEach(function(B, j){
    var c = g.board0 - 1 + 2 * j, a = act[B.activity] || {};
    h1[c] = B.title; h1[c + 1] = a.label || '';
    h2[c] = 'place'; h2[c + 1] = 'of';
    for (var q = 0; q < 2; q++){ bg[1][c + q] = a.color || '#999999'; fc[1][c + q] = '#FFFFFF'; }
  });
  h1[g.album0 - 1] = 'Album';
  PBP_SPEC.albumCols.forEach(function(name, j){ h2[g.album0 - 1 + j] = name; bg[1][g.album0 - 1 + j] = act.cards.color; fc[1][g.album0 - 1 + j] = '#FFFFFF'; });
  h1[g.value - 1] = 'Value'; h2[g.value - 1] = 'coins';
  RESOURCES.forEach(function(r, j){ h2[g.inv0 - 1 + j] = pbpResName_(r); });
  return { values: [h0, h1, h2], bg: bg, fc: fc };
}
/** One ledger row object as a sheet row. */
function pbpRowCells_(row, boards, g){
  var out = [], i, act = PBP_SPEC.activities;
  for (i = 0; i < g.cols; i++) out.push('');
  out[0] = row.tag; out[1] = row.level; out[2] = row.result; out[3] = row.streak; out[4] = row.mult; out[5] = row.text;
  PBP_SPEC.goals.forEach(function(G, j){
    var s = row.goals[G.key], c = g.goal0 - 1 + 3 * j, col = (act[G.activity] || {}).color || '#999999';
    if (!s) return;
    out[c] = s.n;
    if (s.max){ out[c + 1] = pbpBar_(1, 1, col, g); out[c + 2] = 'done'; }
    else { out[c + 1] = pbpBar_(s.done, s.req, col, g); out[c + 2] = pbpNum_(s.done) + '/' + pbpNum_(s.req); }
  });
  PBP_SPEC.boards.forEach(function(B, j){
    var b = boards[B.key], c = g.board0 - 1 + 2 * j;
    if (!b) return;
    out[c] = pbpBar_(b.size - b.place + 1, b.size, b.paid ? ((act[B.activity] || {}).color || '#999999') : PBP_SPEC.unpaid, g);
    out[c + 1] = b.place + ' of ' + b.size;
  });
  if (row.album) for (i = 0; i < PBP_SPEC.albumCols.length; i++) out[g.album0 - 1 + i] = row.album[i];
  out[g.value - 1] = Math.round(num(row.value) * 10) / 10;
  RESOURCES.forEach(function(r, j){ out[g.inv0 - 1 + j] = Math.round(num(row.inv[r]) * 100) / 100; });
  return out;
}
/** The number format of every ledger column ('@' = text: '6/10' must never become a date). */
function pbpFormats_(g){
  var f = [], i;
  for (i = 0; i < g.cols; i++) f.push('General');
  f[2] = '@'; f[4] = '@'; f[5] = '@';
  PBP_SPEC.goals.forEach(function(G, j){ f[g.goal0 - 1 + 3 * j] = '0'; f[g.goal0 + 1 + 3 * j] = '@'; });
  PBP_SPEC.boards.forEach(function(B, j){ f[g.board0 + 2 * j] = '@'; });
  f[g.album0 - 1] = '@'; f[g.album0] = '@'; f[g.album0 + 1] = '0'; f[g.album0 + 2] = '0'; f[g.album0 + 3] = '0'; f[g.album0 + 4] = '@';
  f[g.value - 1] = '#,##0';
  for (i = 0; i < RESOURCES.length; i++) f[g.inv0 - 1 + i] = '#,##0.##';
  return f;
}

/** MENU: EcoGainsSim > Fill play-by-play. */
function fillPlayByPlay(){
  var res = pbpFill_({});
  var msg = res.ok ? res.msg : 'Play-by-play NOT filled: ' + res.msg;
  try { SpreadsheetApp.getActive().toast(msg, 'Fill play-by-play', 15); } catch (e){}
  try { Logger.log('Fill play-by-play: ' + msg); } catch (e2){}
  return res;
}
/** The run. Returns { ok, msg, day } - never throws for a layout / input problem (it is named). */
function pbpFill_(opts){
  opts = opts || {};
  var t0 = new Date().getTime();
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(PBP_SHEET);
  if (!sh) return { ok: false, msg: 'no ' + PBP_SHEET + ' sheet' };
  var v = sh.getDataRange().getValues(), L = pbpLocate_(v);
  if (L.err) return { ok: false, msg: L.err, oldLayout: true };
  var inp = function(label){ var r = L.inputs[label]; return (r == null) ? '' : (v[r] || [])[1]; };
  var miss = PBP_SPEC.inputs.slice(0, 9).filter(function(l){ return L.inputs[l] == null; });
  if (miss.length) return { ok: false, msg: 'input label(s) not found in column A: ' + miss.join(', ') };
  var a, day;
  // 'Open envelopes' = 0: the album is left out (the day's envelopes are counted, not opened) - the run is then
  // several times faster, the card sim's season setup being most of its cost. Blank or 1: opened.
  var dayOpts = { album: opts.album };
  if (dayOpts.album == null && pbpTxt_(inp('Open envelopes')) !== '' && num(inp('Open envelopes')) === 0) dayOpts.album = false;
  try {
    a = pbpArgs_(inp('Calendar'), inp('Day to Simulate'), inp('Player Segment'), inp('Payer'), inp('Mode'), inp('Luck'),
                 inp('Seed'), inp('Levels Played'), inp('Starting Saga Level'));
    day = pbpDay_(a, dayOpts);
  } catch (e){ return { ok: false, msg: String(e && e.message || e) }; }
  var g = pbpGeom_(), hide = num(inp('Hide goals not running')) === 1;
  g.optTop = L.chartRow + 3;                                  // 1-based row under the chart block's header row

  // ---- 1. Player Profile (under its bar, to the row above Today's bar) ----
  var prof = pbpProfile_(a.seg, a.payer), pRoom = Math.max(0, L.today - L.profile - 1);
  if (day.sim.traceRow) prof.unshift(day.sim.traceRow);         // D121: where the day's plays came from, first
  var pGrid = [], i, j;
  for (i = 0; i < pRoom; i++) pGrid.push(i < prof.length ? [prof[i][0], prof[i][1], prof[i][2] == null ? '' : prof[i][2]] : ['', '', '']);
  if (pRoom) sh.getRange(L.profile + 2, 1, pRoom, 3).setValues(pGrid);

  // ---- 2. Today's table (header under the bar, to the row above the ledger bar) ----
  var tCols = PBP_SPEC.todayCols.length, tRoom = Math.max(0, L.ledger - L.today - 2), clipped = [];
  var tGrid = [PBP_SPEC.todayCols.slice()];
  for (i = 0; i < tRoom; i++) tGrid.push(i < day.today.length ? day.today[i].slice(0, tCols) : PBP_SPEC.todayCols.map(function(){ return ''; }));
  if (day.today.length > tRoom) clipped.push('Today\'s table: ' + (day.today.length - tRoom) + ' row(s) did not fit');
  sh.getRange(L.today + 2, 1, tGrid.length, tCols).setValues(tGrid);

  // ---- 3. the ledger: three header rows, the rows, the summary, the notes ----
  var hdr = pbpHeader_(), top = L.ledger + 2;                 // 1-based row of the first header row
  var grid = hdr.values.slice(), ledgerRows = day.rows;
  if (ledgerRows.length > PBP_MAX_ROWS){
    clipped.push('ledger: ' + (ledgerRows.length - PBP_MAX_ROWS) + ' row(s) past ' + PBP_MAX_ROWS + ' not written');
    ledgerRows = ledgerRows.slice(0, PBP_MAX_ROWS);
  }
  ledgerRows.forEach(function(row){ grid.push(pbpRowCells_(row, day.boards, g)); });
  var blank = function(){ var x = []; for (var q = 0; q < g.cols; q++) x.push(''); return x; };
  grid.push(blank());
  var sumTop = top + grid.length;                             // 1-based row of the summary header
  var sh0 = blank();
  sh0[0] = PBP_SPEC.bars.summary; sh0[5] = 'Source'; sh0[g.value - 1] = 'Value (coins)';
  RESOURCES.forEach(function(r, k){ sh0[g.inv0 - 1 + k] = pbpResName_(r); });
  grid.push(sh0);
  var grand = zeroRow_(), gv = 0;
  day.summary.forEach(function(s){
    var line = blank();
    line[5] = s.cat; line[g.value - 1] = Math.round(s.value * 10) / 10; gv += s.value;
    RESOURCES.forEach(function(r, k){ var x = Math.round(num(s.row[r]) * 100) / 100; grand[r] = num(grand[r]) + x; line[g.inv0 - 1 + k] = x; });
    grid.push(line);
  });
  var tl = blank();
  tl[5] = 'TOTAL'; tl[g.value - 1] = Math.round(gv * 10) / 10;
  RESOURCES.forEach(function(r, k){ tl[g.inv0 - 1 + k] = Math.round(num(grand[r]) * 100) / 100; });
  grid.push(tl);
  grid.push(blank());
  var notesTop = top + grid.length;                           // 1-based row of the notes bar
  var nb = blank(); nb[0] = PBP_SPEC.bars.notes + ' (model: SIMULATION_METHODOLOGY.md par. 12)';
  grid.push(nb);
  var noteLines = PBP_NOTES.concat(day.notes.map(function(x, k){ return 'TODAY ' + (k + 1) + '. ' + x; }));
  noteLines.forEach(function(t){ var ln = blank(); ln[0] = t; grid.push(ln); });

  var lastOld = Math.max(sh.getLastRow(), top + grid.length - 1);
  if (typeof sh.getMaxRows === 'function' && sh.getMaxRows() < top + grid.length + 2)
    sh.insertRowsAfter(sh.getMaxRows(), top + grid.length + 2 - sh.getMaxRows());
  if (typeof sh.getMaxColumns === 'function' && sh.getMaxColumns() < g.chart0 + g.chartCols)
    sh.insertColumnsAfter(sh.getMaxColumns(), g.chart0 + g.chartCols - sh.getMaxColumns());
  // clear what the last run left (it may have been longer), reset the direct formats the notes carried
  var whole = sh.getRange(top, 1, lastOld - top + 1, g.cols);
  whole.clearContent();
  whole.setFontColor('#000000').setFontWeight('normal').setBackground(null);
  var fRow = pbpFormats_(g), fGrid = [];
  for (i = 0; i < grid.length; i++) fGrid.push(i < 3 ? fRow.map(function(){ return '@'; }) : fRow);
  var body = sh.getRange(top, 1, grid.length, g.cols);
  body.setNumberFormats(fGrid);                               // BEFORE the values: '6/10' is text, not a date
  body.setValues(grid);
  sh.getRange(top, 1, 3, g.cols).setBackgrounds(hdr.bg).setFontColors(hdr.fc).setFontWeight('bold');
  sh.getRange(notesTop, 1, 1, g.cols).setBackground('#000000').setFontColor('#FFFFFF').setFontWeight('bold');
  if (noteLines.length) sh.getRange(notesTop + 1, 1, noteLines.length, 1).setFontColor('#666666');

  // ---- 4. the chart data block ----
  var cTop = L.chartRow + 2, CP = PBP_SPEC.chartPlay.length, CS = PBP_SPEC.chartSource.length, CA = PBP_SPEC.chartAlbum.length;
  var cRows = Math.max(PBP_SPEC.chartPlayRows, PBP_SPEC.chartSourceRows, PBP_SPEC.chartAlbumRows), cGrid = [];
  var hrow = [];
  for (j = 0; j < g.chartCols; j++) hrow.push('');
  PBP_SPEC.chartPlay.forEach(function(x, k){ hrow[k] = x; });
  PBP_SPEC.chartSource.forEach(function(x, k){ hrow[g.chartSrc0 - g.chart0 + k] = x; });
  PBP_SPEC.chartAlbum.forEach(function(x, k){ hrow[g.chartAlb0 - g.chart0 + k] = x; });
  PBP_SPEC.barOptions.forEach(function(x, k){ hrow[g.opt0 - g.chart0 + k] = x; });
  cGrid.push(hrow);
  // the bars' option blocks: four rows per colour, one blank row between blocks (pbpBar_ points at them)
  var optRows = {};
  pbpBarColors_().forEach(function(col, bi){
    [['charttype', 'bar'], ['max', 1000], ['color1', col], ['color2', PBP_SPEC.track]].forEach(function(kv, q){ optRows[5 * bi + q] = kv; });
  });
  var srcRows = day.summary.filter(function(s){ return Math.abs(s.value) > 1e-9; })
                           .sort(function(x, y){ return y.value - x.value; });
  if (day.plays.length > PBP_SPEC.chartPlayRows) clipped.push('chart data: ' + (day.plays.length - PBP_SPEC.chartPlayRows) + ' play(s) past ' + PBP_SPEC.chartPlayRows + ' not charted');
  for (i = 0; i < cRows; i++){
    var cr = [];
    for (j = 0; j < g.chartCols; j++) cr.push('');
    if (i < day.plays.length && i < PBP_SPEC.chartPlayRows) for (j = 0; j < CP; j++) cr[j] = day.plays[i][j];
    if (i < srcRows.length && i < PBP_SPEC.chartSourceRows){ cr[g.chartSrc0 - g.chart0] = srcRows[i].cat; cr[g.chartSrc0 - g.chart0 + 1] = Math.round(srcRows[i].value * 10) / 10; }
    if (i < day.albumDays.length && i < PBP_SPEC.chartAlbumRows) for (j = 0; j < CA; j++) cr[g.chartAlb0 - g.chart0 + j] = day.albumDays[i][j];
    if (optRows[i]){ cr[g.opt0 - g.chart0] = optRows[i][0]; cr[g.opt0 - g.chart0 + 1] = optRows[i][1]; }
    cGrid.push(cr);
  }
  var cRange = sh.getRange(cTop, g.chart0, cGrid.length, g.chartCols);
  // the play label is text ('S', '12', 'E') so the charts read it as a category, not a number axis
  cRange.setNumberFormats(cGrid.map(function(){ var f = []; for (var q = 0; q < g.chartCols; q++) f.push(q === 0 ? '@' : 'General'); return f; }));
  cRange.setValues(cGrid.map(function(r, k){ if (k > 0 && r[0] !== '') r[0] = String(r[0]); return r; }));

  // ---- 5. hide / show the blocks of goals and boards not running today ----
  if (typeof sh.showColumns === 'function'){
    sh.showColumns(g.goal0, g.album0 - g.goal0);
    if (hide){
      PBP_SPEC.goals.forEach(function(G, k){ if (!day.goalsRun[G.key]) sh.hideColumns(g.goal0 + 3 * k, 3); });
      PBP_SPEC.boards.forEach(function(B, k){ if (!day.boards[B.key]) sh.hideColumns(g.board0 + 2 * k, 2); });
    }
  }

  // ---- 6. the stamp (C1) ----
  var secs = Math.round((new Date().getTime() - t0) / 100) / 10;
  var what = a.cal + ' day ' + a.day + ', ' + a.seg + ' ' + a.payer + ', ' + (a.sampled ? 'Sampled seed ' + a.seed : 'Expected') + ', ' + a.luck;
  var stampTxt = 'Filled ' + ((typeof stampNow_ === 'function') ? stampNow_() : '') + ' for ' + what + '  -  ' + PBP_BUILD.replace(/\s+/g, ' ');
  var stampCell = sh.getRange(1, 3);
  stampCell.setValue(stampTxt);
  stampCell.setFontColor('#666666').setFontWeight('normal').setBackground(null);
  var nRew = day.plays.length ? day.plays[day.plays.length - 1][7] : 0;
  var msg = what + ': ' + day.sim.N + ' plays, ' + day.sim.wins + ' wins, ' + nRew + ' rewards, ' +
            (day.album.ok ? day.envelopes + ' envelope(s) opened' : 'album not simulated') + ', ' + ledgerRows.length + ' rows in ' + secs + 's' +
            (clipped.length ? '  --  CLIPPED: ' + clipped.join('; ') : '') +
            (day.notes.length ? '  --  ' + day.notes.join(' | ') : '');
  return { ok: true, msg: msg, day: day, rows: ledgerRows.length, top: top, sumTop: sumTop, notesTop: notesTop, geom: g, clipped: clipped };
}
/** An input of the play-by-play (or a sheet the engine reads) was edited after the last fill: say so in C1. */
function pbpMarkStale_(range, edited){
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PBP_SHEET);
    if (!sh) return false;
    if (range && !(range.getColumn() === 2 && range.getRow() <= 40)) return false;   // the input cells are column B
    var cell = sh.getRange(1, 3), was = pbpTxt_(cell.getValue());
    if (was.indexOf('Filled') !== 0) return false;                                   // not filled yet, or already marked
    cell.setValue('STALE - ' + (edited ? edited + ' was edited' : 'an input changed') + ' after this was filled. Run EcoGainsSim > Fill play-by-play.   (' + was.slice(0, 120) + ')');
    cell.setFontColor('#CC0000').setFontWeight('bold').setBackground('#F4CCCC');
    return true;
  } catch (e){ return false; }
}

// ============================== PBP DATA LAYER ===============================================
// D94: one spelling per segment (segCanon_ - '100+' is '100-249'), and the parent's row for a split-out
// segment the pull has none for (SEG_PARENT). Identities when the v4 engine predates D94.
function pbpSeg_(x){ return (typeof segCanon_ === 'function') ? segCanon_(x) : x; }
function pbpPick_(map, mk, seg){
  var c = pbpSeg_(seg), hops = 0;
  while (c && hops++ < 4){
    var v = map[mk(c)];
    if (v !== undefined) return v;
    c = (typeof SEG_PARENT !== 'undefined') ? SEG_PARENT[c] : null;
  }
  return undefined;
}
var PBPData = (function(){
  var _c = null;
  function get(){
    if (_c) return _c;
    var sv = sheetVals_('data_streaks'), sh = headerIndex_(sv[0] || []), sMap = {};
    for (var i = 1; i < sv.length; i++){ var r = sv[i];
      if (!r[sh['segment']]) continue;
      var o = {}; for (var nm in sh) o[nm] = r[sh[nm]];
      sMap[[pbpSeg_(r[sh['segment']]), r[sh['payer_flag']]].join('|')] = o; }
    var iv = sheetVals_('data_event_inst'), ih = headerIndex_(iv[0] || []), iMap = {};
    for (var j = 1; j < iv.length; j++){ var w = iv[j];
      if (!w[ih['event_name']]) continue;
      var o2 = {}; for (var nm2 in ih) o2[nm2] = w[ih[nm2]];
      iMap[[w[ih['event_name']], pbpSeg_(w[ih['segment']]), w[ih['payer_flag']]].join('|')] = o2; }
    function meanCurve(name){
      var v = sheetVals_(name);
      if (!v.length) return {};
      var h = headerIndex_(v[0]), m = {};
      for (var k = 1; k < v.length; k++){ var row = v[k], ev = row[h['event_name']];
        if (!ev) continue;
        var key = [ev, pbpSeg_(row[h['segment']]), row[h['payer_flag']]].join('|');
        (m[key] = m[key] || []).push({ day: num(row[h['event_day']]), share: num(row[h['cum_token_share_mean']]) }); }
      for (var kk in m) m[kk].sort(function(x,y){ return x.day - y.day; });
      return m;
    }
    _c = { s: sMap, i: iMap, a: meanCurve('data_event_accrual'), k: meanCurve('data_event_kite_accrual') };
    return _c;
  }
  return {
    // D94: canonical segment keys; a row the pull lacks for a split-out segment is its parent's
    streaks: function(seg, payer){ return pbpPick_(get().s, function(c){ return [c, payer].join('|'); }, seg) || null; },
    inst: function(ev, seg, payer){ return pbpPick_(get().i, function(c){ return [ev, c, payer].join('|'); }, seg) || null; },
    // absolute cumulative-share interpolator raw(d): 0 at 0, curve through measured days,
    // capped at the curve max (shortened instances scale down; we never extrapolate up).
    shareFn: function(ev, seg, payer, kite){
      var m = kite ? get().k : get().a;
      var curve = pbpPick_(m, function(c){ return [ev, c, payer].join('|'); }, seg) || [];
      if (!curve.length) return function(d){ return d > 0 ? 1 : 0; };
      var maxShare = curve[curve.length-1].share || 1;
      return function(d){
        if (d <= 0) return 0;
        var prev = { day: 0, share: 0 };
        for (var i = 0; i < curve.length; i++){
          if (d <= curve[i].day){
            var A = prev, B = curve[i];
            return (A.share + (B.share - A.share) * (d - A.day) / Math.max(1e-9, B.day - A.day)) / maxShare;
          }
          prev = curve[i];
        }
        return 1;
      };
    },
    reset: function(){ _c = null; }
  };
})();

// ============================== RNG / FORMATTING =============================================
function mulberry32_(seed){
  var t = seed >>> 0;
  return function(){
    t = (t + 0x6D2B79F5) >>> 0;
    var x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function pbpHash_(s){
  var h = 2166136261;
  s = String(s);
  for (var i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mixSeed_(a){
  return pbpHash_([a.cal, a.day, a.seg, a.payer, a.luck, a.seed].join('|'));
}
function fmtBundle_(rew, sheetNames){
  var parts = [];
  for (var r in rew){
    if (!num(rew[r])) continue;
    parts.push((sheetNames ? pbpResName_(r) : (PBP_RES_DISPLAY[r] || r)) + ': ' + Math.round(num(rew[r])*100)/100);
  }
  return '{' + parts.join(', ') + '}';
}
function pbpBundle_(rew){ return fmtBundle_(rew, true); }

// ============================== v4 INTEGRATION ================================================
// Register the play-by-play's data sheets with v4's edit watch (guarded: the array exists only when
// EcoGainsSim_v4.gs is present, which is a hard requirement anyway).
// D120: the SHEET is no longer on REFRESH_SHEETS. It holds values written by the menu run, not ECOGAINS_
// formulas, and refreshSims_ heals a formula its snapshot remembers into any empty cell - the v6 sheet's
// A23 (=ECOGAINS_PBP_EVENTS) would come back inside the new layout's profile block on every refresh.
try {
  if (typeof REFRESH_WATCH !== 'undefined'){
    ['data_streaks','data_event_inst'].forEach(function(n){
      if (REFRESH_WATCH.indexOf(n) === -1) REFRESH_WATCH.push(n);
    });
  }
} catch(e){}
