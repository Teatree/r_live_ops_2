# Regenerates _mockdata.json from the current workbook of record (highest NEW_LIVEOPS_CALENDAR_ECO).
# Dumps values (data_only=True — cached results of live formulas) + merges for every sheet the
# engines read: EcoGainsSim_v4.gs, EcoGainsSim_Daily.gs, EcoGainsSim_PBP.gs. Run after every
# workbook re-export, before offline harness runs (_mock_run.js / _mock_daily.js / _mock_pbp.js).
#
# --workbook / --out (2026-09-01, D24). The default glob only ever matched NEW_LIVEOPS_CALENDAR_ECO*,
# so the CARD-COLLECTION workbooks (COLLECTIONS_UNDER_NEW_CALENDAR*) could not be dumped at all and
# _mock_cards.js had no data to run against: the workbook of record reverted PackConfig pre-D19, so
# the card harness died on 'PACK DEFINITIONS block is empty' rather than reporting a single gate.
# The two lineages need two dumps, not one:
#   python harness/_dump_mockdata.py
#   python harness/_dump_mockdata.py --workbook "workbooks/COLLECTIONS_UNDER_NEW_CALENDAR (3).xlsx" \
#          --out harness/_mockdata_collections.json
import argparse
import datetime
import glob
import json
import os
import re
import sys

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
# Default source: the highest-numbered NEW_LIVEOPS_CALENDAR_ECO export. A workbook that is NOT
# in that series (a one-off variant export) is dumped by passing --workbook, either a path or a
# bare filename living in workbooks/:
#     python harness/_dump_mockdata.py --workbook "_LIVEOPS_CALENDAR.xlsx"
ap = argparse.ArgumentParser(description="Dump a workbook to a harness mockdata JSON.")
ap.add_argument('--workbook', help='path to the .xlsx to dump (default: highest-numbered '
                                   'workbooks/NEW_LIVEOPS_CALENDAR_ECO*.xlsx)')
ap.add_argument('--out', help='output json path (default: harness/_mockdata.json)')
ap.add_argument('--overlay-into', dest='overlay_into',
                help='patch the PENDING_IMPORT sheets into an EXISTING dump and exit, without '
                     'reading a workbook (its source workbook may no longer be on disk)')
ap.add_argument('--pending',
                help='override the PENDING_IMPORT map for this run: "Sheet=display_file.xlsx,Sheet2=file2.xlsx" '
                     '(a workbook whose pull has more cells than the v1 card sheets reserve needs the v2 files: '
                     '"Col_Cards_Cloud=Col_Cards_Cloud_v2.xlsx,Col_Cards_Totals=Col_Cards_Totals_v2.xlsx")')
args = ap.parse_args()

# --overlay-into needs no workbook at all, so resolving one first would fail on a machine where the
# ECO lineage has been pruned.
if args.workbook or not args.overlay_into:
  if args.workbook:
      SRC = (args.workbook if os.path.isabs(args.workbook)
             else os.path.join(HERE, '..', args.workbook))
      if not os.path.exists(SRC):
          # also accept a bare filename living in workbooks/
          alt = os.path.join(HERE, '..', 'workbooks', os.path.basename(args.workbook))
          if not os.path.exists(alt):
              raise SystemExit('No such workbook: ' + args.workbook)
          SRC = alt
  else:
      books = glob.glob(os.path.join(HERE, '..', 'workbooks', 'NEW_LIVEOPS_CALENDAR_ECO*.xlsx'))
      if not books:
          raise SystemExit('No NEW_LIVEOPS_CALENDAR_ECO*.xlsx in workbooks/ — pass --workbook.')
      books.sort(key=lambda n: int((re.search(r'\((\d+)\)', n) or [0, 0])[1]))
      SRC = books[-1]

OUT = ((args.out if os.path.isabs(args.out)
        else os.path.join(HERE, '..', args.out))
       if args.out else os.path.join(HERE, '_mockdata.json'))

SHEETS = [
    # v4 engine
    'data_gains', 'data_seg_beh', 'data_event_accrual', 'data_event_kite_accrual', 'data_RM',
    'cal_curr', 'cal_new', 'cal_parsed',
    'c_saga', 'c_saga_v2', 'c_day', 'c_day_v2', 'RM', 'NS', 'NS_v2',
    # 'NS_v2_weekday' (D23): the WEEKDAY redesign ladder — 'NS_v2' is then the WEEKEND one.
    # Expected MISSING in workbooks predating the split; the engine then reads 'NS_v2' every
    # day, which is the D22 behaviour, and the harness gates exercise exactly that fallback.
    'NS_v2_weekday',
    'NS_weekday',      # D61d: the BASE weekday ladder ('NS' is then the weekend one); missing in older workbooks
    'Sim per Segment',
    # The display sheet itself, so a gate can check CATEGORY_ORDER against the row LABELS the
    # spill lands next to. Those labels are static text nothing validated, so a row added to
    # the sheet without a matching CATEGORY_ORDER entry shifted every row below it onto the
    # wrong source in silence (found 2026-08-21).
    'EcoGainsSim', 'EcoGainsSim_HC', 'EcoGainsSim_so_far',   # so_far: the 8-day window view (D65 fill rule)
    'EcoGainsSim_Daily', 'EcoGainsSim_PlybyPly',   # D68: the fill is tested on the workbook's own layouts
    'Ki_Tr', 'Ki_Tr_v2',   # D66: a _v2 pair V2Diff derives from the workbook
    'kite_joiners',                         # D100: Kite opt-in + join days (written by Compute export scale)
    'data_mic',                             # D105: the live Mighty Ice Cream results (three stacked tables)
    'Mic', 'Mic_v2',                        # D102: Mighty Ice Cream (a new event: Mic_v2 only, until a base 'Mic' exists)
    'Ki_2d', 'Ki_2d_v2', 'Ki_2d_v2_weekend', 'Ki_2d_weekend', 'cal_new_%NEW',   # 2026-10-28: the 2-day Kite Festival config pair and the staged new calendar
    'cal_new%OLD',                          # LIVE_OPS_V3 (5): the pre-swap cal_new, kept by the user (not read by the engine)
    'data_rm_pace',                         # D72: Rainbow Maker claim pace (PROMPT_rm_claim_pace.md)
    # PBP engine additions
    'data_streaks', 'data_event_inst',
    'J_v2', 'HH_v2', 'BB_v2', 'Ph_v2', 'Ki_v2', 'TaD_v2', 'Race_v2', 'F_v2',
    # base config sheets (R-term pairs: reward-config ratio v2/base, added 2026-07-06)
    'J', 'HH', 'BB', 'Ph', 'Ki', 'TaD', 'Race', 'F',
    # NET inputs (SimPerSegmentFill per-earner NET / ECOGAINS_DAILY net blocks) — expected MISSING
    # until the per-earner data_econ re-pull and the new data_econ_daily sheet land in the workbook
    'data_econ', 'data_econ_daily', 'data_econ_daily_by_source',   # by_source: D60 per-source daily feed
    'data_econ_daily_live',   # D63: the live feed from the new calendar's day 1, one day at a time
    # Season Pass (D16): track + challenge configs. The _v2 pair is expected MISSING until the
    # user duplicates SP -> SP_v2 / SP_lb -> SP_lb_v2 in the live workbook (the engine then falls
    # back to the base sheets — that fallback path is exactly what the offline gates exercise).
    'SP', 'SP_lb', 'SP_v2', 'SP_lb_v2',
    # Rainbow Maker split configs (2026-07-10, hardcoded RM_1st x3 / RM_2nd x2 — see CLAUDE.md):
    # expected MISSING until the next workbook export; the engine falls back to 'RM'.
    'RM_1st', 'RM_2nd', 'RM_1st_v2', 'RM_2nd_v2',
    # Card collection (D19, 2026-08-03). TE feeds the Team Event pack overlay (PACK_ONLY_SPECS);
    # the rest feed CardOpenings.gs / _mock_cards.js. EcoPackGains and PlayerBehavior are GONE.
    'TE', 'PackConfig', 'AlbumConfig', 'CardPoolConfig', 'Col_Cards_Daily',
    # D56 (2026-10-07): the _v2 twins of the three collection configs, added to the
    # COLLECTIONS_AFTER_RELEASE_ADJUSTMENT_CHECKER workbook. Expected MISSING in every older
    # lineage - the readers fall back to the base sheet, which means R = 1 and a diff of exactly 0.
    'AlbumConfig_v2', 'PackConfig_v2', 'ToF_v2',
    # D24 stochastic card sheets. They used to reach the dump ONLY through PENDING_IMPORT,
    # so emptying that map (once the workbook shipped them for real) silently removed them
    # and _mock_cloud died on `data['Col_Cards_Totals'].values` before a single gate ran.
    # A sheet the workbook ships belongs in SHEETS; PENDING_IMPORT is only for one not
    # imported yet.
    'Col_Cards_Cloud', 'Col_Cards_Totals',
    # Mighty Doors / Tower of Fortune (ToF): the authored config the run simulator reads,
    # and the coin-equivalent price table its gain side is valued with.
    # 'ToF' is the sheet's final name; 'MD' is what it was called while it was being built.
    # Both listed so the dump works either side of the rename.
    'ToF', 'MD', 'item_vals',
    # D56 (2026-10-07) collection + ToF telemetry: the measured ANCHOR for the three new _v2
    # config sheets, which are the first with no data_gains anchor at all. Listed here as well as
    # in PENDING_IMPORT so they keep reaching the dump once the workbook ships them for real -
    # the Col_Cards_* lesson (emptying PENDING_IMPORT silently removed them and the harness died).
    'data_col_season', 'data_col_envelopes', 'data_tof_runs', 'data_tof_stages',
    # D57 (2026-10-07): the per-day ACTUALS overlay Col_Charts plots as a red line. Unlike the four
    # anchor sheets above, FAKE rows here are READ (the lane feeds no simulated value), so the
    # overlay can be seen working before real data lands.
    'data_col_daily',
    # D97 (2026-11-06): the album players' own behaviour rows, read by the card sim's attendance (cardBeh_)
    'data_col_beh',
    # D87-D89 (2026-11-02): the small tables the menu runs write and the engine READS back (the pooled
    # by-source feed, the album calibration and the album run's seasons), and the two outputs the
    # harness compares against the engine (staleness, D88)
    'export_scale', 'album_calibration', 'album_gains', 'album_summary', 'change_summary',
    # 2026-11-05, LIVE_OPS_V3 (18): the Night Sky round-claim feed and the Core SPT by-difficulty feed
    # (both re-pulled with the corrected filters; (18) adds the 250+ and ALL segments to every data_* sheet)
    'data_ns_rounds', 'data_core_spt',
    # D106: the Night Sky pull of PROMPT_ns_rounds_progress.md (progress = the engine's curve; dayend / streak_session = the probe's checks)
    'data_ns_progress', 'data_ns_dayend', 'data_ns_streak_session',
    # D107 (2026-11-18): Night Sky claims per event date x ladder x round (day_type) - the base rounds' rates;
    # data_ns_reach is the same pull summed over the dates (read by the NS local sim sheets, not the engine)
    'data_ns_per_day_reach', 'data_ns_reach', 'data_ns_streak_dist',
    # D111 (2026-11-19): every active player-day as its runs of consecutive wins (PROMPT_ns_runs.md) - the ladder replay
    'data_ns_runs',
    # D113 (2026-11-19): River Rush - the Ri config sheet and its pull (PROMPT_rr_data.md; absent until it lands)
    'Ri', 'Ri_v2', 'data_rr_runs', 'data_rr_days', 'data_rr_places', 'data_rr_picks', 'data_rr_gains',
    # D122 (2026-11-26): the player level-up ladders and their pull (PROMPT_player_level.md; data absent until it lands)
    'ply_lvl', 'ply_lvl_v2', 'data_ply_lvl', 'data_ply_lvl_table',
    # D126 (2026-12-11): the data_gains query on the album completers only (PROMPT_album_completers_gains.md; absent until it lands)
    'data_gains_album',
]

# Sheets that have been REBUILT by a builder but not yet imported into the live workbook. The
# generated display xlsx overlays whatever the workbook still has, so the offline harness tests
# the layout the engine actually expects. Drop an entry once the sheet is imported (the overlay
# then just reproduces the workbook).  {sheet name: display xlsx filename}
# PackConfig / SimOutput were imported as of workbook (14) — the workbook is now the truth.
# Sheets whose LOCAL build supersedes the workbook copy until it is re-imported. SimOutput is
# listed again (2026-08-18): the pack log gained an 'Earned From' column and the album grids moved
# J -> L, so the workbook's copy is a layout the engine no longer writes. Drop the entry once the
# sheet has been re-imported into the live workbook.
# Col_Cards_Daily DROPPED 2026-09-01: the collections workbook now ships the current layout
# (Source_Detail in D, album grids at L), so the overlay was replacing the real sheet - and
# with it the user's own hand-added formulas - by a builder artefact. The ECO lineage has no
# Col_Cards_Daily at all, which is honest: that workbook has no card sim. Run the card
# harnesses against the collections dump instead (--data collections).
# Col_Cards_Cloud / Col_Cards_Totals are the D24 stochastic sheets: freshly built and not yet
# imported into any workbook, so the overlay is the ONLY way the harness sees the layout the
# engine writes into. Drop each entry once the sheet is imported.
# Both entries dropped 2026-09-02: the workbook of record now SHIPS Col_Cards_Cloud and
# Col_Cards_Totals (imported as of workbook (4)), so leaving them here made the overlay replace the
# real sheets - and any formulas added to them - with a builder artefact. Empty is the steady state;
# add an entry only while a freshly built display sheet has not been imported yet.
# 2026-09-07: Col_Cards_Totals is BACK here, on its own, because the CADENCE block grew from four
# rows to eight (three per-day denominators) and the workbook still holds the four-row import. The
# engine clamps to whatever the sheet reserves, which is correct in the wild but leaves the new rows
# untested. The overlay lets the harness see the layout the engine writes into. DROP THIS ENTRY once
# display/Col_Cards_Totals_v1.xlsx has been imported - leaving it in makes the overlay replace the
# real sheet, and anything typed into it (the 'Minutes per unit' column), with a builder artefact.
# 2026-10-07: the five collection/ToF telemetry sheets were IMPORTED into
# COLLECTIONS_AFTER_RELEASE_ADJUSTMENT_CHECKER, so their entries are gone from here. Leaving them
# would have made every later dump overlay the builder's FAKE artefact on top of the real sheets -
# and on data_col_daily that silently replaces whatever real per-day actuals have landed. They stay
# in SHEETS above, which is where an imported sheet belongs; PENDING_IMPORT is only ever for a
# freshly built sheet that no workbook carries yet.
# data_col_daily is OUT of here again (2026-10-13): the sheet now carries REAL measured rows from
# the Hex pull (60 rows, status MEASURED, day 1 of the live season). Leaving the overlay in would
# have replaced that real data with the builder's 840 FAKE rows on every dump - which is the exact
# failure this map has caused twice before. The builder's file stays in display/ as the schema
# reference and for a cold start; it is no longer the truth.
PENDING_IMPORT = {'Col_Cards_Totals': 'Col_Cards_Totals_v1.xlsx'}
# --pending replaces the map for this run (2026-11-05): LIVE_OPS_V3 (20) plays twelve cells (250+ split
# out of 100+), and the v1 card sheets reserve ten - its dump carries the v2 pair instead.
if args.pending:
    PENDING_IMPORT = {}
    for part in args.pending.split(','):
        if not part.strip():
            continue
        if '=' not in part:
            raise SystemExit('--pending wants Sheet=file.xlsx pairs, got: ' + part)
        k, v = part.split('=', 1)
        PENDING_IMPORT[k.strip()] = v.strip()


def dump_sheet(ws):
    vals = []
    for row in ws.iter_rows(values_only=True):
        vals.append(['' if v is None else (v if isinstance(v, (int, float, bool)) else str(v))
                     for v in row])
    while vals and all(v == '' for v in vals[-1]):
        vals.pop()
    merges = [{'r': m.min_row, 'c': m.min_col,
               'nr': m.max_row - m.min_row + 1, 'nc': m.max_col - m.min_col + 1}
              for m in ws.merged_cells.ranges]
    return {'values': vals, 'merges': merges}


# --overlay-into <dump.json>: patch PENDING_IMPORT sheets into an EXISTING dump and exit, without
# re-reading a workbook. The source workbook of a dump is not always still on disk - the collections
# lineage is pruned as new exports arrive - and a rebuilt display sheet still has to reach the
# fixture, or a block the engine just grew stays untested until someone imports it by hand.
if args.overlay_into:
    target = args.overlay_into
    with open(target, encoding='utf-8') as fh:
        cur = json.load(fh)
    for name, fname in PENDING_IMPORT.items():
        src = os.path.join(HERE, '..', 'display', fname)
        if not os.path.exists(src):
            print('PENDING_IMPORT source not built yet:', fname)
            continue
        pw = openpyxl.load_workbook(src, data_only=True)
        src_ws = pw[name] if name in pw.sheetnames else pw.worksheets[0]
        cur[name] = dump_sheet(src_ws)
        print('OVERLAY %s <- display/%s into %s' % (name, fname, os.path.basename(target)))
    with open(target, 'w', encoding='utf-8', newline='') as fh:
        json.dump(cur, fh)
    print('written', target)
    sys.exit(0)

wb = openpyxl.load_workbook(SRC, data_only=True)
out = {}
for name in SHEETS:
    if name not in wb.sheetnames:
        print('MISSING sheet:', name)
        continue
    out[name] = dump_sheet(wb[name])

for name, fname in PENDING_IMPORT.items():
    p = os.path.join(HERE, '..', 'display', fname)
    if not os.path.exists(p):
        print('PENDING_IMPORT source not built yet:', fname)
        continue
    pw = openpyxl.load_workbook(p, data_only=True)
    src_ws = pw[name] if name in pw.sheetnames else pw.worksheets[0]
    out[name] = dump_sheet(src_ws)
    print(f'OVERLAY {name} <- display/{fname} (rebuilt, not yet imported into the workbook)')

# Provenance. A dump is indistinguishable from any other once written, and this repo now keeps two
# (the ECO lineage and the collections lineage) — a harness reading the wrong one reports confusing
# failures rather than an obvious 'wrong file'. Not a sheet: no harness iterates the top-level keys.
out['_meta'] = {'source': os.path.basename(SRC),
                'dumped': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                'sheets': sorted(k for k in out if k != '_meta')}

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(out, f)
# The workbook name reaches this print verbatim and Windows consoles are cp1252, so a
# non-latin-1 filename (an emoji in a one-off export) would crash the script AFTER it had
# already written the dump. Report a console-safe name instead.
safe = os.path.basename(SRC).encode('ascii', 'replace').decode('ascii')
# relpath raises when --out is on another drive than the repo (C: scratch vs D: repo): name it in full then
try:
    _shown = os.path.relpath(OUT, os.path.join(HERE, '..'))
except ValueError:
    _shown = OUT
print('written', _shown, 'from',
      safe, '—', len(out) - 1, 'sheets')
