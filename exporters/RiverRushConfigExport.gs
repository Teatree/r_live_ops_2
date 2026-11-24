/**
 * RIVER RUSH CONFIG GENERATOR - Google Apps Script version (Ri layout, 2026-11-24)
 * --------------------------------------------------------------------------------
 * Reads the River Rush config sheet in the Ri layout (builders/_build_ri.py) from the ACTIVE sheet (Ri or Ri_v2)
 * and writes one server config per segment block: each block's rounds are merged into the Beacon liveops template
 * JSON taken from the `jsons` sheet, and every file is offered in one download dialog.
 *
 *   Input    -> the active sheet, read by LABEL (no fixed rows or columns):
 *                 Config Panel : 'groupSize' and 'cycleRounds' in column A, the value in column B
 *                 a block      : a label in column A (0-9, 10-19, ... or AS RAN) with a header row under it holding
 *                                Round | Bundle | Levels Req | Loopback | Coins .. ToF_Ticket; its rows run while
 *                                Round is a number (the same rule the engine's rrBlocks_ reads, engine/RiverRush.gs)
 *   Template -> cell K2 on the EXAMPLE_JSON_SHEET_NAME sheet
 *   Output   -> riverrush_<block>.json per block (riverrush_0-9.json, ..., riverrush_100+.json)
 *
 * Per round: levels = the round's Levels Req (bundle 1's; a round with Levels Req 0 is not exported, as the engine
 * skips it), loopbackPoint = Loopback 1 on any of its rows, rewardCandidates = its bundles in Bundle order, an
 * all-zero bundle left out. Every non-zero reward must have a server item in REWARD_MAPPING and be a whole number:
 * anything else STOPS the export and names the cell (the old script dropped 6-star Dly silently and truncated
 * 2.5 to 2).
 *
 * Changes from the RR-sheet version: reads the Ri blocks instead of one fixed table (GOALS_START_ROW / GOAL_* gone),
 * one file per segment, loopbackPoint read from the Loopback column (it was written false for every round), the
 * panel found by label (EVENT_DETAIL_* rows gone), cycleRounds accepts 1 / 0. The checks the dialog lists:
 * no loopback round while cycleRounds is on, more than one, a round with fewer bundles than groupSize, a gap in the
 * round numbers, ladders identical between blocks.
 *
 * Lives in its own Apps Script file. Needs EXAMPLE_JSON_SHEET_NAME and downloadFiles(blobs, message), as before.
 * Offline check: node harness/_mock_ri_export.js (exports AS RAN from a dump and compares it with the server JSON).
 */

// =========================================================================
// USER INPUT - edit these before running.
// EXAMPLE_JSON_SHEET_NAME is a project-wide global and lives elsewhere.
// =========================================================================

var riverrush = {   // var, not const: a second copy of this file must not stop every script in the project from loading
  EXAMPLE_JSON_CELL: "K2",

  OUTPUT_PREFIX: "riverrush_",       // + block label + .json

  // [] = every segment block on the sheet; or name the ones to export, e.g. ["40-99"]
  BLOCKS: [],
  // the AS RAN block is the ladder the data was measured on; export it only when asked
  INCLUDE_AS_RAN: false,
  AS_RAN_LABEL: "AS RAN",

  GROUP_SIZE_LABEL: "groupSize",
  CYCLE_LABEL: "cycleRounds",

  ROUND_KEY: "Round",
  BUNDLE_KEY: "Bundle",
  LEVELS_KEY: "Levels Req",
  LOOPBACK_KEY: "Loopback",

  REWARD_MAPPING: {
    "Coins": "HardCoin",
    "SPT": "SeasonPassToken",
    "SPT x2": "SeasonPassMultiplier2x",
    "Red": "Pre-Red",
    "Chuck": "Pre-Chuck",
    "Bomb": "Pre-Bomb",
    // the live River Rush config (builders/ri_server_config.json) writes "Slingshot"; the RR-sheet script wrote
    // "Hammer" (the Race / Mighty Ice Cream item id). Change back to "Hammer" if that is what Beacon expects here.
    "Slingshot": "Slingshot",
    "Shuffle": "Shuffle",
    "Comet": "CherryBomb",
    "Unlimited Lives": "UnlimitedLives",
    "Unlimited Red": "UnlimitedBooster1",
    "Unlimited Chuck": "UnlimitedBooster2",
    "Unlimited Bomb": "UnlimitedBooster3",
    "COOP Token": "CoopToken",
    "1-star Dly": "EnvelopeCommon",
    "2-star Dly": "EnvelopeUncommon",
    "3-star Dly": "EnvelopeRare",
    "4-star Dly": "EnvelopeEpic",
    "5-star Dly": "EnvelopeLegendary",
    "ToF_Ticket": "TowerTicket"
    // no server item: Avatar, 6-star Dly - a non-zero amount there stops the export
  }
};

// =========================================================================
// MAIN
// =========================================================================

/** Builds one config JSON per segment block of the active sheet and offers them for download. */
function generateRiverRushConfig() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const out = buildRiverRushConfigs(sheet.getDataRange().getValues(), getRiverRushExampleJsonTemplate(), sheet.getName());

  const blobs = out.files.map(f =>
    Utilities.newBlob(JSON.stringify(f.config, null, 4), "application/json", f.name));
  downloadFiles(blobs, out.message);
}

/** The whole export on a sheet's values: { files: [{name, label, config}], message }. Pure (no SpreadsheetApp),
 *  so the offline harness runs the same code. */
function buildRiverRushConfigs(values, template, sheetName) {
  const panel = getRiverRushPanel(values);
  const blocks = getRiverRushBlocks(values);
  const wanted = riverrush.BLOCKS.map(b => String(b).trim());

  const missing = wanted.filter(w => !blocks.some(b => b.label === w));
  if (missing.length) {
    throw new Error(`No block named ${missing.join(", ")} on "${sheetName}". Blocks found: ` +
                    blocks.map(b => b.label).join(", "));
  }
  const chosen = blocks.filter(b =>
    wanted.length ? wanted.indexOf(b.label) >= 0
                  : (b.label !== riverrush.AS_RAN_LABEL || riverrush.INCLUDE_AS_RAN));
  if (!chosen.length) {
    throw new Error(`No River Rush block on "${sheetName}": a label in column A over a ` +
                    `${riverrush.ROUND_KEY} / ${riverrush.BUNDLE_KEY} / ${riverrush.LEVELS_KEY} header.`);
  }

  const notes = [];
  const files = chosen.map(b => {
    const config = JSON.parse(JSON.stringify(template));
    if (panel.cycleRounds !== null) config.cycleRounds = panel.cycleRounds;
    if (panel.groupSize !== null) config.groupSize = panel.groupSize;
    config.rounds = b.rounds.map(r => ({
      levels: r.levels,
      loopbackPoint: r.loop,
      rewardCandidates: r.bundles.filter(c => c.length > 0)
    }));
    checkRiverRushLadder(b, config, notes);
    return { name: riverrush.OUTPUT_PREFIX + b.label.replace(/[^A-Za-z0-9.+-]/g, "_") + ".json",
             label: b.label, config: config };
  });

  // ladders that came out identical (a block still a copy of another)
  const seen = {};
  files.forEach(f => {
    const k = JSON.stringify(f.config.rounds);
    (seen[k] = seen[k] || []).push(f.label);
  });
  Object.keys(seen).forEach(k => {
    if (seen[k].length > 1) notes.push(`identical ladders: ${seen[k].join(", ")}`);
  });

  const message = `${files.length} file(s) from "${sheetName}": ` + files.map(f =>
      `${f.label} (${f.config.rounds.length} rounds)`).join(", ") +
    `. cycleRounds = ${panel.cycleRounds}, groupSize = ${panel.groupSize}.` +
    (notes.length ? " CHECK: " + notes.join("; ") + "." : " No warnings.");
  return { files: files, message: message };
}

// =========================================================================
// HELPERS
// =========================================================================

/** Reads and parses the template JSON text from EXAMPLE_JSON_CELL on the EXAMPLE_JSON_SHEET_NAME sheet. */
function getRiverRushExampleJsonTemplate() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EXAMPLE_JSON_SHEET_NAME);
  if (!sheet) {
    throw new Error(`Sheet named "${EXAMPLE_JSON_SHEET_NAME}" was not found.`);
  }
  const rawText = sheet.getRange(riverrush.EXAMPLE_JSON_CELL).getValue();
  if (!rawText || typeof rawText !== "string" || rawText.trim() === "") {
    throw new Error(`Cell ${riverrush.EXAMPLE_JSON_CELL} on sheet "${EXAMPLE_JSON_SHEET_NAME}" is empty. ` +
                    `Paste the template JSON text there.`);
  }
  try {
    return JSON.parse(rawText);
  } catch (e) {
    throw new Error(`Cell ${riverrush.EXAMPLE_JSON_CELL} on sheet "${EXAMPLE_JSON_SHEET_NAME}" does not contain ` +
                    `valid JSON: ${e.message}`);
  }
}

function riverRushText(x) {
  return String(x === null || x === undefined ? "" : x).trim();
}

/** groupSize / cycleRounds: the first column-A cell holding the label, its value in column B (null when absent). */
function getRiverRushPanel(values) {
  const find = label => {
    for (let r = 0; r < values.length; r++) {
      if (riverRushText(values[r][0]) === label) return values[r][1];
    }
    return undefined;
  };
  const gs = find(riverrush.GROUP_SIZE_LABEL), cy = find(riverrush.CYCLE_LABEL);
  return {
    groupSize: (gs === undefined || riverRushText(gs) === "") ? null : toRiverRushInt(gs),
    cycleRounds: (cy === undefined || riverRushText(cy) === "") ? null : toRiverRushBool(cy)
  };
}

/** Every block on the sheet: [{label, row, rounds: [{k, levels, loop, bundles: [[{item, amount}]]}]}]. */
function getRiverRushBlocks(values) {
  const blocks = [];
  for (let r = 0; r + 1 < values.length; r++) {
    const label = riverRushText(values[r][0]);
    if (!label) continue;
    const hdr = getRiverRushHeader(values[r + 1]);
    if (!hdr) continue;

    const rounds = {};
    let q;
    for (q = r + 2; q < values.length; q++) {
      const row = values[q];
      const kRaw = row[hdr.key[riverrush.ROUND_KEY]];
      if (riverRushText(kRaw) === "" || isNaN(Number(kRaw))) break;
      const k = Math.round(Number(kRaw));
      const s = Math.max(1, Math.round(Number(row[hdr.key[riverrush.BUNDLE_KEY]]) || 1));
      const R = rounds[k] = rounds[k] || { k: k, levels: 0, loop: false, bundles: [] };
      const lv = toRiverRushInt(row[hdr.key[riverrush.LEVELS_KEY]]);
      if (!(R.levels > 0)) R.levels = lv;
      if (hdr.key[riverrush.LOOPBACK_KEY] !== undefined && toRiverRushBool(row[hdr.key[riverrush.LOOPBACK_KEY]])) R.loop = true;
      R.bundles[s - 1] = makeRiverRushCandidate(row, hdr, label, q, k, s);
    }
    const list = Object.keys(rounds).map(Number).sort((a, b) => a - b).map(k => rounds[k])
      .filter(R => R.levels > 0);
    list.forEach(R => { for (let i = 0; i < R.bundles.length; i++) if (!R.bundles[i]) R.bundles[i] = []; });
    blocks.push({ label: label, row: r, rounds: list });
    r = q - 1;
  }
  return blocks;
}

/** A block's header row: the key columns and the reward columns, read left to right up to the first blank cell
 *  (the local sim sits further right on the same rows). null when the row is not a block header. */
function getRiverRushHeader(row) {
  const key = {}, rewards = [];
  const keys = [riverrush.ROUND_KEY, riverrush.BUNDLE_KEY, riverrush.LEVELS_KEY, riverrush.LOOPBACK_KEY];
  for (let c = 0; c < (row || []).length; c++) {
    const h = riverRushText(row[c]);
    if (!h) break;
    const kk = keys.filter(x => x.toLowerCase() === h.toLowerCase())[0];
    if (kk) key[kk] = c;
    else rewards.push({ name: h, c: c });
  }
  if (key[riverrush.ROUND_KEY] === undefined || key[riverrush.BUNDLE_KEY] === undefined ||
      key[riverrush.LEVELS_KEY] === undefined) return null;
  return { key: key, rewards: rewards };
}

/** One bundle row -> [{item, amount}], in the sheet's column order. Stops on an unmapped or fractional reward. */
function makeRiverRushCandidate(row, hdr, label, q, k, s) {
  const out = [];
  hdr.rewards.forEach(col => {
    const v = row[col.c];
    if (riverRushText(v) === "") return;
    const n = Number(v);
    if (isNaN(n)) {
      throw new Error(`Block ${label}, round ${k}, bundle ${s} (row ${q + 1}): "${col.name}" holds "${v}", not a number.`);
    }
    if (n === 0) return;
    const item = riverrush.REWARD_MAPPING[col.name];
    if (!item) {
      throw new Error(`Block ${label}, round ${k}, bundle ${s} (row ${q + 1}): ${n} ${col.name} has no server item ` +
                      `(add it to REWARD_MAPPING or set the cell to 0).`);
    }
    if (n < 0 || Math.floor(n) !== n) {
      throw new Error(`Block ${label}, round ${k}, bundle ${s} (row ${q + 1}): ${col.name} = ${n}, the server takes ` +
                      `whole positive amounts only.`);
    }
    out.push({ item: item, amount: n });
  });
  return out;
}

/** The checks listed in the download dialog (they never stop the export). */
function checkRiverRushLadder(block, config, notes) {
  const loops = block.rounds.filter(r => r.loop).map(r => r.k);
  if (config.cycleRounds && !loops.length) notes.push(`${block.label}: cycleRounds is on and no round has Loopback 1`);
  if (loops.length > 1) notes.push(`${block.label}: Loopback 1 on rounds ${loops.join(", ")}`);
  const gs = toRiverRushInt(config.groupSize);
  const short = config.rounds.map((r, i) => [block.rounds[i].k, r.rewardCandidates.length])
    .filter(x => gs > 0 && x[1] < gs);
  if (short.length) {
    notes.push(`${block.label}: fewer bundles than groupSize (${gs}) on round(s) ` +
               short.map(x => `${x[0]} (${x[1]})`).join(", "));
  }
  const gaps = block.rounds.filter((r, i) => r.k !== i + 1).map(r => r.k);
  if (gaps.length) notes.push(`${block.label}: round numbers not 1, 2, 3, ... from round ${gaps[0]}`);
}

/** Safe int cast - blank or non-numeric cells become 0. */
function toRiverRushInt(value) {
  const n = Number(value);
  return isNaN(n) ? 0 : Math.trunc(n);
}

/** A checkbox, TRUE/FALSE text or 1/0 cell as a boolean. */
function toRiverRushBool(value) {
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  return s === "true" || s === "yes" || (s !== "" && !isNaN(Number(s)) && Number(s) !== 0);
}
