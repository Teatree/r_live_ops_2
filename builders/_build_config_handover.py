"""The configs-only handover workbook (2026-12-10) -> handover/LiveOps_Configs_live.xlsx.

From the newest 'LiveOpsCal_INITIATIVE' workbook (default: '... (latest_latest)'), user decisions 2026-12-10:
  - ONE copy of each config: the BASE (live) sheet. The _v2 redesign sheets are left out. The one config that exists only
    as _v2, Mighty Ice Cream (Mic_v2, built from the live server JSON), is copied as 'Mic'.
  - Event types are kept as separate sheets: Night Sky NS (weekend) + NS_weekday, Rainbow Maker RM_1st + RM_2nd
    (first / second half of the season), Kite Festival Ki + Ki_Tr.
  - Only the config cells: every local sim, value column, image viewer, total row and data-reading block is left out
    (the KEEP ranges below), and every formula is written as its cached VALUE - the workbook carries no data_* sheet.
  - The calendar is cal_curr (today's calendar), cell for cell with its merges and fills.
  - A rebuilt 'contents' sheet (table of contents) heads the workbook.
The descriptions of every sheet, its cells and the server JSON they feed are handover/HANDOVER.md.

    python builders/_build_config_handover.py [--workbook <file>] [--out handover/LiveOps_Configs_live.xlsx]
"""
import argparse, glob, os, re, sys, warnings
from copy import copy
import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter as L, range_boundaries
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'handover', 'LiveOps_Configs_live.xlsx')

# (output sheet, source sheet, kept ranges, table-of-contents row: event, calendar label, server configuration, variants)
SPEC = [
    ('cal_curr', 'cal_curr', ['A1:AI31'],
     'Calendar (current): which event runs on which day', '-', '-',
     '28-day window = H..AI (Mon 2026-10-19 .. Sun 2026-11-15, row 4 = day 1..28); B..G = the 6 days before it'),
    ('c_saga', 'c_saga', ['A1:P14', 'AB3:AS14'],
     'Saga progression: the 10 chapter chests', 'always on', 'ChapterConfigData',
     'per segment (0-9 .. 100+): Levels Req, RewardChestId, coins; the other items are shared by all segments'),
    ('c_day', 'c_day', ['A1:A1', 'L2:AE51'],
     'Daily Gift (daily login rewards)', 'always on', 'DailyRewardConfig', '5 variants of 7 days, all segments'),
    ('ply_lvl', 'ply_lvl', ['A1:Y35'],
     'Player Level: level-up rewards', 'always on', '-', 'one ladder, levels 1..28'),
    ('SP', 'SP', ['A1:C6', 'A12:AS44'],
     'Season Pass (Dream Pass): the 30-tier track', 'Season Pass (row 5)', 'DreamPass',
     'Free track + Paid track; SPT per completed level by difficulty, 2nd / 1st half of the season'),
    ('SP_lb', 'SP_lb', ['A1:W21'],
     'Season Pass challenge leaderboard', 'Season Pass (row 5)', 'DreamPass > eocConfig', 'one ladder, ranks 1..15'),
    ('NS', 'NS', ['A1:F36', 'I1:AC36'],
     'Night Sky (Dream Heist), WEEKEND ladders', 'Night Sky (row 21)', 'Heist',
     'Fri / Sat / Sun; one block per segment 0-9 .. 100+'),
    ('NS_weekday', 'NS_weekday', ['A1:F36', 'I1:AC36'],
     'Night Sky (Dream Heist), WEEKDAY ladders', 'Night Sky (row 21)', 'Heist',
     'Mon .. Thu; one block per segment 0-9 .. 100+'),
    ('RM_1st', 'RM_1st', ['A1:C45', 'E1:Z45'],
     'Rainbow Maker, FIRST half of the season', 'Rainbow Maker (row 18)', 'Milestone',
     'instances starting on days 1..14; no SPT x2'),
    ('RM_2nd', 'RM_2nd', ['A1:C45', 'E1:Z45'],
     'Rainbow Maker, SECOND half of the season', 'Rainbow Maker (row 18)', 'Milestone',
     'instances starting on days 15..28; pays SPT x2'),
    ('HH', 'HH', ['A1:AC49'],
     'Hatchling Hideaway', 'Hatchling Hideaway (row 20)', 'HatchlingHideaway', 'one block of 5 gates per segment 0-9 .. 100+'),
    ('J', 'J', ['A1:X25'],
     'Jigsaw (Mystery Puzzle / Jigsaw Puzzle)', 'Mystery Puzzle / Jigsaw Puzzle (row 17)', 'Jigsaw', 'one ladder of 12 milestones'),
    ('BB', 'BB', ['A1:X24'],
     "Bomb's Ballet (Music Boxes)", "Bomb's Ballet Show (row 17)", 'MusicBoxes', 'one ladder of 15 boxes + completion reward'),
    ('Ph', 'Ph', ['A1:AC108'],
     'Photoshoot', '(not on cal_curr)', 'Photoshoot', '30 items in 10 sets + 3 endless lanes of 15'),
    ('Ki', 'Ki', ['A1:X86'],
     'Kite Festival', 'Kite Festival (row 15)', 'KiteFestival', 'score per win streak, 1 milestone, 60-place leaderboard'),
    ('Ki_Tr', 'Ki_Tr', ['A1:X86'],
     'Kite Festival, Ki_Tr variant (7 days, SPT on the leaderboard)', '(not on cal_curr)', 'KiteFestival', 'same layout as Ki'),
    ('F', 'F', ['A1:W15'],
     'Flock Flurry (Flock Rush)', 'Flock Flurry (row 12)', 'FlockRush', 'one ladder, places 1..5'),
    ('Race', 'Race', ['A1:W88'],
     "Leaderboard challenges: Red's, Chuck's, Bomb's Challenge, Level Race, Flash Race",
     "Red's Challenge (rows 10, 14), Bomb's Challenge (row 11), Level Race (row 13), Chuck's Flash Race = Flash Race (row 9)",
     'Red / Chuck / Bomb / LevelRace / FlashRace', '5 blocks on one sheet, one per event'),
    ('TaD', 'TaD', ['A1:X55'],
     'Target Day (Archery Arena)', 'Target Day (row 19)', 'ArcheryArena', 'milestones 1..20 + league places 1..20'),
    ('TE', 'TE', ['A1:W28'],
     'Team Event', 'Team Event (row 7)', '-', 'team places 1..7 + contribution places 1..3'),
    ('Ri', 'Ri', ['A1:Z6', 'A9:Z401', 'A403:Z497'],
     'River Rush', '(not on cal_curr)', 'RiverRush', 'one block per segment 0-9 .. 100+, plus AS RAN = the last live server config'),
    ('Mic', 'Mic_v2', ['A1:W34', 'A64:B76'],
     'Mighty Ice Cream (Wager)', '(not on cal_curr)', 'Wager', 'one ladder, places 1..25'),
    ('ToF', 'ToF', ['A1:C26', 'A28:AB169'],
     'Mighty Doors (Tower of Fortune)', 'ToF (row 22)', 'TowerOfFortune', 'stages 1..35 with 2-4 candidates each, continue costs'),
    ('PackConfig', 'PackConfig', ['A1:X52', 'A60:V89'],
     'Dream Album rules: envelopes, pity, star chests, set and album rewards, set weights', 'album season', 'DreamAlbumRulesConfig + DreamAlbum',
     'envelope tiers 1-5 star; album 1, 2, 3+'),
    ('AlbumConfig', 'AlbumConfig', ['A1:E74'],
     'Dream Album card catalog', 'album season', 'DreamAlbum > chapterSnapRarities', '72 cards = 8 sets x 9 cards'),
]

ARIAL = 'Arial'


def newest_workbook():
    c = glob.glob(os.path.join(ROOT, 'workbooks', '*LiveOpsCal_INITIATIVE*latest_latest*.xlsx'))
    c = c or glob.glob(os.path.join(ROOT, 'workbooks', '*LiveOpsCal_INITIATIVE*.xlsx'))
    return max(c, key=os.path.getmtime) if c else None


def in_ranges(r, c, boxes):
    return any(c0 <= c <= c1 and r0 <= r <= r1 for (c0, r0, c1, r1) in boxes)


def copy_ranges(src_v, src_f, dst, ranges, report):
    boxes = [range_boundaries(x) for x in ranges]
    n_vals = n_formula = n_nocache = 0
    errors = []
    for (c0, r0, c1, r1) in boxes:
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                sv = src_v.cell(row=r, column=c)
                sf = src_f.cell(row=r, column=c)
                v = sv.value
                f = sf.value
                is_formula = isinstance(f, str) and f.startswith('=') or type(f).__name__ == 'ArrayFormula'
                if is_formula:
                    n_formula += 1
                    if v is None:
                        n_nocache += 1
                if isinstance(v, str) and v.startswith('#') and v.rstrip('!?/0').upper() in ('#N/A', '#REF', '#VALUE', '#DIV', '#NAME', '#NUM', '#ERROR'):
                    errors.append(sv.coordinate + '=' + v)
                if isinstance(v, str) and v.startswith('#') and re.match(r'^#(N/A|REF!|VALUE!|DIV/0!|NAME\?|NUM!|ERROR!)$', v):
                    errors.append(sv.coordinate + '=' + v)
                if v is None and not sv.has_style:
                    continue
                d = dst.cell(row=r, column=c, value=v)
                if v is not None:
                    n_vals += 1
                if sv.has_style:
                    d.font, d.fill, d.border = copy(sv.font), copy(sv.fill), copy(sv.border)
                    d.alignment, d.number_format, d.protection = copy(sv.alignment), sv.number_format, copy(sv.protection)
    for rng in src_v.merged_cells.ranges:
        c0, r0, c1, r1 = rng.bounds
        if all(in_ranges(rr, cc, boxes) for rr in (r0, r1) for cc in (c0, c1)):
            dst.merge_cells(str(rng))
    cols = set()
    for (c0, r0, c1, r1) in boxes:
        cols.update(range(c0, c1 + 1))
    for c in cols:
        dim = src_v.column_dimensions.get(L(c))
        if dim is not None and dim.width:
            dst.column_dimensions[L(c)].width = dim.width
    for k, dim in src_v.row_dimensions.items():
        if dim.height is not None:
            dst.row_dimensions[k].height = dim.height
    if src_v.sheet_properties.tabColor is not None:
        dst.sheet_properties.tabColor = copy(src_v.sheet_properties.tabColor)
    dst.sheet_view.showGridLines = src_v.sheet_view.showGridLines
    report.append((dst.title, src_v.title, ', '.join(ranges), n_vals, n_formula, n_nocache,
                   len(src_v.conditional_formatting._cf_rules) if hasattr(src_v.conditional_formatting, '_cf_rules') else 0,
                   sorted(set(errors))[:8]))


def write_contents(ws):
    hdr = ['Sheet', 'Event / what it configures', 'Label on the calendar', "Server config ('configuration' / root key)",
           'Variants / segmentation']
    ws['A1'] = 'Contents - LiveOps configs (live / base versions only)'
    ws['A1'].font = Font(name=ARIAL, bold=True, size=12)
    ws['A2'] = ('One copy of every config, as it runs today (the base sheets; no _v2 redesign sheets). Values only - no formulas, '
                'no local sims, no data sheets. Cell-by-cell descriptions: HANDOVER.md.')
    ws['A2'].font = Font(name=ARIAL, italic=True, size=9, color='595959')
    fill = PatternFill('solid', fgColor='D9D9D9')
    for j, h in enumerate(hdr):
        c = ws.cell(row=4, column=1 + j, value=h)
        c.font = Font(name=ARIAL, bold=True, size=10)
        c.fill = fill
        c.alignment = Alignment(wrap_text=True, vertical='center')
    for i, (out, src, _r, ev, cal, srv, var) in enumerate(SPEC):
        r = 5 + i
        c = ws.cell(row=r, column=1, value=out)
        c.hyperlink = "#'%s'!A1" % out
        c.font = Font(name=ARIAL, size=10, color='1155CC', underline='single')
        for j, v in enumerate([ev, cal, srv, var]):
            x = ws.cell(row=r, column=2 + j, value=v)
            x.font = Font(name=ARIAL, size=10)
            x.alignment = Alignment(wrap_text=True, vertical='top')
        if i % 2:
            for j in range(5):
                ws.cell(row=r, column=1 + j).fill = PatternFill('solid', fgColor='F3F3F3')
    for k, w in zip('ABCDE', (14, 46, 34, 30, 58)):
        ws.column_dimensions[k].width = w
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.tabColor = 'FFFF0000'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--workbook')
    ap.add_argument('--out', default=OUT)
    a = ap.parse_args()
    src_path = a.workbook or newest_workbook()
    print('source:', src_path.encode('ascii', 'replace').decode())
    wv = openpyxl.load_workbook(src_path, data_only=True)
    wf = openpyxl.load_workbook(src_path)
    wb = openpyxl.Workbook()
    toc = wb.active
    toc.title = 'contents'
    report = []
    for (out, src, ranges, *_rest) in SPEC:
        if src not in wv.sheetnames:
            print('MISSING source sheet', src)
            continue
        ws = wb.create_sheet(out)
        copy_ranges(wv[src], wf[src], ws, ranges, report)
    write_contents(toc)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    wb.save(a.out)
    for r in report:
        print('%-12s <- %-12s %-28s values %5d  formulas->values %4d  (no cached value %d)  CF rules %s  errors %s'
              % (r[0], r[1], r[2][:28], r[3], r[4], r[5], r[6], r[7]))
    print('written', a.out)


if __name__ == '__main__':
    main()
