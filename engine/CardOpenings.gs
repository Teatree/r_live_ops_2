/************************************************************************************************
 * CardOpenings.gs — card-collection (pack opening) simulator.
 * ---------------------------------------------------------------------------------------------
 * REQUIRES EcoGainsSim_v4.gs + EcoGainsSim_Daily.gs in the same project (uses Context, RESOURCES,
 * PACK_RES, SEG_TO_GAINS, num, sheetVals_, DAILY_DAYS, dailyPacksFor_).
 *
 * REWIRED 2026-08-03 (D19). What changed:
 *   - Pack ACQUISITION no longer comes from the 'EcoPackGains' sheet (deleted): its per-source
 *     rate table and hardcoded '1/0/0/1...' schedule strings were a parallel universe that never
 *     saw the redesigned calendar. Packs now come from dailyPacksFor_() — the same engine path
 *     that renders EcoGainsSim_Daily — priced off the _v2 reward ladders against cal_new.
 *   - Player archetypes no longer come from 'PlayerBehavior' (deleted): the sim runs a real
 *     (segment x payer) pair from data_seg_beh, selected in Col_Cards_Daily.
 *   - Season length is the engine's 33-day calendar window, not a 29-entry attendance array.
 *   - The draw is COUNT-PROPORTIONAL over the snap pool. The old per-pack rarity-probability grid
 *     is gone: it multiplied the pool counts, so rarity was applied twice. Pack tier now differs
 *     only by Cards/Open and the (newly implemented) pity table.
 *   - Chest buying reads the PackConfig CHEST PURCHASING panel (min stars / urgency ramp) instead
 *     of a hardcoded 0.85-of-season greedy sweep.
 *   - onOpen() REMOVED: it collided with EcoGainsSim_v4.gs's onOpen in the shared global
 *     namespace (one silently overrode the other). The menu item lives in that file now.
 *
 *  Stage 1 — acquisition: per-day expected packs per tier per source, on cal_new, for the
 *            selected segment x payer. Fractional expectations are accumulated into whole packs;
 *            the trailing fraction is resolved by a SEEDED Bernoulli so the granted count is
 *            unbiased (the old code always rounded the remainder UP, inflating every source).
 *  Stage 2 — opening: draw cards per pack (without replacement), classify new/dupe, accrue stars.
 *  Pity:     ONE mechanism, counted ACROSS envelopes of the same tier (Ville, Sep 2026; confirmed
 *            as the client's rule by the user 2026-10-06 — "the pity system applies not within the
 *            envelope"). The two earlier mechanisms (a per-slot rarity counter that reset on every
 *            pack open, and a code-side dry-streak counter) are GONE, not disabled: the client has
 *            no equivalent of either.
 *              * ONE COUNTER PER PACK TIER, surviving between opens. It escalates each time an
 *                envelope of that tier yields ZERO new cards, and resets to 0 the moment one yields
 *                any new card (also on album advance, for the tier being opened).
 *              * `PityProbabilities` from PACK PITY CONFIG is indexed BY THAT COUNTER:
 *                [0, 0.33, 0.66, 1.0] = "no help on the first blank envelope of this tier; 33%
 *                after one, 66% after two, GUARANTEED after three". Entries past the end reuse the
 *                last value, so a table can be shorter than a dry streak.
 *              * The roll happens on the LAST SLOT ONLY, and only if the envelope has produced no
 *                new card yet — or, with PityForceHighestRarity TRUE, no new card of the highest
 *                rarity the envelope is weighted for. On success the slot draws a NEW card of a
 *                target rarity, excluding cards already in this envelope.
 *              * Targets: TRUE  -> the highest rarity that the envelope is weighted for AND still
 *                                  has copies (an exhausted top tier falls back a step rather than
 *                                  making the pity unsatisfiable).
 *                         FALSE -> every rarity the envelope is weighted for that still has copies,
 *                                  so the pity is "a new card" rather than "a rare card".
 *                Keyed by rarity NAME, which is what the draw filter looks up (the received code
 *                keyed the FALSE branch by rank NUMBER, so the 4-star table — the only non-trivial
 *                FALSE table — could never match and the whole branch was dead; fixed 2026-10-06).
 *  Chests:   once day >= Urgency Start Day and balance >= Min Stars, each triggering pack rolls
 *            the urgency probability (linear ramp from 0 at Urgency Start Day to End-of-Season
 *            Buy Probability on the final day); on success the player buys the most expensive
 *            affordable chest and opens its reward pack. Repeats while the roll keeps passing.
 *  Rewards:  Set completions (per album) and Album completions append reward info to the Note
 *            column AND are totalled as ECO GAINS (2026-08-21) into the SIMULATION TALLY, per
 *            source, so the collection feature's contribution to the economy is a number rather
 *            than only note text. Sourced from the PackConfig SET REWARDS / ALBUM REWARDS blocks. If a Set and
 *            an Album complete on the same pack the two blocks are separated by ` ====== `.
 *            Cumulative packs opened per star tier are shown with each Set completion (never
 *            reset). An album index beyond the defined rows reuses the last row (loops).
 *
 * SHEET CONTRACT — every PackConfig block is located by its column-A LABEL at run time, so the
 * sheet can be re-ordered or grown without touching this file. Blocks read:
 *   SEASON BASICS · RARITY DEFINITIONS · SNAP POOL · PACK DEFINITIONS · PACK PITY CONFIG
 *   STAR CHEST COSTS & REWARDS · CHEST PURCHASING · SET REWARDS · ALBUM REWARDS
 * (builders/_build_packconfig.py generates the sheet — never hand-edit it.)
 *
 * Col_Cards_Daily inputs:  B2 = segment ('0-9'…'100+', 'A. 0')   D2 = payer (NONPAYER|PAYER)
 *                    G2 = seed (blank -> generated and written back, so a run is reproducible)
 ************************************************************************************************/

// Build stamp. Read back by ECOGAINS_BUILD() so "is the pasted code current?"
// is answerable from the sheet instead of from memory.
var CARDSIM_BUILD = 'CardOpenings.gs     D127 2026-12-23';


var SHEET_SIM   = 'Col_Cards_Daily';   // renamed from 'SimOutput' 2026-08-18
var SHEET_PACK  = 'PackConfig';
var SHEET_ALBUM = 'AlbumConfig';

// ---- the REDESIGN's card configs (D79, 2026-10-30) ---------------------------------------------
// The card sim read PackConfig / AlbumConfig only, so PackConfig_v2 and AlbumConfig_v2 moved no
// number (flagged since D67). The simulated side - both menu runs, the card cloud, the simulated half
// of the Col - Sets / Col - Albums rows - now reads the _v2 sheet when the workbook has one, exactly
// like every other source reads its _v2 ladder; the anchor side (D67's cal_curr batch, _baseSide)
// keeps the base sheet, so identical sheets still give identical batches. A missing _v2 sheet falls
// back to the base. CARD_V2_CONFIGS = false restores the base-only read.
var CARD_V2_CONFIGS = true;
function cardSheet_(base){
  if (!CARD_V2_CONFIGS || (typeof _baseSide !== 'undefined' && _baseSide)) return base;
  var v2 = base + '_v2';
  return (sheetVals_(v2) || []).length ? v2 : base;
}

var SIM_SEG_CELL   = 'B2';
var SIM_PAYER_CELL = 'D2';
var SIM_SEED_CELL  = 'G2';

var OUT_START_ROW    = 57;                 // first row of the day-by-day pack log
var TOTALS_FIRST_ROW = 6;                  // running-totals block: one row per calendar day
var TOTALS_BLOCK_DAYS = 33;                // D74c: day rows the block holds (the 33-day grid)
var TALLY_FIRST_ROW  = 42;                 // SIMULATION TALLY value column (B)
// COLLECTION ECO GAINS block: labels in column D, values in column E, four rows from this one.
// Beside the tally, not below it - the tally starts at row 42 and the pack log's bar is at row 55,
// so appending rows there would run the two blocks into each other.
var REWARD_TALLY_ROW = 42;
var REWARD_TALLY_COL = 4;                  // D = labels, E = values
var ALBUM_NAMES_POOL = ['Main', 'Super', 'Ultra', 'Mythic', 'Legendary'];

// Column order of the day-by-day pack log. THE ENGINE OWNS THIS, not the sheet: Col_Cards_Daily's header
// row is written by builders/_build_simoutput.py and lags behind until the sheet is re-imported, so
// anything deriving indices from the live header reads a stale layout. openPack builds its row from
// this list and harness/_mock_cards.js reads its indices from it — one definition, no drift.
// 'Source_Detail' added 2026-08-18: the ladder row a pack came from (rank / milestone / NS round).
// 'ToF_Ticket_gains' added 2026-09-02 (the name Garry had already typed on the live sheet): the
// Mighty Doors entry currency this player has been paid by EVERY other source, counted from day 1
// to the row's day. It is a RUNNING TOTAL of tickets RECEIVED, not a balance - the ToF sim spends
// them on runs and this column never subtracts.
//
// WHOLE TICKETS (2026-09-03). It first shipped as the raw expectation and read 0.437, 1.087,
// 1.412 - fractions of an entry ticket, on a sheet whose entire purpose is ONE player's actual
// season. Nobody is handed 0.437 of a ticket. The gains engine is right to work in expectations
// (it prices a whole segment), but this log is a ledger, so the expectation is resolved into
// discrete grants exactly the way pack counts already are: carry the fractional remainder forward
// day by day, pay a ticket each time it crosses 1, and settle the trailing fraction with one
// seeded Bernoulli at the end. The season total is unbiased - averaged over seeds it equals the
// expectation - and any single run shows integers. The undiscretised number still exists on the
// ToF sheet's RUN block ('Tickets earned'), which is where a per-segment average belongs.
var LOG_COLS = ['Day', 'Pack', 'Source', 'Source_Detail', 'Album', 'Cards Drawn', 'New', 'Dupes',
                'Stars Balance', 'Note', 'ToF_Ticket_gains'];
// Album/set grids live to the RIGHT of the pack log. The scan starts at the FIRST column past the
// log and runs wide, rather than assuming an exact offset: the builder leaves one spacer column
// (grids at L) but a hand-arranged sheet may butt them straight against the log (grids at K), and a
// scan starting at L silently finds no anchors there, paints nothing, and leaves whatever stale
// grid was on the sheet. Starting at LOG_COLS.length + 1 covers both and still cannot overlap the
// log, which ends at LOG_COLS.length.
// ONE definition of where the grid block starts, shared with builders/_build_simoutput.py
// (GRID_C0 = len(LOG_HDRS) + GRID_COL_OFFSET). They drifted once already: the engine's self-heal
// wrote at K while the builder wrote at L, which would have left two label blocks in the scan range
// and made the anchors ambiguous. Keep the two in step.
var GRID_COL_OFFSET = 2;
function gridCol_(){ return LOG_COLS.length + GRID_COL_OFFSET; }
// The SCAN still starts one column earlier than the block, so a legacy sheet whose grids butt
// straight against the log is still found rather than silently ignored.
function gridScanRange_(){
  return colLetter_(LOG_COLS.length + 1) + '55:' + colLetter_(LOG_COLS.length + 20) + '260';   // 3 albums of up to 16 sets
}
function colLetter_(n){
  var s = '';
  while (n > 0){ var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}
// Grid shape. 3x3 is only the DEFAULT: the real shape is derived from PackConfig 'Cards per Set' so
// raising that value cannot make the painter index past the end of a hardcoded 3-row array.
var GRID_DIM        = 3;
function gridShape_(cardsPerSet){
  var n = Math.max(1, Math.round(cardsPerSet || GRID_DIM * GRID_DIM));
  var w = Math.ceil(Math.sqrt(n));
  return { w: w, h: Math.ceil(n / w) };
}

// PackConfig block labels (column A). Order matters only for bounding a block's scan.
var PC_BLOCKS = ['SEASON BASICS', 'RARITY DEFINITIONS', 'SNAP POOL', 'PACK DEFINITIONS',
                 'PACK PITY CONFIG', 'STAR CHEST COSTS & REWARDS', 'CHEST PURCHASING',
                 'SET REWARDS', 'ALBUM REWARDS', 'ALBUM SET SKEW'];

// Reward columns of the SET/ALBUM REWARDS blocks — the 21-column block every config sheet in the
// workbook shares (Coins .. 6-star Dly). row[0] is the ID; row[1..21] are these, in order.
var REWARD_COLUMNS = [
  { col: 1,  name: 'Coins' },            { col: 2,  name: 'SPT' },
  { col: 3,  name: 'SPT x2' },           { col: 4,  name: 'Red' },
  { col: 5,  name: 'Chuck' },            { col: 6,  name: 'Bomb' },
  { col: 7,  name: 'Slingshot' },        { col: 8,  name: 'Shuffle' },
  { col: 9,  name: 'Comet' },            { col: 10, name: 'Unlimited Lives' },
  { col: 11, name: 'Unlimited Red' },    { col: 12, name: 'Unlimited Chuck' },
  { col: 13, name: 'Unlimited Bomb' },   { col: 14, name: 'COOP Token' },
  { col: 15, name: 'Avatar' },           { col: 16, name: '1-star Dly' },
  { col: 17, name: '2-star Dly' },       { col: 18, name: '3-star Dly' },
  { col: 19, name: '4-star Dly' },       { col: 20, name: '5-star Dly' },
  { col: 21, name: '6-star Dly' }
];

// How many rarity slots a RarityWeights row carries: one per rarity in the catalog (1★..6★).
// The two-stage draw indexes weights by rarityRank, so this is also the width of the override
// vector drawOneDualRandom builds and the ceiling its upward exhaustion scan stops at.
var RARITY_WEIGHT_SLOTS = 6;

// A RarityWeights row that means "no preference" - every rarity weighted 1, so the draw is decided
// by the pool composition alone. The fallback when the sheet has no RarityWeights column at all.
function flatRarityWeights_(){
  var w = [];
  for (var i = 0; i < RARITY_WEIGHT_SLOTS; i++) w.push(1);
  return w;
}

// Hard stop for the end-of-season chest spend-down. The cascade (buy -> open -> duplicates ->
// stars -> buy) terminates whenever a chest costs more stars than its pack returns in duplicates,
// which is true of every sane configuration; the guard exists so a configuration where it is NOT
// true says so in the log instead of hanging the simulation.
var CHEST_SWEEP_MAX = 200;
// The end-of-season spend-down itself. false restores the pre-2026-09-09 behaviour exactly: chests
// are bought only through the Min Stars + urgency-ramp rules, and whatever is left at the end stays
// unspent. Kept as a switch because those two rules are still the IN-SEASON model and are gated as
// such - the sweep is an explicit exception to both, not a replacement for them.
var CHEST_SWEEP = true;

// --- Chapter (set) weight multipliers ----------------------------------
// Per-card draw multipliers indexed by set number (1-based: index 0 = Set 1). During each draw a
// card's effective weight = poolCount x chapterMult. (The per-card rarity weight was REMOVED
// 2026-08-03 — it was the second rarity multiplier the user asked to eliminate; rarity now enters
// only through how many copies of each card sit in the pool.)
//
//   beforeCompleted : multiplier while that set is still in progress in the current album
//   afterCompleted  : multiplier once that set has been completed in the current album
//
// State source: `setsCompletedInAlbum` (resets on album advance), so chapter weighting resets per
// album. Out-of-range / missing / non-finite / negative entries default to 1.0.
//
// AUTHORED ON THE SHEET: `beforeCompleted` below is only the FALLBACK. The live weights come from
// PackConfig's 'ALBUM SET SKEW' block (one row per album, one 'SET #n' column per set), read by
// loadPackConfig_ into cfg.albumSetSkew and applied in chapterMultFor. The block was ignored until
// 2026-08-25 — a 900 typed on the sheet was inert and the run silently used these constants.
// `afterCompleted` stays in code: the sheet has no before/after dimension to author.
var CHAPTER_WEIGHTS = {
  beforeCompleted: [3.0, 2.5, 2.0, 1.5, 1.2, 1.0, 0.8, 0.6],
  afterCompleted:  [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]
};

// -----------------------------------------------------------------------

function mulberry32(seed) {
  return function() {
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// '3-star Pack' / '3-star Dly' / '3-star' -> '3-star Pack' (the RESOURCES / PACK_RES spelling).
function normalizePackKey(name) {
  var m = String(name).match(/^(\d+)[-\s]*star/i);
  return m ? m[1] + '-star Pack' : String(name).trim();
}

function getTier(key) {
    var tierMatch = key.match(/^(\d+)-star/);
      if (tierMatch){
        return Number(tierMatch[1]);
      }

    return 0;
}

// ============================== PackConfig reader ============================================
// Every block is found by scanning column A for its label; the block's rows are everything
// between it and the NEXT block label, filtered by a predicate. Note/annotation rows therefore
// cost nothing and row numbers are never load-bearing.
function loadPackConfig_(){
  var packSheet = cardSheet_(SHEET_PACK);                // D79: PackConfig_v2 on the redesign side
  var v = sheetVals_(packSheet);
  if (!v.length) throw new Error("Sheet '" + packSheet + "' is missing or empty.");

  // Block labels are matched EXACT FIRST, then by prefix at a word boundary (2026-09-01).
  // The sheet's chest panel had been hand-renamed 'CHEST PURCHASING (SIM CONTROLS)' while this
  // file still looked for exactly 'CHEST PURCHASING'. Three things then broke at once, silently:
  //   * the panel was never found, so buyMinStars/buyStartDay/buyEndProb came back undefined and
  //     degraded to minStars=Infinity / endProb=0 - NO CHEST WAS EVER BOUGHT in a live run, so
  //     'Stars Spent on Chests' and the star balance were structurally wrong, not merely zero;
  //   * with no label to bound it, the STAR CHEST block ran on past its own rows and swallowed the
  //     three purchasing parameters as if they were chests ('Min Stars to Consider Buying' priced
  //     at 250 stars, reward pack 'no purchase below this star balance');
  //   * neither failure raised anything - the run just quietly stopped buying.
  // A trailing parenthetical or dash on a block heading is a normal thing for a designer to add, so
  // the reader tolerates it. The boundary check keeps it honest: the character after the label must
  // be non-alphanumeric, so 'SET REWARDS' cannot match a hypothetical 'SET REWARDSX'. Exact wins
  // wherever both exist, and a prefix resolution is LOGGED so the drift stays visible.
  var WORD_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  function labelBoundaryOk_(cell, label){
    if (cell.length === label.length) return true;
    return WORD_CHARS.indexOf(cell.charAt(label.length)) < 0;
  }
  var _labelRowMemo = {};
  function labelRow(label){
    if (_labelRowMemo[label] !== undefined) return _labelRowMemo[label];
    var r, cell, hit = -1;
    for (r = 0; r < v.length; r++)
      if (String(v[r][0]).trim() === label){ hit = r; break; }
    if (hit < 0){
      for (r = 0; r < v.length; r++){
        cell = String(v[r][0]).trim();
        if (cell.length > label.length && cell.indexOf(label) === 0 &&
            labelBoundaryOk_(cell, label)){
          Logger.log('PackConfig block "' + label + '" matched by prefix on "' + cell +
                     '" (row ' + (r + 1) + ') - the sheet heading has been renamed. Harmless, ' +
                     'but rename it back or update PC_BLOCKS to keep the two in step.');
          hit = r;
          break;
        }
      }
    }
    _labelRowMemo[label] = hit;
    return hit;
  }
  // rows of a block, filtered by `keep(row)`. Bounded by the next block label so a runaway
  // predicate can never swallow the rest of the sheet.
  function blockRows(label, keep){
    var b = labelRow(label);
    if (b < 0) return [];
    var end = v.length;
    for (var i = 0; i < PC_BLOCKS.length; i++){
      var o = labelRow(PC_BLOCKS[i]);
      if (o > b && o < end) end = o;
    }
    var out = [];
    for (var r = b + 1; r < end; r++) if (keep(v[r])) out.push(v[r]);
    return out;
  }
  function isNum(x){ return x !== '' && x != null && isFinite(parseFloat(x)); }
  // a label -> value panel (col A label, col B value)
  function panel(label){
    var m = {};
    blockRows(label, function(row){ return String(row[0]).trim() !== '' && isNum(row[1]); })
      .forEach(function(row){ m[String(row[0]).trim()] = num(row[1]); });
    return m;
  }

  var basics = panel('SEASON BASICS');

  // rarity order, low -> high, from the RARITY DEFINITIONS block; also stars paid per duplicate
  var rarityOrder = [], starsOnDupe = {};
  blockRows('RARITY DEFINITIONS', function(row){ return String(row[0]).trim() !== '' && isNum(row[1]); })
    .forEach(function(row){
      var name = String(row[0]).trim();
      rarityOrder.push(name);
      starsOnDupe[name] = num(row[1]);
    });

  // SNAP POOL — the authoritative pool. 'TOTAL' and note rows are excluded by requiring the col-A
  // value to be a defined rarity.
  var validRarity = {};
  rarityOrder.forEach(function(x){ validRarity[x] = true; });
  var qtyByRarity = {};
  blockRows('SNAP POOL', function(row){ return validRarity[String(row[0]).trim()] && isNum(row[1]); })
    .forEach(function(row){ qtyByRarity[String(row[0]).trim()] = num(row[1]); });
  // D127: 'Copies' (per card), found by its header - what the pool is rebuilt from when 'Qty Count' was
  // computed for another catalog (cardPoolQty_). No such column -> {} -> Qty Count as typed.
  var copiesByRarity = {};
  (function(){
    var b = labelRow('SNAP POOL'), cc = -1;
    for (var r = b + 1; b >= 0 && r < Math.min(v.length, b + 4) && cc < 0; r++)
      for (var c = 1; c < (v[r] || []).length; c++)
        if (String(v[r][c] == null ? '' : v[r][c]).trim().toLowerCase() === 'copies'){ cc = c; break; }
    if (cc < 0) return;
    blockRows('SNAP POOL', function(row){ return validRarity[String(row[0]).trim()] && isNum(row[cc]); })
      .forEach(function(row){ copiesByRarity[String(row[0]).trim()] = num(row[cc]); });
  })();

  var isPackRow = function(row){ return /^\d+[-\s]*star/i.test(String(row[0]).trim()); };

  var cardsPerOpen = {};
  blockRows('PACK DEFINITIONS', function(row){ return isPackRow(row) && isNum(row[1]); })
    .forEach(function(row){ cardsPerOpen[normalizePackKey(row[0])] = Math.round(num(row[1])); });

  // PER-PACK GUARANTEES, columns C and D of the same PACK DEFINITIONS row (2026-09-09):
  //   GuaranteedMinRarity  the pack must contain at least one card of AT LEAST this rarity, given
  //                        as a 1-based INDEX INTO RARITY DEFINITIONS (1 = the first rarity row,
  //                        6 = the last). Stored here as a 0-based rank to match `rarityRank`,
  //                        which is the index into cfg.rarityOrder. 0 on the sheet -> -1 -> off.
  //   GuaranteedNewSnap    the pack must contain at least this many cards the player does not
  //                        already own. 0 -> off.
  // Both default to 0, so a PackConfig written before these columns existed - or one whose C/D
  // cells are blank - behaves exactly as it did. num('') is 0, which is the off value, so no
  // isNum() guard is wanted here: requiring a number would drop the whole row.
  var guarantees = {};
  blockRows('PACK DEFINITIONS', function(row){ return isPackRow(row) && isNum(row[1]); })
    .forEach(function(row){
      var minRarity = Math.round(num(row[2])), newSnap = Math.round(num(row[3]));
      guarantees[normalizePackKey(row[0])] = {
        minRank: (minRarity > 0) ? minRarity - 1 : -1,
        newSnap: (newSnap > 0) ? newSnap : 0
      };
    });

  // VILLE - RarityWeights, read from the pack definitions part of the sheet
  //
  // GUARD (2026-10-06, review finding C5). A sheet with no RarityWeights column - every PackConfig
  // before 2026-09-15, and anything builders/_build_packconfig.py emits until it learns the column -
  // yields an EMPTY weights array here. An empty array is not "no preference": drawOneDualRandom
  // multiplies every rarity by `weights[rank] || 0`, finds nothing drawable, and the exhaustion
  // fallback then hands out the lowest rarity that still has stock. Album completion reads 0% in 8
  // of the 10 cells and looks like a balancing result rather than a missing column (measured:
  // 33 unique cards per 100+ PAYER against 79 with the weights).
  // Absent/blank -> FLAT weights, which is exactly the pre-weights behaviour (rarity is then a pool
  // property alone), and say so in the log. A sheet that authors a zero row still gets the zero row:
  // only a MISSING number is replaced.
  var tierRarityWeights = [], flatWeightTiers = [];

  blockRows('PACK DEFINITIONS', isPackRow).forEach(function(row){
    var weights = String(row[4] || '').replace(/[\[\]]/g, '').split(',')
      .map(function(s){ return parseFloat(s); })
      .filter(function(x){ return isFinite(x); });

    var tier = getTier(row[0]);
    if (!weights.length){
      weights = flatRarityWeights_();
      flatWeightTiers.push(tier);
    }
    tierRarityWeights[tier] = weights;
  });
  if (flatWeightTiers.length)
    Logger.log('PackConfig PACK DEFINITIONS has no RarityWeights for tier(s) ' +
               flatWeightTiers.join(', ') + ' - falling back to FLAT weights (' +
               flatRarityWeights_().join(', ') + '), i.e. rarity decided by the pool alone, as it ' +
               'was before 2026-09-15. Author column E to weight rarity per envelope tier.');


  // PACK PITY CONFIG: 'PityProbabilities' is a bracketed list, one entry per card slot.
  var pity = {};
  blockRows('PACK PITY CONFIG', isPackRow).forEach(function(row){
    var probs = String(row[1] || '').replace(/[\[\]]/g, '').split(',')
      .map(function(s){ return parseFloat(s); })
      .filter(function(x){ return isFinite(x); });
    var force = String(row[2]).trim().toUpperCase();
    pity[normalizePackKey(row[0])] = {
      probs: probs.length ? probs : [0],
      forceHighest: (force === 'TRUE' || force === 'YES' || force === '1')
    };
  });


  var chests = blockRows('STAR CHEST COSTS & REWARDS', function(row){
      return String(row[0]).trim() !== '' && isNum(row[1]) && num(row[1]) > 0 &&
             String(row[2]).trim() !== '';
    })
    .map(function(row){ return { tier: String(row[0]).trim(), cost: num(row[1]),
                                 rewardPack: normalizePackKey(row[2]) }; })
    .sort(function(a, b){ return b.cost - a.cost; });

  var buy = panel('CHEST PURCHASING');
  // Degrading to "never buy" is deliberate (see minStars/startDay/endProb below), but it must not
  // be silent: a run with no chest purchases looks exactly like a run where the panel went missing.
  if (!Object.keys(buy).length)
    Logger.log('PackConfig has no readable CHEST PURCHASING panel - no chest will be bought, ' +
               'so Stars Spent stays 0 and the star balance only ever rises. Check the block ' +
               'heading in column A.');

  function rewardTable(label){
    var map = {}, order = [];
    // D127: a row named 'Set 9' / 'Album 2' counts whatever its Coins cell holds - a new row with Coins left
    // blank used to be dropped, and the set then paid nothing without a word. 'Set #9' and 'set 9' are 'Set 9'.
    var idRe = /^(set|album)\s*#?\s*(\d+)(.*)$/i;
    blockRows(label, function(row){
      var id0 = String(row[0]).trim();
      return id0 !== '' && (isNum(row[1]) || idRe.test(id0));
    })
      .forEach(function(row){
        var id = String(row[0]).trim(), rew = {}, m = idRe.exec(id);
        if (m) id = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() + ' ' + Number(m[2]) + m[3];
        REWARD_COLUMNS.forEach(function(rc){ rew[rc.name] = num(row[rc.col]); });
        map[id] = rew;
        order.push(id);
      });
    return { map: map, order: order };
  }

  // ALBUM SET SKEW: one row per ALBUM (col A 'Album 1', 'Album 2', ...), one column per set,
  // located by its 'SET #n' header rather than by position — so the sheet can grow a column or
  // re-order without silently re-assigning every weight. Read into a dense array indexed by
  // set-1, blanks defaulting to 1.0 (NEUTRAL, not "skip"): an earlier reader dropped empty cells
  // with `continue`, which shifted every later set one place left the moment one cell was blank.
  // Absent block -> [] -> chapterMultFor falls back to the CHAPTER_WEIGHTS constant, so older
  // PackConfig sheets keep working unchanged.
  var albumSetSkew = [];
  (function(){
    var b = labelRow('ALBUM SET SKEW');
    if (b < 0) return;
    var setCol = {}, maxSet = 0;                       // 'SET #n' header -> column index
    for (var r = b + 1; r < v.length; r++){
      var row = v[r] || [], hit = false;
      for (var c = 1; c < row.length; c++){
        var m = /^SET\s*#?\s*(\d+)$/i.exec(String(row[c]).trim());
        if (!m) continue;
        hit = true;
        var n = Number(m[1]);
        if (setCol[n] == null){ setCol[n] = c; if (n > maxSet) maxSet = n; }
      }
      if (hit) break;
      if (/^album\s*\d+/i.test(String(row[0]).trim())) break;   // rows started; no header found
    }
    if (!maxSet) return;                               // header row absent -> leave the fallback
    blockRows('ALBUM SET SKEW', function(row){ return /^album\s*\d+/i.test(String(row[0]).trim()); })
      .forEach(function(row){
        var w = [];
        for (var s = 1; s <= maxSet; s++){
          var raw = (setCol[s] != null) ? row[setCol[s]] : '';
          var x = parseFloat(String(raw).trim());
          w.push((isFinite(x) && x >= 0) ? x : 1.0);   // blank / junk / negative -> neutral
        }
        albumSetSkew.push(w);
      });
  })();

  var cardsPerSet = Math.round(basics['Cards per Set'] || 0);
  var albumCount  = Math.round(basics['Album Count (before loop)'] || 0);
  if (!(cardsPerSet > 0)) throw new Error("PackConfig 'Cards per Set' is missing or <= 0.");
  if (!(albumCount > 0))  throw new Error("PackConfig 'Album Count (before loop)' is missing or <= 0.");
  if (!rarityOrder.length) throw new Error('PackConfig RARITY DEFINITIONS block is empty.');
  if (!Object.keys(cardsPerOpen).length) throw new Error('PackConfig PACK DEFINITIONS block is empty.');

  var albumNames = [];
  for (var i = 0; i < albumCount; i++) albumNames.push(ALBUM_NAMES_POOL[i] || ('Album ' + (i + 1)));

  return {
    cardsPerSet: cardsPerSet, albumCount: albumCount, albumNames: albumNames,
    rarityOrder: rarityOrder, starsOnDupe: starsOnDupe, qtyByRarity: qtyByRarity,
    copiesByRarity: copiesByRarity, sheetName: packSheet,
    panelSets: basics['Number of Sets'], panelCards: basics['Total Cards per Season'],
    cardsPerOpen: cardsPerOpen, guarantees: guarantees, pity: pity, chests: chests,
    buyMinStars:  buy['Min Stars to Consider Buying'],
    buyStartDay:  buy['Urgency Start Day'],
    buyEndProb:   buy['End-of-Season Buy Probability'],
    setRewards:   rewardTable('SET REWARDS'),
    albumRewards: rewardTable('ALBUM REWARDS'),
    albumSetSkew: albumSetSkew,
    tierRarityWeights: tierRarityWeights,
    // Pack tiers that got FLAT weights because the sheet has no RarityWeights for them. Surfaced
    // in both menu runs' toasts: a silent fallback here multiplies album completion by 2-4x
    // (measured 2026-10-06: 20-39 PAYER 17% -> 46%), which on the sheet looks like a config result.
    flatWeightTiers: flatWeightTiers
  };
}

// ============================== formatting helpers ===========================================
function formatRewards_(rewards) {
  if (!rewards) return '(no rewards defined)';
  var parts = [];
  REWARD_COLUMNS.forEach(function(rc){
    var v = rewards[rc.name];
    if (v && v > 0) parts.push(rc.name + ': ' + v);
  });
  return parts.length ? parts.join(', ') : '(none)';
}
function getAlbumReward_(tbl, albumNum) {
  var id = 'Album ' + albumNum;
  if (tbl.map[id]) return tbl.map[id];
  if (!tbl.order.length) return null;
  return tbl.map[tbl.order[tbl.order.length - 1]];     // beyond the table -> last row loops
}
// Tiers come from whatever PACK DEFINITIONS authors, NOT from a fixed 1..6 sweep: the season can
// ship five tiers (or seven) and this line has to follow the sheet rather than pin the count.
function formatPacksOpened_(packsOpenedByTier) {
  var tiers = [];
  for (var k in packsOpenedByTier) if (num(packsOpenedByTier[k]) > 0) tiers.push(Number(k));
  tiers.sort(function(a, b){ return a - b; });
  var parts = tiers.map(function(t){ return t + '★: ' + packsOpenedByTier[t]; });
  return parts.length ? parts.join(', ') : '(none)';
}

// ============================== main =========================================================
// Every function this file needs from its companions, and which file each lives in. All .gs files
// in an Apps Script project share one namespace, so a companion that was not re-pasted fails at the
// moment of use with a bare "X is not defined" that names no file. Checked up front instead, so the
// message says exactly which file to paste.
var CARD_SIM_COMPANIONS = [
  ['Context',         'EcoGainsSim_v4.gs'],
  ['packRungs_',      'EcoGainsSim_v4.gs'],
  ['spPackTiers_',    'EcoGainsSim_v4.gs'],
  ['isWeekend_',      'EcoGainsSim_v4.gs'],
  ['packGrantPlan_',  'EcoGainsSim_Daily.gs'],
  ['DAILY_LASTDAY',   'EcoGainsSim_Daily.gs']
];
function requireCompanions_(){
  var missingBy = {};
  CARD_SIM_COMPANIONS.forEach(function(pair){
    var ok;
    try { ok = (eval('typeof ' + pair[0]) !== 'undefined'); } catch (e){ ok = false; }
    if (!ok) (missingBy[pair[1]] = missingBy[pair[1]] || []).push(pair[0]);
  });
  var files = Object.keys(missingBy);
  if (!files.length) return;
  throw new Error('CardOpenings.gs needs code that is not in this project yet. Re-paste ' +
    files.map(function(f){ return f + ' (missing: ' + missingBy[f].join(', ') + ')'; }).join(' and ') +
    ' from the repo, then run the sim again. All .gs files share one namespace, so a file that was ' +
    'not updated shows up only as a bare "not defined" at the point of use.');
}

// ============================== SHARED SEASON CORE (2026-09-01, D24) =========================
// SimulatePackOpenings was one 600-line function: sheet reads at the top, every piece of simulation
// state in closures, sheet writes at the bottom. Fine for one player, impossible for many - so the
// middle is split out here. THE SPLIT LINE IS SHEET ACCESS: nothing below touches SpreadsheetApp,
// and everything expensive is passed in rather than recomputed per player.
//
// There is exactly ONE copy of the season rules. The single-player run and the stochastic run both
// call runOneCardSeason_, so they cannot drift apart - which is the failure this project keeps
// hitting whenever the same value ends up living in two places.

// ---- D127 (2026-12-23): ANY NUMBER OF SETS --------------------------------------------------------
// A set is whatever the CARD CATALOG says it is: the season core, the grids, the play-by-play and the album run
// already took the sets from there. What did not follow a 9th set was the PACK side:
//   * SNAP POOL 'Qty Count' is a formula, Copies x the number of cards of the rarity - counted on the BASE
//     AlbumConfig (PackConfig_v2 points there too), over rows 3..74. Nine new cards on AlbumConfig_v2 therefore
//     left the pool at its old size and every card of the season shared fewer copies.
//   * a SET REWARDS row with a blank Coins cell was dropped, a catalog row with a blank name skipped.
// cardPoolQty_: a Qty Count that equals Copies x one of the two counts the sheet formula can hold (the base catalog,
// or this catalog's first 72 rows) is that formula, and becomes Copies x the cards THIS catalog has. Any other number
// was typed by hand and is used as typed. Same catalog on both sheets = the same pool to the copy.
// CARD_POOL_FOLLOWS_CATALOG = false reads Qty Count as it stands.
var CARD_POOL_FOLLOWS_CATALOG = true;
var CARD_FORMULA_ROWS = 72;                       // the sheet's own count: AlbumConfig!E3:E74
function cardPoolQty_(cfg, catalog, catalogData, notes){
  var out = {}, own = {}, first = {}, base = {};
  catalog.forEach(function(c){ own[c.rarity] = num(own[c.rarity]) + 1; });
  var count = function(rows, into){
    rows.slice(0, CARD_FORMULA_ROWS).forEach(function(r){
      var k = String((r || [])[4] == null ? '' : r[4]).trim();
      if (k) into[k] = num(into[k]) + 1;
    });
  };
  count(catalogData, first);
  count((sheetVals_(SHEET_ALBUM) || []).slice(2), base);
  var grown = [];
  for (var r in cfg.qtyByRarity){
    var q = num(cfg.qtyByRarity[r]), k = num((cfg.copiesByRarity || {})[r]);
    out[r] = q;
    if (!CARD_POOL_FOLLOWS_CATALOG || !(k > 0) || !(q > 0) || !(own[r] > 0)) continue;
    var want = k * own[r];
    if (Math.abs(q - want) < 1e-9) continue;
    if (Math.abs(q - k * num(base[r])) < 1e-9 || Math.abs(q - k * num(first[r])) < 1e-9){
      out[r] = want;
      grown.push(r + ' ' + q + ' -> ' + want);
    } else notes.push('SNAP POOL ' + r + ': Qty Count ' + q + ' is not Copies x cards (' + k + ' x ' + own[r] + ' = ' + want + '), used as typed');
  }
  for (var r2 in own)
    if (num(out[r2]) < own[r2]) notes.push('SNAP POOL ' + r2 + ' holds ' + num(out[r2]) + ' copies for ' + own[r2] +
      ' cards: at least one card has no copy, so its set and the album can hardly complete');
  if (grown.length) notes.push('the snap pool was sized on this catalog, Copies x cards (' + grown.join(', ') +
    '): the sheet\'s Qty Count still counts another card list');
  return out;
}
/** SET DETAIL VIEWS -> {card id: {name, rarity}}: rows whose third cell is a card id. */
function cardDetailViews_(rows){
  var out = {};
  (rows || []).forEach(function(r){
    var id = String((r || [])[2] == null ? '' : r[2]).trim();
    if (!/^CARD[_\s-]*\d/i.test(id) || /^CARD[_\s-]*\d/i.test(String(r[0] == null ? '' : r[0]).trim())) return;
    var ok = function(x){ var t = String(x == null ? '' : x).trim(); return (t && t.charAt(0) !== '#') ? t : ''; };
    out[id] = { name: ok(r[0]), rarity: ok(r[1]) };
  });
  return out;
}
/** What the two sheets do not agree on about the sets; the CARD CATALOG is what is played. */
function cardSetNotes_(cfg, cardKeysBySet, totalUnique, notes){
  var sets = Object.keys(cardKeysBySet).map(Number).sort(function(a, b){ return a - b; });
  var map = (cfg.setRewards && cfg.setRewards.map) || {};
  var noRew = sets.filter(function(s){ return !map['Set ' + s]; });
  if (noRew.length) notes.push('no SET REWARDS row for set ' + noRew.join(', ') + ': completing it pays nothing');
  var noCards = Object.keys(map).filter(function(id){ var m = /^Set (\d+)$/.exec(id); return m && !cardKeysBySet[Number(m[1])]; });
  if (noCards.length) notes.push(noCards.join(', ') + ' has a reward row but no cards in the CARD CATALOG: never completed');
  var odd = sets.filter(function(s){ return cardKeysBySet[s].length !== cfg.cardsPerSet; });
  if (odd.length) notes.push('set ' + odd.map(function(s){ return s + ' has ' + cardKeysBySet[s].length + ' cards'; }).join(', ') +
    ' (Cards per Set says ' + cfg.cardsPerSet + '): played with the cards listed');
  var skewW = (cfg.albumSetSkew || []).reduce(function(m, a){ return Math.max(m, a.length); }, 0);
  var noSkew = skewW ? sets.filter(function(s){ return s > skewW; }) : [];
  if (noSkew.length) notes.push('no ALBUM SET SKEW column (SET #n) for set ' + noSkew.join(', ') + ': drawn at weight 1');
  if (cfg.panelSets > 0 && cfg.panelSets !== sets.length)
    notes.push('SEASON BASICS says ' + cfg.panelSets + ' sets, the catalog has ' + sets.length + ' (the catalog is played)');
}
/** D127: the notes of the card sheets each side plays, for change_summary row 4 and the fill pop-ups. Never throws. */
function cardNotes_(){
  var out = [], was = _baseSide, seen = {};
  [true, false].forEach(function(base){
    try {
      _baseSide = base;
      var name = cardSheet_(SHEET_ALBUM), pk = cardSheet_(SHEET_PACK);
      if (seen[name + pk]) return;
      seen[name + pk] = 1;
      var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
      if (!sh || !(sheetVals_(pk) || []).length) return;
      loadCardCatalog_(loadPackConfig_(), sh).notes.forEach(function(t){ out.push(pk + ' / ' + name + ': ' + t); });
    } catch (e){
      out.push((base ? 'current' : 'redesign') + ' card configs could not be read (' + (e && e.message || e) + '): the collection rows read 0');
    } finally { _baseSide = was; }
  });
  return out;
}

/** AlbumConfig -> the card catalog, its lookups, and a fresh-pool factory. Deterministic: build it
 *  once for the whole sim, not once per simulated player. */
function loadCardCatalog_(cfg, album){
  // ---- catalog (AlbumConfig) ----------------------------------------------------------------
  var validRarities = {};
  cfg.rarityOrder.forEach(function(x){ validRarities[x] = true; });
  var catLastRow  = album.getLastRow();
  var catalogData = catLastRow >= 3 ? album.getRange(3, 1, catLastRow - 2, ALBUM_CATALOG_COLS).getValues() : [];

  // RARITY NAME RECONCILIATION. AlbumConfig and PackConfig are authored separately and had drifted:
  // AlbumConfig labels its top tier '6-star' while PackConfig RARITY DEFINITIONS calls the 6th tier
  // 'Gold'. The old filter simply DROPPED every card whose rarity was not a defined name, so 10 of
  // the 72 cards vanished from the simulation without a word: six of the eight sets could never be
  // completed, no album could ever finish, and the 41 'Gold' copies in the SNAP POOL had no card to
  // attach to. A silent drop of a tenth of the catalog is exactly the failure this reader must not
  // have, so an 'N-star' name is resolved POSITIONALLY to the Nth defined rarity (rarityOrder is
  // low->high), and anything still unresolved is a hard error naming the offenders.
  function resolveRarity(raw){
    var r = String(raw == null ? '' : raw).trim();
    if (validRarities[r]) return r;
    var m = r.match(/^(\d+)\s*[-\s]?\s*(?:star|\u2605|\*)?$/i);
    if (m){
      var idx = Number(m[1]) - 1;
      if (idx >= 0 && idx < cfg.rarityOrder.length) return cfg.rarityOrder[idx];
    }
    return null;
  }
  var aliased = {}, unresolved = {};
  var catalog = [];
  // D127: the catalog is the card list; SET DETAIL VIEWS (Card Name | Rarity | Card ID, below it) only fills a
  // name or a rarity the catalog row leaves blank - such a row used to be skipped in silence.
  var notes = [], views = cardDetailViews_(catalogData), usedKeys = {}, blanks = [];
  catalogData.forEach(function(r0){
    if (!/^CARD[_\s-]*\d/i.test(String(r0[0] == null ? '' : r0[0]).trim())) return;
    var r = r0.slice(), vw = views[String(r[0]).trim()] || {};
    if (!r[1]) r[1] = vw.name || '';
    if (!r[4]) r[4] = vw.rarity || '';
    if (!(r[1] && r[4] && num(r[2]) > 0)){ blanks.push(String(r[0]).trim()); return; }
    var raw = String(r[4]).trim(), rar = resolveRarity(raw);
    if (!rar){ unresolved[raw] = (unresolved[raw] || 0) + 1; return; }
    if (rar !== raw) aliased[raw + ' -> ' + rar] = (aliased[raw + ' -> ' + rar] || 0) + 1;
    // two cards with one name and rarity were ONE card to the sim, and an album counting both never completed
    var key = r[1] + ' ' + rar;
    if (usedKeys[key]){
      notes.push(String(r[0]).trim() + ' has the name and rarity of another card ("' + key + '"): played as its own card');
      key += ' [' + String(r[0]).trim() + (usedKeys[key + ' [' + String(r[0]).trim() + ']'] ? ' #' + catalog.length : '') + ']';
    }
    usedKeys[key] = true;
    catalog.push({ name: r[1], setNum: Number(r[2]), setName: String(r[3] == null ? '' : r[3]).trim(),
                   rarity: rar, key: key });
  });
  if (blanks.length) notes.push('NOT IN THE GAME - no name, set number or rarity in the CARD CATALOG: ' + blanks.join(', '));
  Object.keys(aliased).forEach(function(k){
    Logger.log('AlbumConfig rarity ' + k + ' (' + aliased[k] + ' cards) resolved by tier position - ' +
               'the two sheets name the same tier differently.');
  });
  if (Object.keys(unresolved).length){
    var list = Object.keys(unresolved).map(function(k){ return '"' + k + '" x' + unresolved[k]; });
    throw new Error('AlbumConfig uses ' + list.join(', ') + ', which PackConfig RARITY DEFINITIONS ' +
                    'does not define (' + cfg.rarityOrder.join(', ') + '). Those cards would be ' +
                    'silently uncollectable, so the run is stopped. Fix the rarity names on one of ' +
                    'the two sheets.');
  }
  if (!catalog.length)
    throw new Error('AlbumConfig has no usable card rows (need a Card ID starting with "CARD" and ' +
                    'a Rarity defined in PackConfig RARITY DEFINITIONS).');

  var rarityOf = {}, setOf = {};
  catalog.forEach(function(c){ rarityOf[c.key] = c.rarity; setOf[c.key] = c.setNum; });
  var totalUnique = catalog.length;
  var rarityRank = {};
  cfg.rarityOrder.forEach(function(x, i){ rarityRank[x] = i; });   // higher index = rarer

  var cardKeysBySet = {};
  catalog.forEach(function(c){ (cardKeysBySet[c.setNum] = cardKeysBySet[c.setNum] || []).push(c.key); });

  var poolQty = cardPoolQty_(cfg, catalog, catalogData, notes);        // D127: sized on THIS catalog
  cardSetNotes_(cfg, cardKeysBySet, totalUnique, notes);

  // The pool: SNAP POOL quantities spread evenly across the catalog cards of each rarity
  // (remainder to the lowest indices). Rarity probability is therefore purely a pool property.

  function buildFreshPool() {
    var byRarity = {};
    catalog.forEach(function(c){ (byRarity[c.rarity] = byRarity[c.rarity] || []).push(c); });
    var p = {};
    for (var rarity in byRarity){
      var qty = poolQty[rarity];
      if (!qty) { Logger.log('No SNAP POOL Qty Count for rarity "' + rarity + '", skipping'); continue; }
      var cards = byRarity[rarity], base = Math.floor(qty / cards.length), rem = qty - base * cards.length;
      cards.forEach(function(c, i){ p[c.key] = (i < rem) ? base + 1 : base; });
    }
    return p;
  }


  function poolBreakdown(p) {
    var counts = {}, total = 0;
    for (var key in p){
      var cnt = p[key];
      if (cnt <= 0) continue;
      counts[rarityOf[key]] = (counts[rarityOf[key]] || 0) + cnt;
      total += cnt;
    }
    return cfg.rarityOrder.map(function(r){ return r + '=' + (counts[r] || 0); }).join(', ') +
           ' (' + total + ' total)';
  }

  return { catalog: catalog, rarityOf: rarityOf, setOf: setOf, cardKeysBySet: cardKeysBySet,
           rarityRank: rarityRank, totalUnique: totalUnique, poolQty: poolQty, notes: notes,
           buildFreshPool: buildFreshPool, poolBreakdown: poolBreakdown };
}

/************************************************************************************************
 * PER-PLAYER ATTENDANCE INTENSITY (2026-09-09, D48)
 * ---------------------------------------------------------------------------------------------
 * Until now every simulated player in a permutation shared ONE pair of activity rates, so a
 * cohort's active-day count was Binomial(33, p). At 100+ PAYER that is mean 11.1 with p10-p90 =
 * 7.6-14.6. data_seg_beh says the real distribution is p25=4, p50=5, p75=18, p90=33 - churners and
 * everydays, not fifty copies of the average. The model therefore could not produce a hardcore
 * player AT ALL, and a p98 pack count off that cohort would have been p90 plus card-draw luck.
 *
 * So each player draws their OWN intensity: u ~ U(0,1) reads an active-day target off the segment's
 * percentile curve, and their weekday/weekend rates are scaled to hit it while keeping the measured
 * weekday:weekend shape. The curve is LEVEL-CORRECTED first, so the cohort's mean active days still
 * equals data_seg_beh's active_days_mean exactly - shape from the percentiles, level from the mean,
 * the same division of labour the R ratios use everywhere else in this project.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO
 *   * It does not correlate intensity with OUTCOME. A p98 attender still draws their leaderboard
 *     rank and their milestone survival from the same segment-wide curves as everyone else. No such
 *     correlation is measured for any segment (user decision, 2026-09-09), and inventing one would
 *     put an unmeasured assumption inside every band on both sheets.
 *   * It does not preserve multi-day REACH, and it cannot. reach = 1 - PROD(1 - p_d) is concave in
 *     the intensity, so by Jensen a heterogeneous cohort reaches a multi-day instance LESS often
 *     than a uniform cohort on the same mean: half the players never showing up and half showing up
 *     every day gives a 5-day instance reach 0.50, where everyone at 50% gives 0.97. The homogeneous
 *     model - which is what packLane_ and ECOGAINS_SIM still use - therefore OVERSTATES multi-day
 *     reach, and this one is the more honest number. `expectedTotal` is computed under whichever
 *     model is running (see reachHet_), so the sim stays internally consistent; the divergence from
 *     the gains model is measured and logged per permutation rather than left to be discovered.
 *
 * SEG_ATTENDANCE_MODEL = 'homogeneous' restores the pre-2026-09-09 behaviour exactly, including the
 * random stream (the intensity draw is skipped, not drawn-and-ignored).
 ************************************************************************************************/
var SEG_ATTENDANCE_MODEL = 'percentile';

/************************************************************************************************
 * MAX - THE CEILING PLAYER (2026-09-09, D49)
 * ---------------------------------------------------------------------------------------------
 * Every other column on Col_Cards_Totals is a measured cohort. This one is a BOUND: the most any
 * human could extract from this calendar. He is worth having beside the ten real permutations for
 * one reason - the question "could a whale finish the album" has no answer in a distribution whose
 * p98 is still an average player having a good month.
 *
 * WHAT IS FORCED (user, 2026-09-09), and nothing else:
 *   attend 1.0     in the game all 33 days, so every instance reaches him and the pass never stalls
 *   rankTop        first place in every leaderboard instance, and on every Team Event block
 *   allRungs       every milestone / streak / matchables rung cleared, on every ladder
 *   optIn 1.0      takes part in everything - which overrides the Kite Festival 0.35 assumption
 *   fullPass       owns the whole Season Pass track, FREE and PAID (he is a payer)
 *   tofRow 'MAX'   reads the ToF sheet's own authored MAX row: take-up 1.0, cash-out at stage 60,
 *                  99 runs an active day, a 100,000-coin wallet. Authored there, not here.
 *
 * WHAT IS NOT FORCED. Everything else is still read from a real segment - the config sheets, the
 * event instances, the accrual curves, the levels and minutes per active day. `seg` is 40-99 PAYER
 * (user's choice): 40-99 carries the highest measured activity rates of any segment, and reading a
 * real row is what keeps Max comparable to the column beside him instead of an invented player
 * whose numbers cannot be traced to anything.
 *
 * WHAT MAX IS NOT: a forecast, or a segment. Nobody plays like this, no player population has these
 * rates, and he is never mixed into the ten permutations - he is only ever his own column. The card
 * DRAWS are still random for him, so he gets a band like everyone else; the spread in his column is
 * purely how the cards fell, which is the only thing left that could vary.
 ************************************************************************************************/
var PLAYER_PROFILES = {
  MAX: { label: 'MAX', seg: '40-99', payer: 'PAYER',
         attend: 1, rankTop: true, allRungs: true, optIn: 1, fullPass: true,
         // The ToF sheet has carried its own authored 'MAX' segment row since the event was built -
         // continue take-up 1.0, cash-out stage 60, 99 runs an active day, a 100,000-coin balance
         // override. Naming that row is strictly better than synthesising the same numbers here:
         // they stay editable on the sheet, where every other ToF input already lives, and the two
         // cannot drift apart. Falls back to `seg` when a ToF sheet has no such row.
         tofRow: 'MAX' }
};

// Quadrature points used to average reach over the intensity distribution. Midpoint rule; 40 is
// well past the point where the answer stops moving in the 4th decimal, and it runs once per
// permutation, not once per player.
var ATT_QUAD_N = 40;

/** data_seg_beh's active-days percentile anchors as an ascending [[u, days], ...] curve.
 *  (0, 1) leads it: every player counted in data_seg_beh was active at least one day in the window,
 *  or they would not be in the population. (1, nDays) closes it. A percentile the sheet does not
 *  carry is simply absent and the curve interpolates across the gap - which is what makes
 *  active_days_p95 / active_days_p98 optional rather than load-bearing. */
// D74d (2026-10-28): the percentiles count days of the DATA window, which the model takes as the
// calendar's whole grid (33). A shorter counted window (D70) reads them as a SHARE of it. Capping
// at the window first collapsed the top quarter: at 28 days nine of ten cells read p75 = p90 =
// p95 = p98 (about 24 days after the level correction), so the hardcore tail D48 exists to model
// was gone; as a share it survives (20-39 PAYER p75/p90/p95 23.2 / 26.7 / 26.8). Factor 1 on a
// whole-grid window, so a 33-day calendar is bit-identical.
// D79 (2026-10-30): the data window is no longer always the grid. An A/B pull counts its days over
// its OWN span - LIVE_OPS_V3 (8)'s data_seg_beh tops out at 16 in every percentile, the 16 days of
// data_gains' window_start_date..data_through_date - so the basis is, first hit: data_seg_beh's own
// days_available column, the export's span, the calendar's whole grid (33 on every older workbook,
// which keeps them bit-identical). And the share is taken both ways now: a 28-day window over a
// 16-day pull scales the percentiles UP (x 1.75), where D74d only ever scaled down.
// D93 (2026-11-03): ...but the export's span is ANOTHER sheet's day count. Refresh data_gains to 21 days
// and leave data_seg_beh at 16 (or the other way round) and every player's active days were silently
// rescaled by 16/21 (or 21/16): the card sim's attendance, its Season Pass climb and the album run all
// moved with no input of their own changing. data_seg_beh does not carry days_available yet, but it
// does say its own day count: its highest active-day percentile over the cells - the most engaged players
// of a pull are active on every day of it (16 in all ten cells of LIVE_OPS_V3 (18), whose span is 16, so
// nothing moves today). That reading wins over the span, and a disagreement is logged. Workbooks without
// a span (every pre-A/B one) never reach this branch and stay bit-identical. SEG_BEH_OWN_DAYS = false
// restores D79 exactly.
var SEG_BEH_OWN_DAYS = true;
var _segBehTopMemo, _segBehTopLogged = false;
function segBehTopDays_(){
  if (_segBehTopMemo !== undefined) return _segBehTopMemo;
  var v = sheetVals_('data_seg_beh'), mx = 0;
  if (typeof armRows_ === 'function') v = armRows_(v, 'data_seg_beh');
  if (v && v.length > 1){
    var h = headerIndex_(v[0]);
    ['active_days_p25', 'active_days_p50', 'active_days_p75', 'active_days_p90', 'active_days_p95', 'active_days_p98']
      .forEach(function(k){
        if (h[k] == null) return;
        for (var i = 1; i < v.length; i++){
          if (h['segment'] != null && !String(v[i][h['segment']] == null ? '' : v[i][h['segment']]).trim()) continue;   // a stray table below the rows
          mx = Math.max(mx, num(v[i][h[k]]));
        }
      });
  }
  return (_segBehTopMemo = Math.round(mx));
}
function attDataDays_(b){
  var own = b ? num(b['days_available']) : 0;
  if (own > 0) return own;
  if (typeof DATA_SPAN_RESCALE === 'undefined' || DATA_SPAN_RESCALE){
    try {
      var ds = Context.get().ds;
      if (ds && ds.span && ds.span.days > 0){
        var top = SEG_BEH_OWN_DAYS ? segBehTopDays_() : 0;
        if (top > 0 && top !== ds.span.days && !_segBehTopLogged){
          _segBehTopLogged = true;
          Logger.log('data_seg_beh counts its active days over ' + top + ' days but data_gains covers ' + ds.span.days +
                     ' - the active-day percentiles are read over ' + top + '. Re-pull both to the same data_through_date.');
        }
        return (top > 0) ? top : ds.span.days;
      }
    } catch (e){}
  }
  if (typeof calGridDays_ === 'function') return calGridDays_();
  return (typeof CAL_LAST_COL !== 'undefined' && typeof CAL_FIRST_COL !== 'undefined')
    ? (CAL_LAST_COL - CAL_FIRST_COL + 1) : 33;
}
function activeDaysAnchors_(b, nDays){
  var pts = [[0, 1]], seen = {};
  var base = attDataDays_(b);
  var f = (nDays > 0 && base > 0 && nDays !== base) ? nDays / base : 1;
  [['active_days_p25', 0.25], ['active_days_p50', 0.50], ['active_days_p75', 0.75],
   ['active_days_p90', 0.90], ['active_days_p95', 0.95], ['active_days_p98', 0.98]
  ].forEach(function(a){
    var x = num(b[a[0]]);
    if (!(x > 0) || seen[a[1]]) return;
    seen[a[1]] = true;
    pts.push([a[1], Math.min(nDays, (f === 1) ? x : x * f)]);
  });
  if (pts.length < 2) return null;                 // no percentile columns at all -> homogeneous
  pts.push([1, nDays]);
  // Monotone by construction in the data, but a hand-edited sheet is not. Enforce it rather than
  // producing a curve that hands a p90 player fewer days than a p50 one.
  for (var i = 1; i < pts.length; i++)
    if (pts[i][1] < pts[i - 1][1]) pts[i][1] = pts[i - 1][1];
  return pts;
}

/** x at percentile u on a piecewise-linear inverse CDF. */
function curveAt_(pts, u){
  if (u <= pts[0][0]) return pts[0][1];
  for (var i = 1; i < pts.length; i++){
    if (u > pts[i][0]) continue;
    var u0 = pts[i - 1][0], x0 = pts[i - 1][1], u1 = pts[i][0], x1 = pts[i][1];
    return (u1 === u0) ? x1 : x0 + (x1 - x0) * (u - u0) / (u1 - u0);
  }
  return pts[pts.length - 1][1];
}

/** Mean of that curve: the integral of the inverse CDF over u, by trapezoid. Exact for a
 *  piecewise-linear curve, so this is the cohort's expected active days, not an approximation. */
function curveMean_(pts){
  var m = 0;
  for (var i = 1; i < pts.length; i++)
    m += (pts[i][0] - pts[i - 1][0]) * (pts[i][1] + pts[i - 1][1]) / 2;
  return m;
}

/** LEVEL CORRECTION. The percentile anchors give the right SHAPE but not the right LEVEL: their own
 *  mean lands 0.3%-4.5% off, because the p90-to-p100 stretch is a guess and p25/p50 are integers in
 *  a heavily skewed distribution. Scale every anchor by k, solved so the clamped curve's mean hits
 *  `targetMean` exactly. Shape from the percentiles, level from the anchor - the same division of
 *  labour the R ratios use everywhere else here.
 *
 *  WHICH MEAN IS THE ANCHOR, and why it is not active_days_mean. data_seg_beh carries two measures
 *  of the same thing and they disagree by ~4% (0-9 NONPAYER: active_days_mean 10.91, but the
 *  weekday/weekend rates sum to 10.49 over the window). They are computed differently and both are
 *  flagged as such in sqls/data_seg_beh.sql [F2] - active_days_mean is per-player over a modal
 *  segment, the rates are ratio-of-sums over player-days. EVERYTHING downstream in this engine is
 *  built on the rates: reach, the daily allocation, packLane_, the gains model. Anchoring the curve
 *  to active_days_mean would therefore move the cohort's expected active days by 4% ON TOP of the
 *  shape change, and the two effects could no longer be told apart. Anchoring to the rates' own sum
 *  changes exactly ONE thing - the spread - which is the whole point of the model. */
function levelCorrect_(pts, targetMean, nDays){
  if (!(targetMean > 0)) return pts;
  function scaled(k){
    return pts.map(function(pt){ return [pt[0], Math.max(0, Math.min(nDays, pt[1] * k))]; });
  }
  var lo = 0.2, hi = 5, k = 1;
  // Monotone in k, so bisection converges; 40 halvings is far more precision than the inputs carry.
  for (var it = 0; it < 40; it++){
    k = (lo + hi) / 2;
    if (curveMean_(scaled(k)) < targetMean) lo = k; else hi = k;
  }
  return scaled(k);
}

/** The whole curve for one cohort, or null when the model is off / the sheet has no percentiles. */
function attendanceCurve_(b, nDays){
  if (SEG_ATTENDANCE_MODEL !== 'percentile') return null;
  var pts = activeDaysAnchors_(b, nDays);
  if (!pts) return null;
  return levelCorrect_(pts, expectedActiveDays_(b, nDays), nDays);
}

/** The window's expected active days under the measured rates - Sum over d of p_day. The level the
 *  whole engine already runs on, and so the level the intensity curve is anchored to. */
function expectedActiveDays_(b, nDays){
  var t = windowDayTypes_(nDays);
  return t.wd * num(b.weekday_active_rate) + t.we * num(b.weekend_active_rate);
}

/** Weekday/weekend day counts of the window, which never change. (Used by expectedActiveDays_
 *  above it - function declarations hoist, so the order here is readability, not dependency.) */
function windowDayTypes_(nDays){
  var nWe = 0;
  for (var d = 1; d <= nDays; d++) if (isWeekend_(d)) nWe++;
  return { we: nWe, wd: nDays - nWe };
}

/** Scale s such that the window's sum of min(1, s*p_day) equals `target` active days, keeping the
 *  measured weekday:weekend ratio. The clamp is what makes this a solve rather than a division: a
 *  p98 player at a 0.37 base rate needs s = 2.7, which would push a 0.9 day past 1. */
function attendanceScale_(pWd, pWe, nDays, target){
  var t = windowDayTypes_(nDays);
  var pmax = Math.max(pWd, pWe);
  if (!(pmax > 0)) return 1;
  function daysAt(s){ return t.wd * Math.min(1, s * pWd) + t.we * Math.min(1, s * pWe); }
  var sFull = 1 / pmax;
  if (target >= daysAt(sFull)) return sFull;       // asking for more days than the window has
  var lo = 0, hi = sFull, s = 1;
  for (var i = 0; i < 40; i++){
    s = (lo + hi) / 2;
    if (daysAt(s) < target) lo = s; else hi = s;
  }
  return s;
}

/** E[reach] for one instance over the intensity distribution: the average of 1 - PROD(1 - p_d)
 *  across the cohort rather than the reach of the average player. This is the number expectedTotal
 *  must use once players differ, or the sim would report an expectation no cohort it simulates can
 *  meet. Falls back to the homogeneous reach when the model is off. */
function reachHet_(days, pWd, pWe, curve, nDays){
  if (!days || !days.length) return 0;
  function reachAt(a, b2){
    var q = 1;
    for (var i = 0; i < days.length; i++) q *= (1 - (isWeekend_(days[i]) ? b2 : a));
    return 1 - q;
  }
  if (!curve) return reachAt(pWd, pWe);
  var sum = 0;
  for (var k = 0; k < ATT_QUAD_N; k++){
    var s = attendanceScale_(pWd, pWe, nDays, curveAt_(curve, (k + 0.5) / ATT_QUAD_N));
    sum += reachAt(Math.min(1, s * pWd), Math.min(1, s * pWe));
  }
  return sum / ATT_QUAD_N;
}

/** The per-(segment x payer) work that carries NO randomness: the discrete pack grant plan, the
 *  Season Pass track, and the behaviour rates. packGrantPlan_ and spPackTiers_ walk the calendar and
 *  every config sheet, so calling them per simulated player would multiply the cost of a 50-player
 *  sweep by 50 for an identical result. Nothing in the core mutates what this returns. */
// D109: the season core reads every inflow at the MODEL level on both sides (see _cardModelLevel in EcoGainsSim_v4.gs);
// the album calibration puts it on the data's level. CARD_MODEL_LEVEL = false restores the export-anchored redesign side.
var CARD_MODEL_LEVEL = true;
function cardSeasonPre_(seg, payer, ctx, prof){
  if (!CARD_MODEL_LEVEL || typeof _cardModelLevel === 'undefined' || _cardModelLevel) return cardSeasonPreCore_(seg, payer, ctx, prof);
  _cardModelLevel = true;
  try { return cardSeasonPreCore_(seg, payer, ctx, prof); }
  finally { _cardModelLevel = false; }
}
function cardSeasonPreCore_(seg, payer, ctx, prof){
  ctx = ctx || Context.get();
  // D97: the album players' own behaviour row when the workbook has one (data_col_beh), else the cell's
  var bSrc = cardBeh_(seg, payer, ctx), b = bSrc.row;
  var pWd0 = num(b.weekday_active_rate), pWe0 = num(b.weekend_active_rate);
  // A profile that forces attendance replaces the measured rates here, so reach, the plan and the
  // per-day draw all see the same thing. It also has no intensity SPREAD to draw from - a ceiling
  // player is the top of the distribution, not a sample from it - so the curve is skipped outright.
  if (prof && prof.attend != null){ pWd0 = num(prof.attend); pWe0 = num(prof.attend); }
  // The active-day percentile curve this cohort's players are drawn from, level-corrected so their
  // MEAN active days still equals active_days_mean. null when SEG_ATTENDANCE_MODEL is off or the
  // sheet carries no percentile columns, in which case everything below behaves exactly as it did.
  var adCurve = (prof && prof.attend != null) ? null : attendanceCurve_(b, DAILY_DAYS);
  var plan = packGrantPlan_(seg, payer, ctx, prof);
  // D89: the album-data calibration of this cell's inflow (null: off, no table, a profile, or the
  // calibration pass itself) - the same k table for every card-sim view. The carried streams it adds
  // ride on the always-on list (alwaysOn = alwaysOnModel + them, set after the object is built).
  var calib = (ALBUM_CALIBRATE && !prof && typeof albumCalibFor_ === 'function') ? albumCalibFor_(seg, payer) : null;
  // E[reach] ACROSS the cohort, not the reach of the average player. Attached here rather than in
  // packGrantPlan_ because that function is shared with dailyPacksFor_ - the gains model must keep
  // reporting the homogeneous reach it has always reported, and this is the card sim's own view of
  // the same instance. `attDays` is the instance's real unclamped days, which is what attended()
  // tests; `reach` beside it stays the gains-model number so the two can be compared.
  if (adCurve)
    plan.forEach(function(pl){
      pl.reachHet = reachHet_(pl.attDays || pl.days, pWd0, pWe0, adCurve, DAILY_DAYS);
    });
  var preOut = {
    ctx:     ctx,
    plan:    plan,
    adCurve: adCurve,
    behSource: bSrc.source,              // D97: which sheet this player's attendance came from
    // D79: Daily Gift + Saga envelopes, per active day at the COHORT's rates (a profile forcing
    // attendance changes how many days it plays, not what an active day pays)
    alwaysOnModel: alwaysOnPacks_(seg, payer, ctx, num(b.weekday_active_rate), num(b.weekend_active_rate)),
    calib: calib,
    spPacks: spPackTiers_(seg, payer, ctx, prof),
    // D79: the track at each player's OWN tier (null -> everyone opens spPacks, the cohort's tier)
    spTrack: (CARD_SP_PER_PLAYER && typeof spTrackForCard_ === 'function') ? spTrackForCard_(seg, payer, ctx, prof) : null,
    // Per-day ToF_Ticket income from every source EXCEPT ToF itself (tofTicketIncome_ excludes it
    // to avoid re-entering its own budget walk), already weighted by this segment's activity rates
    // - so it is what this player is expected to be paid, not the ladder's face value. Guarded by
    // typeof: a workbook whose Apps Script project predates the ToF engine still runs the card sim,
    // it just logs zeros.
    // EXCLUDES every category the pack grant plan covers: those are drawn per rung inside the core
    // (D31), and counting them here as well would pay their tickets twice.
    tofTickets: (typeof tofTicketIncome_ === 'function')
                  ? tofTicketIncome_(seg, payer, ctx, planCats_(plan)) : null,
    // The EXPECTATION the gains model carries for this player, so the sheet can print it beside the
    // count this one season actually drew (D33, 2026-09-03). Tickets arrive in lumps of 2-6 on rungs
    // that fire or do not, and shared attendance (D32) correlates those lumps, so the per-season
    // spread is wide: at 40-99 PAYER the mean is 26.7 with p10 14 and p90 40. Printing only the
    // draw made a p90 run read as the two models disagreeing, which is exactly what happened.
    // Same number ECOGAINS_SIM sums into its ToF_Ticket column.
    tofExpected: (function(){
      if (typeof resultRow_ !== 'function') return 0;
      var t = 0;
      CATEGORY_ORDER.forEach(function(c){ t += num(resultRow_(c, seg, payer, ctx)['ToF_Ticket']); });
      return t;
    })(),
    // Everything a ToF run needs, resolved once. Envelopes on the ToF ladder were counted by the
    // gains model and NEVER OPENED by the card sim (2026-09-07): packRungs_ returns null for ToF,
    // because ToF has no rank or milestone ladder to read - it is a push-your-luck walk. So the
    // card sim plays it directly instead, and the two finally agree.
    // Null on any workbook whose Apps Script project predates the ToF engine, or whose ToF sheet
    // has no row for this segment; the card sim then behaves exactly as it did before.
    tof: cardTofConfig_(seg, payer, ctx, prof),
    pWd:   pWd0,                          pWe:  pWe0,
    mins:  num(b.minutes_per_active_day), sess: num(b.sessions_per_active_day),
    lvlsP: num(b.levels_played_per_active_day),
    lvlsC: num(b.levels_completed_per_active_day)
  };
  preOut.alwaysOn = preOut.alwaysOnModel.concat((calib && calib.carriedStreams) ? calib.carriedStreams : []);
  return preOut;
}

// ---- ALWAYS-ON envelope sources (D79, 2026-10-30) ----------------------------------------------
// The grant plan is built from calendar instances, the Season Pass track and the ToF walk - so an
// envelope paid by a source with NO instance structure never reached a card: the daily gift's
// 4-star envelope on gift day 7 (authored on c_day / c_day_v2 and priced by the gains model since
// 2026-09-02) was counted in ECOGAINS_SIM and never opened, and a Saga chapter envelope (D79) would
// have gone the same way. Both are paid per ACTIVE DAY here:
//     rate[t] = the gains model's window total[t] / SUM p_day        (the cohort's own rates)
// so a player's expectation is rate x their own active days, and the cohort's equals the gains
// model's total. Drawn on a separate stream inside the core (aoRand), only where a rate exists, so a
// workbook whose daily gift and chapters pay no envelope is bit-identical. CARD_ALWAYS_ON_PACKS =
// false restores the plan without them.
var CARD_ALWAYS_ON_PACKS = true;
// D79: each player climbs the Season Pass on their own SPT (spTrackForCard_ in the engine). false ->
// every player of a cell opens the envelopes of the cohort's mean tier, the pre-D79 card sim.
var CARD_SP_PER_PLAYER = true;
var CARD_ALWAYS_ON_CATS  = ['Daily Gift', 'Saga', 'Player Level'];   // D122: an envelope typed on ply_lvl_v2 is opened too
function alwaysOnPacks_(seg, payer, ctx, pWd, pWe){
  if (!CARD_ALWAYS_ON_PACKS || typeof resultRow_ !== 'function' || typeof pDaySum_ !== 'function') return [];
  var pd = pDaySum_(1, DAILY_DAYS, pWd, pWe);
  if (!(pd > 0)) return [];
  var out = [];
  CARD_ALWAYS_ON_CATS.forEach(function(c){
    var row = resultRow_(c, seg, payer, ctx), per = {}, any = false;
    PACK_RES.forEach(function(t){
      var v = num(row[t]);
      if (v > 0){ per[t] = v / pd; any = true; }
    });
    if (any) out.push({ cat: c, perDay: per });
  });
  return out;
}

/**
 * ONE ToF run, PLAYED (2026-09-09). The card sim used to draw a single Bernoulli on the gains
 * model's P(run banks) and then hand over the average ladder; a player's log therefore showed an
 * average, never an outcome. This walks the run the way the event is played:
 *
 *   at each stage: pick ONE of the doors actually presented, uniformly
 *     pig    -> the run is over and the whole pot is LOST, unless a continue is bought, which
 *               retries the SAME stage (paying it is what a continue buys - not a skip)
 *     reward -> that door's OWN rewards go into the pot
 *   bank only on reaching the segment's Cash-Out Stage, matching the gains model exactly
 *
 * Continues use the gains model's rule - willingness x affordability, tofAfford_ - against a REAL
 * wallet that depletes across the season, so a player who spends their coins on run 3 cannot
 * continue on run 12. Payers get TOF_PAYER_TOPUPS purchased continues per run, as they do there.
 *
 * ENVELOPES AND TICKETS ONLY (user decision). The pot also holds coins, boosters and SPT; those
 * stay with the gains model's ToF row and are deliberately NOT recorded here, so the two models
 * cannot be added together into a double-counted faucet.
 *
 * Returns { banked, stage, doors, envelopes:{tier:n}, tickets, coinsSpent, continues }.
 * `wallet` is an object with a `coins` field so the caller's balance depletes by reference.
 */
function walkTofRun_(W, rand, wallet){
  var out = { banked: false, stage: 0, doors: [], envelopes: {}, tickets: 0,
              coinsSpent: 0, continues: 0 };
  if (!W || !W.stages || !W.stages.length) return out;
  var costs = W.costs || [];
  var kMax = costs.length;
  if (W.maxContinues > 0) kMax = Math.min(kMax, W.maxContinues);
  var topMax = W.payer ? TOF_PAYER_TOPUPS : 0;
  var k = 0, tops = 0;

  for (var si = 0; si < W.stages.length; si++){
    var st = W.stages[si];
    out.stage = st.n;
    var doors = st.doors || [];
    // A stage with no door cannot be played. tofConfig_ already logs it and treats it as
    // auto-survive paying nothing; do the same here so the two models agree on the ladder.
    if (!doors.length) continue;
    var survived = false;
    while (!survived){
      var d = doors[Math.floor(rand() * doors.length)] || doors[doors.length - 1];
      out.doors.push(st.n + ':' + d.kind);
      if (d.kind !== 'pig'){
        survived = true;
        // Only the two resources the card sim consumes. `d.rew` is the door's OWN payout, not the
        // stage mean - which is the whole point of walking.
        PACK_RES.forEach(function(r){
          var n = num(d.rew[r]);
          if (n > 0) out.envelopes[r] = num(out.envelopes[r]) + n;
        });
        out.tickets += num(d.rew[TOF_TICKET]);
        break;
      }
      // A pig. Buy a continue, or the run ends here with nothing.
      if (k >= kMax) return out;
      var price = costs[k];
      var a = tofAfford_(price > 0 ? wallet.coins / price : 0);
      var usedTop = false;
      if (a <= 0 && tops < topMax){ a = 1; usedTop = true; }   // payer buys coins, once per run
      var pc = W.continueP * a;
      if (!(pc > 0) || !(rand() < pc)) return out;
      wallet.coins -= price;
      out.coinsSpent += price;
      out.continues++;
      k++; if (usedTop) tops++;
    }
  }
  out.banked = true;
  return out;
}

/** What ONE ToF run is worth to this segment, plus the rules for buying runs.
 *  {pBank, packs, ticketsBack, perRun, runsPerDay, cashOut, live} or null when ToF is not wired.
 *
 *  pBank is the chance a run survives to its cash-out stage; `packs` is the ladder at FACE VALUE up
 *  to that stage. The card sim multiplies them by DRAWING - all or nothing, the way the event
 *  actually pays (user decision 2026-09-07) - where the gains model multiplies them arithmetically.
 *  Same expectation, and the log gets a real outcome instead of a fraction of an envelope. */
function cardTofConfig_(seg, payer, ctx, prof){
  if (typeof tofConfig_ !== 'function' || typeof tofLadderRow_ !== 'function') return null;
  var cfg = tofConfig_();
  if (!cfg || !cfg.beh) return null;
  // A profile may name its own row on the ToF sheet (D49). Everything ToF then comes from that row -
  // take-up, cash-out stage, runs per day, continue cap, wallet - so the ceiling is authored on the
  // sheet rather than in this file. Unknown row name, or no profile: the player's real segment.
  var behSeg = (prof && prof.tofRow && cfg.beh[prof.tofRow]) ? prof.tofRow : seg;
  // D94: the row by the segment's config labels ('100-249' reads '100+', '250+' its parent's, ALL the
  // member rows averaged) - tofBeh_
  if (!tofBeh_(cfg, behSeg, payer)) return null;
  var run = tofRun_(behSeg, payer, ctx.ds);
  if (!run) return null;
  var cashOut = tofCashOutN_(cfg, behSeg, payer);
  var lad = tofLadderRow_(cfg, cashOut);
  // FRACTIONAL on purpose since the slot model landed (2026-09-09). A stage that carries an
  // envelope on one of three doors contributes 1/3 of one, so the ladder total is rarely a whole
  // number; Math.round here silently deleted any envelope worth less than half a pack across the
  // entire ladder. The fraction is settled per banked run instead, by a seeded Bernoulli, the same
  // way the pack grant plan settles its own trailing fractions.
  var packs = {}, any = false;
  PACK_RES.forEach(function(r){
    var n = num(lad.row[r]);
    if (n > 0){ packs[r] = n; any = true; }
  });
  // The days ToF is on the NEW calendar. Runs can only happen while the event is live, exactly as
  // the gains model's run budget requires.
  var live = {};
  ((ctx.calNewOk && ctx.calNew[TOF_CAT]) || []).forEach(function(inst){
    ((inst && inst.days) || []).forEach(function(d){ if (d >= 1 && d <= DAILY_DAYS) live[d] = 1; });
  });
  var beh = tofBeh_(cfg, behSeg, payer);
  // THE ACTUAL RUN (2026-09-09). Everything below `walk` is what the card sim needs to play a run
  // door by door instead of drawing one Bernoulli on pBank and paying the average ladder: the
  // stages with their real doors, the continue ladder, and the wallet percentiles a continue is
  // afforded from. pBank and packs stay on the object beside it - they are still the GAINS model's
  // view of the same run, and reporting both is how a drift between the two stays visible.
  var walkStages = [];
  for (var si = 0; si < cfg.stages.length; si++){
    var st = cfg.stages[si];
    if (st.n > cashOut) break;
    walkStages.push(st);
  }
  return { pBank: num(run.pBank), packs: packs, anyPacks: any,
           walk: { stages: walkStages, costs: cfg.costs || [],
                   continueP: num(beh.continueP),
                   maxContinues: num(beh.maxContinues),
                   // An authored 'Coin Balance override' replaces the measured percentiles, exactly
                   // as it does in the gains model - that is how the MAX ceiling case gets a wallet
                   // no real player has.
                   balances: (beh.balance > 0) ? [beh.balance] : tofBalances_(behSeg, payer),
                   payer: String(payer).toUpperCase() === 'PAYER' },
           ticketsBack: num(lad.row[TOF_TICKET]),   // fractional too; settled per banked run
           perRun: (cfg.ticketsPerRun > 0) ? cfg.ticketsPerRun : 1,
           runsPerDay: (beh.runsPerDay > 0) ? beh.runsPerDay : 0,
           cashOut: cashOut, live: live };
}

/** Nearest day the player was in the game, searched outward from `day` across the whole window.
 *  The season-pass track is not an instance, so there is no instance day list to snap within - the
 *  pass is climbed all season and the envelope is collected the next time they open the app. If the
 *  player never played at all, the day is returned unchanged (they opened nothing anyway). */
function spAttendedDay_(day, playedOn){
  if (playedOn[day]) return day;
  // DAILY_DAYS, not the caller's local SEASON_DAYS: this is top-level, and reading the alias here
  // would resolve to nothing.
  // D26 (fixed 2026-09-09): the forward search must not walk PAST the album's last day. spPackTiers_
  // has already pulled a late tier back to SEASON_LAST_DAY, and searching forward to day 33 put it
  // straight back out again - a pass envelope opening after the album closed, which is the one thing
  // the cutoff exists to prevent. Same defect as attendedDay_ had, in the one lane that is exempt
  // from the instance filter, so it was the last place still doing it.
  var cap = (SEASON_CUTOFF && day <= SEASON_LAST_DAY) ? SEASON_LAST_DAY : DAILY_DAYS;
  for (var d = 1; d < DAILY_DAYS; d++){
    if (day + d <= cap && playedOn[day + d]) return day + d;          // forward first: they collect
    if (day - d >= 1 && playedOn[day - d]) return day - d;            // it next time they open up
  }
  return day;
}

/** The landing day, moved onto a day the player was actually in the game (D32). A multi-day
 *  instance places a rung by its progress along the requirement axis, which can land on a day this
 *  player did not open the app - the reward would then be logged beside '(did not play)'. Snap to
 *  the NEAREST attended day of the same instance; if somehow none is attended the day is returned
 *  unchanged (the caller only reaches here for an instance that WAS attended). */
function attendedDay_(pl, day, playedOn){
  var d = pl.attDays || pl.days || [];
  if (playedOn[day]) return day;
  // D26 (fixed 2026-09-09): the snap must not undo the season clamp. `days` is the landing axis and
  // seasonDay_ has already pulled a late envelope back to SEASON_LAST_DAY, but the candidates here
  // come from attDays - the instance's REAL, unclamped days - so a straddler could be snapped
  // straight back past the cutoff and open a pack with no album left to file it in. Caught by the
  // end-of-season spend-down gate: stars kept arriving after the sweep had emptied the balance.
  // In-season days are preferred; the unrestricted search stays as the fallback so an instance with
  // no attended day inside the season still places somewhere a player was actually present.
  var inSeason = (SEASON_CUTOFF && day <= SEASON_LAST_DAY);
  var best = null, bestGap = Infinity, i, gap;
  if (inSeason){
    for (i = 0; i < d.length; i++){
      if (!playedOn[d[i]] || d[i] > SEASON_LAST_DAY) continue;
      gap = Math.abs(d[i] - day);
      if (gap < bestGap){ bestGap = gap; best = d[i]; }
    }
    if (best != null) return best;
  }
  for (i = 0; i < d.length; i++){
    if (!playedOn[d[i]]) continue;
    gap = Math.abs(d[i] - day);
    if (gap < bestGap){ bestGap = gap; best = d[i]; }
  }
  if (best == null) return day;
  return inSeason ? seasonDay_(best) : best;
}

/** The set of categories a grant plan covers, so their ticket income is not counted twice. */
function planCats_(plan){
  var seen = {};
  (plan || []).forEach(function(pl){ if (pl && pl.cat) seen[pl.cat] = true; });
  return seen;
}

/** One player's 33-day season. Pure: no sheet reads, no sheet writes, no Math.random - the seed
 *  fully determines the result.
 *  D120 (2026-11-25): opts.stopBeforeDay = d plays days 1..d-1 only and hands back `resume` - the season as it
 *  stands on the morning of day d, with the core's OWN open routine (resume.open / resume.sweep) so the
 *  play-by-play can open that day's envelopes under exactly these rules (pool, weights, pity, guarantees, the
 *  chest purchase rule) instead of a second copy of them. No opts = the season as before, bit for bit. */
function runOneCardSeason_(seg, payer, seed, cfg, cat, pre, opts){
  var CARDS_PER_SET = cfg.cardsPerSet;
  var ALBUM_NAMES   = cfg.albumNames;

  var rand = mulberry32(seed | 0);
  // (a fourth stream for pack-log provenance was declared here and never read - the log takes
  // its Source_Detail from rung.label. Removed 2026-09-01.)
  // Stage 1 (which packs are EARNED) and Stage 2 (what is INSIDE them) are separate processes, and
  // they get separate streams. Sharing one meant any change to the acquisition model reshuffled
  // every card draw downstream, so unrelated distribution gates moved whenever the grant logic was
  // touched. Derived from the same seed, so a run is still fully reproducible.
  var grantRand = mulberry32((seed | 0) ^ 0x27d4eb2f);

  var SEASON_DAYS = DAILY_DAYS;                        // the engine's calendar window (33)

  // catalog bindings - the core reads these exactly as it did when they were its own locals
  var catalog        = cat.catalog,
      rarityOf       = cat.rarityOf,
      setOf          = cat.setOf,
      cardKeysBySet  = cat.cardKeysBySet,
      rarityRank     = cat.rarityRank,
      totalUnique    = cat.totalUnique,
      buildFreshPool = cat.buildFreshPool,
      poolBreakdown  = cat.poolBreakdown;

  var simCtx = pre.ctx;

  // === Mutable simulation state ==============================================================
  var albumIdx             = 0;
  var pool                 = buildFreshPool();
  var collection           = {};
  var collectionSize       = 0;
  var pityCounter          = [0,0,0,0,0,0];
  var balance              = 0;
  var starsEarned          = 0;
  var starsSpent           = 0;
  var chestsByTier         = {};      // tier name -> chests bought, for the Totals block
  var chestsBought         = 0;
  var totalCardsDrawn      = 0;
  var totalNew             = 0;
  var totalDupes           = 0;
  var setsCompletedTotal   = 0;
  var dayAlbumCompleted    = 0;
  // Envelopes opened and cards drawn AT THE MOMENT album 1 first completed - not at the end of the
  // season. "How many envelopes does it take to finish" is a question about the run up to the
  // finish line; a player who completes on day 19 and keeps opening for another fortnight would
  // otherwise report every one of those as part of the cost. Captured after both counters have been
  // incremented for the pack that completed it, so the completing envelope is included.
  // 0 means "never finished", which is why the reducer filters on albumIdx rather than on these.
  var packsAtAlbum1        = 0;
  var cardsAtAlbum1        = 0;
  // Per-source card counts FROZEN at that same instant. `bySource` keeps accumulating for the rest
  // of the season, so reading it at the end would answer a different question and, worse, would not
  // add up to cardsAtAlbum1 above it - a breakdown that does not sum to the total it breaks down is
  // worse than no breakdown (the rule the PACK & CARD MIX blocks already follow). Measured gap on
  // the 9th-Sep workbook: 274 cards over the season against 249 to finish, so ~10%.
  var cardsBySrcAtAlbum1   = null;
  // ---- PACK VALUE ATTRIBUTION (2026-09-10, D51) ----------------------------------------------
  // What a pack is WORTH, measured as its share of the set and album rewards it actually helped
  // pay out. Album and set rewards are THRESHOLD outcomes, so there is no such thing as the value
  // of a pack in isolation - the 87th envelope completes the album and the 5th does not. The only
  // honest per-pack number is therefore an ATTRIBUTION of value that was really paid (user choice,
  // 2026-09-10): every reward is split across the NEW cards that unlocked it, and each card's
  // share goes to the pack that supplied it.
  //
  //   credit(card) = V(set reward)/cardsPerSet   when its set completes
  //                + V(album reward)/totalUnique when the album completes
  //   direct(pack) = SUM of credit over the new cards that pack supplied
  //   stars(pack)  = SUM of starsOnDupe over its DUPLICATE cards
  //
  // A duplicate is not worthless: it pays stars, stars buy chests, chests hold more packs. So a
  // pack's value also carries the chest packs its duplicates funded. That is a fixed point (a
  // chest pack pays duplicates too), and it closes in one step:
  //
  //   starValue = SUM direct(chest packs) / (starsEarned - stars(chest packs))
  //   value(p)  = direct(p) + stars(p) x starValue          [calendar-source packs only]
  //
  // Chest packs contribute ZERO directly - their credit is pushed back through starValue to the
  // duplicates that bought them - which is what makes the whole thing conserve exactly:
  //   SUM value(p) over calendar packs == V_total, the reward value the season actually paid.
  // Gated on that identity.
  var packLedger           = [];      // one entry per pack opened, in open order
  var cardPack             = {};      // cardKey -> index into packLedger (current album only)
  var curPack              = null;    // the pack being opened right now
  var finalAlbumNoted      = false;
  var setsCompletedInAlbum = {};
  // seeded from the tiers PACK DEFINITIONS actually authors, so retiring a tier on the sheet
  // retires it here too (and adding one needs no code change)
  var packsOpenedByTier    = {};
  Object.keys(cfg.cardsPerOpen).forEach(function(k){
    var m = /^(\d+)-star/.exec(k);
    if (m) packsOpenedByTier[Number(m[1])] = 0;
  });
  var packsOpenedTotal     = 0;
  // Packs and cards attributed to the source that paid them, for the stochastic run's per-source
  // table. Kept here rather than derived from the log afterwards: the log is a reporting artefact
  // that gets cleared and re-parsed, and re-deriving a number from formatted text is how the two
  // copies drift apart.
  var bySource             = {};
  // The cumulative per-day series the cloud charts. Deliberately NOT the `daily` array below:
  // that one feeds the existing sheet and carries collectionSize / sets-in-album, both of which
  // RESET on album advance. A progress curve must not fall to zero when a player does well.
  var dailyCloud           = [];
  // ECO GAINS from the collection feature itself. Set and album completions pay real currency out
  // of the PackConfig SET REWARDS / ALBUM REWARDS blocks, and until now that payout only ever
  // appeared as TEXT in the Note column - it was never totalled, so the feature's contribution to
  // the economy could not be read off the sheet at all. Kept per source, because a set completion
  // and an album completion are different levers.
  var setRewardGains   = {};                 // {resourceName: amount} from SET REWARDS
  var albumRewardGains = {};                 // {resourceName: amount} from ALBUM REWARDS
  function addRewardGains_(into, rewards){
    if (!rewards) return;
    REWARD_COLUMNS.forEach(function(rc){
      var v = num(rewards[rc.name]);
      if (v > 0) into[rc.name] = num(into[rc.name]) + v;
    });
  }

  // Coin-equivalent of a reward bundle, through the item_vals table the ToF model already prices
  // with. Set and album rewards pay coins, SPT and boosters, so a coins-only view would miss most
  // of what the collection feature actually hands out. A resource item_vals does not price is worth
  // 0 here - true of the packs themselves, which is correct: a pack inside a reward is valued by
  // what it goes on to deliver, not by a price nobody set.
  var _iv = (typeof itemVals_ === 'function') ? itemVals_() : {};
  function colValue_(rewards){
    if (!rewards) return 0;
    var v = 0;
    REWARD_COLUMNS.forEach(function(rc){
      var amt = num(rewards[rc.name]);
      if (!amt) return;
      var res = RES_MAP[rc.name] || rc.name;
      v += amt * num(_iv[res]);
    });
    return v;
  }
  // Split a reward's coin value equally across the cards that unlocked it, and hand each card's
  // share to the pack that supplied it. EQUALLY on purpose: a set needs all nine cards and no one
  // of them is more responsible than another, so any other split would be inventing a story about
  // which card mattered. A card whose pack is unknown (impossible today - every card comes from a
  // pack) silently drops rather than crediting the wrong pack.
  function creditCards_(keys, totalValue){
    if (!keys || !keys.length || !(totalValue > 0)) return;
    var per = totalValue / keys.length;
    keys.forEach(function(k){
      var idx = cardPack[k];
      if (idx == null || !packLedger[idx]) return;
      packLedger[idx].direct += per;
    });
  }

  function owned(key){ return collection[key] === true; }
  function acquire(key){ if (!owned(key)){ collection[key] = true; collectionSize++; return true; } return false; }

  // Effective draw multiplier for a card of `setNum`, for the album currently in progress.
  //   completed in this album -> CHAPTER_WEIGHTS.afterCompleted (only duplicates remain, so the
  //                              skew is switched off; the sheet has no before/after dimension,
  //                              which is why this half stays in code)
  //   otherwise               -> the PackConfig 'ALBUM SET SKEW' row for this album, so the skew
  //                              is a property of WHICH ALBUM the player is on. Beyond the last
  //                              authored album row the last row repeats (same convention as
  //                              getAlbumReward_). No block on the sheet -> CHAPTER_WEIGHTS.
  function chapterMultFor(setNum) {
    if (setNum === undefined || setNum === null) return 1.0;
    var idx = (setNum - 1) | 0;
    var arr;
    if (setsCompletedInAlbum[setNum]) {
      arr = CHAPTER_WEIGHTS.afterCompleted;
    } else {
      var rows = cfg.albumSetSkew || [];
      arr = rows.length ? rows[Math.min(albumIdx, rows.length - 1)]
                        : CHAPTER_WEIGHTS.beforeCompleted;
    }
    if (!arr || idx < 0 || idx >= arr.length) return 1.0;
    var v = Number(arr[idx]);
    return (isFinite(v) && v >= 0) ? v : 1.0;
  }

  // copies remaining per rarity, from the live pool
  function poolRarityCounts() {
    var counts = {};
    for (var key in pool){
      if (pool[key] <= 0) continue;
      counts[rarityOf[key]] = (counts[rarityOf[key]] || 0) + pool[key];
    }
    return counts;
  }

  function randomizeRarity(filter, rarityWeights) {
    var keys = [], wts = [], total = 0;
    for (var key in pool){
      var cnt = pool[key];
      if (cnt <= 0) continue;
      if (filter && !filter(key)) continue;
      var w = cnt * (rarityWeights ? (rarityWeights[rarityRank[rarityOf[key]]] || 0) : 1);
      if (w <= 0) continue;
      keys.push(key); wts.push(w); total += w;
    }
    if (total <= 0) {
      return -1;
    }

    var r = rand() * total;
    for (var i = 0; i < keys.length; i++){
      r -= wts[i];
      if (r < 0){
          var card = keys[i];
          var rarity = rarityRank[rarityOf[card]];
          return rarity;
        }
    }
    var last = keys[keys.length - 1];
    return rarityRank[rarityOf[last]];
  }

  function drawOneDualRandom(filter, rarityWeights, includeAllRarities, unlimitedPool) {
    var rarityIndex = randomizeRarity(filter, rarityWeights);
    if (rarityIndex < 0 && !includeAllRarities) {
      return null;
    }

    if (rarityIndex < 0 && includeAllRarities) {
      var rarityCounts = poolRarityCounts();
      var counts = [];
      for (var rarity in rarityCounts) {
          counts[rarityRank[rarity]] = rarityCounts[rarity];
      }

      var highestRarity = highestRarityAvailable(rarityWeights)
      for (var r = highestRarity + 1; r < 6; r++) {
        if (counts[r] > 0) {
          rarityIndex = r;
          break;
        }
      }
    }

    var rarityOverrides = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    if (rarityIndex >= 0) {
      rarityOverrides[rarityIndex] = 1.0;
    }

    if (unlimitedPool == true) {
      for (var i = 0; i < rarityOverrides.length; ++i) {
        rarityOverrides[i] = 1.0;
      }
    }

    var keys = [], wts = [], total = 0;
    for (var key in pool){
      var cnt = pool[key]
      if (cnt <= 0 && unlimitedPool) {
        cnt = 1;
      }

      if (cnt <= 0) continue;
      if (filter && !filter(key)) continue;
      var w = chapterMultFor(setOf[key]) * cnt * rarityOverrides[rarityRank[rarityOf[key]]];
      if (w <= 0) continue;
      keys.push(key); wts.push(w); total += w;
    }
    if (total <= 0) {
      if (!includeAllRarities) {
        return null;
      } else {
        for (var key in pool){
          if (filter && !filter(key)) continue;
          var w = chapterMultFor(setOf[key]) * rarityOverrides[rarityRank[rarityOf[key]]];
          if (w <= 0) continue;
          keys.push(key); wts.push(w); total += w;
        }
      }
    }

    if (total <= 0) {
      return null;
    }

    var r = rand() * total;
    for (var i = 0; i < keys.length; i++){
      r -= wts[i];
      if (r < 0){
          return keys[i];
        }
    }
    var last = keys[keys.length - 1];
    return last;
  }


  // One draw from the pool. Count-proportional (weight = copies x chapter multiplier) — the
  // rarity odds fall out of the pool composition and drift as copies are removed.
  // `filter` optionally restricts the eligible keys (pity). Returns null if nothing is eligible.
  // VILLE - Added the rarity weights. TWO STAGES: pick the rarity (copies x the envelope's
  // RarityWeights entry), then the card inside it (copies x chapter weight). The single-stage
  // variant Ville left beside this one - weights folded into one draw - was never called and is
  // gone: two draw models in one file is two answers to "what are this envelope's odds".
  function drawOne(filter, rarityWeights, includeAllRarities, unlimitedPool) {
    return drawOneDualRandom(filter, rarityWeights, includeAllRarities, unlimitedPool);
  }


  // The rarities a pity pull is CHASING — i.e. what a forced draw is restricted to. Recomputed per
  // roll because the pool depletes as the season runs, and restricted to what this ENVELOPE can
  // even pay: a rarity the envelope's RarityWeights give 0 is not a target, or the pity would hand
  // out a card the tier is defined never to produce.
  //   forceHighest TRUE  -> exactly the highest WEIGHTED rarity that STILL HAS COPIES. That also
  //                         makes it the empty-tier fallback: a top tier at Qty 0 drops the target
  //                         one step instead of making the pity unsatisfiable.
  //   forceHighest FALSE -> every weighted rarity that still has copies, so the forced draw is
  //                         constrained only by "new card", not by rarity (the roll already only
  //                         happens on an envelope that has produced no new card).
  // Returns a {RARITY NAME: true} set, or null when nothing qualifies (pity then does nothing).
  // The key must be the rarity NAME: the only consumer is the draw filter `targets[rarityOf[k]]`.
  // The received code keyed this branch by rank NUMBER (out[rk]), which that lookup can never
  // match — so the FALSE branch was dead, and with it the 4-star envelope's [0, 0.33, 0.66, 1.0],
  // the only non-trivial FALSE table in the workbook. Runtime-confirmed before the fix: forcing
  // that table to [1,1,1,1] moved the share of 4-star envelopes with zero new cards by 0.3 pp.
  function pityTargets(forceHighest, rarityWeights) {
    var counts = poolRarityCounts(), out = {}, any = false, r, rk;
    // No weights row at all (a tier PACK DEFINITIONS does not define) -> weight nothing out.
    var weighted = function(rank){ return !rarityWeights || rarityWeights[rank] > 0; };
    if (forceHighest){
      var best = null, bestRank = -1;
      for (r in counts){
        rk = rarityRank[r];
        if (rk > bestRank && weighted(rk)){
          bestRank = rk;
          best = r;
        }
      }
      if (best == null) return null;
      out[best] = true;
      return out;
    }
    for (r in counts){
      if (weighted(rarityRank[r])){ out[r] = true; any = true; }
    }
    return any ? out : null;
  }

  // ---- PER-PACK GUARANTEES (GuaranteedMinRarity / GuaranteedNewSnap, 2026-09-09) --------------
  // The rarities that satisfy a ">= minRank" floor, counted off the LIVE pool so a rarity that
  // runs out stops being offered. `within` optionally restricts which cards count as stocked, so
  // the floor can be asked of the unowned cards alone.
  // DEGRADATION (user decision): when nothing at or above the floor has copies left, fall back to
  // the highest rarity that DOES - the same rule pityTargets(forceHighest) already uses so a
  // 6-star pack stays satisfiable while Gold ships at Qty 0. Returns null only when `within`
  // leaves nothing stocked at all.
  function rarityFloorTargets(minRank, within) {
    var counts = {}, r, key;
    for (key in pool){
      if (pool[key] <= 0) continue;
      if (within && !within(key)) continue;
      // EFFECTIVE weight, the same quantity drawOne sorts on - a rarity whose only remaining
      // copies sit on zero-weight cards is not actually available, and offering it here would
      // hand drawOne a filter it cannot satisfy.
      if (pool[key] * chapterMultFor(setOf[key]) <= 0) continue;
      counts[rarityOf[key]] = (counts[rarityOf[key]] || 0) + pool[key];
    }
    var out = {}, any = false, best = null, bestRank = -1;
    for (r in counts){
      var rk = rarityRank[r];
      if (rk >= minRank){ out[r] = true; any = true; }
      if (rk > bestRank){ bestRank = rk; best = r; }
    }
    if (any) return out;
    if (best == null) return null;
    out[best] = true;
    return out;
  }

  // One draw for a RESERVED slot. `wantNew` and `minRank` are the guarantees still outstanding;
  // a single card discharges both when it can (user decision), which is why the first attempt
  // filters on both at once. Each fallback drops the requirement that is cheapest to lose:
  // the new-card constraint before the rarity floor, because an exhausted unowned pool is a
  // permanent condition while a thin rarity tier is not.
  function guaranteedDraw(wantNew, minRank, rarityWeigths, drawn) {
    var isNew     = function(k){ return !owned(k); };
    var atOrAbove = function(k){ return rarityRank[rarityOf[k]] >= minRank; };
    var cardKey = null, t;

    // 1. BOTH, strictly. One card discharging both guarantees is the cheapest outcome for the
    //    pack, so it is always tried first and never skipped in favour of a degraded draw.
    if (wantNew && minRank >= 0) {
      cardKey = drawOne(function(k){ return isNew(k) && atOrAbove(k) && !drawn.includes(k); }, rarityWeigths);
    }
    // 2. THE FLOOR ALONE. The new-card constraint is dropped before the rarity floor, deliberately:
    //    an exhausted unowned pool is permanent, a momentarily thin rarity tier is not.
    if (!cardKey && minRank >= 0) {
      cardKey = drawOne(function(k) { return atOrAbove(k) && !drawn.includes(k); }, rarityWeigths);
    }
    // 3. THE FLOOR IS UNREACHABLE - nothing at or above it can still be drawn. Degrade to the
    //    highest rarity that can, preferring a new card, then taking any.
    if (!cardKey && minRank >= 0){
      t = rarityFloorTargets(minRank, wantNew ? isNew : null);
      if (t) cardKey = drawOne(function(k){
        return (!wantNew || isNew(k)) && t[rarityOf[k]] === true && !drawn.includes(k);
      }, rarityWeigths);
      if (!cardKey){
        t = rarityFloorTargets(minRank, null);
        if (t) cardKey = drawOne(function(k){ return t[rarityOf[k]] === true && !drawn.includes(k); }, rarityWeigths);
      }
    }
    // 4. NEW ALONE (also the whole job when no floor was asked for).
    if (!cardKey && wantNew) {
      cardKey = drawOne(function(k) { return isNew(k) && !drawn.includes(k);}, rarityWeigths);
    }

    return cardKey || drawOne(function(k) { return !drawn.includes(k) }, rarityWeigths);                   // nothing left to be picky about
  }

  function highestCardRarity(cards) {
    var highest = -1
    for (c in cards) {
        var card = cards[c];
        var rarity = rarityRank[rarityOf[card]];
        if (rarity > highest) {
          highest = rarity;
        }
    }

    return highest;
  }

  function highestRarityAvailable(rarityWeights) {
    var highest = -1;
    if (!rarityWeights) {
      return highest;
    }
    for (var i = 0; i < rarityWeights.length; i++) {
      if (rarityWeights[i] > 0) {
          highest = i;
      }
    }

    return highest;
  }

  // The weights are read off cfg, NOT passed in: an envelope opened through a call site that forgot
  // the argument would draw with `undefined` weights, which is the C5 degradation (every card the
  // lowest stocked rarity) reintroduced one call site at a time. One source, no argument to forget.
  function openPack(packName, source, day, detail) {
    var key   = normalizePackKey(packName);
    var nCard = cfg.cardsPerOpen[key];
    if (!nCard) { Logger.log('No PACK DEFINITIONS row for "' + packName + '", skipping'); return null; }
    var pityCfg = cfg.pity[key] || { probs: [0], forceHighest: false };

    var tier = getTier(key);
    packsOpenedByTier[tier] = (packsOpenedByTier[tier] || 0) + 1;

    // VILLE - added rarity weights (PACK DEFINITIONS column E; absent -> flat, see loadPackConfig_)
    var rarityWeights = cfg.tierRarityWeights[tier];

    packsOpenedTotal++;
    // A chest-bought pack is marked here, off the SAME string sourceKey_ normalises, so the two
    // cannot disagree about what a chest is.
    curPack = { tier: key, chest: (String(source).indexOf(' Chest Opened') > 0),
                direct: 0, stars: 0, source: sourceKey_(source) };
    packLedger.push(curPack);

    var startAlbum = ALBUM_NAMES[albumIdx];
    var drawn = [], newCards = [], dupes = [];
    var setCompletionNotes = [];
    var albumNote = '';

    // (a) PITY is counted ACROSS ENVELOPES of this tier, in pityCounter[tier] - see the file
    // header. Nothing about it is per-slot, so there is no counter to initialise here: the roll
    // happens once, on the last slot, inside the loop below.

    // (c) PER-PACK GUARANTEES. Both are FLOORS ON THE FINISHED PACK, not extra forced cards: a
    // card that arrives naturally (or through pity (a)) discharges them just as well, so the only
    // slots that get forced are the ones without which the floor could no longer be met.
    // RESERVE THE TAIL: force as soon as `slots remaining == guarantees still outstanding`. With
    // one outstanding guarantee that is exactly the last slot, matching pity (b); with two it is
    // the last two. Everything before that draws normally, which is what keeps a loose guarantee
    // from changing a pack it was never going to bind on.
    // RESERVE PESSIMISTICALLY, DISCHARGE OPPORTUNISTICALLY. `outstanding` is a SUM, because a card
    // that is both new and above the floor is not guaranteed to EXIST - late in a season the only
    // drawable 5-stars can all be owned already. Reserving by max() then left a single slot to pay
    // two promises it could not both keep, and the pack came out with its rarity floor met and no
    // new card (5 of 43 packs, caught by the gate). Reserving the sum costs nothing when one card
    // does turn out to satisfy both: the counters below drop together and the extra slot is
    // released before it is ever forced.
    var guar        = cfg.guarantees[key] || { minRank: -1, newSnap: 0 };
    var gMinRank    = guar.minRank;
    var needNew     = Math.min(guar.newSnap, nCard);   // cannot promise more new cards than slots
    var needRarity  = gMinRank >= 0;
    var guaranteeOn = needRarity || needNew > 0;

    if (guar.newSnap > nCard)
      Logger.log('PackConfig GuaranteedNewSnap ' + guar.newSnap + ' on "' + key + '" exceeds its ' +
                 nCard + ' Cards/Open - capped at ' + nCard + '.');

    // VILLE - Fixed outstanding, need rarity does not add on top of needNew unless needNew is 0.
    // Reads max(), not the sum the paragraph above argues for: one card can discharge both floors,
    // so reserving two slots over-reserves. INERT at today's config (GuaranteedNewSnap is 0 on
    // every tier, so needNew is 0 and max() == sum == 1); the gate that caught the under-reserving
    // case is in harness/_mock_cards.js if GuaranteedNewSnap is ever authored above 0.
    var outstanding = function(){ return Math.max(needNew, (needRarity ? 1 : 0)); };

    for (var i = 0; i < nCard; i++){
      var isLast = (i === nCard - 1);
      var cardKey = null;

      if (guaranteeOn && (nCard - i) <= outstanding()){
        // A reserved slot answers to the guarantee alone - the pity roll below is skipped on it,
        // and so is its rand() call. With both guarantee parameters at 0 nothing is ever reserved.
        cardKey = guaranteedDraw(needNew > 0, needRarity ? gMinRank : -1, rarityWeights, drawn);
      }

      // THE PITY ROLL. Last slot only, and only when this envelope has not already produced what
      // the pity exists to deliver: a new card - or, with forceHighest, a new card of the highest
      // rarity the envelope is weighted for. `newCardsCopy` is newCards plus whatever a reserved
      // guarantee slot just put in this slot, so a guarantee that already delivered stands the
      // pity down instead of stacking a second forced card on top of it.
      //
      // ASYMMETRY, LEFT AS RECEIVED (user decision 2026-10-06: the client works this way): the
      // counter escalates on "zero new cards in the envelope" while a forceHighest tier ATTEMPTS
      // on "no new card of the top weighted rarity". A 6-card envelope nearly always contains some
      // new card, so the 5-star counter sits at 0 and its probs[0] = 0 makes the attempt a no-op -
      // the 5-star pity is therefore close to inert at today's tables, by construction and not by
      // accident. See the vacation review, C3.
      var newCardsCopy = newCards.slice();
      if (cardKey != null && !owned(cardKey)) {
        newCardsCopy.push(cardKey);
      }

      if (isLast && (newCardsCopy.length == 0 || (pityCfg.forceHighest && highestCardRarity(newCardsCopy) < highestRarityAvailable(rarityWeights)))) {
        var targets = pityTargets(pityCfg.forceHighest, rarityWeights);
        var p = pityCfg.probs[Math.min(pityCounter[tier], pityCfg.probs.length - 1)];

        if (targets && p > 0 && rand() < p)
          cardKey = drawOne(function(k){ return targets[rarityOf[k]] === true && !owned(k) && !drawn.includes(k); }, rarityWeights);
      }

      // NORMAL DRAW, then two widenings: first allowing rarities this envelope is not weighted for
      // (its own tiers are exhausted), then an unlimited pool. The second is effectively
      // unreachable - the pool is rebuilt the moment the album completes, so owning every copy IS
      // completion - and is kept as a guard against a hang, not as a model.
      if (!cardKey) {
        cardKey = drawOne(function(k){ return !drawn.includes(k) }, rarityWeights);
      }
      if (!cardKey) {
        cardKey = drawOne(function(k){ return !drawn.includes(k) }, rarityWeights, true);
      }

      if (!cardKey) {
        cardKey = drawOne(function(k){ return !drawn.includes(k) }, rarityWeights, true, true);
      }

      if (!cardKey) {
        Logger.log('Pool exhausted mid-pack on day ' + day); break;
      }

      // Discharge the guarantees against whatever actually landed, however it was drawn. The
      // rarity floor is satisfied by ANY card at or above it - it never had to be a new one.
      if (needRarity && rarityRank[rarityOf[cardKey]] >= gMinRank) needRarity = false;
      if (needNew > 0 && !owned(cardKey)) needNew--;

      // Remove the card from pool as the last step, to avoid accidentally removing more than one
      // -VILLE- (the draw helpers no longer decrement: they only pick, so a widening that picks a
      // card and is then discarded cannot take a copy with it).
      if (pool[cardKey] > 0) {
        pool[cardKey] -= 1;
      }


      drawn.push(cardKey);
      totalCardsDrawn++;

      /*
      if (rarityRank[rarityOf[cardKey]] == 5) {
        hasMaxRarityHack = true;
        rarityWeights[5] = 0.0;
      }
      */

      if (acquire(cardKey)){
        newCards.push(cardKey);
        totalNew++;
        cardPack[cardKey] = packLedger.length - 1;      // this pack supplied it

        var setNum = setOf[cardKey];
        if (setNum !== undefined && !setsCompletedInAlbum[setNum]){
          var setCards = cardKeysBySet[setNum] || [];
          if (setCards.length && setCards.every(owned)){
            setsCompletedInAlbum[setNum] = true;
            setsCompletedTotal++;
            var setId = 'Set ' + setNum;
            addRewardGains_(setRewardGains, cfg.setRewards.map[setId]);
            creditCards_(setCards, colValue_(cfg.setRewards.map[setId]));
            setCompletionNotes.push(setId + ' completed | Rewards: ' +
              formatRewards_(cfg.setRewards.map[setId]) + ' | packs opened: ' +
              formatPacksOpened_(packsOpenedByTier));
          }
        }

        if (collectionSize === totalUnique){
          var completedAlbumNum = albumIdx + 1;
          var albumReward = getAlbumReward_(cfg.albumRewards, completedAlbumNum);
          addRewardGains_(albumRewardGains, albumReward);
          creditCards_(Object.keys(collection), colValue_(albumReward));
          var albumRewardStr = formatRewards_(albumReward);
          if (!dayAlbumCompleted){
            dayAlbumCompleted = day;
            packsAtAlbum1     = packsOpenedTotal;
            cardsAtAlbum1     = totalCardsDrawn;
            cardsBySrcAtAlbum1 = {};
            for (var bsk in bySource) cardsBySrcAtAlbum1[bsk] = num(bySource[bsk].cards);
            // THE PACK BEING OPENED RIGHT NOW is not in bySource yet: `bs.cards += drawn.length`
            // runs at the END of openPack, while this completion check sits inside its per-card
            // loop. cardsAtAlbum1 already counts those cards, so without this the breakdown is
            // short by exactly the completing pack - ~1% (252.78 against 255.41), which is small
            // enough to look like rounding and is not. Caught by the sums-to-the-cards-row gate.
            var inFlight = sourceKey_(source);
            cardsBySrcAtAlbum1[inFlight] = num(cardsBySrcAtAlbum1[inFlight]) + drawn.length;
          }
          if (albumIdx < ALBUM_NAMES.length - 1){
            albumNote = ALBUM_NAMES[albumIdx] + ' -> ' + ALBUM_NAMES[albumIdx + 1] +
                        ' | Album rewards: ' + albumRewardStr + ' | Pool leftover: ' + poolBreakdown(pool);
            albumIdx            += 1;
            pool                 = buildFreshPool();
            collection           = {};
            collectionSize       = 0;
            pityCounter[tier]    = 0;
            setsCompletedInAlbum = {};
            // The next album's cards are drawn fresh, so a card key from the finished album must
            // not still point at the pack that supplied it last time - that would credit album 2's
            // rewards to album 1's packs.
            cardPack             = {};
          } else if (!finalAlbumNoted){
            albumNote = ALBUM_NAMES[albumIdx] + ' completed (final album) | Album rewards: ' +
                        albumRewardStr + ' | Pool leftover: ' + poolBreakdown(pool);
            finalAlbumNoted = true;
          }
        }
      } else {
        dupes.push(cardKey);
        totalDupes++;
        var st = cfg.starsOnDupe[rarityOf[cardKey]] || 0;
        balance += st;
        starsEarned += st;
        if (curPack) curPack.stars += st;
      }
    }

    // Validate no duplicates were given
    var hasDuplicates = new Set(drawn).size !== drawn.length;
    if (hasDuplicates) {
      console.error("ERROR, pack gave duplicate cards: " + drawn.join(", "));
    }

    // VILLE - Commented out the version that made pity require highest rarity for reset, if force highest was true
    pityCounter[tier] = (newCards.length > 0 /*&& (!pityCfg.forceHighest || highestCardRarity(newCards) >= highestRarityAvailable(rarityWeights))*/) ? 0 : pityCounter[tier] + 1;

    var note = '', setBlock = setCompletionNotes.join(' | ');
    if (setBlock && albumNote)  note = albumNote + ' ====== ' + setBlock;
    else if (setBlock)          note = setBlock;
    else if (albumNote)         note = albumNote;

    var sk = sourceKey_(source);
    var bs = bySource[sk] || (bySource[sk] = { packs: 0, cards: 0, tiers: {}, rarities: {} });
    bs.packs += 1;
    bs.cards += drawn.length;
    // Which TIER this source paid, and which RARITIES came out of it. `key` is the normalised pack
    // name, so '6-star Pack (Paid)' is counted as '6-star Pack' and the columns line up with
    // PACK_RES. Counted here rather than re-derived from the log afterwards: the log is a reporting
    // artefact that gets cleared and re-parsed, and re-deriving a number from formatted text is
    // exactly how two copies of it drift apart.
    bs.tiers[key] = num(bs.tiers[key]) + 1;
    for (var di = 0; di < drawn.length; di++){
      var dr = rarityOf[drawn[di]];
      if (dr) bs.rarities[dr] = num(bs.rarities[dr]) + 1;
    }

    return [day, packName, source, detail || '', startAlbum,
            drawn.join(', '), newCards.join(', '), dupes.join(', '), balance, note];
  }

  // Chest purchasing: gated by Min Stars + a linear urgency ramp to the final day (PackConfig
  // CHEST PURCHASING). Missing/blank parameters degrade to "never buy" rather than to the old
  // hardcoded greedy sweep — a silent behaviour change would be worse than an obvious zero.
  var minStars  = isFinite(cfg.buyMinStars) ? cfg.buyMinStars : Infinity;
  var startDay  = isFinite(cfg.buyStartDay) ? cfg.buyStartDay : Infinity;
  var endProb   = isFinite(cfg.buyEndProb)  ? cfg.buyEndProb  : 0;



  function buyProbability(day){
    if (!(day >= startDay) || !(endProb > 0)) return 0;
    var span = SEASON_DAYS - startDay;
    if (span <= 0) return endProb;
    return Math.max(0, Math.min(1, endProb * (day - startDay) / span));
  }



  // Buy ONE chest: the most expensive the balance can afford, then fill down. cfg.chests is sorted
  // by cost DESCENDING, so the first affordable entry is that chest - 380 stars becomes Gold + one
  // Bronze rather than three Silvers, which is both how a player treats a premium chest and the
  // choice that leaves the smallest remainder. Returns false when nothing is affordable.
  var chestHook = null;                                     // D120: set only by resume.open / resume.sweep
  function buyOneChest(day, output, why) {
    var chest = null;
    for (var i = 0; i < cfg.chests.length; i++)
      if (balance >= cfg.chests[i].cost){ chest = cfg.chests[i]; break; }
    if (!chest) return false;
    if (chestHook) chestHook.before();                      // D120: the play-by-play attributes each chest's rewards
    balance    -= chest.cost;
    starsSpent += chest.cost;
    var row = openPack(chest.rewardPack, chest.tier + ' Chest Opened - ' + chest.rewardPack, day,
                       'bought with ' + chest.cost + ' stars' + (why ? ' (' + why + ')' : ''));
    if (!row){
      Logger.log("Couldn't open " + chest.tier + ' chest reward "' + chest.rewardPack + '" - refunding');
      balance    += chest.cost;
      starsSpent -= chest.cost;
      return false;
    }
    chestsByTier[chest.tier] = num(chestsByTier[chest.tier]) + 1;
    chestsBought++;
    output.push(row);
    if (chestHook) chestHook.after(row, chest);
    return true;
  }



  function tryBuyChests(day, output) {
    if (!cfg.chests.length) return;
    var p = buyProbability(day);
    if (p <= 0) return;
    // One day before the end of Season, buy chest also with low balance
    // (player may not be on the last day for the sweepChests) - VILLE -
    while ((balance >= minStars || day >= SEASON_LAST_DAY - 1) && rand() < p){
      if (!buyOneChest(day, output)) break;
    }
  }



  // END-OF-SEASON SPEND-DOWN. Min Stars and the probability roll are both IGNORED here: this is not
  // a purchase decision, it is the fact that an unspent star is worth nothing once the album closes.
  // CASCADES on purpose - a chest's pack pays duplicates, duplicates pay stars, and those stars can
  // buy another chest - so the balance genuinely empties instead of stopping one chest short. The
  // only thing left afterwards is the remainder below the cheapest chest, which is unspendable.
  // Bounded by a hard iteration guard: the cascade terminates on any sane config (a chest costs
  // more stars than its pack's duplicates return), but a config where it did not would otherwise
  // hang the whole simulation rather than say so.
  function sweepChests(day, output) {
    if (!cfg.chests.length) return;
    var cheapest = Infinity;
    cfg.chests.forEach(function(c){ if (c.cost < cheapest) cheapest = c.cost; });
    var guard = 0;
    while (balance >= cheapest){
      if (++guard > CHEST_SWEEP_MAX){
        Logger.log('Chest spend-down hit its ' + CHEST_SWEEP_MAX + '-chest guard on day ' + day +
                   ' with ' + balance + ' stars left. A chest is returning more stars in ' +
                   'duplicates than it costs, so the sweep would never end - check STAR CHEST ' +
                   'COSTS & REWARDS.');
        break;
      }
      if (!buyOneChest(day, output, 'end-of-season spend-down')) break;
    }
  }

  // === Stage 1: pack acquisition from the simulated calendar ================================
  // NOTE: dailyPacksFor_ used to be called here and its result thrown away - a leftover from the
  // pre-2026-08-20 acquisition model, before packGrantPlan_ replaced the per-day expectation with
  // the discrete per-instance plan below. It ran dailySeries_ over all 25 categories on every run
  // purely to be discarded, which is the single most expensive thing the card sim did. Removed
  // 2026-09-01; output is byte-identical (no side effects - Context and DataStore are memoized and
  // it draws no random numbers), and the stochastic run repeats this work N times per segment.

  // ---- attendance: ONE draw per day, shared by every instance (D32, 2026-09-03) ---------------
  // This used to be REPORTING ONLY: it chose between '(played, no pack dropped)' and '(did not
  // play)', while each instance separately drew `participation x reach` to decide whether the
  // player took part. `reach` for a 1-day instance IS that day's active rate, so the sim asked "is
  // this player in the game on day 3?" once for Target Day, again for Flash Race, again for Night
  // Sky - and could answer yes, no, no. A player is in the game that day or they are not.
  // The live log showed it plainly: rank 1 in Target Day and 54 levels played on day 3, and no
  // participation at all in the Jigsaw instance running the same day.
  //
  // So attendance is now the shared event it always was: drawn ONCE per day here, and every
  // instance asks whether the player was around on any of ITS days. Nothing is approximated -
  // reach IS 1 - PROD(1 - p_day) over independent daily attendance, so E[attended] = reach exactly
  // and every window total is unchanged. What changes is that the draws are now consistent with
  // each other, and with the session note printed beside them.
  // Its own seeded stream still, so this cannot perturb a card draw.
  var pWd = pre.pWd, pWe = pre.pWe;
  var attRand = mulberry32((seed | 0) ^ 0x9e3779b9);
  // PER-PLAYER INTENSITY (D48). The intensity draw comes FIRST off this stream, so a player's whole
  // attendance profile is reproducible from their seed alone - and when the model is off the draw
  // is skipped rather than drawn-and-discarded, which is what keeps 'homogeneous' bit-identical to
  // the pre-2026-09-09 engine instead of merely equivalent in distribution.
  var attTarget = 0;
  if (pre.adCurve){
    attTarget = curveAt_(pre.adCurve, attRand());
    var sAtt = attendanceScale_(pWd, pWe, SEASON_DAYS, attTarget);
    pWd = Math.min(1, pWd * sAtt);
    pWe = Math.min(1, pWe * sAtt);
  }
  var playedOn = [];
  for (var ad = 1; ad <= SEASON_DAYS; ad++)
    playedOn[ad] = attRand() < (isWeekend_(ad) ? pWe : pWd);
  // Per ACTIVE day, from data_seg_beh — what an average day in this segment looks like.
  var mins = pre.mins, sess = pre.sess, lvlsP = pre.lvlsP, lvlsC = pre.lvlsC;
  function sessionNote_(){
    var bits = [];
    if (mins  > 0) bits.push(mins.toFixed(0) + ' min');
    if (sess  > 0) bits.push(sess.toFixed(1) + ' sessions');
    if (lvlsC > 0) bits.push(lvlsC.toFixed(0) + ' levels completed' +
                             (lvlsP > 0 ? ' of ' + lvlsP.toFixed(0) + ' played' : ''));
    return bits.length ? bits.join(', ') + '  (segment average for an active day)' : '';
  }
  // === Stage 1: pack acquisition, drawn PER INSTANCE ==========================================
  // Replaces the old per-(source,tier) accumulator, which walked the days adding up the fractional
  // expectation and emitted a pack every time the running total crossed 1. That was unbiased over
  // the window but wrong about days, in two ways the live log showed plainly:
  //   * it granted Target Day "rank 4", "rank 2" and "rank 1" on the SAME day. A leaderboard
  //     instance pays exactly one rank; those outcomes are mutually exclusive.
  //   * it back-loaded packs into the final week and left busy days empty, because every tier of
  //     every source held its own separate counter and a 0.3/day lane needs four days to emit.
  // The plan below carries the discrete structure instead: per instance, did the player take part,
  // and then which rung(s) did they hit. Expectation per (source, tier) is unchanged, so window
  // totals still reconcile with the gains model (see packRungs_).
  var packOpens = [], expectedTotal = 0;
  // Tickets granted to THIS player by the instance rungs that actually fired (D31). Sources with no
  // instance structure - the daily gift, the Season Pass track - are not in the plan and keep the
  // expectation path below.
  var tofRung = [];
  for (var tq = 0; tq < SEASON_DAYS; tq++) tofRung.push(0);
  var plan = pre.plan;              // per-permutation: computed once by cardSeasonPre_

  plan.forEach(function(pl){
    if (pl.noPacks) return;      // kept only for its TICKETS (D31) - it opens no envelope
    // reachHet when players differ in intensity, pl.reach when they do not. Using pl.reach under
    // the percentile model would report an expectation the cohort cannot meet: reach is concave in
    // intensity, so a mixed cohort clears a multi-day instance LESS often than a uniform one on the
    // same mean (D48). The gap is the gains model's overstatement, and SimulateCardCloud logs it.
    var rch = (pl.reachHet != null) ? pl.reachHet : pl.reach;
    pl.groups.forEach(function(g){
      g.rungs.forEach(function(rg){
        for (var t in rg.packs)
          expectedTotal += pl.participation * rch * rg.p * num(rg.packs[t]);
      });
    });
  });




  // Landing day inside an instance. A rung with a place on the requirement axis is put where that
  // progress falls (ladders are climbed in order), otherwise the day is sampled from the same
  // weights the daily gains view uses (last day for rank rewards, accrual share for collections).
  function pickDay(pl, rung){
    var day;
    if (rung && rung.progress != null && pl.days.length > 1 && !DAILY_LASTDAY[pl.cat]){
      var idx = Math.ceil(rung.progress * pl.days.length) - 1;
      day = pl.days[Math.max(0, Math.min(pl.days.length - 1, idx))];
    } else {
      var x = grantRand(), acc = 0;
      day = pl.days[pl.days.length - 1];
      for (var i = 0; i < pl.days.length; i++){
        acc += pl.dayW[i];
        if (x <= acc){ day = pl.days[i]; break; }
      }
    }
    return attendedDay_(pl, day, playedOn);
  }



  function emitRung(pl, rung, day){
    var cat = pl.cat;
    // D31: the SAME rung event that grants an envelope grants its ToF_Tickets. Whole numbers,
    // because a rung either fired for this player or it did not - the ladder pays what it says.
    if (num(rung.tickets) > 0 && day >= 1 && day <= SEASON_DAYS)
      tofRung[day - 1] = num(tofRung[day - 1]) + num(rung.tickets);
    if (pl.noPacks) return;        // past the album season: tickets yes, envelopes no (D26 + D31)
    for (var t in rung.packs){
      var n = num(rung.packs[t]);
      var whole = Math.floor(n);
      if (n - whole > 1e-12 && grantRand() < (n - whole)) whole += 1;   // fractional counts stay unbiased
      for (var k = 0; k < whole; k++)
        packOpens.push({ day: day, packName: t, source: cat, detail: rung.label });
    }
  }




  // Was the player in the game during ANY day of this instance? Shared with every other instance
  // that overlaps those days, which is the whole point (D32).
  function attended(pl){
    var d = pl.attDays || pl.days || [];
    for (var i = 0; i < d.length; i++) if (playedOn[d[i]]) return true;
    return false;
  }



  plan.forEach(function(pl){
    // attendance is shared; only the OPT-IN is drawn per instance now
    if (!attended(pl)) return;
    if (!(grantRand() < pl.participation)) return;
    pl.groups.forEach(function(g){
      if (g.exclusive){
        // a rank ladder: the player finishes in exactly ONE place
        var x = grantRand(), acc = 0, chosen = null;
        for (var i = 0; i < g.rungs.length; i++){
          acc += g.rungs[i].p;
          if (x <= acc){ chosen = g.rungs[i]; break; }
        }
        if (chosen) emitRung(pl, chosen, pickDay(pl, chosen));
      } else {
        // a milestone ladder: each rung is reached (or not) on its own survival probability
        g.rungs.forEach(function(rg){
          if (grantRand() < rg.p) emitRung(pl, rg, pickDay(pl, rg));
        });
      }
    });
  });



  // D79: the always-on sources (alwaysOnPacks_) - per ACTIVE day of the album season, on their own
  // stream so the instance draws above and the card draws below see exactly what they saw before.
  if (pre.alwaysOn && pre.alwaysOn.length){
    var aoRand = mulberry32((seed | 0) ^ 0x5bd1e995);
    var aoLast = SEASON_CUTOFF ? Math.min(SEASON_DAYS, SEASON_LAST_DAY) : SEASON_DAYS;
    pre.alwaysOn.forEach(function(src){
      for (var t in src.perDay){
        var rate = num(src.perDay[t]);
        if (!(rate > 0)) continue;
        for (var ad2 = 1; ad2 <= aoLast; ad2++){
          expectedTotal += rate * (isWeekend_(ad2) ? pWe : pWd);
          if (!playedOn[ad2]) continue;
          var whole = Math.floor(rate);
          if (rate - whole > 1e-12 && aoRand() < (rate - whole)) whole += 1;
          for (var k3 = 0; k3 < whole; k3++)
            packOpens.push({ day: ad2, packName: t, source: src.cat, detail: 'per active day' });
        }
      }
    });
  }

  // Season Pass is not instance-shaped: its packs sit on the season track and are collected as the
  // player climbs it, so every tier up to the one they reach pays out with certainty. Granting them
  // on the day that tier is reached (linear through the season) gives real provenance instead of the
  // blank Source_Detail the old path produced, and keeps the total equal to the track's cs value.
  var spPacks = pre.spPacks;        // ditto
  // D74e (2026-10-28): a player who opened the game on NO day of the season climbed no pass, so
  // their track pays nothing - neither the grant nor the expectation. The track is priced for the
  // cohort; handing it to a season with zero active days put envelopes on days the log calls
  // '(did not play)' (2-3 seasons in 200 on every cell), which pushed days-with-a-pack above
  // days-played at 100+ PAYER on the 28-day window. spAttendedDay_ has nowhere to snap such a pack.
  // The days that count are the ALBUM's (to SEASON_LAST_DAY when the cutoff is on): a player whose
  // only sessions come after the album closed - possible on a 33-day grid - has nowhere to file a
  // pass envelope either, and the forward snap is capped at the album's last day.
  var playedAny = false, lastAlbumDay = SEASON_CUTOFF ? Math.min(SEASON_DAYS, SEASON_LAST_DAY) : SEASON_DAYS;
  for (var q0 = 1; q0 <= lastAlbumDay && !playedAny; q0++) if (playedOn[q0]) playedAny = true;
  // D79: this player's OWN tier - the cohort's SPT scaled by their active days over the cohort's
  var spTierOwn = null;
  if (pre.spTrack && pre.spTrack.byTier && pre.spTrack.byTier.length){
    var ownDays = 0;
    for (var q1 = 1; q1 <= SEASON_DAYS; q1++) if (playedOn[q1]) ownDays++;
    spTierOwn = spTier_(pre.spTrack.total * ownDays / pre.spTrack.expDays, pre.spTrack.cum);
    spPacks = pre.spTrack.byTier[Math.min(spTierOwn, pre.spTrack.byTier.length - 1)] || [];
  }
  if (!playedAny) spPacks = [];
  spPacks.forEach(function(tp){
    for (var t in tp.packs){
      var n = num(tp.packs[t]);
      var whole = Math.floor(n);
      if (n - whole > 1e-12 && grantRand() < (n - whole)) whole += 1;
      expectedTotal += n;
      // D32 snapped every INSTANCE rung onto a day the player was actually in the game, but the
      // season-pass track was not instance-shaped and kept its own unsnapped day - so pass envelopes
      // landed on days the log itself marked '(did not play)'. It showed up as days-with-a-pack
      // EXCEEDING days-played (0-9 NONPAYER: 3.2 pack days against 2.6 active days), which cannot
      // happen to a real player. Snap to the nearest attended day, the same way the rungs do.
      // (2026-09-07.) The tier day is still where the pass was CLIMBED to; only the opening moves.
      var spDay = spAttendedDay_(tp.day, playedOn);
      for (var k = 0; k < whole; k++)
        packOpens.push({ day: spDay, packName: t, source: tp.source || 'Season Pass (Free)',
                         detail: tp.label });
    }
  });



  // ---- ToF: ONE ticket ledger, spent on runs (2026-09-07) ------------------------------------
  // The ledger was already here, computed inside the day walk below purely to fill the log's
  // ToF_Ticket_gains column. It is lifted out because the runs have to spend the SAME tickets the
  // column shows - a run bought out of a population average, next to a column showing this
  // player's own draw, is two models on one sheet, which is the failure this project keeps
  // re-finding. One ledger: tickets in, tickets out, both visible.
  //
  //   receive   whole tickets from the rungs that fired, plus the smooth stream discretised by a
  //             carry (daily gift, Season Pass track - no instance structure to draw)
  //   spend     on a day the player is in the game AND ToF is live: up to Runs per Active Day,
  //             one ticket each, while the balance allows
  //   run       banks with probability pBank, and then pays its WHOLE ladder. Envelopes only:
  //             the coins, boosters and SPT on that ladder are the gains model's ToF row, and
  //             counting them here as well would double them in any combined view.
  var tofIncome = pre.tofTickets || [];
  var tofCumByDay = [], tofRuns = 0, tofBanked = 0, tofBankedInSeason = 0;
  var tofStageSum = 0, tofCoinsSpent = 0, tofContinues = 0, tofWallet0 = 0;
  var tofRunRows = [];                 // one entry per run played; rendered into the day log below
  {
    var tofRand    = mulberry32((seed | 0) ^ 0x5bf03635);   // settles the trailing fraction
    var tofRunRand = mulberry32((seed | 0) ^ 0x1f83d9ab);   // its OWN stream: adding runs must not
                                                            // reshuffle the carry, or every prior
                                                            // seed would produce a new season
    // A THIRD stream, for the same reason: the slot model made the banked ladder fractional, and
    // settling those fractions off either stream above would have reshuffled the ticket carry or
    // the run outcomes. `whole` floors and then buys the remainder with one draw, so the payout is
    // unbiased over seeds - a ladder worth 0.4 envelopes pays one on 40% of banked runs instead of
    // rounding to nothing.
    var tofPayRand = mulberry32((seed | 0) ^ 0x94d049bb);
    // A FOURTH stream, for the door picks and the continue decisions. Same reasoning again: the
    // walk draws a variable number of times per run (a run that buys three continues draws far more
    // than one that dies at stage 2), so putting it on any stream above would make the number of
    // draws depend on the outcome and reshuffle everything downstream of it.
    var tofWalkRand = mulberry32((seed | 0) ^ 0x2b3f7d19);
    // ONE wallet for the season, drawn from the segment's measured coin-balance percentiles and
    // depleted by every continue bought. Per-run redraws would give a player infinite coins across
    // 25 runs, which is exactly the constraint that makes the deep continue rungs unreachable.
    var tofW = (pre.tof && pre.tof.walk) ? pre.tof.walk : null;
    var tofWallet = { coins: 0 };
    if (tofW && tofW.balances && tofW.balances.length)
      tofWallet.coins = num(tofW.balances[Math.floor(tofWalkRand() * tofW.balances.length)]);
    tofWallet0 = tofWallet.coins;
    var whole = function(x){
      var n = Math.floor(num(x)), fr = num(x) - n;
      if (fr > 1e-12 && tofPayRand() < fr) n += 1;
      return n;
    };
    var T = pre.tof;
    var carry = 0, cum = 0, bal = 0, lastPay = 0;
    for (var td = DAILY_DAYS; td >= 1; td--) if (num(tofIncome[td - 1]) > 0){ lastPay = td; break; }
    for (var d1 = 1; d1 <= SEASON_DAYS; d1++){
      var got = num(tofRung[d1 - 1]);                 // drawn rungs: already whole tickets
      carry += num(tofIncome[d1 - 1]);                // the rest: expectation, carried to whole ones
      while (carry >= 1){ carry -= 1; got += 1; }
      // The last day that pays anything settles what is left, so the season total is unbiased
      // rather than always rounded down: a segment earning 0.9 tickets a season would otherwise
      // ALWAYS show 0, which is a different claim from "usually none, sometimes one".
      if (d1 === lastPay && carry > 1e-12 && tofRand() < carry){ got += 1; carry = 0; }
      cum += got; bal += got;

      if (T && T.runsPerDay > 0 && playedOn[d1] && T.live[d1]){
        var nRuns = Math.min(T.runsPerDay, Math.floor(bal / T.perRun));
        for (var rn = 0; rn < nRuns; rn++){
          bal -= T.perRun; tofRuns++;
          // THE RUN IS PLAYED, not drawn (2026-09-09). walkTofRun_ opens a real door at every
          // stage; what it returns is an outcome, not an average, and the wallet it spends from
          // carries over to the next run.
          var wr = tofW ? walkTofRun_(tofW, tofWalkRand, tofWallet)
                        : { banked: (tofRunRand() < T.pBank), stage: T.cashOut,
                            envelopes: T.packs, tickets: T.ticketsBack, coinsSpent: 0,
                            continues: 0, doors: [] };
          tofStageSum   += num(wr.stage);
          tofCoinsSpent += num(wr.coinsSpent);
          tofContinues  += num(wr.continues);
          // ONE LOG ROW PER RUN (user, 2026-09-09), whether it banked or not - a run that met a pig
          // at stage 3 is the outcome most worth seeing, and it produces no pack row to carry it.
          // Uses the existing columns, so LOG_COLS is unchanged.
          tofRunRows.push({ day: d1, run: tofRuns, banked: wr.banked, stage: wr.stage,
                            continues: wr.continues, coins: wr.coinsSpent,
                            wallet: tofWallet.coins, tickets: wr.tickets,
                            envelopes: wr.envelopes });
          if (!wr.banked) continue;                   // met a Pig and stopped: the pot is LOST
          tofBanked++;
          // The walk's OWN outcome is the expectation now (user decision): granted and expected
          // are the same number for ToF, because the run was played rather than averaged.
          var tkBack = num(wr.tickets);
          if (tkBack > 0){
            var tb = whole(tkBack);
            if (tb > 0){ bal += tb; cum += tb; }
          }
          // D26: after the album closes there is nowhere to put a card, so envelopes stop. The
          // TICKETS above do not - ToF is always-on and has no relationship to the album season.
          if (SEASON_CUTOFF && d1 > SEASON_LAST_DAY) continue;
          tofBankedInSeason++;
          for (var tp in wr.envelopes){
            var nEnv = whole(wr.envelopes[tp]);
            expectedTotal += num(wr.envelopes[tp]);
            for (var q = 0; q < nEnv; q++)
              packOpens.push({ day: d1, packName: tp, source: TOF_CAT,
                               detail: 'run ' + tofRuns + ', banked at stage ' + wr.stage });
          }
        }
      }
      tofCumByDay.push(cum);
    }
    // REPORT BOTH RATES (user decision: report, do not gate). The walk's realised bank rate and the
    // gains model's P(run banks) price the same run two ways - one plays the doors with a wallet
    // that depletes, the other integrates over wallet percentiles - so they will not match on one
    // player's dice. A standing gap across many seasons is the thing worth noticing, and it can
    // only be noticed if both numbers are printed side by side.
    if (T)
      Logger.log('ToF: ' + tofRuns + ' runs, ' + tofBanked + ' banked (walk ' +
                 (tofRuns > 0 ? (100 * tofBanked / tofRuns).toFixed(1) : '0.0') + '%, model ' +
                 (T.pBank * 100).toFixed(2) + '%), mean stage ' +
                 (tofRuns > 0 ? (tofStageSum / tofRuns).toFixed(1) : '0') + ', ' +
                 tofContinues + ' continues for ' + tofCoinsSpent + ' coins of a ' +
                 tofWallet0 + '-coin wallet, for ' + seg + ' ' + payer);
  }

  // D89: what the model granted by album day pre.collectGrants, by source group x tier, BEFORE any
  // calibration (the calibration pass reads it); then the album-data calibration on every grant - k < 1
  // thins, k > 1 duplicates, on its own stream so no other draw in the season moves
  var grantsBy = null;
  if (pre.collectGrants){
    grantsBy = {};
    packOpens.forEach(function(po){
      if (po.day > pre.collectGrants) return;
      var gk = albumCatGroup_(po.source) + '|' + po.packName;
      grantsBy[gk] = num(grantsBy[gk]) + 1;
    });
  }
  if (pre.calib && pre.calib.k){
    var calRand = mulberry32((seed | 0) ^ 0x6c8e9cf5), calOut = [];
    packOpens.forEach(function(po){
      var kk = albumK_(pre.calib, po.source, po.packName);
      if (kk === 1){ calOut.push(po); return; }
      var nn = Math.floor(kk), fr = kk - nn;
      if (fr > 1e-12 && calRand() < fr) nn += 1;
      for (var qq = 0; qq < nn; qq++) calOut.push(po);
    });
    packOpens = calOut;
  }

  packOpens.sort(function(a, b){ return a.day - b.day; });
  Logger.log('Stage 1: ' + packOpens.length + ' packs granted (expected ' +
             expectedTotal.toFixed(2) + ') for ' + seg + ' ' + payer);

  // === Stage 2: walk every day; open packs, sweep chests, snapshot running totals ============
  var output = [], daily = [], packIdx = 0;
  // Two ticket streams feed the ledger above, deliberately. The instance-shaped sources are DRAWN
  // per rung, so a player who reaches Jigsaw milestone #2 banks the 2 tickets that rung pays - the
  // whole number, not a slice of the population average. Everything else (daily gift, Season Pass
  // track) has no per-instance structure to draw, so it keeps the smooth expectation and is
  // discretised by a carry. Adding them would double-count, which is why pre.tofTickets EXCLUDES
  // every category the plan covers.
  var tofCum = 0;
  var stopDay = (opts && opts.stopBeforeDay >= 1) ? Math.round(opts.stopBeforeDay) : 0;   // D120
  for (var day = 1; day <= SEASON_DAYS; day++){
    if (stopDay && day >= stopDay) break;                   // D120: the morning of day d
    var rowsBefore = output.length;
    tofCum = num(tofCumByDay[day - 1]);

    // THE RUNS THIS DAY PLAYED, one row each, BEFORE the envelopes they won are opened - so the
    // log reads in the order it happened: the run, then the packs it paid for. A run that met a pig
    // produces no pack row at all, and this is the only place it appears.
    for (var tri = 0; tri < tofRunRows.length; tri++){
      var tw = tofRunRows[tri];
      if (tw.day !== day) continue;
      var envTxt = [];
      for (var ek in tw.envelopes) if (num(tw.envelopes[ek]) > 0)
        envTxt.push(num(tw.envelopes[ek]) + ' x ' + ek);
      output.push([day, '', TOF_CAT,
                   'run ' + tw.run + (tw.banked ? ', BANKED at stage ' + tw.stage
                                                : ', met a pig at stage ' + tw.stage),
                   ALBUM_NAMES[albumIdx], '', '', '', balance,
                   (tw.banked ? 'won ' + (envTxt.length ? envTxt.join(', ') : 'no envelope') +
                                (num(tw.tickets) > 0 ? ' + ' + tw.tickets + ' tickets' : '')
                              : 'pot lost') +
                   (tw.continues > 0 ? ' | ' + tw.continues + ' continue(s) for ' + tw.coins +
                                       ' coins, wallet left ' + Math.round(tw.wallet) : '')]);
    }

    while (packIdx < packOpens.length && packOpens[packIdx].day === day){
      var open = packOpens[packIdx];
      var row = openPack(open.packName, open.source, day, open.detail);
      if (row){
        output.push(row);
        tryBuyChests(day, output);
      }
      packIdx++;
    }

    // SPEND-DOWN (user, 2026-09-09). Players were finishing the season sitting on stars they never
    // spent: 'Min Stars to Consider Buying' is 250 while the mean earned is ~204, so the gate was
    // rarely cleared at all and whatever was banked simply stayed banked. On the album's last day
    // the threshold and the probability roll are both ignored and the balance is spent down until
    // nothing is affordable. Deliberately AFTER the day's own pack opens, so the duplicates those
    // packs paid are in the balance being swept.
    if (CHEST_SWEEP && SEASON_CUTOFF && day === SEASON_LAST_DAY) sweepChests(day, output);

    if (output.length === rowsBefore){
      var played = playedOn[day];
      output.push([day, '', played ? '(played, no pack dropped)' : '(did not play)',
                   played ? sessionNote_() : '', ALBUM_NAMES[albumIdx],
                   '', '', '', balance, '']);
    }

    // Stamp the day's ticket count onto every row the day produced - pack opens, the chest opens
    // tryBuyChests pushed from inside openPack's loop, and the "(did not play)" filler alike. Done
    // here rather than in openPack because openPack does not know the day's running total and is
    // called from two places; this way no row can be missed and none can get a stale value.
    for (var tr = rowsBefore; tr < output.length; tr++) output[tr][LOG_COLS.length - 1] = tofCum;

    // totalNew, not collectionSize: unique cards ACQUIRED across the season, which keeps rising
    // through an album advance instead of resetting to 0. albumPct passes 100% the same way, so
    // "finished album 1 and a third into album 2" reads 133%.
    dailyCloud.push({ packs: packsOpenedTotal, cards: totalCardsDrawn, unique: totalNew,
                      sets: setsCompletedTotal,
                      albumPct: (albumIdx + (totalUnique ? collectionSize / totalUnique : 0)) * 100,
                      balance: balance });
    daily.push([day, balance, collectionSize,
                totalUnique ? collectionSize / totalUnique : 0,
                countKeys_(setsCompletedInAlbum), albumIdx + 1, packsOpenedTotal]);
  }



  // ---- D120: THE SEASON ON THE MORNING OF DAY d, WITH ITS OWN OPEN ROUTINE ---------------------
  // What the play-by-play needs to continue this player's album through one day of its own: the
  // state (album, sets, stars, the set closest to done) and openPack itself. Every open goes through
  // the routine above - rarity weights, pity counters carried across envelopes, guarantees, the pool
  // as depleted so far - and through tryBuyChests' purchase rule, one chest at a time so each
  // chest's cards and rewards can be attributed to its own row. The reward a set or an album
  // completion pays is returned as the DIFFERENCE it made to setRewardGains / albumRewardGains.
  var resume = null;
  if (stopDay){
    var gainsClone_ = function(g){ var o = {}; for (var k0 in g) o[k0] = num(g[k0]); return o; };
    var gainsDiff_ = function(now, was){
      var o = {}, any = false;
      for (var k1 in now){ var dlt = num(now[k1]) - num(was[k1]); if (dlt > 1e-9){ o[k1] = dlt; any = true; } }
      return any ? o : null;
    };
    var tracked_ = function(fn){
      var events = [], s0 = gainsClone_(setRewardGains), a0 = gainsClone_(albumRewardGains);
      var close = function(row, chest){
        events.push({ row: row, chest: chest || null, setRew: gainsDiff_(setRewardGains, s0),
                      albumRew: gainsDiff_(albumRewardGains, a0) });
        s0 = gainsClone_(setRewardGains); a0 = gainsClone_(albumRewardGains);
      };
      chestHook = { before: function(){}, after: close };
      try { fn(close); } finally { chestHook = null; }
      return events;
    };
    resume = {
      day: stopDay,
      /** Opens one envelope on the stop day, then lets the chest rule buy (as the day walk does after
       *  every pack). Returns [{row, chest, setRew, albumRew}] - row in LOG_COLS order. */
      open: function(packName, source, detail){
        return tracked_(function(close){
          var row = openPack(packName, source, stopDay, detail);
          if (!row) return;
          close(row, null);
          var tmp = [];
          tryBuyChests(stopDay, tmp);
        });
      },
      /** The end-of-season spend-down, when the stop day is the album's last day (the day walk's rule). */
      sweep: function(){
        if (!(CHEST_SWEEP && SEASON_CUTOFF && stopDay === SEASON_LAST_DAY)) return [];
        return tracked_(function(){ var tmp = []; sweepChests(stopDay, tmp); });
      },
      state: function(){
        var best = null;
        for (var sn in cardKeysBySet){
          if (setsCompletedInAlbum[sn]) continue;
          var keys = cardKeysBySet[sn] || [], have = 0;
          for (var q = 0; q < keys.length; q++) if (owned(keys[q])) have++;
          if (!keys.length) continue;
          if (!best || have > best.owned || (have === best.owned && +sn < +best.set))
            best = { set: sn, owned: have, size: keys.length };
        }
        var played = 0;
        for (var pd = 1; pd < stopDay; pd++) if (playedOn[pd]) played++;
        return { album: ALBUM_NAMES[albumIdx], albumIdx: albumIdx, balance: balance,
                 owned: collectionSize, totalUnique: totalUnique,
                 setsDone: countKeys_(setsCompletedInAlbum), setsInAlbum: countKeys_(cardKeysBySet),
                 bestSet: best, packs: packsOpenedTotal, cards: totalCardsDrawn,
                 setsTotal: setsCompletedTotal, playedBefore: played, playsToday: !!playedOn[stopDay],
                 inSeason: !SEASON_CUTOFF || stopDay <= SEASON_LAST_DAY };
      }
    };
  }

  // ---- CLOSE THE STAR CHAIN, and roll the ledger up per tier --------------------------------
  // See the block comment on packLedger. chestDirect is the reward credit that landed on packs
  // bought with stars; chestStars is the stars those same packs paid back in duplicates. A star
  // earned is therefore worth chestDirect / (starsEarned - chestStars) - the fixed point, closed.
  //
  // Dividing by starsEARNED, not stars SPENT, is deliberate: stars left unspent at the end of the
  // season buy nothing, and a per-star value computed off spend alone would price them as if they
  // had. The end-of-season sweep empties most of the balance, so the two are close - but "close"
  // is not "equal", and the difference is exactly the leftover a player never converts.
  var packValue = { byTier: {}, packsByTier: {}, total: 0, starValue: 0, rewardValue: 0 };
  {
    var chestDirect = 0, chestStars = 0, totalDirect = 0;
    packLedger.forEach(function(pk){
      totalDirect += pk.direct;
      if (pk.chest){ chestDirect += pk.direct; chestStars += pk.stars; }
    });
    var denom = starsEarned - chestStars;
    packValue.starValue = (denom > 1e-9) ? chestDirect / denom : 0;
    packValue.rewardValue = totalDirect;
    packLedger.forEach(function(pk){
      if (pk.chest) return;                       // its credit flows back through starValue
      var v = pk.direct + pk.stars * packValue.starValue;
      packValue.byTier[pk.tier] = num(packValue.byTier[pk.tier]) + v;
      packValue.packsByTier[pk.tier] = num(packValue.packsByTier[pk.tier]) + 1;
      packValue.total += v;
    });
  }

  Logger.log('Stage 2: ' + output.length + ' output rows.');
  Logger.log('Collection ECO GAINS - set rewards: ' + formatRewards_(setRewardGains) +
             ' | album rewards: ' + formatRewards_(albumRewardGains));

  return {
    daily: daily, dailyCloud: dailyCloud, log: output, bySource: bySource,
    packsOpenedTotal: packsOpenedTotal, packsOpenedByTier: packsOpenedByTier,
    totalCardsDrawn: totalCardsDrawn, totalNew: totalNew, totalDupes: totalDupes,
    starsEarned: starsEarned, starsSpent: starsSpent, balance: balance,
    setsCompletedTotal: setsCompletedTotal, albumIdx: albumIdx,
    dayAlbumCompleted: dayAlbumCompleted, expectedTotal: expectedTotal,
    packsAtAlbum1: packsAtAlbum1, cardsAtAlbum1: cardsAtAlbum1,
    cardsBySrcAtAlbum1: cardsBySrcAtAlbum1,
    setRewardGains: setRewardGains, albumRewardGains: albumRewardGains,
    packValue: packValue,
    collection: collection, collectionSize: collectionSize,
    tofTickets: tofCum, tofExpected: num(pre.tofExpected),
    tofRuns: tofRuns, tofBanked: tofBanked, tofBankedInSeason: tofBankedInSeason,
    // The played run, and the spend-down, as numbers the cloud sheet can average.
    // tofStageMean is the mean stage REACHED across every run - the pig ones included, since a run
    // that died at stage 3 is exactly what pulls this number down and is the reason to look at it.
    tofStageMean: (tofRuns > 0) ? tofStageSum / tofRuns : 0,
    tofCoinsSpent: tofCoinsSpent, tofContinues: tofContinues, tofWallet: tofWallet0,
    chestsBought: chestsBought, chestsByTier: chestsByTier,
    resume: resume,                         // D120: null unless opts.stopBeforeDay
    spTier: spTierOwn,                      // D79: this player's own Season Pass tier (null: cohort's)
    grantsBy: grantsBy,                     // D89: the calibration pass's tally (null otherwise)
    // How many of the 33 days this player opened the game. Drawn once per day above (D32) and used
    // by every instance, so it is the same attendance the packs were granted against - not a
    // second estimate of it. The cloud sheet divides by this to answer "packs on a day I play".
    activeDays: (function(){ var n = 0;
      for (var q = 1; q <= SEASON_DAYS; q++) if (playedOn[q]) n++;
      return n; })()
  };
}


function SimulatePackOpenings() {
  requireCompanions_();
  var ss     = SpreadsheetApp.getActiveSpreadsheet();
  var simOut = ss.getSheetByName(SHEET_SIM);
  var album  = ss.getSheetByName(cardSheet_(SHEET_ALBUM));   // D79
  if (!simOut) throw new Error("Sheet '" + SHEET_SIM + "' not found.");
  if (!album)  throw new Error("Sheet '" + SHEET_ALBUM + "' not found.");

  var cfg           = loadPackConfig_();
  var CARDS_PER_SET = cfg.cardsPerSet;
  var ALBUM_NAMES   = cfg.albumNames;

  // ---- selection: a real (segment x payer) pair, same keys the rest of the engine uses -------
  var seg   = String(simOut.getRange(SIM_SEG_CELL).getValue()   || '').trim();
  var payer = String(simOut.getRange(SIM_PAYER_CELL).getValue() || '').trim().toUpperCase();
  if (!seg)   throw new Error(SHEET_SIM + '!' + SIM_SEG_CELL + ' is empty, pick a player segment.');
  // D94: any segment data_seg_beh carries (250+, ALL), under any label that means it ('100+' = 100-249)
  if (!cardSegKnown_(seg))
    throw new Error('Unknown segment "' + seg + '" (use ' + cardSegNames_().join(' / ') + ').');
  if (payer !== 'NONPAYER' && payer !== 'PAYER')
    throw new Error(SHEET_SIM + '!' + SIM_PAYER_CELL + ' must be NONPAYER or PAYER (got "' + payer + '").');

  var seed = Number(simOut.getRange(SIM_SEED_CELL).getValue());
  if (!seed || !isFinite(seed)) {
    seed = Math.floor(Math.random() * 2147483647) + 1;
    simOut.getRange(SIM_SEED_CELL).setValue(seed);
  }

  var cat = loadCardCatalog_(cfg, album);
  var pre = cardSeasonPre_(seg, payer, Context.get());
  var res = runOneCardSeason_(seg, payer, seed, cfg, cat, pre);

  // unpack into the names the write block below has always used
  var SEASON_DAYS      = DAILY_DAYS;
  var daily            = res.daily,              output             = res.log,
      packsOpenedTotal = res.packsOpenedTotal,   totalCardsDrawn    = res.totalCardsDrawn,
      totalNew         = res.totalNew,           totalDupes         = res.totalDupes,
      starsEarned      = res.starsEarned,        starsSpent         = res.starsSpent,
      balance          = res.balance,            setsCompletedTotal = res.setsCompletedTotal,
      albumIdx         = res.albumIdx,           dayAlbumCompleted  = res.dayAlbumCompleted,
      expectedTotal    = res.expectedTotal,      setRewardGains     = res.setRewardGains,
      albumRewardGains = res.albumRewardGains,   collection         = res.collection;
  var catalog = cat.catalog, totalUnique = cat.totalUnique;
  var CARDS_PER_SET = cfg.cardsPerSet, ALBUM_NAMES = cfg.albumNames;

  // --- write running totals ------------------------------------------------------------------
  simOut.getRange(TOTALS_FIRST_ROW, 1, SEASON_DAYS, daily[0].length).setValues(daily);
  // D74c: the block holds TOTALS_BLOCK_DAYS rows; a shorter window blanks the rest rather than
  // leaving the last 33-day run's days 29..33 under this run's 28
  if (TOTALS_BLOCK_DAYS > SEASON_DAYS)
    simOut.getRange(TOTALS_FIRST_ROW + SEASON_DAYS, 1, TOTALS_BLOCK_DAYS - SEASON_DAYS, daily[0].length).clearContent();

  // --- write tally ---------------------------------------------------------------------------
  var tally = [
    [packsOpenedTotal], [totalCardsDrawn], [totalNew], [totalDupes],
    [starsEarned], [starsSpent], [balance], [setsCompletedTotal],
    [albumIdx + 1], [dayAlbumCompleted || '-'],
    [Math.round(expectedTotal * 100) / 100], [seg + ' / ' + payer]
  ];
  simOut.getRange(TALLY_FIRST_ROW, 2, tally.length, 1).setValues(tally);

  // --- collection eco gains (2026-08-21) ------------------------------------------------------
  // What the collection feature PAYS OUT, as numbers. Set and album completions grant real currency
  // from the PackConfig SET REWARDS / ALBUM REWARDS blocks, and that payout previously existed only
  // as text in a Note cell, so the feature's contribution to the economy could not be read off the
  // sheet. Written as its OWN block beside the tally rather than appended to it: the tally column
  // starts at row 42 and the pack log's bar sits at row 55, so four more rows would collide.
  // Coins get their own cell because that is the currency every other lane is measured in.
  // SIX rows since D33: the last two are the ToF ticket count this season drew and the expectation
  // EcoGainsSim carries. One season is one sample from a wide distribution, so the drawn number on
  // its own invited reading a p90 run as a disagreement between the two models. They sit side by
  // side now. Still clear of the pack log's bar at row 55.
  simOut.getRange(REWARD_TALLY_ROW, REWARD_TALLY_COL + 1, 6, 1).setValues([
    [num(setRewardGains['Coins'])],
    [formatRewards_(setRewardGains)],
    [num(albumRewardGains['Coins'])],
    [formatRewards_(albumRewardGains)],
    [num(res.tofTickets)],
    [Math.round(num(res.tofExpected) * 100) / 100]
  ]);

  // --- write pack log ------------------------------------------------------------------------
  // STALE-SHEET GUARD. The log clear below wipes LOG_COLS.length columns. If Col_Cards_Daily is still the
  // pre-2026-08-18 layout its Album/Set labels sit in column J, INSIDE that span, so the clear would
  // silently destroy the first column of every 3x3 grid — the grids then render 2 wide and nothing
  // reports an error. Detect it and stop before writing anything.
  var stale = staleGridColumn_(simOut);
  if (stale){
    var msg = 'Col_Cards_Daily is the OLD layout: Album/Set labels found in column ' + stale +
              ', inside the pack log (A..' + colLetter_(LOG_COLS.length) + '). Re-import ' +
              'display/SimOutput_v2.xlsx: the log gained a "Source_Detail" column and the grids ' +
              'moved to ' + colLetter_(LOG_COLS.length + 2) + '. Nothing was written.';
    Logger.log(msg);
    SpreadsheetApp.getActive().toast(msg, 'SimulatePackOpenings - STOPPED', 15);
    throw new Error(msg);
  }
  var outCols = LOG_COLS.length;
  var lastRow = simOut.getLastRow();
  if (lastRow >= OUT_START_ROW)
    simOut.getRange(OUT_START_ROW, 1, lastRow - OUT_START_ROW + 1, outCols).clearContent();
  if (output.length)
    simOut.getRange(OUT_START_ROW, 1, output.length, outCols).setValues(output);

  writeAlbumGrids_(simOut, catalog, collection, albumIdx, CARDS_PER_SET, ALBUM_NAMES.length);

  // The column count and the last header are in the toast so "is the pasted code current?" is
  // answerable from one run. All .gs files share one namespace and LOG_COLS is a `var`, so a second
  // (older) copy of this file in the project silently overrides it by load order - the sim then
  // writes the OLD number of columns and nothing anywhere says so. If this reads 10 / "Note" while
  // the repo says 11 / "ToF_Ticket_gains", the project is running someone else's LOG_COLS.
  SpreadsheetApp.getActive().toast(
    flatWeightWarning_(cfg) +
    'log ' + outCols + ' cols, last "' + LOG_COLS[LOG_COLS.length - 1] + '" | ' +
    'Opened ' + packsOpenedTotal + ' packs (expected ' + expectedTotal.toFixed(1) + '), ' +
    num(res.tofTickets) + ' ToF tickets (expected ' + num(res.tofExpected).toFixed(1) + '), ' +
    seg + ' ' + payer + ', ' + ALBUM_NAMES[albumIdx] + ' (catalog ' + totalUnique +
    ', balance ' + balance + ', seed ' + seed + ') | set rewards ' +
    formatRewards_(setRewardGains) + ' | album rewards ' + formatRewards_(albumRewardGains),
    'SimulatePackOpenings', 6);
  return packsOpenedTotal;
}

function countKeys_(o){ var n = 0; for (var k in o) if (o[k]) n++; return n; }

// Prefix for a run's toast when PACK DEFINITIONS had no RarityWeights for some tier and the draw
// fell back to flat weights. Empty string when the sheet is complete, so a healthy run reads
// exactly as it did before.
function flatWeightWarning_(cfg){
  var t = (cfg && cfg.flatWeightTiers) || [];
  if (!t.length) return '';
  return 'NO RarityWeights (col E) for tier(s) ' + t.join(', ') + ' -> FLAT weights, rarity by ' +
         'pool alone. Completion reads FAR too high. | ';
}

// Tally key for a pack's source. A chest's log Source names the reward pack too
// ('Gold Chest Opened - 5-star Pack'), which in a per-source table would spread the chests across
// one row per (tier, pack) pair; this collapses them to the tier. THE LOG TEXT IS UNCHANGED - only
// the tally key is normalised, so the single-player sheet reads exactly as it always has.
function sourceKey_(source){
  var s = String(source == null ? '' : source);
  var i = s.indexOf(' Chest Opened');
  return (i > 0) ? ('Star Chest (' + s.slice(0, i) + ')') : s;
}

/** Column LETTER of any 'Album #N' / 'Set #N' label sitting inside the pack log's own columns,
 *  or '' when the sheet layout is current. Cheap scan of the log block's header-ish rows. */
function staleGridColumn_(simOut){
  var n = LOG_COLS.length;
  var rng = simOut.getRange(OUT_START_ROW - 2, 1, 8, n);
  var v = rng.getValues();
  for (var r = 0; r < v.length; r++)
    for (var c = 0; c < v[r].length; c++){
      var t = String(v[r][c] == null ? '' : v[r][c]).trim();
      if (/^(Album|Set)\s*#\s*\d+$/i.test(t)) return colLetter_(c + 1);
    }
  return '';
}

/** Writes a fresh Album/Set scaffold to the right of the pack log and returns its anchors.
 *  Layout per album:  'Album #N' <album name>
 *                     'Set #K'   <set name>
 *                     3 x GRID_DIM rows of grid
 *  Set numbers and names come from the CATALOG, so the scaffold always matches AlbumConfig.
 *  Only called when no anchors exist at all: a sheet that still has its labels is never rewritten,
 *  so a hand-arranged layout survives untouched. */
function buildGridScaffold_(simOut, catalog, cardsPerSet, albumCount){
  var setNums = [], seen = {}, nameOf = {};
  catalog.forEach(function(c){
    if (c.setNum == null || isNaN(c.setNum) || seen[c.setNum]) return;
    seen[c.setNum] = true;
    setNums.push(c.setNum);
    nameOf[c.setNum] = c.setName || '';
  });
  setNums.sort(function(a, b){ return a - b; });
  if (!setNums.length) return {};
  var col = gridCol_();                          // shared with the builder's GRID_C0
  var shape = gridShape_(cardsPerSet);
  var blank = []; for (var q0 = 0; q0 < shape.w; q0++) blank.push('');
  var top = OUT_START_ROW - 1;                   // the log's header row; the grid block starts here
                                                 // so an existing 'Album #1' is overwritten in place
                                                 // rather than duplicated one row below it
  var albums = Math.max(1, Math.round(albumCount || 1));
  var rows = [], anchors = {};
  for (var a = 1; a <= albums; a++){
    anchors[a] = {};
    rows.push(['Album #' + a].concat(blank.slice(1)));
    for (var i = 0; i < setNums.length; i++){
      var sn = setNums[i];
      anchors[a][sn] = { row: top + rows.length, col: col };   // sheet row this Set label lands on
      rows.push(['Set #' + sn, nameOf[sn]].concat(blank.slice(2)));
      for (var g = 0; g < shape.h; g++) rows.push(blank.slice());
    }
    rows.push(blank.slice());                    // blank spacer between albums
  }
  // Clear the whole grid region first, INCLUDING any column between the log and the block. A damaged
  // sheet keeps a legacy block one column to the left (that is how the live sheet ended up with a
  // 2-wide grid), and writing the new scaffold beside it would leave two 'Album #1' labels inside
  // the scan range - after which findGridAnchors_ has two candidate origins and picks by row order.
  // Cleared to the block's full height so a shrunk scaffold cannot leave ghost rows below it either.
  var legacyFrom = LOG_COLS.length + 1;
  var wipeCols = (col + shape.w) - legacyFrom;
  simOut.getRange(top, legacyFrom, rows.length + GRID_DIM, wipeCols).clearContent();
  simOut.getRange(top, col, rows.length, shape.w).setValues(rows);
  Logger.log('Rebuilt grid scaffold: ' + albums + ' albums x ' + setNums.length +
             ' sets at column ' + colLetter_(col) + ', ' + rows.length + ' rows.');
  return anchors;
}

/** Finds "Album #N" and "Set #N" labels in the grid area. Returns { albumNum: { setNum: {row,col} } }
 *  where each Set is attached to the most recent Album label above-left of it. */
function findGridAnchors_(simOut) {
  var range  = simOut.getRange(gridScanRange_());
  var values = range.getValues();
  var r0 = range.getRow(), c0 = range.getColumn();
  var labels = [];
  values.forEach(function(row, ri){
    row.forEach(function(cell, ci){
      if (!cell) return;
      var s = String(cell).trim(), m;
      if ((m = s.match(/^Album\s*#\s*(\d+)$/i)))
        labels.push({ type:'album', num:Number(m[1]), row:r0 + ri, col:c0 + ci });
      else if ((m = s.match(/^Set\s*#\s*(\d+)$/i)))
        labels.push({ type:'set', num:Number(m[1]), row:r0 + ri, col:c0 + ci });
    });
  });
  labels.sort(function(a, b){ return a.row - b.row || a.col - b.col; });
  var anchors = {}, currentAlbum = 1;
  labels.forEach(function(l){
    if (l.type === 'album'){ currentAlbum = l.num; return; }
    anchors[currentAlbum] = anchors[currentAlbum] || {};
    if (!anchors[currentAlbum][l.num]) anchors[currentAlbum][l.num] = { row: l.row, col: l.col };
  });
  return anchors;
}

/** Paints each labeled Album's 3x3 set grids:
 *   Album # < current -> every card shown (that album was completed)
 *   Album # == current -> the in-progress collection
 *   Album # > current -> blank (not reached) */
function writeAlbumGrids_(simOut, catalog, collection, albumIdx, cardsPerSet, albumCount) {
  var anchors = findGridAnchors_(simOut);
  // Rebuild on PARTIAL damage, not just total absence. Checking only for "no anchors at all" meant a
  // scaffold missing a few 'Set #N' labels stayed broken forever: the survivors suppressed the
  // rebuild and the missing sets simply never painted. The check is therefore structural - every
  // album must carry every set in the catalog.
  var wantSets = {}, nWant = 0;
  catalog.forEach(function(c){ if (c.setNum != null && !isNaN(c.setNum) && !wantSets[c.setNum]){ wantSets[c.setNum] = 1; nWant++; } });
  var wantAlbums = Math.max(1, Math.round(albumCount || 1));
  var complete = Object.keys(anchors).length >= wantAlbums;
  if (complete){
    for (var a = 1; a <= wantAlbums && complete; a++){
      var got = anchors[a];
      if (!got || Object.keys(got).length < nWant){ complete = false; break; }
      for (var sn in wantSets) if (!got[sn]){ complete = false; break; }
    }
  }
  if (!complete){
    // SELF-HEAL. The writer used to give up here, which is how the live sheet ended up showing a
    // stale 2-column grid with no set headers: the 'Set #N' labels had been cleared at some point
    // (an older, wider log clear reached the column they lived in), and nothing could ever put them
    // back because painting only ever wrote INTO labels it found. A missing scaffold is now built
    // from the catalog itself, so the grids cannot stay broken across runs.
    Logger.log('Album/Set scaffold missing or incomplete in ' + gridScanRange_() +
                ' - rebuilding it (' + wantAlbums + ' albums x ' + nWant + ' sets).');
    anchors = buildGridScaffold_(simOut, catalog, cardsPerSet, albumCount);
    if (!Object.keys(anchors).length){
      Logger.log('Could not rebuild the album/set scaffold (no catalog sets).');
      return;
    }
  }
  var bySet = {};
  catalog.forEach(function(c){ (bySet[c.setNum] = bySet[c.setNum] || []).push(c); });
  var full = {};
  catalog.forEach(function(c){ full[c.key] = true; });
  var currentAlbumNum = albumIdx + 1;

  Object.keys(anchors).forEach(function(albumNumStr){
    var albumNum = Number(albumNumStr), use;
    if (albumNum < currentAlbumNum)       use = full;
    else if (albumNum === currentAlbumNum) use = collection;
    else                                   use = {};
    var setAnchors = anchors[albumNumStr];
    Object.keys(setAnchors).forEach(function(setNumStr){
      var setNum = Number(setNumStr), anchor = setAnchors[setNumStr];
      var cards = bySet[setNum] || [];
      if (cards.length > cardsPerSet)
        Logger.log('Set #' + setNum + ' has ' + cards.length + ' cards, clipping to ' + cardsPerSet);
      // Set NAME beside the 'Set #N' anchor. AlbumConfig has carried a 'Set Name' column all along
      // ('Skull Isle', ...) and nothing was writing it, so every grid read as an anonymous 'Set #3'.
      // Written to the RIGHT of the label, never over it: findGridAnchors_ locates grids by that
      // exact 'Set #N' text, so overwriting it would make the grids unfindable on the next run.
      var label = cards.length ? cards[0].setName : '';
      if (label) simOut.getRange(anchor.row, anchor.col + 1).setValue(label);
      var shape = gridShape_(cardsPerSet), grid = [];
      for (var gr = 0; gr < shape.h; gr++){
        var gline = [];
        for (var gc = 0; gc < shape.w; gc++) gline.push('');
        grid.push(gline);
      }
      cards.slice(0, cardsPerSet).forEach(function(c, i){
        if (use[c.key]) grid[Math.floor(i / shape.w)][i % shape.w] = c.rarity;
      });
      var rng = simOut.getRange(anchor.row + 1, anchor.col, shape.h, shape.w);
      rng.setValues(grid);
      rng.setHorizontalAlignment('center');
    });
  });
}

/************************************************************************************************
 * STOCHASTIC RUN (2026-09-01, D24) — SimulateCardCloud.
 * ---------------------------------------------------------------------------------------------
 * SimulatePackOpenings plays ONE player once. That is enough to debug the mechanics and useless
 * for design questions: a single seed cannot say whether 35 packs is typical or lucky. This runs
 * N players (default 50) across all 10 segment x payer permutations and reports the DISTRIBUTION.
 *
 * Cost. runOneCardSeason_ is pure and cheap; the expensive things are the calendar walk and the
 * config-sheet reads, so they are hoisted: PackConfig and the catalog once for the whole sweep,
 * cardSeasonPre_ once per permutation. 500 players therefore cost 10 engine walks, not 500.
 *
 * Two output sheets, both written by this function:
 *   Col_Cards_Cloud   the 33-day cumulative series per metric - p10/p25/p50/p75/p90/MEAN, plus a
 *                     block of MEANS for every permutation on one axis for cross-segment charts.
 *   Col_Cards_Totals  the summary tables, and the two input cells.
 *
 * SHEET CONTRACT — every block is located by its column-A BAR LABEL at run time, exactly like
 * loadPackConfig_ does with PackConfig. Row numbers are NOT load-bearing: the builder can move a
 * block, or a designer can insert a note row, without touching this file. What IS shared with
 * builders/_build_cardcloud.py is the label text and the column layout below - keep them in step.
 ************************************************************************************************/

var SHEET_CLOUD  = 'Col_Cards_Cloud';
var SHEET_TOTALS = 'Col_Cards_Totals';

// 'A. 0' is deliberately absent: data_seg_beh has no row for it, packGrantPlan_ refuses to price
// reach without behaviour telemetry, and spPackTiers_ now carries the same guard - so it could only
// ever produce ten columns of zeros that read like a bug.
var CLOUD_SEGMENTS = ['0-9', '10-19', '20-39', '40-99', '100+'];   // the fallback: a pull with no data_seg_beh rows
var CLOUD_PAYERS   = ['NONPAYER', 'PAYER'];
// D94 (2026-11-05): the cells are the pull's own. Every member segment data_seg_beh carries, under the
// label it uses there ('100-249' and '250+' on LIVE_OPS_V3 (20), '100+' before) - and never ALL, which is
// the whole population rather than a cohort of it (user decision: not on the cloud or the totals sheet).
function cloudSegments_(){
  var mem = [];
  try { var ds = Context.get().ds; mem = segMembers_(ds).map(function(s){ return segLabel_(s, ds); }); } catch (e){ mem = []; }
  return mem.length ? mem : CLOUD_SEGMENTS.slice();
}
/** Is `seg` a segment the card sim can play: a member, ALL, or the appendix (which then draws nothing). */
function cardSegKnown_(seg){
  var c = segCanon_(seg);
  if (c === 'A. 0') return true;
  try { return Context.get().ds.segs().indexOf(c) >= 0; } catch (e){ return SEG_TO_GAINS[seg] != null; }
}
function cardSegNames_(){
  try { var ds = Context.get().ds; return ds.segs().map(function(s){ return segLabel_(s, ds); }).concat(['A. 0']); }
  catch (e){ return Object.keys(SEG_TO_GAINS); }
}

// The six cumulative series. Keys match runOneCardSeason_'s dailyCloud rows.
var CLOUD_METRICS = [
  { key: 'packs',    label: 'Packs Opened' },
  { key: 'cards',    label: 'Cards Drawn' },
  { key: 'unique',   label: 'Unique Cards' },
  { key: 'sets',     label: 'Sets Completed' },
  { key: 'albumPct', label: 'Album %' },
  { key: 'balance',  label: 'Star Balance' }
];
// p95/p98 added 2026-09-09 (user). Each band block therefore goes from 1 + 6x6 = 37 columns to
// 1 + 6x8 = 49; its ROW height is unchanged, so CLOUD_BAND_STRIDE stays 37 and no block moves.
var CLOUD_STATS = ['p10', 'p25', 'p50', 'p75', 'p90', 'p95', 'p98', 'MEAN'];

// ---- THE ACTUALS OVERLAY (D57, 2026-10-07) ---------------------------------------------------
// Real measured per-day numbers from data_col_daily, written to the RIGHTMOST side of every band
// block (user, 2026-10-07: "the real player data will be added into Col_Cards_Cloud to the
// rightmost side of the table") so Col_Charts can plot them as a red line over the simulated band.
//
// THE SAME EIGHT STATISTICS AS THE SIMULATED SIDE, IN THE SAME ORDER (user, 2026-10-07: "I wanted
// all of them"). It shipped as mean + p10 + p90 only - that was the "mean plus its own band"
// option, and a band is not a distribution. Mirroring CLOUD_STATS exactly buys three things:
// every simulated statistic has an actual to be compared against, the offset arithmetic is
// IDENTICAL on both halves of the block (actual column for metric m stat s is at
// 1 + 6*|CLOUD_STATS| + m*|CLOUD_ACTUAL_STATS| + s, with the same s index as the sim column), and
// the two lists can be gated against each other rather than kept in step by hand.
//
// GEOMETRY, AND WHY IT MATTERS OUTSIDE THIS FILE. A band block is now
//     1 + 6 x CLOUD_STATS (48) + 6 x CLOUD_ACTUAL_STATS (48) = 97 columns
// and Col_Charts!AA2 carries that width as a LITERAL inside its OFFSET:
//     OFFSET(Col_Cards_Cloud!A1, MATCH(B2, Col_Cards_Cloud!A:A, 0) + 1, 0, 34, 97)
// It was 37 before p95/p98, 49 after, and 67 while the actuals were a three-column band - so this
// is the third time the number has had to move. Change either stat list here and that literal MUST
// change with it, or the chart silently reads a narrower window and the rightmost series vanish
// (_mock_cloud prints the width the chart needs on every run). Row height is untouched:
// CLOUD_BAND_STRIDE stays 37 and no block moves.
var CLOUD_ACTUAL_STATS = CLOUD_STATS.map(function(st){ return 'ACT ' + st; });
// Where the simulated half of a band block ends and the actuals begin: 1 Day + 6 metrics x 8
// stats = 49. Named because the writer now writes the two halves differently - values on the left,
// formulas on the right - and both need the same boundary.
var SIM_BAND_W = 1 + CLOUD_METRICS.length * CLOUD_STATS.length;
var SHEET_COL_DAILY = 'data_col_daily';
// The sheet may name a metric by the engine key ('packs') or by the human label ('Packs Opened').
// The analytics pull is as likely to produce one as the other and the join should not be the thing
// that breaks, so both are accepted.
var CLOUD_ACTUALS_READ_FAKE = true;
// Deliberate, and the opposite of the rule the four ANCHOR sheets follow (where status = FAKE is
// treated as absent so a placeholder cannot move a balancing number). This lane feeds NO simulated
// value - it is drawn next to one - so hiding fake rows would only mean the red line never appears
// while the data is still arriving. Fake rows are read, and the block's group label says
// 'ACTUALS - FAKE' so a placeholder line can never be mistaken for telemetry.
// Below which sample size p98 is the near-max of the cohort rather than a percentile of anything.
// Not enforced - it only decides whether the run stamp carries the warning.
var CLOUD_TAIL_MIN_PLAYERS = 200;

var CLOUD_DEFAULT_PLAYERS = 50;
var CLOUD_MAX_PLAYERS     = 2000;
// Apps Script kills a menu run at SIX minutes on a consumer/legacy account and thirty on a
// Workspace one - not ten, whatever the comment said when the budget was raised. The 10-minute
// budget is therefore safe only on a Workspace account (this one is: a 1,000-player run finished).
// On a 6-minute account the early stop could never fire before the kill and the sheet would be
// left half-written, which is the one outcome this budget exists to prevent - lower it to 240000
// if the project is ever moved to a consumer account.
var CLOUD_TIME_BUDGET_MS  = 600000;

// Input + stamp cells on the two sheets (builders/_build_cardcloud.py writes their labels).
var CLOUD_PLAYERS_CELL      = 'B2';   // Col_Cards_Totals: players per permutation
var CLOUD_SEED_CELL         = 'D2';   // Col_Cards_Totals: seed (blank -> generated, written back)
var CLOUD_TOTALS_STAMP_CELL = 'F2';
var CLOUD_STAMP_CELL        = 'A2';   // Col_Cards_Cloud run stamp

// Block bar labels. THE SHEET IS SEARCHED FOR THESE, so they must match builders/_build_cardcloud.py.
var CLOUD_BAR_MEANS = 'MEANS - ALL PERMUTATIONS';
// The MEANS block's twin, at p98 (2026-09-09). Same shape, same column order, so a chart built on
// one can be duplicated onto the other: it answers "what does the season look like for the players
// at the top of each segment" on a single axis, which the per-permutation bands cannot - they put
// each permutation in its own table.
var CLOUD_BAR_P98   = 'P98 - ALL PERMUTATIONS';
var CLOUD_BAR_BANDS = 'PER-PERMUTATION BANDS';
// One band block per permutation, below the bands bar: label row, group row, header row, 33 data
// rows, one spacer. Only the BAR is located by label; the ten sub-blocks sit at this stride under
// it, so the builder must reserve the same 10 x CLOUD_BAND_STRIDE rows.
var CLOUD_BAND_STRIDE = 37;
// D74c: the day rows each Col_Cards_Cloud block holds (the builder's DAYS = 33: label, group and
// header rows, 33 days, one gap). A window shorter than that blanks the rows below it.
var CLOUD_BLOCK_DAYS = CLOUD_BAND_STRIDE - 4;
function cloudClearTail_(sh, r1, c1, w){
  var n = CLOUD_BLOCK_DAYS - DAILY_DAYS;
  if (n > 0 && w > 0) sh.getRange(r1, c1, n, w).clearContent();
}
var TB = {
  totals:       'TOTALS (mean per player)',
  totalsBand:   'TOTALS (p10-p95 across players)',
  cadence:      'CADENCE (packs per day, three denominators)',
  ecoTotal:     'ECONOMY IMPACT - TOTAL (mean per player)',
  ecoSets:      'ECONOMY IMPACT - FROM SET COMPLETIONS',
  ecoAlbums:    'ECONOMY IMPACT - FROM ALBUM COMPLETIONS',
  ulMinutes:    'UNLIMITED BOOSTERS IN MINUTES',
  packsSrc:     'PACKS PER SOURCE (mean)',
  packsSrcBand: 'PACKS PER SOURCE (p10-p95)',
  cardsSrc:     'CARDS PER SOURCE (mean)',
  cardsSrcBand: 'CARDS PER SOURCE (p10-p95)'
};

// Bar labels this engine has used before. A renamed bar is a lookup MISS, and a miss silently
// skips the whole block - so an older import keeps working (clamped to the rows it reserves) until
// the sheet is re-imported. Same idea as TOF_SHEET_NAMES accepting 'ToF' and 'MD'.
var TB_ALIASES = {};
TB_ALIASES[TB.cadence] = ['CADENCE (per calendar day, all 33)'];
// 2026-09-09: the workbook renamed every "mean" bar to "avg" and left the "(p10-p90)" bars alone.
// Four blocks then missed their lookup and were skipped while the range blocks beside them filled
// normally, which reads on the sheet as "only the ranges update" - the averages were not stale,
// they were never written. Both spellings are accepted from here; nothing needs renaming back.
TB_ALIASES[TB.totals]   = ['TOTALS (avg across players)', 'TOTALS (avg per player)'];
TB_ALIASES[TB.ecoTotal] = ['ECONOMY IMPACT - TOTAL (avg per player)',
                           'ECONOMY IMPACT - TOTAL (avg across players)'];
TB_ALIASES[TB.packsSrc] = ['PACKS PER SOURCE (avg)'];
TB_ALIASES[TB.cardsSrc] = ['CARDS PER SOURCE (avg)'];
// 2026-09-xx: the three band bars were renamed p10-p90 -> p10-p95 in TB (band_ reports p95 now),
// but builders/_build_cardcloud.py still writes "(p10-p90)" and the live sheets were built by it.
// Both spellings are accepted, in the only direction that matters: the engine's label is the new
// one, so the OLD one is the alias. Without this the three blocks miss their lookup and are
// skipped, which on the sheet is indistinguishable from "they ran and produced the same numbers".
TB_ALIASES[TB.totalsBand]   = ['TOTALS (p10-p90 across players)'];
TB_ALIASES[TB.packsSrcBand] = ['PACKS PER SOURCE (p10-p90)'];
TB_ALIASES[TB.cardsSrcBand] = ['CARDS PER SOURCE (p10-p90)'];

// One block per permutation, at the BOTTOM of the sheet (user, 2026-09-07: "just add at the bottom
// instead of changing any ordering"). Nothing above them moves by a single row. The label carries
// the permutation, so the engine finds each block by scanning column A exactly as it does the rest.
// Kept in step with builders/_build_cardcloud.py.
var TB_MIX_PREFIX = 'PACK & CARD MIX - ';

var TOTALS_ROWS = [
  'Total Packs Opened', 'Total Cards Drawn', 'Unique Cards', 'Duplicate Cards',
  'Stars Earned', 'Stars Spent on Chests', 'Final Star Balance', 'Sets Completed',
  'Album Completion %', 'Albums Completed'
];
// 'Packs per day' is per CALENDAR day - all 33, including the days the player never opened the
// app - which is what makes the permutations comparable. It is NOT what Col_Cards_Daily shows: that
// log bunches a season's packs onto the four to six days the player attended an event that paid
// one, so it reads 2-3 packs on a pack day. Same season, denominators 33 and ~5, and the two looked
// like a 10x contradiction (2026-09-07). The last two rows close that gap on the sheet itself.
// THREE per-day rates, because "packs per day" has three honest denominators and they differ by
// ~6x. The 33-day season total is deliberately NOT here - it lives in TOTALS above (user, 2026-09-07:
// "I only care about how many packs players get per day").
//   per CALENDAR day   all 33, including days the player never opened the app. The only one that is
//                      comparable across segments, because it carries their attendance in it.
//   per ACTIVE day     divided by the days they actually played. This is the pacing number: what a
//                      player experiences when they show up.
//   on a PACK day      divided by the days that dropped anything. Packs clump - one attended
//                      Hatchling instance can drop three at once - so this is what the
//                      Col_Cards_Daily log reads like, and it is the biggest of the three.
// Both denominators are printed beside them so the arithmetic can be checked on the sheet.
// THESE LABELS ARE ALSO THE SWITCH KEYS in the cadence block below - block() passes each one to
// valueFn, and an unmatched label falls through to ''. The vacation changes renamed the two band
// cases to (p10-p95) (band_ reports p95 now) but NOT this list, so both rows were written with
// their label intact and every permutation column EMPTY on every cloud run - a blank that reads as
// "no band" rather than as a broken lookup. Renamed here to match; the engine writes column A
// itself, so the sheet's text updates on the next run with no re-import. (2026-10-07)
var CADENCE_ROWS = ['Packs per calendar day (mean)', 'Packs per calendar day (p10-p95)',
                    'Packs per ACTIVE day (mean)', 'Packs on a day that has one (mean)',
                    'Active days (mean, of 33)', 'Days with a pack (mean, of 33)',
                    'Sets per day (mean)',  'Sets per day (p10-p95)'];
// The played ToF run and the spend-down, as TOTALS rows (2026-09-09). Kept as their own list so
// the chest-tier rows can sit between them and TOTALS_ROWS without any index arithmetic.
var TOF_TOTALS_ROWS = ['ToF Runs Played', 'ToF Runs Banked', 'ToF Mean Stage Reached'];

var UL_ROWS = ['Unlimited Lives', 'Unlimited Red', 'Unlimited Chuck', 'Unlimited Bomb'];

// Rows reserved for the per-source blocks. The SOURCE SET IS DERIVED AT RUN TIME (which sources can
// pay a pack depends on the calendar and on what is authored on the _v2 ladders), so this file
// writes those labels; the builder only reserves and styles the area.
var CLOUD_SRC_ROWS = 30;

// ---------------------------------------------------------------------------------------------

/** The 10 MEASURED permutations, in sheet column order. */
function cloudPermutations_(){
  var out = [];
  cloudSegments_().forEach(function(seg){
    CLOUD_PAYERS.forEach(function(payer){
      out.push({ seg: seg, payer: payer, label: seg + ' ' + payer });
    });
  });
  return out;
}

/** The 10 measured permutations plus the MAX ceiling column (D49) - the Col_Cards_TOTALS axis.
 *
 *  Col_Cards_Cloud deliberately does NOT get this column. Its blocks are per-day DISTRIBUTIONS of a
 *  cohort, and a bound is not a distribution: sitting Max on the same axis as a p10-p90 band invites
 *  reading him as its top end, which is exactly what he is not. On Col_Cards_Totals he is a column
 *  of summary numbers next to ten other columns of summary numbers, which is legible. */
function totalsPermutations_(){
  var mx = PLAYER_PROFILES.MAX;
  return cloudPermutations_().concat([
    { seg: mx.seg, payer: mx.payer, label: mx.label, prof: mx }
  ]);
}

/** Linear-interpolated percentile of an ASCENDING array. p in [0,1]. */
function pctl_(sorted, p){
  var n = sorted.length;
  if (!n) return 0;
  if (n === 1) return sorted[0];
  var idx = (n - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** {p10,p25,p50,p75,p90,p95,p98,MEAN} over a sample.
 *  p95 and p98 added 2026-09-09. READ THE SAMPLE SIZE BEFORE READING THEM: pctl_ interpolates
 *  between order statistics, so at N=50 p98 sits between the 49th and 50th value - it is the
 *  near-maximum of the cohort, not an estimate of a population percentile, and it moves a lot
 *  between seeds. The run stamp says so on the sheet. At N=200 the 98th percentile has four
 *  players above it and starts to mean what it says. */
function stats_(values){
  var v = values.slice().sort(function(a, b){ return a - b; });
  var s = 0, i;
  for (i = 0; i < v.length; i++) s += v[i];
  return { p10: pctl_(v, 0.10), p25: pctl_(v, 0.25), p50: pctl_(v, 0.50),
           p75: pctl_(v, 0.75), p90: pctl_(v, 0.90), p95: pctl_(v, 0.95),
           p98: pctl_(v, 0.98),
           MEAN: v.length ? s / v.length : 0 };
}

/** A p10-p95 band as display text (p95, not p90, since 2026-09-xx - Ville). */
function band_(values, dp){
  var st = stats_(values), d = (dp == null) ? 1 : dp;
  return round_(st.p10, d) + ' - ' + round_(st.p95, d);
}
function round_(x, dp){
  var f = Math.pow(10, dp == null ? 2 : dp);
  return Math.round(num(x) * f) / f;
}

/**
 * Seed for player k of permutation p. NOT base+k: mulberry32 seeds that differ by one produce
 * streams whose first outputs are related, and 500 near-adjacent seeds is exactly the case where
 * that would show up as structure in the percentiles. Avalanche them instead, so any single player
 * is still reproducible from (seed, permutation index, player index).
 */
function playerSeed_(base, permIdx, k){
  var x = ((base | 0) ^ Math.imul(permIdx + 1, 0x9E3779B1) ^ Math.imul(k + 1, 0x85EBCA6B)) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7FEB352D) | 0;
  x = Math.imul(x ^ (x >>> 15), 0x846CA68B) | 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x || 1;
}

/** Row index (1-based) of a block's bar label in column A, or -1. Prefix match at a word boundary,
 *  same rule as loadPackConfig_ - a renamed heading with a trailing note still resolves. */
function findBlockRow_(vals, label){
  var i, cell;
  for (i = 0; i < vals.length; i++)
    if (String((vals[i] || [])[0]).trim() === label) return i + 1;
  for (i = 0; i < vals.length; i++){
    cell = String((vals[i] || [])[0]).trim();
    if (cell.length > label.length && cell.indexOf(label) === 0 &&
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
          .indexOf(cell.charAt(label.length)) < 0) return i + 1;
  }
  return -1;
}

/** Aggregate one permutation's N player results. */
function cloudAggregate_(runs, perm){
  var i, m, d;
  var pick = function(fn){ return runs.map(fn); };

  // per-day series: {metricKey: [33][{p10..MEAN}]}
  var series = {};
  CLOUD_METRICS.forEach(function(met){
    var days = [];
    for (d = 0; d < DAILY_DAYS; d++){
      var col = [];
      for (i = 0; i < runs.length; i++) col.push(num(runs[i].dailyCloud[d][met.key]));
      days.push(stats_(col));
    }
    series[met.key] = days;
  });

  // totals, in TOTALS_ROWS order
  var totals = [
    pick(function(r){ return r.packsOpenedTotal; }),
    pick(function(r){ return r.totalCardsDrawn; }),
    pick(function(r){ return r.totalNew; }),
    pick(function(r){ return r.totalDupes; }),
    pick(function(r){ return r.starsEarned; }),
    pick(function(r){ return r.starsSpent; }),
    pick(function(r){ return r.balance; }),
    pick(function(r){ return r.setsCompletedTotal; }),
    pick(function(r){ return r.dailyCloud[DAILY_DAYS - 1].albumPct; }),
    pick(function(r){ return r.albumIdx; })          // albums FINISHED, not the tier reached
  ];

  // The 2026-09-09 outcome rows, keyed by the SAME label the totals block asks for.
  // The per-tier 'Chests Bought - <tier>' rows that shipped alongside these were REMOVED on
  // 2026-09-09 (user): chest purchasing still runs and still shows up where it matters - in
  // 'Stars Spent on Chests', in 'Final Star Balance', and in the extra packs it buys - but the
  // tier breakdown was reporting the mechanism rather than an outcome. `chestsByTier` is still
  // carried on the run object for the single-player log; nothing on Col_Cards_Totals reads it.
  var extra = {};
  extra['ToF Runs Played']        = pick(function(r){ return num(r.tofRuns); });
  extra['ToF Runs Banked']        = pick(function(r){ return num(r.tofBanked); });
  extra['ToF Mean Stage Reached'] = pick(function(r){ return num(r.tofStageMean); });

  var perDayPacks = pick(function(r){ return r.packsOpenedTotal / DAILY_DAYS; });
  var perDaySets  = pick(function(r){ return r.setsCompletedTotal / DAILY_DAYS; });
  // How many of the 33 days actually saw a pack. dailyCloud[].packs is CUMULATIVE, so a day counts
  // when the running total moved. Packs arrive in clumps - one attended instance can drop six at
  // once - so this is typically 4-6 days out of 33, and it is the denominator Col_Cards_Daily's
  // log is read with.
  var perPackDays = pick(function(r){
    var n = 0, prev = 0;
    for (var pd = 0; pd < DAILY_DAYS; pd++){
      var cum = num(r.dailyCloud[pd].packs);
      if (cum > prev) n++;
      prev = cum;
    }
    return n;
  });
  // RATIO OF MEANS, not the mean of per-player ratios: a player who drew no pack at all has no
  // ratio to average, and dropping them would bias the number upward by exactly the share of
  // empty seasons. total packs / total pack-days is well defined for the whole cohort.
  var perActiveDays = pick(function(r){ return num(r.activeDays); });
  var sumPacks = 0, sumPackDays = 0, sumActive = 0;
  for (i = 0; i < runs.length; i++){
    sumPacks += num(runs[i].packsOpenedTotal);
    sumPackDays += perPackDays[i];
    sumActive += perActiveDays[i];
  }
  var packsPerPackDay   = sumPackDays > 0 ? sumPacks / sumPackDays : 0;
  var packsPerActiveDay = sumActive   > 0 ? sumPacks / sumActive   : 0;

  // eco gains: mean per player, per resource, from sets / albums / both
  var eco = { sets: {}, albums: {}, total: {} };
  REWARD_COLUMNS.forEach(function(rc){
    var s = 0, a = 0;
    for (i = 0; i < runs.length; i++){
      s += num(runs[i].setRewardGains[rc.name]);
      a += num(runs[i].albumRewardGains[rc.name]);
    }
    var n = runs.length || 1;
    eco.sets[rc.name]   = s / n;
    eco.albums[rc.name] = a / n;
    eco.total[rc.name]  = (s + a) / n;
  });

  // per-source packs / cards, as samples so a band can be taken
  var bySource = {};
  for (i = 0; i < runs.length; i++)
    for (var k in runs[i].bySource)
      if (!bySource[k]) bySource[k] = { packs: [], cards: [] };
  Object.keys(bySource).forEach(function(k){
    var tSum = {}, rSum = {};
    for (i = 0; i < runs.length; i++){
      var e = runs[i].bySource[k];
      bySource[k].packs.push(e ? e.packs : 0);      // absent = this player got none, not missing
      bySource[k].cards.push(e ? e.cards : 0);
      if (!e) continue;
      for (var t in e.tiers)    tSum[t] = num(tSum[t]) + num(e.tiers[t]);
      for (var rr in e.rarities) rSum[rr] = num(rSum[rr]) + num(e.rarities[rr]);
    }
    // MEANS over the whole cohort, including the players this source paid nothing - dividing by the
    // number who happened to get one would report the mean of the lucky, which is a different claim.
    var nAll = runs.length || 1;
    var tMean = {}, rMean = {};
    for (var t2 in tSum) tMean[t2] = tSum[t2] / nAll;
    for (var r2 in rSum) rMean[r2] = rSum[r2] / nAll;
    bySource[k].tierMean = tMean;
    bySource[k].rarityMean = rMean;
  });

  // THE COHORT'S expectation, not player zero's (2026-09-09). expectedTotal is a PER-PLAYER number
  // - it carries that player's own ToF runs, and since D48 their own attendance intensity too - so
  // runs[0].expectedTotal was one arbitrary season presented as the model's prediction for all of
  // them. Under the old homogeneous model it barely varied and the error was invisible; under the
  // percentile model a low-intensity seed reported 25.8 where the cohort expects 35.8. Averaging is
  // what makes "granted vs expected" a statement about the cohort the sheet is describing.
  var expMean = 0;
  for (i = 0; i < runs.length; i++) expMean += num(runs[i].expectedTotal);
  expMean = runs.length ? expMean / runs.length : 0;

  return { perm: perm, n: runs.length, series: series, totals: totals, extra: extra,
           perDayPacks: perDayPacks, perDaySets: perDaySets,
           perPackDays: perPackDays, packsPerPackDay: packsPerPackDay,
           perActiveDays: perActiveDays, packsPerActiveDay: packsPerActiveDay,
           eco: eco, bySource: bySource,
           expectedPacks: expMean };
}

// ============================== the run ======================================================

function SimulateCardCloud(){
  requireCompanions_();
  var t0 = new Date().getTime();
  var ss     = SpreadsheetApp.getActiveSpreadsheet();
  var cloud  = ss.getSheetByName(SHEET_CLOUD);
  var totals = ss.getSheetByName(SHEET_TOTALS);
  var album  = ss.getSheetByName(cardSheet_(SHEET_ALBUM));   // D79
  if (!cloud)  throw new Error("Sheet '" + SHEET_CLOUD + "' not found - import display/Col_Cards_Cloud_v1.xlsx.");
  if (!totals) throw new Error("Sheet '" + SHEET_TOTALS + "' not found - import display/Col_Cards_Totals_v1.xlsx.");
  if (!album)  throw new Error("Sheet '" + SHEET_ALBUM + "' not found.");

  // ---- inputs -------------------------------------------------------------------------------
  var tVals = totals.getDataRange().getValues();
  var nPlayers = Math.round(num(totals.getRange(CLOUD_PLAYERS_CELL).getValue()));
  if (!(nPlayers > 0)) nPlayers = CLOUD_DEFAULT_PLAYERS;
  if (nPlayers > CLOUD_MAX_PLAYERS) nPlayers = CLOUD_MAX_PLAYERS;
  var seed = Number(totals.getRange(CLOUD_SEED_CELL).getValue());
  if (!seed || !isFinite(seed)){
    seed = Math.floor(Math.random() * 2147483647) + 1;
    totals.getRange(CLOUD_SEED_CELL).setValue(seed);
  }

  // ---- hoisted: everything that does not depend on the player ---------------------------------
  var cfg = loadPackConfig_();
  var cat = loadCardCatalog_(cfg, album);
  var ctx = Context.get();

  // The sweep runs the TOTALS axis (10 measured permutations + MAX). writeCloudSheet_ takes the
  // first ten off the front of the same agg array, so the two sheets cannot disagree about what
  // "0-9 PAYER" means - there is one run per column, not two.
  var perms = totalsPermutations_();
  var agg = [], stoppedAt = -1, timings = [];

  for (var pi = 0; pi < perms.length; pi++){
    var elapsed = new Date().getTime() - t0;
    if (pi > 0 && elapsed + (elapsed / pi) > CLOUD_TIME_BUDGET_MS){
      stoppedAt = pi;
      Logger.log('TIME BUDGET: stopping after ' + pi + ' of ' + perms.length +
                 ' permutations (' + Math.round(elapsed / 1000) + 's used). Lower the player count.');
      break;
    }
    var p = perms[pi], tp = new Date().getTime();
    var pre = cardSeasonPre_(p.seg, p.payer, ctx, p.prof);
    var runs = [];
    for (var k = 0; k < nPlayers; k++)
      runs.push(runOneCardSeason_(p.seg, p.payer, playerSeed_(seed, pi, k), cfg, cat, pre));
    agg.push(cloudAggregate_(runs, p));
    var ms = new Date().getTime() - tp;
    timings.push(p.label + ' ' + (ms / 1000).toFixed(1) + 's');
    Logger.log('  ' + p.label + ': ' + nPlayers + ' players in ' + (ms / 1000).toFixed(1) + 's');
  }

  var popFlagged = writeCloudSheet_(cloud, agg, nPlayers, seed) || [];
  var skipped = writeTotalsSheet_(totals, tVals, agg, nPlayers, seed, cfg) || [];

  var secs = ((new Date().getTime() - t0) / 1000).toFixed(1);
  var msg = flatWeightWarning_(cfg) + agg.length + ' of ' + perms.length + ' permutations x ' + nPlayers +
            ' players in ' + secs + 's (seed ' + seed + ')' +
            (stoppedAt >= 0 ? '  -- STOPPED EARLY on the time budget, lower B2' : '') +
            // A block whose bar was not found writes nothing and leaves its rows untouched, which
            // on the sheet looks exactly like a block that ran. Say so where it will be seen.
            (skipped.length ? '  --  ' + skipped.length + ' BLOCK(S) NOT WRITTEN (bar not found ' +
                              'in column A): ' + skipped.join('; ') : '') +
            // Loud, because the numbers themselves look fine when this is wrong.
            (popFlagged.length ? '  --  THE TEN CELLS DISAGREE WITH EACH OTHER ON POPULATION (' +
                                 popFlagged.slice(0, 4).join(', ') +
                                 '): the actuals may be segmented on a DIFFERENT AXIS' : '');
  Logger.log(msg + ' | ' + timings.join(', '));
  SpreadsheetApp.getActive().toast(msg, 'SimulateCardCloud', 10);
  return agg.length;
}

// ============================== writers ======================================================
// The ENGINE writes every piece of text on these two sheets - group labels, headers, permutation
// names, resource names, source names. The builder writes only the formatting, the input cells and
// the BAR LABELS this file searches for. One shared string per block instead of a whole layout
// duplicated across two files, which is the drift this project keeps paying for.

// data_col_daily -> { 'seg|payer': { metricKey: { day: {ACT p10..ACT MEAN} } }, ... } plus, per
// cell, the LAST DAY that carries any row and whether anything read was FAKE.
//
// SINCE THE FORMULAS RESOLVE THEIR OWN COLUMNS (2026-10-13) this reader no longer feeds a single
// number on the sheet - the ACT columns are formulas that read data_col_daily directly. All it
// still produces is the GROUP-ROW LABEL (which cells have data, how far it runs, whether it is
// FAKE) and the population cross-check. That label is therefore a snapshot of the last sweep while
// the columns beneath it are live: if it says 'to day 1' and the column shows day 14, the label is
// the stale one (user decision 2026-10-13: left engine-written).
//
// Actuals arrive GRADUALLY (user, 2026-10-07), so this reader is built around absence:
//   * a cell with no rows at all  -> no entry, every ACTUAL column written blank, no red line;
//   * a day with no row           -> blank, NOT zero. A zero would draw the line diving to the
//                                    axis, which reads as "players lost everything" rather than
//                                    "we have no data yet";
//   * the line ends on `lastDay`  -> the last day present for that cell, which is what makes the
//                                    red line cut off partway through the season by itself.
var _colDailyCache = null;
function colDailyActuals_(){
  if (_colDailyCache !== null) return _colDailyCache;
  var v = sheetVals_(SHEET_COL_DAILY);
  var out = {};
  if (!v || v.length < 2) return (_colDailyCache = out);
  var hdr = {}, c;
  for (c = 0; c < (v[0] || []).length; c++){
    var h = String(v[0][c] == null ? '' : v[0][c]).trim().toLowerCase();
    if (h) hdr[h] = c;
  }
  // Only the KEYS and at least one statistic are required. Which statistic columns a pull can
  // produce is not something to insist on: a warehouse that can give a mean and a median but not a
  // p98 should still draw three quarters of the overlay rather than none of it.
  var need = ['segment', 'payer_flag', 'day', 'metric'];
  for (c = 0; c < need.length; c++){
    if (hdr[need[c]] == null){
      Logger.log(SHEET_COL_DAILY + " has no '" + need[c] + "' column - the actuals overlay is OFF. " +
                 'Columns seen: ' + Object.keys(hdr).join(', '));
      return (_colDailyCache = out);
    }
  }
  // 'ACT p10' -> the sheet column that carries it, via actualHeader_ - the SAME mapping the
  // formulas are built from, so the provenance label and the columns under it cannot end up
  // describing different data. A column the sheet does not have is simply absent.
  var statCol = {}, haveAny = false;
  CLOUD_ACTUAL_STATS.forEach(function(st){
    var name = actualHeader_(st);
    if (hdr[name] != null){ statCol[st] = hdr[name]; haveAny = true; }
  });
  if (!haveAny){
    Logger.log(SHEET_COL_DAILY + ' has none of the actual_* value columns (expected ' +
               CLOUD_ACTUAL_STATS.map(actualHeader_).join(', ') + ') - no provenance label can be ' +
               'built. The FORMULAS are still written and will resolve themselves once the pull ' +
               'carries one. Columns seen: ' + Object.keys(hdr).join(', '));
    return (_colDailyCache = out);
  }

  // metric label -> engine key, so the sheet can say either
  var keyOf = {};
  CLOUD_METRICS.forEach(function(met){
    keyOf[met.key.toLowerCase()] = met.key;
    keyOf[String(met.label).toLowerCase()] = met.key;
  });
  var unknown = {};
  for (var r = 1; r < v.length; r++){
    var row = v[r] || [];
    var seg = String(row[hdr['segment']] == null ? '' : row[hdr['segment']]).trim();
    var pay = String(row[hdr['payer_flag']] == null ? '' : row[hdr['payer_flag']]).trim().toUpperCase();
    if (!seg || !pay) continue;
    var day = Math.round(num(row[hdr['day']]));
    if (!(day >= 1 && day <= DAILY_DAYS)) continue;
    var mRaw = String(row[hdr['metric']] == null ? '' : row[hdr['metric']]).trim();
    var key = keyOf[mRaw.toLowerCase()];
    if (!key){ if (mRaw) unknown[mRaw] = true; continue; }
    var status = String(row[hdr['status']] == null ? '' : row[hdr['status']]).trim().toUpperCase();
    var isFake = (status === 'FAKE');
    if (isFake && !CLOUD_ACTUALS_READ_FAKE) continue;
    var cell = segCanon_(seg) + '|' + pay;                 // D94: one spelling per segment
    var bucket = out[cell] || (out[cell] = { metrics: {}, lastDay: 0, anyFake: false, pop: 0, label: seg });
    // players_in_cell, when the pull sends it. This is the DENOMINATOR the actuals were averaged
    // over, and comparing it against data_seg_beh is the only cheap way to catch the two sheets
    // being segmented on different axes - see popWarning_.
    if (hdr['players_in_cell'] != null){
      var pc = num(row[hdr['players_in_cell']]);
      if (pc > bucket.pop) bucket.pop = pc;
    }
    var series = bucket.metrics[key] || (bucket.metrics[key] = {});
    var rec = {};
    CLOUD_ACTUAL_STATS.forEach(function(st){
      // '' not 0 for a statistic this sheet does not carry: the writer passes it straight through,
      // and a 0 would draw that series diving to the axis.
      rec[st] = (statCol[st] != null) ? num(row[statCol[st]]) : '';
    });
    series[day] = rec;
    if (day > bucket.lastDay) bucket.lastDay = day;
    if (isFake) bucket.anyFake = true;
  }
  if (countKeys_(unknown))
    Logger.log(SHEET_COL_DAILY + ' has metric names this engine does not know: ' +
               Object.keys(unknown).join(', ') + '. Expected one of: ' +
               CLOUD_METRICS.map(function(m){ return m.key + ' / ' + m.label; }).join(', '));
  return (_colDailyCache = out);
}

/** 'ACT p10' -> 'actual_p10'; 'ACT MEAN' -> 'actual_mean'. ONE definition, because the reader
 *  that builds the provenance label and the writer that builds the formulas must not disagree
 *  about which column a statistic lives in. */
function actualHeader_(st){
  var tail = String(st).replace(/^ACT\s+/, '');
  return 'actual_' + (tail === 'MEAN' ? 'mean' : tail.toLowerCase());
}

/** A whole COLUMN of data_col_daily, named by its HEADER TEXT rather than by a letter.
 *  INDEX(range, 0, n) returns the entire nth column, so every range an AVERAGEIFS is given here is
 *  the same shape, and the MATCH re-resolves on every recalc.
 *
 *  WHY NOT A COLUMN LETTER (2026-10-13). The letters used to be resolved in THIS FILE and baked
 *  into the formula text, which made every formula on the sheet correct only for the header that
 *  happened to exist during the last sweep. The 13 Oct pull inserted `event_id` at position 5 and
 *  moved actual_p10 from E to F: all 480 formulas were then averaging a column of UUIDs, nothing
 *  said so, and the only repair was a six-minute re-run. Resolved INSIDE the formula it cannot go
 *  stale - a column insertion, a reorder, or a statistic that only shows up in a later pull all
 *  take effect on the next RECALC, with no re-run and no re-import.
 *
 *  It also deletes a special case. A header the sheet does not carry makes MATCH return #N/A,
 *  which the IFERROR already wrapped around the AVERAGEIFS turns into a BLANK cell - exactly the
 *  "no data yet" rendering this lane wants. The writer therefore no longer has to decide which
 *  statistics to skip, and a statistic that arrives later needs nothing done to it. */
function cdCol_(header){
  var s = "'" + SHEET_COL_DAILY + "'!";
  return 'INDEX(' + s + '$A:$ZZ,0,MATCH("' + header + '",' + s + '$1:$1,0))';
}

/** Is there a data_col_daily sheet for a formula to point AT? That is the only thing the writer
 *  still has to know: a sheet that does not exist cannot be referenced at all (the formula would
 *  not even parse), whereas a sheet that exists but is missing a column is handled by the formula
 *  itself. Missing columns are therefore LOGGED, not refused. */
function colDailyUsable_(){
  var v = sheetVals_(SHEET_COL_DAILY);
  if (!v || !v.length){
    Logger.log(SHEET_COL_DAILY + ' is missing or empty - the ACTUAL columns are left EMPTY, ' +
               'because a formula cannot reference a sheet that does not exist.');
    return false;
  }
  var have = {}, c;
  for (c = 0; c < (v[0] || []).length; c++){
    var h = String(v[0][c] == null ? '' : v[0][c]).trim().toLowerCase();
    if (h) have[h] = true;
  }
  var missing = [];
  ['segment', 'payer_flag', 'day', 'metric'].forEach(function(n){ if (!have[n]) missing.push(n); });
  if (missing.length)
    Logger.log(SHEET_COL_DAILY + ' has no ' + missing.join(' / ') + ' column yet, so the ACTUAL ' +
               'columns will resolve BLANK until the pull carries ' +
               (missing.length > 1 ? 'them' : 'it') + '. The formulas are written anyway - they ' +
               'resolve their columns by header on every recalc, so this fixes itself with no ' +
               're-run. Headers seen: ' + Object.keys(have).join(', '));
  return true;
}

// ---- POPULATION CROSS-CHECK (2026-10-13) ----------------------------------------------------
// THE TRAP THIS EXISTS FOR. data_col_daily's `segment` and data_seg_beh's `segment` are both
// spelled '0-9'..'100+', so they pair up silently - but they need not MEAN the same thing. The
// first real pull was bucketed on `player_profile_level` while data_seg_beh buckets on a
// 7-DAY SAGA-COMPLETION TIER (sqls/data_seg_beh.sql line 9). Both are legitimate axes; they are
// not the same axis, and the populations gave it away:
//
//     0-9 NONPAYER   107,126 vs    221   (0.00x)
//     40-99 PAYER     10,805 vs 14,362   (1.33x)
//     100+ PAYER       1,362 vs 44,259   (32.50x)
//
// A different WINDOW or filter set would shift every cell by roughly the same factor. A monotone
// gradient from 0 to 32x is a different axis, and plotting a red line against it compares our
// heaviest-weekly-players band to everyone past profile level 100. Nothing in the numbers
// themselves looks wrong, which is exactly why this is checked rather than left to be noticed.
//
// Reported, never enforced: the band is wide (2x either way covers honest window and filter
// differences) and a flagged cell still draws. The warning goes on the group row and in the
// toast, because a silent mismatch is the failure mode.
// SHAPE, NOT MAGNITUDE (rewritten 2026-10-13). The first version flagged any cell whose population
// was more than POP_CHECK_FACTOR away from data_seg_beh, and the second real pull proved that is
// the wrong test. Two very different situations both move the magnitude:
//
//   AXIS MISMATCH (what this guard is for). The profile-level pull ran
//       0-9 0.00x ... 40-99 1.33x ... 100+ 32.50x
//   - a monotone slide across three orders of magnitude. The cells disagree WITH EACH OTHER.
//
//   WINDOW / FILTER DIFFERENCE (benign, and expected). The play-rate pull ran
//       0.27 0.35 0.29 0.38 0.25 0.30 0.29 0.26 0.35 0.28
//   - every cell off by the SAME ~0.3x, because data_seg_beh counts unique players over a 34-day
//   window while the album season is days old. Nothing is wrong; the ratio will drift towards 1
//   as the season runs, and flagging all ten cells for it is noise that teaches people to ignore
//   the warning.
//
// So the discriminator is the SPREAD of the ratios, not their level: a uniform offset is reported
// as a scale note, a wide spread is reported as a possible axis mismatch. POP_SPREAD_TOL is
// deliberately loose - 3x covers real sampling noise between cells of very different sizes, and
// the failure it exists to catch was a factor of 15,000.
var POP_SPREAD_TOL = 3.0;
// Below this the uniform-scale note is not worth printing at all (the populations simply agree).
var POP_SCALE_QUIET = 1.5;

/** {ratio, ours, theirs} for one cell, or null when either side has no population to compare. */
function popCompare_(act, seg, payer){
  if (!act || !(act.pop > 0)) return null;
  var b = null;
  try { b = Context.get().ds.beh(seg, payer); } catch (e) { return null; }
  var ours = b ? num(b.unique_players) : 0;
  if (!(ours > 0)) return null;
  return { ratio: act.pop / ours, ours: ours, theirs: act.pop };
}

/** Every cell's ratio at once, plus the two numbers that tell the two cases apart.
 *  { byCell, n, lo, hi, spread, scale, loCell, hiCell } - or null when nothing is comparable. */
function popProfile_(actuals){
  var perms = cloudPermutations_(), byCell = {}, lo = null, hi = null, loCell = '', hiCell = '';
  var logSum = 0, n = 0;
  perms.forEach(function(p){
    var cmp = popCompare_(actuals[segCanon_(p.seg) + '|' + String(p.payer).toUpperCase()], p.seg, p.payer);
    if (!cmp || !(cmp.ratio > 0)) return;
    byCell[p.label] = cmp;
    logSum += Math.log(cmp.ratio); n++;
    if (lo === null || cmp.ratio < lo){ lo = cmp.ratio; loCell = p.label; }
    if (hi === null || cmp.ratio > hi){ hi = cmp.ratio; hiCell = p.label; }
  });
  if (!n) return null;
  return { byCell: byCell, n: n, lo: lo, hi: hi,
           spread: (lo > 0) ? hi / lo : Infinity,
           // GEOMETRIC mean: these are ratios, and one cell at 32x would drag an arithmetic mean
           // somewhere no cell actually is.
           scale: Math.exp(logSum / n),
           loCell: loCell, hiCell: hiCell };
}

/** The group-row suffix. Takes the WHOLE profile, because one cell's ratio cannot tell you which
 *  of the two cases you are in - only the other nine can. */
function popWarning_(prof, label){
  if (!prof || !prof.byCell[label]) return '';
  var cmp = prof.byCell[label];
  if (prof.spread > POP_SPREAD_TOL)
    return ' [POP ' + round_(cmp.ratio, 2) + 'x data_seg_beh (' + Math.round(cmp.theirs) + ' vs ' +
           Math.round(cmp.ours) + '), and the ten cells disagree with each other by ' +
           round_(prof.spread, 1) + 'x - SAME SEGMENT SPELLING, DIFFERENT AXIS?]';
  if (prof.scale < 1 / POP_SCALE_QUIET || prof.scale > POP_SCALE_QUIET)
    return ' [pop x' + round_(prof.scale, 2) + ' vs data_seg_beh, uniform across all ' + prof.n +
           ' cells - a different window, not a different axis]';
  return '';
}

// One spilling formula per ACTUAL column (user, 2026-10-13: "it should be that the data is
// populated with formulas from the data_ sheets"). Written instead of values, for three reasons:
//
//   1. THE PROJECT RULE. "Formulas reference data sheets - never bake static values into sheets."
//      These columns carry no simulated quantity at all, so there was never a reason to freeze
//      them into the sheet.
//   2. NO RE-RUN TO SEE NEW DATA. The actuals lane feeds nothing, so it should not need a
//      six-minute SimulateCardCloud sweep to show a fresh pull. With formulas, the moment rows
//      land in data_col_daily every band block fills - and a PARTIAL pull fills the part it has.
//      That matters today: the live sheet holds 99 of 840 rows, so eight of the ten cells read
//      blank, and with static values they stay blank until someone re-runs the sim.
//   3. ONE FORMULA PER COLUMN, not per cell. ARRAYFORMULA over the block's own Day column spills
//      33 rows from one cell: 48 formulas per block instead of 1,584, so ~480 on the sheet rather
//      than ~15,800.
//
// AVERAGEIFS, not SUMIFS, and that choice carries two properties worth stating:
//   * no matching row -> #DIV/0! -> IFERROR -> BLANK. The blank-not-zero rule is therefore
//     enforced by the formula itself rather than by this writer, which is also what makes a day
//     past the end of the data end the line instead of dropping it to the axis.
//   * a DUPLICATE key in the pull averages instead of doubling. The grain is unique by contract,
//     but the data is external and a doubled curve is far harder to spot than a slightly wrong one.
// IFERROR sits INSIDE ARRAYFORMULA on purpose: outside, one erroring day would blank all 33.
//
// EVERY COLUMN IS NAMED BY ITS HEADER, never by a letter (2026-10-13, user) - see cdCol_. The only
// thing this function still bakes in is what it is entitled to know: which cell this block is for,
// which metric each column plots, and which 33 rows the spill covers. Nothing about the SHAPE of
// data_col_daily reaches the sheet, so the formulas written today stay correct across a pull that
// reorders its columns, inserts one, or starts carrying a statistic it did not carry before.
function actFormulaRow_(perm, firstDataRow, lastDataRow){
  var dayRange = '$' + colLetter_(1) + firstDataRow + ':$' + colLetter_(1) + lastDataRow;
  // D94: the criterion is data_col_daily's OWN spelling of the segment (it may say '100+' where
  // data_seg_beh says '100-249'); a cell it has no row for keeps the permutation's label
  var actC = colDailyActuals_()[segCanon_(perm.seg) + '|' + String(perm.payer).toUpperCase()];
  var keyCrit = cdCol_('segment')    + ',"' + ((actC && actC.label) || perm.seg) + '",' +
                cdCol_('payer_flag') + ',"' + String(perm.payer).toUpperCase() + '",';
  var out = [];
  CLOUD_METRICS.forEach(function(met){
    CLOUD_ACTUAL_STATS.forEach(function(st){
      // No skipping. A statistic the pull has not brought yet resolves to #N/A inside the MATCH
      // and lands as a blank cell, so it needs no decision here and no re-run when it arrives.
      out.push('=ARRAYFORMULA(IFERROR(AVERAGEIFS(' +
               cdCol_(actualHeader_(st)) + ',' +
               keyCrit +
               cdCol_('metric') + ',"' + met.key + '",' +
               cdCol_('day') + ',' + dayRange +
               '),""))');
    });
  });
  return out;
}

/** Col_Cards_Cloud: the MEANS comparison block, then one p10-p90 band block per permutation. */
function writeCloudSheet_(sh, agg, nPlayers, seed){
  var vals = sh.getDataRange().getValues();
  var perms = cloudPermutations_();
  // The reader is still here, but ONLY for the group row's provenance label (which cells have
  // data, how far it runs, whether it is FAKE). The numbers themselves are formulas now.
  var actuals = colDailyActuals_();
  // ONE profile for the whole sheet: a cell's ratio is only interpretable next to the other nine.
  var popProf = popProfile_(actuals);
  var cdOk    = colDailyUsable_();
  var popFlagged = [];              // cells whose actuals population disagrees with data_seg_beh
  var d, m, j, s, row, rows, grp, hdr;

  sh.getRange(CLOUD_STAMP_CELL).setValue(
    nPlayers + ' players x ' + Math.min(agg.length, perms.length) + ' permutations | seed ' +
    seed + ' | ' +
    DAILY_DAYS + '-day cal_new window | ' + stamp_() +
    '  (every series is a RUNNING TOTAL through that day)' +
    // Said where it will be read, not buried in a note: p98 of 50 samples is the 49th of 50, so it
    // is the cohort's near-maximum and it moves between seeds. Raising B2 on Col_Cards_Totals is
    // the fix; the warning disappears on its own once it is high enough.
    (nPlayers < CLOUD_TAIL_MIN_PLAYERS
       ? '  --  p95/p98 READ FROM ONLY ' + nPlayers + ' PLAYERS: p98 is the near-max of the ' +
         'cohort, not a population percentile. Raise B2 on Col_Cards_Totals to ' +
         CLOUD_TAIL_MIN_PLAYERS + '+ for a stable tail.'
       : ''));

  // ---- ACROSS-PERMUTATION blocks: Day | metric1 x 10 permutations | metric2 x 10 ... -----------
  // One statistic, every permutation, on one axis - which is what makes a cross-segment chart
  // possible. MEANS has always been here; P98 is its twin (2026-09-09), so "the top of each
  // segment" can be charted the same way the middle already could.
  function acrossBlock(label, stat, required){
    var r0 = findBlockRow_(vals, label);
    if (r0 < 0){
      if (required)
        throw new Error("Col_Cards_Cloud has no '" + label +
                        "' bar in column A - re-import display/Col_Cards_Cloud_v1.xlsx.");
      Logger.log("Col_Cards_Cloud has no '" + label + "' bar - block skipped. Re-import " +
                 'display/Col_Cards_Cloud_v1.xlsx to add it.');
      return false;
    }
    var g = [''], h = ['Day'];
    CLOUD_METRICS.forEach(function(met){
      perms.forEach(function(p, i){ g.push(i === 0 ? met.label : ''); h.push(p.label); });
    });
    sh.getRange(r0 + 1, 1, 1, g.length).setValues([g]);
    sh.getRange(r0 + 2, 1, 1, h.length).setValues([h]);
    var out = [];
    for (var dd = 0; dd < DAILY_DAYS; dd++){
      var ln = [dd + 1];
      for (var mm = 0; mm < CLOUD_METRICS.length; mm++)
        for (var jj = 0; jj < perms.length; jj++)
          ln.push(agg[jj] ? round_(agg[jj].series[CLOUD_METRICS[mm].key][dd][stat], 2) : '');
      out.push(ln);
    }
    sh.getRange(r0 + 3, 1, DAILY_DAYS, out[0].length).setValues(out);
    cloudClearTail_(sh, r0 + 3 + DAILY_DAYS, 1, out[0].length);      // D74c
    return true;
  }
  acrossBlock(CLOUD_BAR_MEANS, 'MEAN', true);
  // NOT required: a workbook whose Col_Cards_Cloud predates this block still runs, it just does not
  // get the p98 table. Same rule as every other bar on these two sheets.
  acrossBlock(CLOUD_BAR_P98, 'p98', false);

  // ---- BANDS: one block per permutation, at a fixed stride below the single bands bar -----------
  var rBands = findBlockRow_(vals, CLOUD_BAR_BANDS);
  if (rBands < 0) throw new Error("Col_Cards_Cloud has no '" + CLOUD_BAR_BANDS +
                                  "' bar in column A - re-import display/Col_Cards_Cloud_v1.xlsx.");
  for (j = 0; j < perms.length; j++){
    var r0 = rBands + 2 + j * CLOUD_BAND_STRIDE;
    var a = agg[j];
    // (popFlagged is filled below and reported after the loop)
    // The label row is NOT decorated with anything beyond the existing '(not run)': Col_Charts
    // finds a block with MATCH(B2, A:A, 0), an EXACT match, so appending "actuals through day 14"
    // here would break the chart's lookup outright. The actuals' provenance goes on the group row.
    sh.getRange(r0, 1).setValue(perms[j].label + (a ? '' : '   (not run)'));
    var act = actuals[segCanon_(perms[j].seg) + '|' + String(perms[j].payer).toUpperCase()] || null;
    grp = ['']; hdr = ['Day'];
    CLOUD_METRICS.forEach(function(met){
      CLOUD_STATS.forEach(function(st, i){ grp.push(i === 0 ? met.label : ''); hdr.push(st); });
    });
    // ACTUALS, to the RIGHT of every simulated column. A cell with no data at all still gets its
    // headers - the block keeps one shape for every permutation, so Col_Charts' fixed-width window
    // does not have to care which cells have data yet.
    var actTag = act ? (act.anyFake ? ' - FAKE' : '') : ' - none yet';
    var popTag = popWarning_(popProf, perms[j].label);
    if (popTag && popProf && popProf.spread > POP_SPREAD_TOL)
      popFlagged.push(perms[j].label + ' ' +
                      round_(popProf.byCell[perms[j].label].ratio, 2) + 'x');
    CLOUD_METRICS.forEach(function(met){
      CLOUD_ACTUAL_STATS.forEach(function(st, i){
        grp.push(i === 0 ? ('ACTUAL ' + met.label + actTag +
                            (act && act.lastDay ? ' (to day ' + act.lastDay + ')' : '') +
                            popTag) : '');
        hdr.push(st);
      });
    });
    sh.getRange(r0 + 1, 1, 1, grp.length).setValues([grp]);
    sh.getRange(r0 + 2, 1, 1, hdr.length).setValues([hdr]);
    // SIMULATED columns: values, because they are this run's output and nothing on the sheet can
    // recompute them.
    rows = [];
    for (d = 0; d < DAILY_DAYS; d++){
      row = [d + 1];
      for (m = 0; m < CLOUD_METRICS.length; m++){
        var st = a ? a.series[CLOUD_METRICS[m].key][d] : null;
        for (s = 0; s < CLOUD_STATS.length; s++)
          row.push(st ? round_(st[CLOUD_STATS[s]], 2) : '');
      }
      rows.push(row);
    }
    sh.getRange(r0 + 3, 1, DAILY_DAYS, SIM_BAND_W).setValues(rows);
    cloudClearTail_(sh, r0 + 3 + DAILY_DAYS, 1, SIM_BAND_W);         // D74c


    // ACTUAL columns: FORMULAS into data_col_daily, one per column, spilling all 33 days. The
    // whole area is cleared first - an ARRAYFORMULA will not spill into occupied cells, and the
    // cells below are exactly where this writer used to put static values.
    var actW = CLOUD_METRICS.length * CLOUD_ACTUAL_STATS.length;
    sh.getRange(r0 + 3, SIM_BAND_W + 1, Math.max(DAILY_DAYS, CLOUD_BLOCK_DAYS), actW).clearContent();
    if (cdOk)
      sh.getRange(r0 + 3, SIM_BAND_W + 1, 1, actW)
        .setFormulas([actFormulaRow_(perms[j], r0 + 3, r0 + 2 + DAILY_DAYS)]);
  }

  if (popProf && popProf.spread > POP_SPREAD_TOL)
    Logger.log('ACTUALS POPULATION: the ten cells disagree with each other by ' +
               round_(popProf.spread, 1) + 'x (' + popProf.loCell + ' ' + round_(popProf.lo, 3) +
               'x .. ' + popProf.hiCell + ' ' + round_(popProf.hi, 2) + 'x). ' + SHEET_COL_DAILY +
               ' and data_seg_beh spell their segments the same way but may not MEAN the same ' +
               'thing - ours is a 7-day saga play-rate tier (sqls/data_seg_beh.sql), so a pull ' +
               'bucketed on profile level pairs the wrong cohorts while every number still looks ' +
               'plausible. A uniform offset would be a different WINDOW and is reported separately.');
  else if (popProf)
    Logger.log('ACTUALS POPULATION: consistent across cells (spread ' +
               round_(popProf.spread, 2) + 'x, within the ' + POP_SPREAD_TOL + 'x tolerance), at ' +
               round_(popProf.scale, 2) + 'x data_seg_beh overall. Same axis; the level difference ' +
               'is the window - data_seg_beh counts unique players over 34 days.');
  return popFlagged;
}

/** Col_Cards_Totals: label in column A, one column per permutation from B. */
function writeTotalsSheet_(sh, tVals, agg, nPlayers, seed, cfg){
  var perms = totalsPermutations_(), nCols = perms.length;
  var skipped = [];                     // bars this sheet does not have; returned to the caller

  sh.getRange(CLOUD_TOTALS_STAMP_CELL).setValue(
    nPlayers + ' players per permutation | seed ' + seed + ' | ' + stamp_() +
    '  |  every range is p10-p90 ACROSS PLAYERS, not min-max' +
    '  |  the MAX column is a CEILING, not a cohort: ' + PLAYER_PROFILES.MAX.seg + ' ' +
    PLAYER_PROFILES.MAX.payer + ' data with attendance, opt-in, every rank and every milestone ' +
    'forced to their best - nobody plays like that');

  // Rows available to a block: from its header row to the row before the NEXT bar. A bar is a row
  // with text in column A and nothing beside it, which is how the builder draws them.
  // How many rows this block has before the next bar. A bar is recognised as "something in column A
  // and nothing beside it" - which is ALSO what one of this block's own data rows looks like once
  // its values have been cleared. That made the emptiness self-perpetuating: a block whose values
  // were blank measured a room of 0, wrote nothing, and stayed blank on every subsequent run. It is
  // how the renamed "avg" bars stayed broken even once the name was matched again (2026-09-09).
  // `own` is the block's own label list, so its rows are never mistaken for the next bar.
  function roomFor_(barRow, own){
    var mine = {};
    (own || []).forEach(function(l){ mine[String(l).trim()] = true; });
    for (var rr = barRow + 1; rr < tVals.length; rr++){
      var a = String((tVals[rr] || [])[0] == null ? '' : (tVals[rr] || [])[0]).trim();
      if (!a) continue;
      if (mine[a]) continue;                             // ours, cleared values and all
      var rest = (tVals[rr] || []).slice(1).filter(function(x){ return x !== '' && x != null; });
      if (!rest.length) return rr - barRow - 1;          // -1 for the header row
    }
    return tVals.length - barRow - 1;
  }

  function block(label, firstHdr, labels, valueFn, clearRows){
    var r = findBlockRow_(tVals, label);
    if (r < 0)
      (TB_ALIASES[label] || []).forEach(function(alt){
        if (r < 0) r = findBlockRow_(tVals, alt);
      });
    if (r < 0){
      // LOUD, not just logged. A skipped block leaves its rows exactly as they were, so on the
      // sheet it is indistinguishable from a block that ran and produced the same numbers - and a
      // renamed bar next to an unrenamed one produces the "only half the sheet updates" symptom
      // that cost a real afternoon on 2026-09-09. The caller puts these in the toast.
      skipped.push(label);
      Logger.log("Col_Cards_Totals has no '" + label + "' bar - BLOCK SKIPPED, its rows are " +
                 "whatever was there before. Rename the bar in column A back to '" + label +
                 "', or add the sheet's spelling to TB_ALIASES.");
      return;
    }
    var hdr = [firstHdr];
    perms.forEach(function(p){ hdr.push(p.label); });
    sh.getRange(r + 1, 1, 1, hdr.length).setValues([hdr]);
    // CLAMP. A row list that outgrows what the sheet reserves used to write straight over the next
    // block's bar, which then made findBlockRow_ miss that block entirely on the following run -
    // one row added to a *_ROWS constant could quietly delete a whole table. Write what fits and
    // say what did not, rather than corrupting the sheet. (2026-09-07, when CADENCE_ROWS went from
    // four rows to six.)
    var room = roomFor_(r, labels);
    // CLEAR THE WHOLE RESERVED HEIGHT, always - not just the blocks that asked for it (2026-09-09).
    // A row list that SHRINKS left its tail sitting on the sheet, still carrying last run's values
    // under a label nobody writes any more, which reads exactly like live output. That is what the
    // three 'Chests Bought - <tier>' rows would have done the moment they were removed: the block
    // writes 13 rows into a 16-row reservation and rows 19-21 keep yesterday's chest counts for
    // ever. Clearing to `room` also means a sheet re-import is never needed to drop a row.
    // EXACTLY `room` rows - never labels.length. Clearing past the room would wipe the next
    // block's bar, which is the very thing the clamp below exists to prevent (caught by the
    // under-reserved-block gate the moment this was written as max(room, labels.length)).
    if (room > 0) sh.getRange(r + 2, 1, room, 1 + nCols).clearContent();
    if (!labels.length) return;
    var use = labels;
    if (labels.length > room){
      use = labels.slice(0, Math.max(0, room));
      Logger.log("Col_Cards_Totals: the '" + label + "' block reserves " + room + " rows but the " +
                 "engine has " + labels.length + " - dropped: " + labels.slice(room).join(', ') +
                 ". Re-import display/Col_Cards_Totals_v1.xlsx (it reserves the current layout).");
      if (!use.length) return;
    }
    var grid = use.map(function(lab, i){
      var line = [lab];
      for (var j = 0; j < nCols; j++) line.push(agg[j] ? valueFn(agg[j], i, lab) : '');
      return line;
    });
    sh.getRange(r + 2, 1, grid.length, grid[0].length).setValues(grid);
  }

  // The TOTALS labels are TOTALS_ROWS plus the three rows that describe the played ToF run. The
  // per-chest-tier rows that sat between them were removed on 2026-09-09 (user); block() now clears
  // its whole reserved height, so they blank themselves on the next run without a sheet edit.
  var totalsRows = TOTALS_ROWS.concat(TOF_TOTALS_ROWS);
  function totalsValue(a, i, lab){
    if (i < TOTALS_ROWS.length) return round_(stats_(a.totals[i]).MEAN, 2);
    return round_(stats_(a.extra[lab] || []).MEAN, 2);
  }
  block(TB.totals, 'Metric', totalsRows, totalsValue);
  block(TB.totalsBand, 'Metric', totalsRows, function(a, i, lab){
    return (i < TOTALS_ROWS.length) ? band_(a.totals[i], 1) : band_(a.extra[lab] || [], 1);
  });
  // BY LABEL, not by row index: CADENCE_ROWS grew from four rows to six on 2026-09-07 and an
  // index-keyed writer would have silently kept filling the old positions with the wrong metric.
  block(TB.cadence, 'Metric', CADENCE_ROWS, function(a, i, lab){
    switch (lab){
      case 'Packs per calendar day (mean)':        return round_(stats_(a.perDayPacks).MEAN, 3);
      case 'Packs per calendar day (p10-p95)':     return band_(a.perDayPacks, 3);
      case 'Packs per ACTIVE day (mean)':          return round_(a.packsPerActiveDay, 2);
      case 'Packs on a day that has one (mean)':   return round_(a.packsPerPackDay, 2);
      case 'Active days (mean, of 33)':            return round_(stats_(a.perActiveDays).MEAN, 1);
      case 'Days with a pack (mean, of 33)':       return round_(stats_(a.perPackDays).MEAN, 1);
      case 'Sets per day (mean)':                  return round_(stats_(a.perDaySets).MEAN, 3);
      case 'Sets per day (p10-p95)':               return band_(a.perDaySets, 3);
    }
    return '';
  });

  var resNames = REWARD_COLUMNS.map(function(rc){ return rc.name; });
  block(TB.ecoTotal,  'Resource', resNames, function(a, i, lab){ return round_(a.eco.total[lab], 2); });
  block(TB.ecoSets,   'Resource', resNames, function(a, i, lab){ return round_(a.eco.sets[lab], 2); });
  block(TB.ecoAlbums, 'Resource', resNames, function(a, i, lab){ return round_(a.eco.albums[lab], 2); });

  // ---- unlimited boosters in minutes ----------------------------------------------------------
  // Column B is an INPUT (minutes per unit): read, never written back as anything but what it held.
  // Blank -> the minutes cells read '-' rather than a number invented from a default nobody chose.
  // This is the one block whose permutation columns start at C.
  var rUL = findBlockRow_(tVals, TB.ulMinutes);
  if (rUL > 0){
    var perUnit = UL_ROWS.map(function(_, i){
      var cell = (tVals[rUL + 1 + i] || [])[1];
      var x = parseFloat(cell);
      return (cell !== '' && cell != null && isFinite(x) && x > 0) ? x : null;
    });
    var hdrUL = ['Booster', 'Minutes per unit'];
    perms.forEach(function(p){ hdrUL.push(p.label); });
    sh.getRange(rUL + 1, 1, 1, hdrUL.length).setValues([hdrUL]);
    var gridUL = UL_ROWS.map(function(lab, i){
      var line = [lab, perUnit[i] == null ? '' : perUnit[i]];
      for (var j = 0; j < nCols; j++)
        line.push(!agg[j] ? '' :
                  (perUnit[i] == null ? '-' : round_(num(agg[j].eco.total[lab]) * perUnit[i], 1)));
      return line;
    });
    sh.getRange(rUL + 2, 1, gridUL.length, gridUL[0].length).setValues(gridUL);
  }

  // ---- per source -----------------------------------------------------------------------------
  // The source set is derived at run time (which sources can pay a pack depends on the calendar and
  // on what is authored on the _v2 ladders), so this file owns those labels. Every source that paid
  // a pack in ANY permutation gets a row in ALL of them: a zero is a finding - Kite at a 0.35
  // opt-in, or a ladder with no pack typed on it - whereas a missing row reads as a plumbing bug.
  var srcSet = {};
  agg.forEach(function(a){ Object.keys(a.bySource).forEach(function(k){ srcSet[k] = true; }); });
  var srcs = Object.keys(srcSet).sort();
  if (srcs.length > CLOUD_SRC_ROWS){
    Logger.log('More pack sources (' + srcs.length + ') than reserved rows (' + CLOUD_SRC_ROWS +
               ') - the tail is not shown. Widen CLOUD_SRC_ROWS and the builder together.');
    srcs = srcs.slice(0, CLOUD_SRC_ROWS);
  }
  function sample(a, lab, which){
    return a.bySource[lab] ? a.bySource[lab][which] : zerosN_(a.n);
  }
  block(TB.packsSrc, 'Source', srcs,
        function(a, i, lab){ return round_(stats_(sample(a, lab, 'packs')).MEAN, 2); },
        CLOUD_SRC_ROWS);
  block(TB.packsSrcBand, 'Source', srcs,
        function(a, i, lab){ return band_(sample(a, lab, 'packs'), 0); }, CLOUD_SRC_ROWS);
  block(TB.cardsSrc, 'Source', srcs,
        function(a, i, lab){ return round_(stats_(sample(a, lab, 'cards')).MEAN, 2); },
        CLOUD_SRC_ROWS);
  block(TB.cardsSrcBand, 'Source', srcs,
        function(a, i, lab){ return band_(sample(a, lab, 'cards'), 0); }, CLOUD_SRC_ROWS);

  // ---- PACK & CARD MIX, one block per permutation ---------------------------------------------
  // PACKS PER SOURCE answers "how many", and until now nothing answered "of what". These tables put
  // the pack TIER and the card RARITY on the columns, one table per engagement level x payer flag,
  // so a source that pays six 1-star envelopes is legible next to one that pays a single 5-star.
  //
  // The tier columns are PACK_RES, which is the spelling normalizePackKey produces - so the sheet's
  // '6-star Pack (Paid)' lands in the '6-star' column instead of a seventh one nobody reserved. The
  // rarity columns come from PackConfig RARITY DEFINITIONS at run time, so renaming a tier on the
  // sheet renames the column here with no code change.
  //
  // Every row reconciles with the blocks above BY CONSTRUCTION: the tier columns sum to Packs, which
  // is that source's PACKS PER SOURCE (mean); the rarity columns sum to Cards, which is its
  // CARDS PER SOURCE (mean). Gated, because a breakdown that does not add up to the total it breaks
  // down is worse than no breakdown.
  var mixTiers = PACK_RES.slice();
  var mixRar   = (cfg && cfg.rarityOrder) ? cfg.rarityOrder.slice() : [];
  if (!mixRar.length)
    Logger.log('PACK & CARD MIX: PackConfig RARITY DEFINITIONS is empty, so the rarity columns are ' +
               'blank. The tier columns still fill.');
  perms.forEach(function(pm, j){
    var label = TB_MIX_PREFIX + pm.label;
    var r = findBlockRow_(tVals, label);
    // D94: a sheet built before the pull renamed the segment still carries the bar under its old name
    // ('PACK & CARD MIX - 100+ PAYER' for the 100-249 cell): any label that means the same segment finds it
    if (r < 0 && !pm.prof && typeof segCanon_ === 'function'){
      var canonP = segCanon_(pm.seg);
      Object.keys(SEG_ALIAS).concat([canonP]).forEach(function(al){
        if (r < 0 && al !== pm.seg && segCanon_(al) === canonP) r = findBlockRow_(tVals, TB_MIX_PREFIX + al + ' ' + pm.payer);
      });
    }
    if (r < 0){
      skipped.push(label);
      Logger.log("Col_Cards_Totals has no '" + label + "' bar - block skipped. Import " +
                 'display/Col_Cards_Totals_v2.xlsx (it reserves a mix table for every cell of this pull), or add the bar ' +
                 'in column A under the last table with ' + (CLOUD_SRC_ROWS + 3) + ' free rows below it.');
      return;
    }
    var hdr = ['Source'];
    mixTiers.forEach(function(t){ hdr.push(t.replace(' Pack', '')); });
    hdr.push('Packs');
    mixRar.forEach(function(x){ hdr.push(x); });
    hdr.push('Cards');
    sh.getRange(r + 1, 1, 1, hdr.length).setValues([hdr]);

    var a = agg[j];
    var lines = [], tot = [];
    for (var z = 0; z < hdr.length - 1; z++) tot.push(0);
    srcs.forEach(function(lab){
      var e = a ? a.bySource[lab] : null;
      var line = [lab], k = 0, pk = 0, cd = 0, v;
      mixTiers.forEach(function(t){
        v = (e && e.tierMean) ? num(e.tierMean[t]) : 0;
        line.push(round_(v, 2)); tot[k++] += v; pk += v;
      });
      line.push(round_(pk, 2)); tot[k++] += pk;
      mixRar.forEach(function(x){
        v = (e && e.rarityMean) ? num(e.rarityMean[x]) : 0;
        line.push(round_(v, 2)); tot[k++] += v; cd += v;
      });
      line.push(round_(cd, 2)); tot[k++] += cd;
      lines.push(line);
    });
    // A TOTAL row, because the question these tables exist for ("what is the season's mix?") is
    // asked of the whole calendar at least as often as of one source.
    lines.push(['TOTAL'].concat(tot.map(function(x){ return round_(x, 2); })));

    // Clear to the reserved height first: a shorter source list must not leave last run's rows
    // sitting under the new ones, and the clamp below stops the write crossing the next bar.
    var room = roomFor_(r, lines.map(function(l){ return l[0]; }));
    sh.getRange(r + 2, 1, Math.max(room, lines.length), hdr.length).clearContent();
    var use = lines;
    if (lines.length > room){
      use = lines.slice(0, Math.max(0, room));
      Logger.log("Col_Cards_Totals: '" + label + "' reserves " + room + ' rows but there are ' +
                 lines.length + ' sources plus a TOTAL - re-import the sheet.');
    }
    if (use.length) sh.getRange(r + 2, 1, use.length, hdr.length).setValues(use);
  });

  return skipped;
}

/************************************************************************************************
 * ALBUM COMPLETION ACROSS THE POPULATION (2026-09-10, D50)
 * ---------------------------------------------------------------------------------------------
 * "What percentage of the whole player base actually finishes the first album, how many envelopes
 * does a finisher open to get there, and how many cards do they draw doing it."
 *
 * WHY THIS IS A MENU RUN AND NOT A CUSTOM FUNCTION. A custom function gets 30 seconds. Walking the
 * calendar and every config sheet for the ten cells - cardSeasonPre_ - costs 6.6s in Node before a
 * single player is simulated, and Apps Script is several times slower than Node: the setup alone
 * would blow the cap with nothing to show. A menu run gets six minutes. (User decision 2026-09-10,
 * after being shown the measurement.)
 *
 * WHAT THE THREE NUMBERS MEAN, precisely, because each has a wrong reading that looks right:
 *   Population finishing album 1
 *       P(albumIdx >= 1), NOT the mean of albumIdx. Col_Cards_Totals' 'Albums Completed' row is the
 *       MEAN - 0.03 albums per player - which is a different quantity and cannot be read as a rate.
 *   Envelopes opened to complete it
 *       Mean packsAtAlbum1 among FINISHERS ONLY, counted UP TO the completing envelope - not the
 *       season total. A player who finishes on day 19 and keeps opening for a fortnight did not
 *       spend those on finishing.
 *   Cards drawn to complete it
 *       Mean cardsAtAlbum1 among finishers, INCLUDING duplicates. The distinct count is 72 by
 *       definition (8 sets x 9), so it would carry no information; the duplicate burden is the
 *       interesting part, and it is what feeds the star and chest economy.
 *
 * THE POPULATION IS WEIGHTED, AND THE TWO WEIGHTINGS DIFFER. The completion RATE is weighted by
 * data_seg_beh's unique_players. The two finisher averages are weighted by the FINISHERS each cell
 * contributes (population x rate) - the mean over all finishers, not the mean of ten cell means,
 * which would let a cell with three finishers pull as hard as one with three hundred.
 *
 * WHAT THE DENOMINATOR IS. The ten (segment, payer) cells data_seg_beh carries. 'A. 0' is NOT in
 * it - that segment has no behaviour telemetry anywhere in this workbook, so nothing can price its
 * reach - which means this is "of players with at least one saga completion in the window", not
 * "of everyone who opened the app". The block prints the population it represents so the claim
 * cannot drift from the number.
 *
 * SENSITIVITY, FLAGGED LOUDLY. Album completion is a THRESHOLD outcome and the population piles up
 * just short of it: mean completion runs ~61% while ~3% actually finish. A 10% change in envelope
 * volume therefore does not move the rate by 10% - it can plausibly halve or double it. Read this
 * number as a statement about the current ladders, not about the players.
 ************************************************************************************************/

var TB_ALBUM = 'ALBUM COMPLETION (population-weighted)';

// WHERE THE HEADLINE PERCENTAGE ALSO LANDS (user, 2026-09-10). The block always writes itself, but
// the one number worth putting on a dashboard is the population rate, and it should not have to be
// chased down inside a 12-column table. Type this label into ANY cell on Col_Cards_Totals and put
// an A1 address in the cell to its right; the run mirrors the percentage there.
//
//     Album % output cell  |  Dashboard!B2
//     Album % output cell  |  B5                 <- no sheet name = Col_Cards_Totals
//
// Blank, missing, or unparseable -> nothing extra is written and the run says so in the log. This
// is the same authored-label-then-value resolution packParticipation_ uses for 'Participation':
// an input on the sheet beats a constant in this file, and it means moving the output is an edit
// rather than a paste.
var ALBUM_OUT_LABEL = 'Album % output cell';

/** The A1 address authored beside ALBUM_OUT_LABEL, or ''. Exact-match on the label, first hit. */
function albumOutTarget_(tVals){
  for (var r = 0; r < tVals.length; r++){
    var row = tVals[r] || [];
    for (var c = 0; c < row.length; c++){
      if (String(row[c] == null ? '' : row[c]).trim() !== ALBUM_OUT_LABEL) continue;
      return String((row[c + 1] == null) ? '' : row[c + 1]).trim();
    }
  }
  return '';
}

/** Resolve 'Sheet!A1' / "'Sheet name'!A1" / 'A1' to a Range, or null. `dflt` is the sheet an
 *  address with no sheet name belongs to. Returns null rather than throwing: a typo in an input
 *  cell must not kill a six-minute run that has already produced its answer. */
function albumOutRange_(ss, addr, dflt){
  if (!addr) return null;
  var shName = dflt, a1 = addr;
  var bang = addr.lastIndexOf('!');
  if (bang > 0){
    shName = addr.slice(0, bang).replace(/^'|'$/g, '').replace(/''/g, "'");
    a1     = addr.slice(bang + 1);
  }
  if (!/^\$?[A-Za-z]{1,3}\$?\d{1,7}$/.test(a1)) return null;   // ONE cell, not a range
  var sh = ss.getSheetByName(shName);
  if (!sh) return null;
  try { return { sheet: shName, a1: a1, range: sh.getRange(a1) }; } catch (e) { return null; }
}

// The rows this block writes, in order. Kept as a list for the same reason CADENCE_ROWS is: the
// writer keys off the LABEL, so inserting a row here cannot silently shift the others.
var ALBUM_ROWS = [
  'Population finishing album 1',
  'Envelopes opened to complete it (finishers)',
  'Cards drawn to complete it (finishers)',
  'Finishers in sample',
  'Players simulated'
];

/** Per-cell album-completion stats from a cohort's runs. Pure - no sheet, no randomness. */
function albumCellStats_(runs){
  var n = runs.length, fin = 0, packs = 0, cards = 0, bySrc = {};
  for (var i = 0; i < n; i++){
    if (!(num(runs[i].albumIdx) >= 1)) continue;
    fin++;
    packs += num(runs[i].packsAtAlbum1);
    cards += num(runs[i].cardsAtAlbum1);
    var src = runs[i].cardsBySrcAtAlbum1 || {};
    for (var k in src) bySrc[k] = num(bySrc[k]) + num(src[k]);
  }
  if (fin) for (var k2 in bySrc) bySrc[k2] = bySrc[k2] / fin;

  // PACK VALUE is a whole-cohort number, not a finishers-only one: a pack opened by someone who
  // never finished still completed SETS, and set rewards are most of what the feature pays. Summed
  // rather than averaged, because the population rollup needs value and count separately - a ratio
  // of means is the only correct way to combine per-pack values across cells of different sizes.
  var pvValue = {}, pvPacks = {}, pvReward = 0;
  for (var i2 = 0; i2 < n; i2++){
    var pv = runs[i2].packValue;
    if (!pv) continue;
    pvReward += num(pv.rewardValue);
    for (var t in pv.byTier)      pvValue[t] = num(pvValue[t]) + num(pv.byTier[t]);
    for (var t2 in pv.packsByTier) pvPacks[t2] = num(pvPacks[t2]) + num(pv.packsByTier[t2]);
  }
  return { n: n, finishers: fin,
           rate:  n   ? fin / n     : 0,
           packs: fin ? packs / fin : 0,      // finishers only; 0 finishers -> reported as '-'
           cards: fin ? cards / fin : 0,
           cardsBySrc: bySrc,
           pvValue: pvValue, pvPacks: pvPacks, pvReward: pvReward };
}

/** data_seg_beh's unique_players per cell, and the total they represent. A cell the sheet has no
 *  row for weighs 0 rather than defaulting to an equal share - an invented weight would silently
 *  change the headline number. */
function cellPopulations_(ctx){
  var out = {}, total = 0;
  cloudPermutations_().forEach(function(p){
    var b = ctx.ds.beh(p.seg, p.payer) || {};
    var u = num(b.unique_players);
    out[p.label] = u;
    total += u;
  });
  return { pop: out, total: total };
}

/** Roll the per-cell stats up to the population. See the header for why the two weightings differ.
 *
 *  WEIGHTS ARE NORMALISED OVER THE CELLS THAT ACTUALLY RAN, not over the whole population. The run
 *  stops early if it projects past its time budget, and dividing by the FULL population would then
 *  let every unrun cell contribute a silent zero - a sweep that got through six of ten cells would
 *  report a rate roughly 40% too low and look exactly like a real one. Renormalising answers the
 *  question the sample can actually answer ("of the population we simulated"), and `covered` says
 *  what share of the player base that was, so a partial run is visible instead of merely wrong. */
function albumPopulationStats_(byCell, popInfo){
  var perms = cloudPermutations_();
  var ranPop = 0;
  perms.forEach(function(p){ if (byCell[p.label]) ranPop += num(popInfo.pop[p.label]); });

  var rate = 0, finW = 0, packs = 0, cards = 0, finishers = 0, players = 0, cells = 0;
  var bySrc = {}, comp = [], pvValue = {}, pvPacks = {}, pvReward = 0;
  perms.forEach(function(p){
    var c = byCell[p.label];
    if (!c) return;
    cells++;
    var w = ranPop ? num(popInfo.pop[p.label]) / ranPop : 0;
    rate      += w * c.rate;
    var fw     = w * c.rate;                 // this cell's share of ALL finishers, before scaling
    finW      += fw;
    // WHICH ENGAGEMENT GROUPS THE FINISHERS CAME FROM (2026-09-10). `fw` is already exactly that
    // - population share x completion rate - so the composition costs nothing extra here; it is
    // the same quantity the two finisher averages are weighted by, kept instead of discarded.
    // popN is the HEADCOUNT, not the share: "1,504 players" answers a different question from
    // "2.8% of the base", and the two together are what make a 30% completion rate legible - a
    // high rate on 233 people is still 70 finishers (user, 2026-09-10).
    comp.push({ label: p.label, seg: p.seg, payer: p.payer, fin: fw, popShare: w,
                popN: num(popInfo.pop[p.label]),
                rate: c.rate, n: c.finishers, players: c.n });
    packs     += fw * c.packs;
    cards     += fw * c.cards;
    // The source split rides the SAME finisher weights as the two averages above, so the table
    // describes the same "average finisher" those rows do and sums to the cards row exactly.
    for (var k in (c.cardsBySrc || {})) bySrc[k] = num(bySrc[k]) + fw * num(c.cardsBySrc[k]);
    // PACK VALUE rolls up as a RATIO OF POPULATION-WEIGHTED SUMS - total attributed value from
    // tier-T packs, over total tier-T packs - never a mean of the ten cell means. A cell that opens
    // twice as many 3-star packs must carry twice the weight in what a 3-star pack is worth, and a
    // mean of means would give every cell an equal say regardless of how many packs it opened.
    // PER PLAYER: albumCellStats_ sums over its N runs, so both have to be divided by that N here
    // or every absolute column comes out N times too large. The RATIO (coins per pack) survives
    // either way, which is exactly why this was worth catching - the headline number would have
    // looked right while 'per player' read 2,874 envelopes and the total read 88,000 coins.
    var nc = c.n || 1;
    for (var t in (c.pvValue || {})) pvValue[t] = num(pvValue[t]) + w * num(c.pvValue[t]) / nc;
    for (var t2 in (c.pvPacks || {})) pvPacks[t2] = num(pvPacks[t2]) + w * num(c.pvPacks[t2]) / nc;
    pvReward += w * num(c.pvReward) / (c.n || 1);
    finishers += c.finishers;
    players   += c.n;
  });
  if (finW > 0) for (var k2 in bySrc) bySrc[k2] = bySrc[k2] / finW;
  // share = this group's slice of ALL finishers. index = that slice divided by its slice of the
  // PLAYER BASE, so >1 means a group punches above its weight and <1 below it. The two answer
  // different questions and are both worth having: one is headcount, the other is per-capita
  // likelihood, and on this workbook they point in OPPOSITE directions.
  comp.forEach(function(x){
    x.share = (finW > 0) ? x.fin / finW : 0;
    x.index = (x.popShare > 0) ? x.share / x.popShare : 0;
  });
  // Per tier: coins of set/album reward attributed per pack of that tier, and that tier's share of
  // all the reward value the collection paid. Both fall straight out of the two sums above.
  var pvTotal = 0;
  for (var tt in pvValue) pvTotal += num(pvValue[tt]);
  var packValue = PACK_RES.map(function(t){
    var v = num(pvValue[t]), np = num(pvPacks[t]);
    return { tier: t, coins: (np > 0) ? v / np : 0, packs: np, value: v,
             share: (pvTotal > 0) ? v / pvTotal : 0 };
  }).filter(function(x){ return x.packs > 0.0005; });

  return { rate: rate, composition: comp,
           packValue: packValue, packValueTotal: pvTotal, rewardPerPlayer: pvReward,
           packs: finW > 0 ? packs / finW : 0,
           cards: finW > 0 ? cards / finW : 0,
           finishers: finishers, players: players,
           cardsBySrc: bySrc,
           population: ranPop,                                  // what the rate is OF
           fullPopulation: popInfo.total,
           cells: cells, allCells: perms.length,
           covered: popInfo.total ? ranPop / popInfo.total : 0 };
}

// ==================================================================================================
// D89 (2026-11-02, user decisions): ALBUM COMPLETION ON THE ALBUM DATA'S OWN FOOTING
// ==================================================================================================
// What the run reported until now: a fresh 28-day season from Mon Oct 19 (window day 1) on cal_new with
// the _v2 configs - a hypothetical REDESIGN season - next to which the album data's 1.47% (16 days of the
// REAL season, from Tue Oct 13, on the current calendar) read as a contradiction. Three things change:
//   1. BOTH seasons are simulated (user decision): the current season as it ran - cal_curr on the base
//      configs, album day 1 = column B (withWindow_) - and the redesign season; each is read at the data's
//      day (16 on LIVE_OPS_V3 (15)) and at day 28, next to the measured day-D numbers.
//   2. THE INFLOW IS CALIBRATED TO THE ALBUM DATA (user decision). On Oct 19-28, on the current calendar,
//      the model handed out 1.03-1.81x FEWER envelopes per player than the album data, the gap growing
//      with engagement. Per cell, per source group x tier:
//          k = measured envelopes per player (data_col_envelopes, album days 1..D)
//              / the model's own (the same season core on the current season, uncalibrated, days 1..D)
//      applied to every envelope the core grants - thinned when k < 1, duplicated when k > 1, on its own
//      seeded stream - so the timing and the per-player spread stay the model's and the MEAN is the
//      data's. The redesign season gets the same k: model_new x measured / model_cur (the D82 rule).
//      Red's / Chuck's / Bomb's are pooled (cal_curr draws Bomb's where Chuck's ran) and so are the two
//      Season Pass tracks; a tier with fewer than ALBUM_CALIB_MIN_COUNT envelopes behind it (measured or
//      modelled) takes its source's k. A source the model has no ladder for (special offers, Team Race)
//      or that it never grants is paid per ACTIVE day at its measured rate - 'carried', the same on both
//      sides. Chests and set rewards are the core's OUTPUT and are never calibrated: they are part of
//      what the day-D check tests.
//   3. The k table is CACHED on ALBUM_CALIB_SHEET with an inputs fingerprint and re-used until an input
//      changes, and every card-sim view reads it (cardSeasonPre_): the cloud, the Col rows of the gains
//      model, the single-player log and this run all see the same calibrated inflow.
// The result lands on ALBUM_SUMMARY_SHEET (this run's table, and a history row per run) as well as in the
// dialog. ALBUM_CALIBRATE = false restores the uncalibrated sim exactly.
var ALBUM_CALIBRATE = true;
var ALBUM_CALIB_SHEET = 'album_calibration';
var ALBUM_SUMMARY_SHEET = 'album_summary';
var ALBUM_ENV_SHEET = 'data_col_envelopes';
var ALBUM_SEASON_SHEET = 'data_col_season';
var ALBUM_SEASON_GRID_START = 1;      // grid day of the live album season's day 1: column B = Tue Oct 13
var ALBUM_SEASON_DAYS = 28;           // Oct 13 .. Nov 9
var ALBUM_CALIB_PLAYERS = 300;        // players per cell for the calibration pass
var ALBUM_CALIB_MIN_COUNT = 50;       // envelopes behind a tier's own k (else its source's k)
// D94: album players behind a cell's own calibration. LIVE_OPS_V3 (20)'s 250+ cells hold 3 and 5 album
// players - a k fitted on them is those players' luck - so a cell under this floor that has a parent
// segment (SEG_PARENT: 250+ -> 100-249) takes its parent's k table, and says so on album_calibration.
var ALBUM_CALIB_MIN_CELL = 100;
var ALBUM_MIN_PLAYERS = 100;          // the floor the time budget may cut a season pass to
var ALBUM_CARRIED_SRC = 'Album data (carried)';
// album data source (an 'UNMAPPED:' prefix stripped) -> the card sim's source group. null = a grant the
// season core MAKES (set rewards, chests); a name not listed is 'carried' (and named in the table).
var ALBUM_SRC_GROUP = {
  'dreamheist_event': 'Daily Night Sky Prize', 'Daily Night Sky Prize': 'Daily Night Sky Prize',
  'Rainbow Maker': 'Rainbow Maker', 'dream_pass_event': 'Season Pass', 'Season Pass': 'Season Pass',
  'ArcheryArena': 'Target Day', 'Target Day': 'Target Day', 'Hatchling Hideaway': 'Hatchling Hideaway',
  'Jigsaw': 'Jigsaw', 'Daily Gift': 'Daily Gift', 'FlockRush': 'Flock Flurry', 'Flock Flurry': 'Flock Flurry',
  'Tower of Fortune': 'ToF', 'ToF': 'ToF', 'bomb_ballet_event': "Bomb's Ballet", "Bomb's Ballet": "Bomb's Ballet",
  'Kite Festival': 'Kite Festival', 'kite_festival_event': 'Kite Festival',
  'red_event': 'Challenges', 'chuck_event': 'Challenges', 'bomb_event': 'Challenges',
  'team_collection': 'Team Event', 'Team Event': 'Team Event',
  'Single Collection': null, 'open_big_reward_chest': null, 'Col - Sets': null, 'Col - Albums': null, 'Col - Chests': null
};
function albumSrcGroup_(src){
  var s = String(src == null ? '' : src).trim().replace(/^UNMAPPED:/, '');
  if (ALBUM_SRC_GROUP.hasOwnProperty(s)) return ALBUM_SRC_GROUP[s];
  return 'carried';
}
/** The card sim's grant source (a CATEGORY_ORDER name, Daily Gift, a Season Pass track, ToF) -> group. */
function albumCatGroup_(cat){
  if (cat === 'Red Challenge' || cat === 'Chuck Challenge' || cat === 'Bomb Challenge') return 'Challenges';
  if (cat === 'Season Pass (Free)' || cat === 'Season Pass (Paid)') return 'Season Pass';
  return cat;
}
function albumK_(calib, source, tier){
  if (!calib || !calib.k) return 1;
  var g = albumCatGroup_(source), k = calib.k[g + '|' + tier];
  if (k == null) k = calib.k[g];
  return (k == null) ? 1 : k;
}
// ---- D97 (2026-11-06, user decision: the album population is the players who HAVE the album, and no
// spread is fitted to make the run land on a number) -------------------------------------------------
// The album run plays ONE population, so every input has to describe it. The album sheets (data_col_*)
// are pulled on the album players; the player's ATTENDANCE came from data_seg_beh, which since the
// filters were dropped describes every player of the cell seen in the window - on LIVE_OPS_V3 (21),
// 0-9 NONPAYER: 84,143 players active 7.3 days of 22 (p25 1, p90 21) against 14.8 days for the album
// pull's 31,228. Attending like the whole cell, the simulated album players were far too unlike each
// other: with the measured inflow of the players who have the album, album 1 by day 22 read 3.07%
// against 1.59% measured; attending at the album pull's own level it read 1.41%
// (harness/_probe_album_participation.js --activity album).
// So when the workbook carries ALBUM_BEH_SHEET - data_seg_beh's query run on the album players, same
// columns - the card sim's player takes THAT row for its activity rates and its active-day percentile
// curve. Nothing else reads it: the gains engine, the ladders, the ranks and the balances stay on the
// cell (their level reaches the card sim through the album-data calibration). A cell the sheet has no
// row for reads its parent segment's album row (250+ -> 100-249), else the cell's own data_seg_beh row.
// No sheet = every pull so far = bit-identical. ALBUM_PLAYER_BEH = false ignores the sheet.
var ALBUM_BEH_SHEET = 'data_col_beh';
var ALBUM_PLAYER_BEH = true;
// The CARD CATALOG block of AlbumConfig: Card ID | Card Name | Set # | Set Name | Rarity. One number for
// the reader and for the inputs fingerprint, so the tag covers exactly what the reader reads.
var ALBUM_CATALOG_COLS = 5;
var _albumBehCache;                   // undefined = not read (resetModuleCaches_)
/** ALBUM_BEH_SHEET -> {'segment|PAYER': row object by header}, or null (no sheet, no usable row). The
 *  anchor arm only when the sheet carries ab_variant; FAKE rows skipped (this feeds a simulated value). */
function albumBehMap_(){
  if (_albumBehCache !== undefined) return _albumBehCache;
  _albumBehCache = null;
  var v = sheetVals_(ALBUM_BEH_SHEET);
  if (!v || v.length < 2) return null;
  if (typeof armRows_ === 'function') v = armRows_(v, ALBUM_BEH_SHEET);
  var h = headerIndex_(v[0] || []);
  if (h['segment'] == null || h['payer_flag'] == null || h['weekday_active_rate'] == null || h['weekend_active_rate'] == null) return null;
  var out = {}, n = 0;
  for (var i = 1; i < v.length; i++){
    var r = v[i] || [];
    if (!r[h['segment']]) continue;
    if (h['status'] != null && String(r[h['status']]).trim().toUpperCase() === 'FAKE') continue;
    var o = {}; for (var nm in h) o[nm] = r[h[nm]];
    out[segCanon_(r[h['segment']]) + '|' + String(r[h['payer_flag']]).trim().toUpperCase()] = o; n++;
  }
  return (_albumBehCache = n ? out : null);
}
/** The behaviour row the card sim's player attends on: {row, source}. */
function cardBeh_(seg, payer, ctx){
  var cell = (ctx || Context.get()).ds.beh(seg, payer);
  if (!ALBUM_PLAYER_BEH) return { row: cell, source: 'data_seg_beh' };
  var m = albumBehMap_();
  if (!m) return { row: cell, source: 'data_seg_beh' };
  var c = segCanon_(seg), hops = 0;
  while (c && hops++ < 4){
    var o = m[c + '|' + payer];
    if (o) return { row: o, source: ALBUM_BEH_SHEET + (c === segCanon_(seg) ? '' : ' (' + segLabel_(c) + ')') };
    c = SEG_PARENT[c];
  }
  return { row: cell, source: 'data_seg_beh' };
}
var _albumCalibCache;                 // undefined = not read (resetModuleCaches_)
var _albumCalibOff = false;           // the calibration pass itself runs the model uncalibrated
// D94: the segment under the label data_seg_beh uses for it, so an album pull that still says '100+' and a
// permutation called '100-249' name the same cell. A SAVED table (album_calibration, album_gains) is read
// under the labels it was written with, on purpose: a row written as '100+ PAYER' while the pull already
// said '100-249' was computed for a segment the engine of the day could not resolve (LIVE_OPS_V3 (20)'s
// table: no envelopes modelled, every k 'carried'), so it must not be re-attached to 100-249 - that cell
// runs uncalibrated until Album completion is run again.
function albumCellLabel_(seg, payer){ return segLabel_(seg) + ' ' + payer; }
/** The album data's last day (data_col_daily), else the export's span, else null. */
function albumDataDays_(){
  var v = sheetVals_(SHEET_COL_DAILY), mx = 0;
  if (v && v.length > 1){
    var h = headerIndex_(v[0]);
    for (var i = 1; i < v.length; i++){
      if (h['status'] != null && String(v[i][h['status']]).trim().toUpperCase() === 'FAKE') continue;
      mx = Math.max(mx, Math.round(num(v[i][h['day']])));
    }
  }
  if (mx > 0) return mx;
  try { var ds = Context.get().ds; if (ds && ds.span) return ds.span.days; } catch (e){}
  return null;
}
/** data_col_envelopes -> {cell: {players, g: {group: {tier: per player}}}}, or null. FAKE rows skipped:
 *  this feeds a simulated value. */
function albumMeasured_(){
  var v = sheetVals_(ALBUM_ENV_SHEET);
  if (!v || v.length < 2) return null;
  var h = headerIndex_(v[0]);
  if (h['source'] == null || h['pack_tier'] == null || h['envelopes_mean'] == null || h['segment'] == null) return null;
  var out = {}, unknown = {};
  for (var i = 1; i < v.length; i++){
    var r = v[i];
    if (h['status'] != null && String(r[h['status']]).trim().toUpperCase() === 'FAKE') continue;
    var seg = String(r[h['segment']]).trim(), payer = String(r[h['payer_flag']]).trim().toUpperCase();
    if (!seg) continue;
    var g = albumSrcGroup_(r[h['source']]);
    if (g === null) continue;
    if (g === 'carried') unknown[String(r[h['source']]).trim()] = 1;
    var c = out[albumCellLabel_(seg, payer)] || (out[albumCellLabel_(seg, payer)] = { players: 0, g: {} });
    if (h['cell_players'] != null) c.players = Math.max(c.players, num(r[h['cell_players']]));
    var t = String(r[h['pack_tier']]).trim(), gg = c.g[g] || (c.g[g] = {});
    gg[t] = num(gg[t]) + num(r[h['envelopes_mean']]);
  }
  out._carriedNames = Object.keys(unknown).sort();
  return Object.keys(out).length > 1 ? out : null;
}
/** data_col_season per cell (to its data day): the measured side of the summary. */
function albumMeasuredSeason_(){
  var v = sheetVals_(ALBUM_SEASON_SHEET), out = {};
  if (!v || v.length < 2) return out;
  var h = headerIndex_(v[0]);
  for (var i = 1; i < v.length; i++){
    var r = v[i];
    if (h['status'] != null && String(r[h['status']]).trim().toUpperCase() === 'FAKE') continue;
    var seg = String(r[h['segment']] == null ? '' : r[h['segment']]).trim();
    if (!seg) continue;
    var g = function(k){ return (h[k] != null && r[h[k]] !== '' && r[h[k]] != null) ? num(r[h[k]]) : null; };
    out[albumCellLabel_(seg, String(r[h['payer_flag']]).trim().toUpperCase())] = {
      players: g('unique_players'), album1: g('album1_completion_rate'), packs: g('envelopes_opened_mean'),
      recv: g('envelopes_received_mean'), cards: g('cards_drawn_mean'), unique: g('new_cards_mean'),
      sets: g('sets_completed_mean'), recvP90: g('envelopes_received_p90') };
  }
  return out;
}
/** The album population per cell (data_col_season - the pull album completion is measured on), else
 *  data_seg_beh's unique_players. */
function albumPopInfo_(ctx){
  var ms = albumMeasuredSeason_(), out = {}, total = 0, src = ALBUM_SEASON_SHEET;
  cloudPermutations_().forEach(function(p){
    var u = (ms[p.label] && ms[p.label].players > 0) ? ms[p.label].players : null;
    if (u == null){ u = num((ctx.ds.beh(p.seg, p.payer) || {}).unique_players); src = 'data_seg_beh'; }
    out[p.label] = u; total += u;
  });
  return { pop: out, total: total, source: src };
}
/** FNV-1a over everything the calibration depends on: the configs, both calendars, the album and
 *  behaviour pulls. Two runs on the same inputs print the same tag and share one k table. */
function albumFingerprint_(){
  var names = (typeof REFRESH_WATCH !== 'undefined') ? REFRESH_WATCH.filter(function(n){ return n !== 'data_econ_daily_by_source' && n !== 'data_gains'; }) : [];
  names = names.concat([SHEET_PACK, SHEET_PACK + '_v2', SHEET_ALBUM, SHEET_ALBUM + '_v2', ALBUM_ENV_SHEET, ALBUM_SEASON_SHEET, SHEET_COL_DAILY,
                        ALBUM_BEH_SHEET]);
  var h = 0x811c9dc5, seen = {};
  names.forEach(function(n){
    if (seen[n]) return; seen[n] = 1;
    var v; try { v = sheetVals_(n); } catch (e){ v = null; }
    // D97b: of the album sheets, only the CARD CATALOG columns - the ones loadCardCatalog_ reads. To
    // their right the sheet keeps a random pool-draw helper ('Pooool' / 'Poool after') that re-rolls
    // on every recalculation, so the tag moved with no input changed (LIVE_OPS_V3 (20) -> (21): only
    // those cells differ, fb4f69fd -> 3e4fa1be): the k table was never re-used, and album_gains was
    // stale for Fill change summary the moment anything recalculated after the album run.
    if (v && (n === SHEET_ALBUM || n === SHEET_ALBUM + '_v2')) v = v.map(function(row){ return (row || []).slice(0, ALBUM_CATALOG_COLS); });
    var s = n + ':' + JSON.stringify(v || []);
    for (var i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
  });
  return ('00000000' + h.toString(16)).slice(-8);
}
/** Rows (the album_calibration columns, as objects) -> per cell {k: {group|tier or group: k}, carried: {tier:
 *  per active day}, carriedStreams}. Shared by the sheet reader and the calibration pass. */
function albumCalibCells_(rows){
  var cells = {};
  rows.forEach(function(x){
    var c = cells[x.cell] || (cells[x.cell] = { k: {}, carried: {} });
    if (x.kind === 'carried'){
      if (num(x.carried) > 0) c.carried[x.tier] = num(c.carried[x.tier]) + num(x.carried);
      c.k[x.group + '|' + x.tier] = 0;               // the model's sliver of it goes: the data's rate replaces it
      return;
    }
    if (x.k === '' || x.k == null) return;
    if (x.kind === 'source') c.k[x.group] = num(x.k);
    c.k[x.group + '|' + x.tier] = num(x.k);
  });
  for (var cl in cells){
    var cc = cells[cl];
    cc.carriedStreams = Object.keys(cc.carried).length ? [{ cat: ALBUM_CARRIED_SRC, perDay: cc.carried }] : [];
  }
  return cells;
}
/** The k table off ALBUM_CALIB_SHEET: {fp, D, when, players, cells}, or null. */
function albumCalibTab_(){
  if (_albumCalibCache !== undefined) return _albumCalibCache;
  _albumCalibCache = null;
  var v = sheetVals_(ALBUM_CALIB_SHEET);
  if (!v || v.length < 5) return null;
  var meta = {};
  (v[1] || []).forEach(function(x, i){ var k = String(x == null ? '' : x).trim(); if (k && i + 1 < v[1].length) meta[k] = v[1][i + 1]; });
  var hr = -1, h = {};
  for (var r = 0; r < v.length && hr < 0; r++){
    var hh = headerIndex_(v[r] || []);
    if (hh['cell'] != null && hh['group'] != null && hh['k'] != null){ hr = r; h = hh; }
  }
  if (hr < 0) return null;
  var rows = [];
  for (var i = hr + 1; i < v.length; i++){
    var x = v[i] || [], cell = String(x[h['cell']] == null ? '' : x[h['cell']]).trim();
    if (!cell) break;
    rows.push({ cell: cell, group: String(x[h['group']]).trim(), tier: String(x[h['tier']] == null ? '' : x[h['tier']]).trim(),
                k: x[h['k']], kind: String(x[h['kind']]).trim(), carried: x[h['carried per active day']] });
  }
  return (_albumCalibCache = { fp: String(meta['inputs'] || ''), D: num(meta['data days']), when: String(meta['written'] || ''),
                               players: num(meta['players per cell']), cells: albumCalibCells_(rows) });
}
/** The calibration for one cell, or null (off, no table, or the calibration pass itself running). */
function albumCalibFor_(seg, payer){
  if (!ALBUM_CALIBRATE || _albumCalibOff) return null;
  var tab = albumCalibTab_();
  return (tab && tab.cells[albumCellLabel_(seg, payer)]) || null;
}
/** A season pre with a given calibration (null = the pure model): a shallow copy - the core never mutates
 *  what cardSeasonPre_ returns, so the plan, the track and the ToF config are shared, not rebuilt. */
function albumPreWith_(pre, cal){
  var o = {};
  for (var k in pre) o[k] = pre[k];
  o.calib = cal || null;
  o.alwaysOn = (pre.alwaysOnModel || pre.alwaysOn || []).concat((cal && cal.carriedStreams) ? cal.carriedStreams : []);
  return o;
}
// ---- D89c (2026-11-02): the album run is sized on what EVERY cell costs ----------------------------
// The run sized both passes off the first cell's timing - 0-9 NONPAYER, the cheapest: a season costs
// roughly in proportion to the envelopes it opens, and the mean cell costs ~2.4x the first one (16-18 ms
// per season at 100+ against 4 ms at 0-9 in the harness on LIVE_OPS_V3 (17)). At 1000 players per cell
// the plan overshot, the redesign pass ran out of budget on its last cell (100+ PAYER) and album_gains
// was not written, so the change summary's collection rows fell back to their own uncalibrated batch.
// Now every cell of both seasons is SET UP first (its pre, its calibration, and ALBUM_TIMING_RUNS timed
// seasons on the pre its players will run - albumPrepare_), the player count is sized on the sum of those
// per-cell costs with ALBUM_TIME_SAFETY of the time left, and then the players run (albumRunPrepared_).
// A cell that still does not fit runs at the count that does (named on the summary) instead of being
// dropped; only one that cannot reach half of ALBUM_MIN_PLAYERS is skipped. The players' seeds are
// unchanged, so a run at the same count is bit-identical to before.
var ALBUM_TIMING_RUNS = 5;            // timed seasons per cell and season, on their own seeds
var ALBUM_TIME_SAFETY = 0.85;         // share of the remaining budget the plan may spend
/** Runs fn(ctx) inside one season's world: 'current' = cal_curr on the base configs from column B (a
 *  second counted window, withWindow_, on the anchor side), 'redesign' = cal_new on the _v2 configs
 *  over the counted window. calibrated === false switches the k table off for the call. */
function albumInSeason_(which, calibrated, fn){
  var wasOff = _albumCalibOff;
  _albumCalibOff = (calibrated === false);
  try {
    if (which === 'current')
      return withWindow_(ALBUM_SEASON_GRID_START - 1, ALBUM_SEASON_DAYS, function(sctx){
        var b = baseCtx_(sctx), was = _baseSide;
        _baseSide = true;
        try { return fn(b); } finally { _baseSide = was; }
      });
    return fn(Context.get());
  } finally { _albumCalibOff = wasOff; }
}
/** One season's set-up over the ten cells. which = 'current' (cal_curr, base configs, the live season
 *  from column B) or 'redesign' (cal_new, _v2, the counted window). Per cell: its pre, the cost of one
 *  player-season on it (ms), its active days to day D. opts.calibrate = {meas, nCal}: nCal players on the
 *  PURE model first, whose grants by day D against the album data give the cell's k (rows on _calRows);
 *  the pre the players run carries that k. opts.deadline: a cell that would end past it is not set up,
 *  and so not run (_stoppedAt). */
function albumPrepare_(which, seed, D, opts){
  opts = opts || {};
  var perms = cloudPermutations_();
  var out = { which: which, pres: [], ms: [], actD: [], preMs: 0, _calRows: opts.calibrate ? [] : null, _stoppedAt: -1,
              _calByCell: {}, _borrowed: [] };
  return albumInSeason_(which, opts.calibrated, function(ctx){
    var cfg = out.cfg = loadPackConfig_();
    var album = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(cardSheet_(SHEET_ALBUM));
    if (!album) throw new Error("Sheet '" + cardSheet_(SHEET_ALBUM) + "' not found.");
    var cat = out.cat = loadCardCatalog_(cfg, album), tStart = new Date().getTime();
    for (var pi = 0; pi < perms.length; pi++){
      var p = perms[pi];
      if (opts.deadline && pi > 0){
        var el = new Date().getTime() - tStart;
        if (new Date().getTime() + el / pi > opts.deadline){ out._stoppedAt = pi; break; }
      }
      var a0 = new Date().getTime();
      var pre = cardSeasonPre_(p.seg, p.payer, ctx);
      var actD = 0;
      for (var d = 1; d <= Math.min(D, DAILY_DAYS); d++) actD += isWeekend_(d) ? pre.pWe : pre.pWd;
      if (opts.calibrate){
        var pre0 = albumPreWith_(pre, null);
        pre0.collectGrants = D;
        var g = {}, nc = opts.calibrate.nCal;
        for (var kc = 0; kc < nc; kc++){
          var rc = runOneCardSeason_(p.seg, p.payer, playerSeed_(seed ^ 0x2545f491, pi, kc), cfg, cat, pre0);
          for (var gk in (rc.grantsBy || {})) g[gk] = num(g[gk]) + rc.grantsBy[gk];
        }
        for (var gk2 in g) g[gk2] /= Math.max(1, nc);
        var model = {}; model[p.label] = { grants: g, actD: actD };
        var rows = albumCalibRows_(opts.calibrate.meas, model, nc, [p]);
        // D94: too few album players for a k of its own -> the parent segment's (set up earlier in this loop)
        var mCell = opts.calibrate.meas[p.label], parSeg = SEG_PARENT[segCanon_(p.seg)];
        var parLabel = parSeg ? albumCellLabel_(parSeg, p.payer) : null;
        if (parLabel && out._calByCell[parLabel] && !(mCell && mCell.players >= ALBUM_CALIB_MIN_CELL)){
          var nOwn = mCell ? Math.round(num(mCell.players)) : 0;
          rows = out._calByCell[parLabel].map(function(r){
            var c = {}; for (var kk in r) c[kk] = r[kk];
            c.cell = p.label;
            c.note = 'borrowed from ' + parLabel + ' (' + nOwn + ' album players here, under ' + ALBUM_CALIB_MIN_CELL + ')' + (r.note ? ' - ' + r.note : '');
            return c;
          });
          out._borrowed.push(p.label + ' <- ' + parLabel + ' (' + nOwn + ' album players)');
        }
        out._calByCell[p.label] = rows;
        rows.forEach(function(r){ out._calRows.push(r); });
        pre = albumPreWith_(pre, albumCalibCells_(rows)[p.label] || null);
      }
      out.preMs += new Date().getTime() - a0;
      var a1 = new Date().getTime();
      for (var kp = 0; kp < ALBUM_TIMING_RUNS; kp++) runOneCardSeason_(p.seg, p.payer, playerSeed_(seed ^ 0x3c6ef372, pi, kp), cfg, cat, pre);
      out.ms[pi] = Math.max(0.01, (new Date().getTime() - a1) / ALBUM_TIMING_RUNS);
      out.pres[pi] = pre; out.actD[pi] = actD;
    }
    out._days = DAILY_DAYS;
    return out;
  });
}
/** n players per prepared cell: the means at day D and at the season's end, and (opts.keepRecs) a trimmed
 *  record per player for the population block. The first cell always runs at n; a later one that no longer
 *  fits opts.deadline at n runs at the count that does (_short), and is skipped (_stoppedAt) only when that
 *  is below half of ALBUM_MIN_PLAYERS. */
function albumRunPrepared_(prep, n, seed, D, opts){
  opts = opts || {};
  var perms = cloudPermutations_();
  var out = { _n: n, _stoppedAt: prep._stoppedAt, _short: [], _calRows: prep._calRows, _days: prep._days };
  return albumInSeason_(prep.which, opts.calibrated, function(){
    var cfg = prep.cfg, cat = prep.cat;
    for (var pi = 0; pi < perms.length; pi++){
      var p = perms[pi], pre = prep.pres[pi];
      if (!pre) break;                                   // never set up: the deadline stopped albumPrepare_
      var nc = n;
      if (opts.deadline && pi > 0){
        var fit = Math.floor((opts.deadline - new Date().getTime()) / Math.max(0.01, prep.ms[pi]));
        if (fit < n){
          if (fit < Math.ceil(ALBUM_MIN_PLAYERS / 2)){ out._stoppedAt = pi; break; }
          nc = fit; out._short.push(p.label + ' at ' + fit);
        }
      }
      var z = function(){ return { album1: 0, packs: 0, cards: 0, unique: 0, sets: 0 }; };
      var acc = { n: 0, d: z(), full: z(), recs: [], actD: prep.actD[pi], gSets: zeroRow_(), gAlbums: zeroRow_(), albums: 0 };
      for (var k = 0; k < nc; k++){
        var r = runOneCardSeason_(p.seg, p.payer, playerSeed_(seed, pi, k), cfg, cat, pre);
        var dc = r.dailyCloud || [], atD = dc[Math.min(D, dc.length) - 1] || {}, last = dc[dc.length - 1] || {};
        acc.n++;
        acc.d.album1 += (r.dayAlbumCompleted >= 1 && r.dayAlbumCompleted <= D) ? 1 : 0;
        ['packs', 'cards', 'unique', 'sets'].forEach(function(m){ acc.d[m] += num(atD[m]); acc.full[m] += num(last[m]); });
        acc.full.album1 += (r.albumIdx >= 1) ? 1 : 0;
        acc.albums += num(r.albumIdx);
        var gs = colGainsToRow_(r.setRewardGains), ga = colGainsToRow_(r.albumRewardGains);
        RESOURCES.forEach(function(rs){ acc.gSets[rs] += num(gs[rs]); acc.gAlbums[rs] += num(ga[rs]); });
        if (opts.keepRecs) acc.recs.push({ albumIdx: r.albumIdx, packsAtAlbum1: r.packsAtAlbum1, cardsAtAlbum1: r.cardsAtAlbum1,
                                           cardsBySrcAtAlbum1: r.cardsBySrcAtAlbum1, packValue: r.packValue });
      }
      ['album1', 'packs', 'cards', 'unique', 'sets'].forEach(function(m){ acc.d[m] /= Math.max(1, acc.n); acc.full[m] /= Math.max(1, acc.n); });
      RESOURCES.forEach(function(rs){ acc.gSets[rs] /= Math.max(1, acc.n); acc.gAlbums[rs] /= Math.max(1, acc.n); });
      acc.albums /= Math.max(1, acc.n);
      out[p.label] = acc;
    }
    return out;
  });
}
/** One season pass in one call (set-up, then n players per cell). */
function albumSeasonRuns_(which, n, seed, D, opts){
  return albumRunPrepared_(albumPrepare_(which, seed, D, opts), n, seed, D, opts);
}
/** The k rows for the given cells (default: all ten): per (group, tier) the measured and modelled
 *  envelopes per player over days 1..D and the k applied (or the carried rate). Pure. */
function albumCalibRows_(meas, model, nCal, perms){
  var rows = [], tiers = PACK_RES;
  (perms || cloudPermutations_()).forEach(function(p){
    var m = meas[p.label] || { players: 0, g: {} }, mod = model[p.label] || { grants: {}, actD: 0 };
    var groups = {};
    for (var g in m.g) groups[g] = 1;
    for (var gk in mod.grants) groups[gk.split('|')[0]] = 1;
    Object.keys(groups).sort().forEach(function(g){
      var M = 0, C = 0;
      tiers.forEach(function(t){ M += num((m.g[g] || {})[t]); C += num(mod.grants[g + '|' + t]); });
      var srcOk = (g !== 'carried') && C > 0 && C * nCal >= ALBUM_CALIB_MIN_COUNT;
      var kSrc = srcOk ? Math.min(10, M / C) : null;
      tiers.forEach(function(t){
        var mt = num((m.g[g] || {})[t]), ct = num(mod.grants[g + '|' + t]);
        if (!(mt > 0) && !(ct > 0)) return;
        var row = { cell: p.label, group: g, tier: t, meas: mt, model: ct, k: '', kind: '', carried: '', note: '' };
        var carry = function(why){ row.kind = 'carried'; row.carried = (mod.actD > 0) ? mt / mod.actD : 0; row.note = why; };
        if (g === 'carried') carry('no ladder in the model: paid per active day at the measured rate, the same on both seasons');
        else if (ct * nCal >= ALBUM_CALIB_MIN_COUNT){
          // the model grants this tier often enough to scale: the redesign's own change to it carries through
          row.kind = 'tier'; row.k = Math.min(10, mt / ct);
          if (!(mt > 0)) row.note = 'the data shows none of this tier from this source';
        } else if (mt * m.players >= ALBUM_CALIB_MIN_COUNT)
          // the data shows it in volume, the model (nearly) never grants it: k would multiply nothing
          carry(ct > 0 ? 'the model grants too few to scale: paid per active day at the measured rate (a redesign change to it is not seen)'
                       : 'the model never grants this tier: paid per active day at the measured rate (a redesign change to it is not seen)');
        else if (ct > 0 && kSrc != null){
          row.kind = 'source'; row.k = kSrc; row.note = 'too few envelopes on either side for a tier k: the source\'s';
        } else {
          row.kind = 'none'; row.note = 'too few envelopes on either side to calibrate: left at the model\'s level';
        }
        rows.push(row);
      });
    });
  });
  return rows;
}
function albumWriteCalib_(ss, rows, fp, D, nCal, carriedNames){
  var sh = ss.getSheetByName(ALBUM_CALIB_SHEET) || ss.insertSheet(ALBUM_CALIB_SHEET);
  sh.clear();
  var hdr = ['cell', 'group', 'tier', 'measured per player', 'model per player', 'k', 'kind', 'carried per active day', 'note'];
  var grid = [['ALBUM CALIBRATION (D89) - envelopes per player over album days 1..' + D + ': ' + ALBUM_ENV_SHEET +
               ' against the season core on the current season (cal_curr, base configs, from column B), uncalibrated. ' +
               'k multiplies every envelope of that source x tier on BOTH seasons. Written by Album completion; re-used while the inputs are unchanged.'],
              ['inputs', fp, 'data days', D, 'written', stampNow_(), 'players per cell', nCal,
               'carried sources', (carriedNames || []).join(', ')],
              [], hdr];
  rows.forEach(function(r){
    grid.push([r.cell, r.group, r.tier, Math.round(r.meas * 10000) / 10000, Math.round(r.model * 10000) / 10000,
               (r.k === '') ? '' : Math.round(r.k * 10000) / 10000, r.kind,
               (r.carried === '') ? '' : Math.round(r.carried * 100000) / 100000, r.note]);
  });
  var w = grid.reduce(function(a, r){ return Math.max(a, r.length); }, 0);
  sh.getRange(1, 1, grid.length, w).setValues(grid.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; }));
  delete _sheetValsCache[ALBUM_CALIB_SHEET];
  _albumCalibCache = undefined;
}
/** D97: whose attendance the simulated players had, for the summary - and, while it is the whole
 *  cell's, how far the album pull's own players are from it. */
function albumBehNote_(){
  var perms = cloudPermutations_(), ctx = Context.get(), from = {};
  var sv = sheetVals_(ALBUM_SEASON_SHEET), adm = {}, have = {}, all = {};
  if (sv && sv.length > 1){
    var h = headerIndex_(sv[0]);
    for (var i = 1; i < sv.length; i++){
      var sg = String(sv[i][h['segment']] == null ? '' : sv[i][h['segment']]).trim();
      if (!sg) continue;
      var lab = albumCellLabel_(sg, String(sv[i][h['payer_flag']]).trim().toUpperCase());
      if (h['active_days_mean'] != null) adm[lab] = num(sv[i][h['active_days_mean']]);
      if (h['players_nonzero'] != null && h['unique_players'] != null){ have[lab] = num(sv[i][h['players_nonzero']]); all[lab] = num(sv[i][h['unique_players']]); }
    }
  }
  var lo = null, hi = null, worst = '', nHave = 0, nAll = 0;
  perms.forEach(function(p){
    var s = cardBeh_(p.seg, p.payer, ctx);
    from[s.source.split(' (')[0]] = 1;
    if (all[p.label] > 0){ nHave += num(have[p.label]); nAll += all[p.label]; }
    var own = num(s.row.active_days_mean), alb = adm[p.label];
    if (s.source !== 'data_seg_beh' || !(alb > 0) || !(own > 0)) return;
    var ratio = alb / own;
    if (lo == null || ratio < lo) lo = ratio;
    if (hi == null || ratio > hi){ hi = ratio; worst = p.label + ': ' + own.toFixed(1) + ' against ' + alb.toFixed(1) + ' days'; }
  });
  var src = Object.keys(from).sort().join(' + ');
  // plain facts, no threshold: whose attendance was played, how far the album sheets' own players are from
  // it, and how many of the players those sheets count never opened an envelope
  var out = 'ATTENDANCE of the simulated players: ' + src +
            (src === ALBUM_BEH_SHEET ? ' (the behaviour rows of the album players themselves).'
             : ' (every player of the cell)' + (lo != null ? '; the players of the album sheets are active x' + lo.toFixed(2) + ' to x' + hi.toFixed(2) +
               ' as many days (' + worst + '). Their own rows (' + ALBUM_BEH_SHEET + ': the data_seg_beh query run on the album players) are not in the workbook.' : '.'));
  if (nAll > 0) out += '  ALBUM SHEETS: ' + Math.round(nAll) + ' players, ' + (100 * (1 - nHave / nAll)).toFixed(0) + '% of them with no envelope by the data day' +
                       ' (every simulated player has the album: pull the album sheets on the players who have it).';
  return out;
}
/** The summary sheet: this run's table, and the history (one row per run, the older rows kept). */
function albumWriteSummary_(ss, cur, red, meas, popInfo, calib, nPass, seed, D, secs, fp){
  var sh = ss.getSheetByName(ALBUM_SUMMARY_SHEET);
  var hist = [];
  if (sh){
    var old = sh.getDataRange().getValues(), at = -1;
    for (var i = 0; i < old.length; i++) if (String(old[i][0]).indexOf('HISTORY') === 0){ at = i; break; }
    if (at >= 0) for (var j = at + 2; j < old.length; j++){ if (String(old[j][0] == null ? '' : old[j][0]).trim() === '') break; hist.push(old[j]); }
  } else sh = ss.insertSheet(ALBUM_SUMMARY_SHEET);
  var perms = cloudPermutations_(), when = stampNow_();
  var hdr = ['Segment', 'Payer', 'Album players', 'MEASURED album 1 (day ' + D + ')', 'CURRENT sim album 1 (day ' + D + ')',
             'CURRENT sim album 1 (day ' + ALBUM_SEASON_DAYS + ')', 'REDESIGN sim album 1 (day ' + D + ')',
             'REDESIGN sim album 1 (day ' + red._days + ')', '+- 95% (redesign, end)',
             'MEASURED envelopes opened (day ' + D + ')', 'CURRENT sim envelopes (day ' + D + ')', 'REDESIGN sim envelopes (day ' + D + ')',
             'MEASURED cards (day ' + D + ')', 'CURRENT sim cards (day ' + D + ')', 'MEASURED new cards (day ' + D + ')',
             'CURRENT sim new cards (day ' + D + ')', 'MEASURED sets (day ' + D + ')', 'CURRENT sim sets (day ' + D + ')',
             'CURRENT sim envelopes (day ' + ALBUM_SEASON_DAYS + ')', 'REDESIGN sim envelopes (day ' + red._days + ')'];
  var body = [], W = 0, tot = [], wts = [];
  for (var c = 0; c < hdr.length; c++){ tot.push(0); wts.push(0); }
  perms.forEach(function(p){
    var m = meas[p.label] || {}, a = cur[p.label], b = red[p.label], w = num(popInfo.pop[p.label]);
    var se = b ? 1.96 * Math.sqrt(b.full.album1 * (1 - b.full.album1) / Math.max(1, b.n)) : '';
    var row = [p.seg, p.payer, w, (m.album1 == null) ? '' : m.album1, a ? a.d.album1 : '', a ? a.full.album1 : '',
               b ? b.d.album1 : '', b ? b.full.album1 : '', se,
               (m.packs == null) ? '' : m.packs, a ? a.d.packs : '', b ? b.d.packs : '',
               (m.cards == null) ? '' : m.cards, a ? a.d.cards : '', (m.unique == null) ? '' : m.unique, a ? a.d.unique : '',
               (m.sets == null) ? '' : m.sets, a ? a.d.sets : '', a ? a.full.packs : '', b ? b.full.packs : ''];
    body.push(row);
    W += w;
    // D89c: a cell a pass did not run is blank, not 0 - each column's All is over the cells it has
    for (var c2 = 3; c2 < row.length; c2++) if (c2 !== 8 && row[c2] !== '' && row[c2] != null){ tot[c2] += w * num(row[c2]); wts[c2] += w; }
  });
  var all = ['All', 'All', W];
  for (var c3 = 3; c3 < hdr.length; c3++) all.push(c3 === 8 ? '' : (wts[c3] > 0 ? tot[c3] / wts[c3] : ''));
  var gaps = [];
  [['current', cur], ['redesign', red]].forEach(function(sx){
    var miss = perms.filter(function(p){ return !sx[1][p.label]; }).map(function(p){ return p.label; });
    if (miss.length) gaps.push(sx[0] + ' season did not run ' + miss.join(', ') + ' (its All is over the cells that ran)');
    if (sx[1]._short && sx[1]._short.length) gaps.push(sx[0] + ' season ran short: ' + sx[1]._short.join(', '));
  });
  body.push(all);
  hist.push([when, nPass, seed, calib.status, D, all[3], all[4], all[5], all[6], all[7], fp, CARDSIM_BUILD]);
  var grid = [['ALBUM COMPLETION - the current season as it ran vs the redesign season (D89)'],
              ['Run ' + when + '  -  inputs #' + fp + '  -  ' + nPass + ' players per cell and season, seed ' + seed + '  -  ' + secs + ' s  -  ' +
               'inflow calibrated to the album data: ' + calib.status + ' (' + calib.note + ')  -  MEASURED = ' + ALBUM_SEASON_SHEET + ' to album day ' + D +
               (gaps.length ? '  -  TIME BUDGET: ' + gaps.join('; ') : '')],
              ['CURRENT = cal_curr on the base configs from Tue Oct 13 (album day 1 = column B), the live season. REDESIGN = cal_new on the _v2 configs ' +
               'from window day 1. Album 1 = share of players who finished album 1. Day ' + D + ' is where the data stands; day ' + ALBUM_SEASON_DAYS +
               ' is the full season. Weights: ' + popInfo.source + ' players. A day-' + D + ' CURRENT that misses MEASURED says how far to trust the ' +
               'day-' + ALBUM_SEASON_DAYS + ' figures.'],
              [albumBehNote_()], hdr].concat(body).concat([[], ['HISTORY (one row per run, oldest first)'],
              ['Run', 'Players per cell', 'Seed', 'Calibrated', 'Data day', 'MEASURED album 1', 'CURRENT day D', 'CURRENT day 28',
               'REDESIGN day D', 'REDESIGN end', 'inputs #', 'build']]).concat(hist);
  var w2 = grid.reduce(function(x, r){ return Math.max(x, r.length); }, 0);
  var pad = grid.map(function(r){ var x = r.slice(); while (x.length < w2) x.push(''); return x; });
  sh.clear();
  var rng = sh.getRange(1, 1, pad.length, w2);
  var fmt = pad.map(function(r, ri){ return r.map(function(x, ci){
    if (ri >= 5 && ri < 5 + body.length) return (ci >= 3 && ci <= 8) ? '0.00%' : (ci === 2 ? '#,##0' : (ci >= 9 ? '#,##0.0' : '@'));
    if (ri >= 5 + body.length + 3) return (ci >= 5 && ci <= 9) ? '0.00%' : '@';
    return '@'; }); });
  rng.setNumberFormats(fmt);
  rng.setValues(pad);
  try {
    rng.setFontFamily('Arial').setFontSize(10);
    sh.getRange(1, 1).setFontSize(14).setFontWeight('bold');
    sh.getRange(5, 1, 1, w2).setFontWeight('bold').setBackground('#D9D9D9').setWrap(true);
    sh.getRange(5 + body.length, 1, 1, w2).setFontWeight('bold');
    sh.getRange(5 + body.length + 2, 1).setFontWeight('bold');
    sh.getRange(5 + body.length + 3, 1, 1, w2).setFontWeight('bold').setBackground('#D9D9D9');
    if (sh.setHiddenGridlines) sh.setHiddenGridlines(true);
  } catch (e){}
  return { all: all, rows: body };
}
// ---- D89b: the collection rows read the album run's own seasons -------------------------------------
// Col - Sets / Col - Albums were priced off 50 seeded seasons per cell and side (colSimSeasons_), a second
// simulation of the same feature beside the album run: uncalibrated, and so noisy at the low completion
// rates that a cell's album row moved -100% / +500% between runs. The album run now saves each cell's mean
// set and album rewards for BOTH seasons (the current one as it ran, the redesign) on ALBUM_GAINS_SHEET with
// its inputs fingerprint, and colSimSeasons_ returns those while the fingerprint still matches: the change
// summary's collection rows then describe the very seasons album_summary reports, at its player count and on
// its calibration. A stale or missing table falls back to the 50-season batch, as before.
var ALBUM_GAINS_SHEET = 'album_gains';
var ALBUM_GAINS_FOR_COL = true;
var _albumGainsCache, _albumFpMemo;
function albumWriteGains_(ss, cur, red, fp, n){
  var sh = ss.getSheetByName(ALBUM_GAINS_SHEET) || ss.insertSheet(ALBUM_GAINS_SHEET);
  sh.clear();
  var grid = [['ALBUM GAINS (D89b) - mean set and album rewards per player per season, written by Album completion. Col - Sets / ' +
               'Col - Albums read these while the inputs fingerprint matches (else their own 50-season batch).'],
              ['inputs', fp, 'written', stampNow_(), 'players per cell', n], [],
              ['cell', 'season', 'what', 'albums per player'].concat(RESOURCES)];
  cloudPermutations_().forEach(function(p){
    [['current', cur[p.label]], ['redesign', red[p.label]]].forEach(function(sx){
      var a = sx[1];
      if (!a) return;
      grid.push([p.label, sx[0], 'sets', a.albums].concat(RESOURCES.map(function(r){ return Math.round(num(a.gSets[r]) * 10000) / 10000; })));
      grid.push([p.label, sx[0], 'albums', a.albums].concat(RESOURCES.map(function(r){ return Math.round(num(a.gAlbums[r]) * 10000) / 10000; })));
    });
  });
  var w = grid.reduce(function(m, r){ return Math.max(m, r.length); }, 0);
  sh.getRange(1, 1, grid.length, w).setValues(grid.map(function(r){ var x = r.slice(); while (x.length < w) x.push(''); return x; }));
  delete _sheetValsCache[ALBUM_GAINS_SHEET];
  _albumGainsCache = undefined;
}
/** {sets, albums, n, albumsPerSeason} for one cell and side ('cur' = current season, 'new' = redesign) off
 *  ALBUM_GAINS_SHEET, or null (off, missing, or saved under other inputs). */
function albumGainsFor_(seg, payer, side){
  if (!ALBUM_GAINS_FOR_COL) return null;
  if (_albumGainsCache === undefined){
    _albumGainsCache = null;
    var v = sheetVals_(ALBUM_GAINS_SHEET);
    if (v && v.length > 4){
      var meta = {};
      (v[1] || []).forEach(function(x, i){ var k = String(x == null ? '' : x).trim(); if (k && i + 1 < v[1].length) meta[k] = v[1][i + 1]; });
      var h = headerIndex_(v[3] || []), cells = {};
      if (h['cell'] != null && h['season'] != null && h['what'] != null){
        for (var i = 4; i < v.length; i++){
          var x = v[i] || [], cell = String(x[h['cell']] == null ? '' : x[h['cell']]).trim();
          if (!cell) break;
          var key = cell + '|' + String(x[h['season']]).trim(), o = cells[key] || (cells[key] = { sets: zeroRow_(), albums: zeroRow_(), n: num(meta['players per cell']), albumsPerSeason: 0 });
          var row = (String(x[h['what']]).trim() === 'sets') ? o.sets : o.albums;
          RESOURCES.forEach(function(r){ if (h[r] != null) row[r] = num(x[h[r]]); });
          o.albumsPerSeason = num(x[h['albums per player']]);
        }
        _albumGainsCache = { fp: String(meta['inputs'] || ''), cells: cells };
      }
    }
  }
  if (!_albumGainsCache) return null;
  if (_albumFpMemo === undefined) _albumFpMemo = albumFingerprint_();
  if (_albumGainsCache.fp !== _albumFpMemo) return null;
  return _albumGainsCache.cells[albumCellLabel_(seg, payer) + '|' + (side === 'cur' ? 'current' : 'redesign')] || null;
}
/** onEdit hook (EcoGainsSim_v4.gs): an input changed after the last album run -> A2 red. Never throws. */
function albumMarkStale_(edited){
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ALBUM_SUMMARY_SHEET);
    if (!sh || edited === ALBUM_SUMMARY_SHEET || edited === ALBUM_CALIB_SHEET) return false;
    var cell = sh.getRange(2, 1), was = String(cell.getValue() == null ? '' : cell.getValue());
    if (was.indexOf('STALE') === 0) return false;
    cell.setValue('STALE - ' + edited + ' was edited ' + stampNow_() + ', after this run. Re-run EcoGainsSim > Album completion ' +
                  'before reading it.   (ran: ' + was.replace(/^Run /, '').slice(0, 16) + ')');
    cell.setFontColor('#CC0000').setFontWeight('bold').setBackground('#F4CCCC');
    return true;
  } catch (e){ return false; }
}

/**
 * MENU: EcoGainsSim > Album completion across the population.
 * D89: the current season as it ran (cal_curr, base configs, from column B) and the redesign season, both
 * on the album-data calibration, each read at the album data's day and at the season's end; saved to
 * ALBUM_SUMMARY_SHEET (with a history row per run) beside the population block and the dialog, which
 * keep describing the redesign season's end. Reads the player count and seed from Col_Cards_Totals B2/D2.
 * The two passes share the time budget: when they would not fit at B2 players, both run at the largest
 * count that does (never below ALBUM_MIN_PLAYERS) and the summary says so.
 */
function SimulateAlbumCompletion(){
  requireCompanions_();
  var t0 = new Date().getTime();
  var ss     = SpreadsheetApp.getActiveSpreadsheet();
  var totals = ss.getSheetByName(SHEET_TOTALS);
  var album  = ss.getSheetByName(cardSheet_(SHEET_ALBUM));   // D79
  if (!totals) throw new Error("Sheet '" + SHEET_TOTALS + "' not found - import display/Col_Cards_Totals_v1.xlsx.");
  if (!album)  throw new Error("Sheet '" + SHEET_ALBUM + "' not found.");

  var tVals = totals.getDataRange().getValues();
  var nPlayers = Math.round(num(totals.getRange(CLOUD_PLAYERS_CELL).getValue()));
  if (!(nPlayers > 0)) nPlayers = CLOUD_DEFAULT_PLAYERS;
  if (nPlayers > CLOUD_MAX_PLAYERS) nPlayers = CLOUD_MAX_PLAYERS;
  var seed = Number(totals.getRange(CLOUD_SEED_CELL).getValue());
  if (!seed || !isFinite(seed)){
    seed = Math.floor(Math.random() * 2147483647) + 1;
    totals.getRange(CLOUD_SEED_CELL).setValue(seed);
  }
  var perms = cloudPermutations_();

  // D89: the album data's day; the calibration - re-used while the inputs are unchanged, else computed
  // inside the current-season pass (one pre per cell for both); both passes sized on the first timing
  var D = albumDataDays_() || 16;
  var meas = ALBUM_CALIBRATE ? albumMeasured_() : null;
  var fp = albumFingerprint_();
  var have = meas ? albumCalibTab_() : null;
  var nCal = Math.min(nPlayers, ALBUM_CALIB_PLAYERS), cells = perms.length;
  var calib = !ALBUM_CALIBRATE ? { status: 'off', note: 'ALBUM_CALIBRATE is false' }
            : !meas ? { status: 'off', note: 'no usable ' + ALBUM_ENV_SHEET + ' sheet - the model\'s own envelope level' }
            // D94: ...and it calibrates every cell this run plays (a table from before 250+ / the relabel does not)
            : (have && have.fp === fp && have.D === D && perms.every(function(pp){ return !!have.cells[pp.label]; }))
              ? { status: 'reused', note: 'k table of ' + have.when + ' (' + have.players + ' players per cell, inputs unchanged)' }
              : { status: 'computed', note: 'k table computed in this run (' + nCal + ' players per cell)' };
  var deadline = t0 + CLOUD_TIME_BUDGET_MS;
  var calOff = (calib.status === 'off') ? false : undefined;
  // D89c: set every cell of both seasons up first, then size the player count on what each cell costs
  var prepCur = albumPrepare_('current', seed, D, { calibrate: (calib.status === 'computed') ? { meas: meas, nCal: nCal } : null,
                                                    calibrated: calOff, deadline: deadline });
  if (prepCur._calRows){
    if (prepCur._stoppedAt < 0){ albumWriteCalib_(ss, prepCur._calRows, fp, D, nCal, meas._carriedNames); }
    else calib = { status: 'off', note: 'the time budget stopped the calibration pass after ' + prepCur._stoppedAt +
                                        ' cells - no k table saved, the redesign runs uncalibrated' };
  }
  var redCal = (calib.status === 'off') ? false : undefined;
  var prepRed = albumPrepare_('redesign', seed, D, { calibrated: redCal, deadline: deadline });
  var msCur = 0, msRed = 0;
  perms.forEach(function(p, pi){ if (prepCur.pres[pi]) msCur += prepCur.ms[pi]; if (prepRed.pres[pi]) msRed += prepRed.ms[pi]; });
  var left = deadline - new Date().getTime();
  var nPass = Math.min(nPlayers, Math.max(ALBUM_MIN_PLAYERS, Math.floor(ALBUM_TIME_SAFETY * left / Math.max(1e-3, msCur + msRed))));
  if (nPass < nPlayers) Logger.log('Album completion: ' + nPlayers + ' players per cell would not fit the time budget twice over; ' +
                                   'both seasons run at ' + nPass + ' (' + Math.round(msCur + msRed) + ' ms per player across the cells, ' +
                                   Math.round(left / 1000) + ' s left after the set-up).');
  var cur = albumRunPrepared_(prepCur, nPass, seed, D, { calibrated: calOff,
              deadline: new Date().getTime() + Math.max(0, left) * ((msCur + msRed) > 0 ? msCur / (msCur + msRed) : 0.5) });
  var red = albumRunPrepared_(prepRed, nPass, seed, D, { keepRecs: true, deadline: deadline, calibrated: redCal });

  // the population block and the panel keep describing the REDESIGN season's end
  var ctx = Context.get();
  var byCell = {};
  perms.forEach(function(p){ if (red[p.label]) byCell[p.label] = albumCellStats_(red[p.label].recs); });
  var popInfo = albumPopInfo_(ctx);
  var pop = albumPopulationStats_(byCell, popInfo);
  var half = albumCI_(byCell, popInfo);
  var wrote = writeAlbumBlock_(totals, tVals, byCell, pop, popInfo, nPass, seed);

  // Mirror the headline percentage to wherever the sheet asks for it.
  var mirrored = '';
  var addr = albumOutTarget_(tVals);
  if (addr){
    var tgt = albumOutRange_(ss, addr, SHEET_TOTALS);
    if (!tgt){
      Logger.log("'" + ALBUM_OUT_LABEL + "' is set to " + JSON.stringify(addr) + ", which is not a " +
                 'single cell this spreadsheet has. Nothing was mirrored. Expected forms: ' +
                 "'Dashboard!B2', or 'B5' for " + SHEET_TOTALS + '.');
    } else {
      tgt.range.setValue(pop.rate);                    // the RAW fraction; format the cell as %
      mirrored = tgt.sheet + '!' + tgt.a1;
    }
  }

  var secs = ((new Date().getTime() - t0) / 1000).toFixed(1);
  var sum = albumWriteSummary_(ss, cur, red, albumMeasuredSeason_(), popInfo, calib, nPass, seed, D, secs, fp);
  if (cur._stoppedAt < 0 && red._stoppedAt < 0) albumWriteGains_(ss, cur, red, fp, nPass);   // D89b: the Col rows' seasons
  var A = sum.all, pc = function(x){ return (x === '' || x == null) ? '-' : (100 * num(x)).toFixed(2) + '%'; };
  var msg = 'Album 1: measured ' + pc(A[3]) + ' by day ' + D + '  |  current season ' + pc(A[4]) + ' by day ' + D + ', ' + pc(A[5]) +
            ' by day ' + ALBUM_SEASON_DAYS + '  |  redesign ' + pc(A[6]) + ' by day ' + D + ', ' + pc(A[7]) + ' at the end  |  ' +
            nPass + ' players per cell and season, calibration ' + calib.status + ' (' + secs + 's, seed ' + seed + ')  |  saved on ' +
            ALBUM_SUMMARY_SHEET + (mirrored ? '  |  redesign rate also written to ' + mirrored : '') +
            (wrote ? '' : "  --  BLOCK NOT WRITTEN: no '" + TB_ALBUM + "' bar in column A of " + SHEET_TOTALS);
  Logger.log(msg);
  showAlbumDialog_(pop, popInfo, half, nPass, seed, secs, mirrored, wrote, msg, { rows: sum.rows, D: D, calib: calib });
  return pop.rate;
}

/**
 * The result panel. Guarded end to end: getUi() does not exist when a function is run from the
 * Apps Script editor rather than the sheet, and it does not exist at all in the offline harness -
 * neither of which should cost a six-minute run its answer. Falls back to the toast, and the toast
 * falls back to the log.
 */
function showAlbumDialog_(pop, popInfo, half, nPlayers, seed, secs, mirrored, wrote, msg, two){
  var html = albumDialogHtml_(pop, popInfo, half, nPlayers, seed, secs, mirrored, wrote, two);
  try {
    if (typeof HtmlService !== 'undefined' && SpreadsheetApp.getUi){
      // Taller since the card-source table landed (2026-09-10): ~16 category rows plus a chest
      // row and a total. Apps Script clamps to the viewport, so an over-tall panel scrolls rather
      // than being cut off - the failure that matters is too SHORT, which hides the total row.
      var out = HtmlService.createHtmlOutput(html).setWidth(520).setHeight(1000);
      SpreadsheetApp.getUi().showModalDialog(out, 'Album completion');
      return;
    }
  } catch (e) {
    Logger.log('Could not show the dialog (' + e + ') - falling back to the toast.');
  }
  try { SpreadsheetApp.getActive().toast(msg, 'Album completion', 12); } catch (e2) {}
}

/** Escape anything that reaches the panel as text. The basis line carries a sheet name and a seed;
 *  a sheet named with an angle bracket would otherwise break the markup. */
function albumEsc_(x){
  return String(x == null ? '' : x)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The finishers' card sources, as display rows.
 *
 * ORDER IS CATEGORY_ORDER, not by size (user, 2026-09-10): the canonical engine order is what every
 * other source list in this project uses, so the table lines up with the EcoGainsSim grid row for
 * row and two runs can be read side by side. Magnitude is carried by the colour scale instead, which
 * is the job it is good at - a sorted table changes its own row order when the config changes, and
 * then nothing can be compared.
 *
 * Sources that paid NOTHING are dropped rather than shown as 0.00: only ~16 of the 29 categories pay
 * cards at all, and thirteen zero rows in a dialog panel is noise, not information.
 *
 * STAR CHESTS FOLD INTO ONE ROW, at the bottom, below the engine categories. They are real card
 * sources (Silver alone is ~5% of a finisher's cards) but they are NOT engine categories: a chest is
 * an envelope BOUGHT with duplicate stars, so those cards ultimately came from whichever sources
 * paid the duplicates. Keeping them in the table keeps it summing to the cards row; keeping them
 * separate stops them being mistaken for a calendar source.
 */
function albumCardSourceRows_(bySrc){
  var rows = [], total = 0, chest = 0, k;
  for (k in bySrc) total += num(bySrc[k]);
  CATEGORY_ORDER.forEach(function(cat){
    var v = num(bySrc[cat]);
    if (v > 0.005) rows.push({ label: cat, cards: v, chest: false });
  });
  for (k in bySrc){
    if (String(k).indexOf('Star Chest') === 0) chest += num(bySrc[k]);
  }
  if (chest > 0.005) rows.push({ label: 'Star Chest (bought with duplicates)', cards: chest,
                                 chest: true });
  // Anything that is neither a category nor a chest would silently vanish and break the sum, so it
  // is surfaced rather than dropped. Nothing produces this today; it is here so that a new source
  // added to the card sim shows up instead of quietly leaking out of the table.
  var named = {};
  rows.forEach(function(r){ named[r.label] = true; });
  var accounted = 0;
  rows.forEach(function(r){ accounted += r.cards; });
  if (total - accounted > 0.005)
    rows.push({ label: 'Other', cards: total - accounted, chest: true });
  rows.forEach(function(r){ r.share = total > 0 ? r.cards / total : 0; });
  return { rows: rows, total: total };
}

/** White -> green, keyed on a row's share of the biggest row. The project's 'simulated output'
 *  family (#E2EFDA) is the top of the ramp, so the panel stays in the workbook's own palette.
 *  Scaled against the MAX row rather than against 1.0: with a top share of ~34% a 0..1 ramp would
 *  leave every row nearly white and the scale would say nothing. */
function albumHeat_(share, maxShare){
  var t = (maxShare > 0) ? Math.min(1, share / maxShare) : 0;
  // STRONG easing, because the real distribution is brutally skewed: three sources carry ~71% of a
  // finisher's cards, so a linear ramp leaves everything from 0.2% to 5% indistinguishable from
  // white and the scale stops saying anything about the middle of the table. At 0.45 a 5% row
  // reads at ~41% of full green instead of ~14%. Still strictly monotone, so it never misstates a
  // ranking - and the exact numbers are in the cell beside it, which is what the colour is not for.
  t = Math.pow(t, 0.45);
  var r = Math.round(255 + (198 - 255) * t);
  var g = Math.round(255 + (224 - 255) * t);
  var b = Math.round(255 + (180 - 255) * t);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

/**
 * WHICH ENGAGEMENT GROUPS THE FINISHERS CAME FROM.
 *
 * TWO COLUMNS THAT DISAGREE, ON PURPOSE. 'of finishers' is headcount: what share of everyone who
 * completed album 1 came from this group. 'x vs base' is that share divided by the group's share of
 * the player base, i.e. how much more likely a member of this group is to finish than an average
 * player. On the shipped workbook they point in OPPOSITE directions, and the pair is the only way
 * to see it: engaged players are far more likely to finish ONE BY ONE (40-99 PAYER indexes ~2.9x)
 * while the largest BLOCK of finishers comes from the mid segments, simply because 100+ is 1.7% of
 * the player base and a high rate on a tiny population is still a small number of people.
 * Reporting only the first column would say "the hardcore barely matter"; only the second would say
 * "the hardcore dominate". Both are true of different questions.
 */
function albumCompositionHtml_(pop){
  var all = pop.composition || [];
  if (!all.length) return '';
  // EVERY group is listed, including the ones that finish 0% (user, 2026-09-10). A group missing
  // from the table reads as "not simulated"; a group showing 0.0% reads as "simulated, and nobody
  // there finishes", which is the actual finding for 0-9 and 10-19.
  var comp = all.slice().sort(function(a, b){ return b.share - a.share; });
  var maxShare = 0;
  comp.forEach(function(x){ if (x.share > maxShare) maxShare = x.share; });
  var body = comp.map(function(x){
    return '<tr><td class="s">' + albumEsc_(x.label) + '</td>' +
           '<td class="p">' + Math.round(x.popN).toLocaleString() + '</td>' +
           '<td class="p">' + (100 * x.rate).toFixed(1) + '%</td>' +
           '<td class="n" style="background:' + albumHeat_(x.share, maxShare) + '">' +
           (100 * x.share).toFixed(1) + '%</td>' +
           '<td class="p">' + x.index.toFixed(2) + 'x</td></tr>';
  }).join('');
  var tot = comp.reduce(function(a, x){ return a + x.share; }, 0);
  var totN = comp.reduce(function(a, x){ return a + num(x.popN); }, 0);
  var totFin = comp.reduce(function(a, x){ return a + num(x.popN) * num(x.rate); }, 0);
  return '<h2>Which players finished it</h2>' +
         '<table class="src"><tr><th>Engagement group</th><th>Players</th><th>Finish</th>' +
         '<th>Of finishers</th><th>vs base</th></tr>' + body +
         '<tr class="tot"><td class="s">TOTAL</td>' +
         '<td class="p">' + Math.round(totN).toLocaleString() + '</td>' +
         '<td class="p">' + (totN > 0 ? (100 * totFin / totN).toFixed(1) : '0.0') + '%</td>' +
         '<td class="n">' + (100 * tot).toFixed(0) + '%</td><td class="p"></td></tr></table>';
}

/** WHERE A FINISHER'S CARDS CAME FROM. Cards, not envelopes (user): a 6-star envelope carries seven
 *  cards and a 1-star carries two, so counting envelopes would rank the sources by a unit the album
 *  does not care about. Sums to the 'Cards drawn to complete it' row above it by construction. */
function albumCardTableHtml_(pop){
  var built = albumCardSourceRows_(pop.cardsBySrc || {});
  if (!built.rows.length) return '';
  var maxShare = 0;
  built.rows.forEach(function(r){ if (r.share > maxShare) maxShare = r.share; });
  var body = built.rows.map(function(r){
    return '<tr' + (r.chest ? ' class="chest"' : '') + '>' +
           '<td class="s">' + albumEsc_(r.label) + '</td>' +
           '<td class="n" style="background:' + albumHeat_(r.share, maxShare) + '">' +
           r.cards.toFixed(1) + '</td>' +
           '<td class="p" style="background:' + albumHeat_(r.share, maxShare) + '">' +
           (100 * r.share).toFixed(1) + '%</td></tr>';
  }).join('');
  return '<h2>Where a finisher\'s cards came from</h2>' +
         '<table class="src"><tr><th>Source</th><th>Cards</th><th>Share</th></tr>' + body +
         '<tr class="tot"><td class="s">TOTAL</td><td class="n">' + built.total.toFixed(1) +
         '</td><td class="p">100%</td></tr></table>';
}

// The 'What an envelope is worth' panel was REMOVED here on 2026-09-10 (user). The attribution
// behind it is still computed and still gated - runOneCardSeason_ returns packValue and
// albumPopulationStats_ rolls it up - it is just not rendered: the per-tier price now lives on the
// item_vals sheet, where every other coin-equivalent price already lives, and two places quoting
// the same number is how they drift apart. See ITEM_VALS_PACK_TIERS.md.

/**
 * COPY THE PANEL OUT (2026-09-10, user: "so I don't have to keep the pop-up open").
 *
 * The panel is a modal: close it and the run's answer is gone, and a six-minute sweep is not
 * something to re-run because you wanted the table in a doc. This appends a collapsed block
 * holding the panel's own markup as text, plus a button that copies it.
 *
 * WHAT GETS COPIED IS THE PANEL WITHOUT THIS BLOCK - `inner` is built first and handed in, so the
 * copied HTML has no textarea and no button in it. Paste it into a file and it renders as the
 * panel you were looking at.
 *
 * execCommand('copy') rather than navigator.clipboard: an Apps Script modal is a sandboxed iframe
 * and the async Clipboard API is blocked there often enough that the button would fail silently
 * for some users. The selection-and-copy path works in that sandbox, and if it ever does not the
 * textarea is already selected, so Ctrl+C finishes the job - which is what the fallback says.
 */
function albumCopyHtml_(inner){
  return '<details class="copy"><summary>Copy this panel as HTML</summary>' +
         '<textarea id="rawhtml" readonly onclick="this.select()">' + albumEsc_(inner) +
         '</textarea>' +
         '<div><button type="button" onclick="albumCopy()">Copy to clipboard</button>' +
         '<span id="copyok"></span></div>' +
         '<script>function albumCopy(){' +
         'var t=document.getElementById("rawhtml");t.focus();t.select();' +
         'var ok=false;try{ok=document.execCommand("copy");}catch(e){ok=false;}' +
         'document.getElementById("copyok").textContent=' +
         'ok?"  copied":"  select the box and press Ctrl+C";}<\/script></details>';
}

function albumDialogHtml_(pop, popInfo, half, nPlayers, seed, secs, mirrored, wrote, two){
  var body = (two ? albumTwoSeasonHtml_(two) : '') + albumPanelHtml_(pop, popInfo, half, nPlayers, seed, secs, mirrored, wrote);
  return body + albumCopyHtml_(body);
}
/** D89: the two seasons at the data's day and at the end, measured beside them - on top of the panel. */
function albumTwoSeasonHtml_(two){
  var pc = function(x){ return (x === '' || x == null) ? '-' : (100 * num(x)).toFixed(2) + '%'; };
  var rows = two.rows.map(function(r){
    return '<tr><td style="text-align:left">' + albumEsc_(r[0] + ' ' + r[1]) + '</td><td>' + pc(r[3]) + '</td><td>' + pc(r[4]) +
           '</td><td>' + pc(r[5]) + '</td><td>' + pc(r[6]) + '</td><td>' + pc(r[7]) + '</td></tr>';
  }).join('');
  return '<div style="font:12px Arial,Helvetica,sans-serif;padding:14px 20px 0">' +
    '<div style="font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#7a8290;margin-bottom:6px">' +
    'Album 1 finished - current season vs redesign (saved on ' + albumEsc_(ALBUM_SUMMARY_SHEET) + ')</div>' +
    '<table style="border-collapse:collapse;width:100%;text-align:right"><tr style="color:#7a8290">' +
    '<th style="text-align:left">cell</th><th>measured d' + two.D + '</th><th>current d' + two.D + '</th><th>current d' +
    ALBUM_SEASON_DAYS + '</th><th>redesign d' + two.D + '</th><th>redesign end</th></tr>' + rows + '</table>' +
    '<div style="color:#7a8290;margin-top:6px">' + albumEsc_('Inflow calibrated to the album data: ' + two.calib.status + ' - ' + two.calib.note) + '</div></div>';
}

/** The panel itself. Split out from albumDialogHtml_ so the copy block can be handed the exact
 *  markup it is offering to copy, rather than a re-rendered approximation of it. */
function albumPanelHtml_(pop, popInfo, half, nPlayers, seed, secs, mirrored, wrote){
  var pct  = (100 * pop.rate).toFixed(2);
  var ci   = (100 * half).toFixed(2);
  var thin = nPlayers < 200;
  function row(label, value, sub){
    return '<tr><td class="l">' + albumEsc_(label) + '</td>' +
           '<td class="v">' + albumEsc_(value) +
           (sub ? ' <span class="u">' + albumEsc_(sub) + '</span>' : '') + '</td></tr>';
  }
  return '' +
  '<style>' +
  ' body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#1f2430;margin:0;padding:18px 20px;' +
  '      background:#fff}' +
  ' h1{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:#7a8290;margin:0 0 14px;' +
  '     font-weight:700}' +
  ' .big{font-size:44px;font-weight:700;line-height:1;color:#1a7f4b}' +
  ' .of{font-size:13px;color:#5b6472;margin:7px 0 2px}' +
  ' .ci{font-size:12px;color:#7a8290}' +
  ' table{border-collapse:collapse;width:100%;margin:16px 0 4px}' +
  ' td{padding:7px 0;border-top:1px solid #e6e9ee;vertical-align:baseline}' +
  ' td.l{color:#5b6472}' +
  ' td.v{text-align:right;font-weight:700;font-size:15px;white-space:nowrap}' +
  ' .u{font-weight:400;font-size:12px;color:#7a8290}' +
  ' .note{margin-top:14px;padding:10px 12px;background:#fbf7e8;border-left:3px solid #e0b93c;' +
  '        font-size:12px;color:#5b5340}' +
  ' .warn{margin-top:10px;padding:10px 12px;background:#fdeceb;border-left:3px solid #d0483c;' +
  '        font-size:12px;color:#6b322d}' +
  ' .basis{margin-top:14px;font-size:11px;color:#98a0ad}' +
  ' h2{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#7a8290;' +
  '     margin:20px 0 6px;font-weight:700}' +
  ' table.src{border-collapse:collapse;width:100%;margin:0}' +
  ' table.src th{font-size:10px;letter-spacing:.05em;text-transform:uppercase;color:#98a0ad;' +
  '               text-align:right;padding:3px 6px;border:0;border-bottom:1px solid #e6e9ee}' +
  ' table.src th:first-child{text-align:left}' +
  ' table.src td{padding:3px 6px;border:0;font-size:12px;border-bottom:1px solid #f2f4f7}' +
  ' table.src td.s{color:#1f2430;text-align:left}' +
  ' table.src td.n,table.src td.p{text-align:right;font-variant-numeric:tabular-nums;' +
  '                                white-space:nowrap}' +
  ' table.src tr.chest td.s{color:#7a8290;font-style:italic}' +
  ' table.src tr.tot td{font-weight:700;border-top:1px solid #cfd4dc;border-bottom:0;' +
  '                      background:#fff}' +
  ' details.copy{margin-top:18px;border-top:1px solid #e6e9ee;padding-top:10px}' +
  ' details.copy summary{cursor:pointer;font-size:11px;letter-spacing:.08em;' +
  '                       text-transform:uppercase;color:#7a8290;font-weight:700}' +
  ' details.copy textarea{width:100%;height:150px;margin-top:8px;font:11px/1.35 Consolas,' +
  '                        Menlo,monospace;color:#5b6472;border:1px solid #e6e9ee;' +
  '                        border-radius:3px;padding:6px;resize:vertical;background:#fbfbfc}' +
  ' details.copy button{margin-top:6px;font:12px Arial,Helvetica,sans-serif;padding:5px 12px;' +
  '                      cursor:pointer;border:1px solid #cfd4dc;border-radius:3px;' +
  '                      background:#f2f4f7;color:#1f2430}' +
  ' details.copy span{font-size:12px;color:#1a7f4b}' +
  '</style>' +
  '<h1>Album 1 completion</h1>' +
  '<div class="big">' + pct + '%</div>' +
  '<div class="of">of ' + albumEsc_(pop.population.toLocaleString()) + ' players finish album 1</div>' +
  '<div class="ci">95% confidence interval &plusmn; ' + ci + ' pp</div>' +
  '<table>' +
  row('A finisher opened', pop.finishers ? pop.packs.toFixed(1) : '-', 'envelopes') +
  row('A finisher drew', pop.finishers ? pop.cards.toFixed(0) : '-', 'cards, duplicates included') +
  row('Finishers in the sample', pop.finishers + ' of ' + pop.players, '') +
  '</table>' +
  albumCompositionHtml_(pop) +
  albumCardTableHtml_(pop) +
  (pop.covered < 0.999
    ? '<div class="warn"><b>Partial run: ' + pop.cells + ' of ' + pop.allCells +
      ' cells.</b> The sweep stopped on its time budget, so this rate is of the ' +
      Math.round(100 * pop.covered) + '% of the player base that was simulated, not of all of it. ' +
      'Lower B2 and run it again.</div>'
    : '') +
  (thin
    ? '<div class="warn"><b>' + nPlayers + ' players per cell is too few for this number.</b> ' +
      'At a rate this low the interval above spans a factor of several. Set B2 on ' +
      albumEsc_(SHEET_TOTALS) + ' to 200 or more and run it again.</div>'
    : '') +
  '<div class="note"><b>This is a threshold outcome.</b> The population piles up just short of the ' +
  'line, so a 10% cut in envelope volume does not cut this rate by 10%: it can halve it. ' +
  'The number describes the current ladders, not the players.</div>' +
  '<div class="basis">' +
  albumEsc_(nPlayers + ' players \u00d7 ' + pop.cells + ' of ' + pop.allCells +
            ' cells \u00b7 seed ' + seed + ' \u00b7 ' + secs + 's \u00b7 ' + stamp_()) +
  '<br>' + (wrote ? 'Written to the ' + albumEsc_(TB_ALBUM) + ' block.'
                  : 'The sheet has no ' + albumEsc_(TB_ALBUM) + ' bar, so no block was written.') +
  (mirrored ? '<br>Rate also written to ' + albumEsc_(mirrored) + '.' : '') +
  '<br>&quot;A. 0&quot; is not in this population: it has no behaviour telemetry.' +
  '</div>';
}

/** The block: label column, POPULATION column, then one column per measured cell. */
function writeAlbumBlock_(sh, tVals, byCell, pop, popInfo, nPlayers, seed){
  var perms = cloudPermutations_();
  var r = findBlockRow_(tVals, TB_ALBUM);
  if (r < 0){
    Logger.log("Col_Cards_Totals has no '" + TB_ALBUM + "' bar - block skipped. Add the bar in " +
               'column A (and ' + (ALBUM_ROWS.length + 3) + ' rows under it), or re-import ' +
               'display/Col_Cards_Totals_v1.xlsx.');
    return false;
  }
  var hdr = ['Metric', 'POPULATION'];
  perms.forEach(function(p){ hdr.push(p.label); });
  sh.getRange(r + 1, 1, 1, hdr.length).setValues([hdr]);

  // A cell with no finishers has no finisher average to report. '-' rather than 0: a 0 there reads
  // as "a finisher opened no envelopes", which is not a thing that can happen.
  function cellVal(lab, c){
    if (!c) return '';
    switch (lab){
      case 'Population finishing album 1':                return round_(100 * c.rate, 2) + '%';
      case 'Envelopes opened to complete it (finishers)': return c.finishers ? round_(c.packs, 1) : '-';
      case 'Cards drawn to complete it (finishers)':      return c.finishers ? round_(c.cards, 0) : '-';
      case 'Finishers in sample':                         return c.finishers;
      case 'Players simulated':                           return c.n;
    }
    return '';
  }
  function popVal(lab){
    switch (lab){
      case 'Population finishing album 1':                return round_(100 * pop.rate, 2) + '%';
      case 'Envelopes opened to complete it (finishers)': return pop.finishers ? round_(pop.packs, 1) : '-';
      case 'Cards drawn to complete it (finishers)':      return pop.finishers ? round_(pop.cards, 0) : '-';
      case 'Finishers in sample':                         return pop.finishers;
      case 'Players simulated':                           return pop.players;
    }
    return '';
  }

  var grid = ALBUM_ROWS.map(function(lab){
    var line = [lab, popVal(lab)];
    perms.forEach(function(p){ line.push(cellVal(lab, byCell[p.label])); });
    return line;
  });

  // The basis, on the sheet rather than in a toast nobody keeps: what this number is OF, and the
  // Monte-Carlo error on it. A 3% rate read off 50 players a cell carries +/-1.7pp, which is the
  // difference between "3% finish" and "1% finish" - a conclusion, not a rounding detail.
  var half = albumCI_(byCell, popInfo);        // same number the dialog shows, one source
  grid.push(['Population represented', pop.population]);
  grid.push(['95% CI on the rate', '+/- ' + round_(100 * half, 2) + ' pp']);
  grid.push(['Basis', nPlayers + ' players x ' + pop.cells + ' of ' + pop.allCells + ' cells' +
             (pop.covered < 0.999
                ? '  --  PARTIAL RUN: only ' + Math.round(100 * pop.covered) + '% of the player ' +
                  'base was simulated, and the rate above is of THAT share. Lower B2 and re-run.'
                : '') +
             ' | seed ' + seed + ' | ' + stamp_() +
             '  |  "A. 0" is NOT in this population (no behaviour telemetry). ' +
             'Album completion is a THRESHOLD outcome - a 10% change in envelope volume can ' +
             'halve or double this rate.']);

  var room = roomFor_ALBUM_(tVals, r, grid.map(function(l){ return l[0]; }));
  if (room > 0) sh.getRange(r + 2, 1, room, hdr.length).clearContent();
  var use = grid;
  if (grid.length > room){
    use = grid.slice(0, Math.max(0, room));
    Logger.log("Col_Cards_Totals: the '" + TB_ALBUM + "' block reserves " + room + ' rows but the ' +
               'engine has ' + grid.length + ' - dropped: ' +
               grid.slice(room).map(function(l){ return l[0]; }).join(', ') + '.');
  }
  if (!use.length) return false;
  sh.getRange(r + 2, 1, use.length, hdr.length).setValues(use);
  return true;
}

/** 95% half-width on the population-weighted rate: sqrt(SUM w^2 p(1-p)/n) x 1.96. The weighted sum
 *  of independent cell proportions, so the cells with the most population dominate the error - the
 *  reason a 100+ cell being noisy barely matters and a 0-9 cell being noisy matters a lot. */
function albumCI_(byCell, popInfo){
  var perms = cloudPermutations_(), ranPop = 0;
  perms.forEach(function(p){ if (byCell[p.label]) ranPop += num(popInfo.pop[p.label]); });
  var v = 0;
  perms.forEach(function(p){
    var c = byCell[p.label];
    if (!c || !c.n) return;
    // the SAME renormalised weights albumPopulationStats_ uses - a CI computed on different
    // weights than the estimate is not that estimate's CI
    var w = ranPop ? num(popInfo.pop[p.label]) / ranPop : 0;
    v += w * w * c.rate * (1 - c.rate) / c.n;
  });
  return 1.96 * Math.sqrt(v);
}

/** Rows between this bar and the next. Standalone copy of writeTotalsSheet_'s roomFor_, because
 *  that one is a closure over its own tVals; same rule, including "our own labels are not bars". */
function roomFor_ALBUM_(tVals, barRow, own){
  var mine = {};
  (own || []).forEach(function(l){ mine[String(l).trim()] = true; });
  for (var rr = barRow + 1; rr < tVals.length; rr++){
    var a = String((tVals[rr] || [])[0] == null ? '' : (tVals[rr] || [])[0]).trim();
    if (!a) continue;
    if (mine[a]) continue;
    var rest = (tVals[rr] || []).slice(1).filter(function(x){ return x !== '' && x != null; });
    if (!rest.length) return rr - barRow - 1;
  }
  return tVals.length - barRow - 1;
}

function zerosN_(n){ var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
function stamp_(){
  var d = new Date();
  function p2(x){ return (x < 10 ? '0' : '') + x; }
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' +
         p2(d.getHours()) + ':' + p2(d.getMinutes());
}
