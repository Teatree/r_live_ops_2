# Builds display/EcoGainsSim_PlybyPly_v7.xlsx - the FRAME of the play-by-play sheet (D120, 2026-11-25).
#
# The sheet is filled by the menu run EcoGainsSim > Fill play-by-play (engine/EcoGainsSim_PBP.gs): this
# file writes only what does not change with the day - the inputs, the section bars, the ledger's three
# header rows, the conditional formats, the column widths, the CHART DATA block's headers and the six
# charts that read it. Every list (goals, leaderboards, activity colours, column order, bar texts, input
# labels) is PARSED from the engine file - the strict-JSON PBP_SPEC between its two markers, RESOURCES
# and PBP_RES_DISPLAY - so the frame and the fill cannot describe two layouts.
#
#   python builders/_build_pbp_v7.py            -> display/EcoGainsSim_PlybyPly_v7.xlsx
#
# Layout (the fill finds every block by its label, never by a row number):
#   row 1        title | C1 = the fill's stamp (or STALE after an input edit)
#   rows 2-13    Config Panel: eleven inputs (column B), notes in C
#   rows 15-26   Player Profile
#   rows 27-49   Today: goals, leaderboards, session-start claims
#   G2 ->        six charts, two per row, over the four always-on goal blocks of the top band
#   row 50       Play-by-Play bar; rows 51-53 = group / name / column headers; row 54+ = the ledger,
#                then the Session Summary and the notes (all written by the fill)
#   far right    Chart data (rows 2 - 263)
# Supersedes _build_pbp_v6.py (archive/): the v6 sheet was three custom-function spills.
import os, re, json
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.chart import LineChart, BarChart, Reference
from openpyxl.utils import get_column_letter as CL

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
OUT = os.path.join(ROOT, 'display', 'EcoGainsSim_PlybyPly_v7.xlsx')

# ---------------------------------------------------------------- the engine's own lists
PBP = open(os.path.join(ROOT, 'engine', 'EcoGainsSim_PBP.gs'), encoding='utf8').read()
V4 = open(os.path.join(ROOT, 'engine', 'EcoGainsSim_v4.gs'), encoding='utf8').read()
SPEC = json.loads(re.search(r'/\*PBP_SPEC_JSON\*/(.*?)/\*PBP_SPEC_END\*/', PBP, re.S).group(1))
RES = re.findall(r"'([^']+)'", re.search(r'var RESOURCES = \[(.*?)\];', V4, re.S).group(1))
DISPLAY = dict(re.findall(r"'([^']+)':'([^']+)'", re.search(r'var PBP_RES_DISPLAY = \{(.*?)\};', PBP, re.S).group(1)))
MAX_ROWS = int(re.search(r'var PBP_MAX_ROWS = (\d+)', PBP).group(1))
BUILD = re.search(r"var PBP_BUILD = '([^']+)'", PBP).group(1)


def res_name(r):                                   # mirrors pbpResName_
    return DISPLAY.get(r) or re.sub(r'-star Pack$', '-star envelope', r)


# ---------------------------------------------------------------- geometry (mirrors pbpGeom_, 1-based)
P, G, B, A = len(SPEC['playCols']), len(SPEC['goals']), len(SPEC['boards']), len(SPEC['albumCols'])
GOAL0 = P + 1
BOARD0 = GOAL0 + 3 * G
ALBUM0 = BOARD0 + 2 * B
VALUE = ALBUM0 + A
INV0 = VALUE + 1
COLS = INV0 + len(RES) - 1
CHART0 = COLS + 3
CHART_SRC0 = CHART0 + len(SPEC['chartPlay']) + 1
CHART_ALB0 = CHART_SRC0 + len(SPEC['chartSource']) + 1
OPT0 = CHART_ALB0 + len(SPEC['chartAlbum']) + 1    # the bars' SPARKLINE option blocks (written by the fill)
CHART_END = OPT0 + len(SPEC['barOptions']) - 1

R_CFG, R_PROF, R_TODAY, R_LEDGER = 2, 15, 27, 50
R_HDR = R_LEDGER + 1                                # three header rows
R_DATA = R_HDR + 3
R_END = R_DATA + MAX_ROWS + 80                      # ledger + summary + notes
R_CHART = 2                                         # the chart-data bar; header on the next row

F_BAR, F_LABEL, F_INPUT, F_VAL, F_SPILL = 'FF548235', 'FFE2EFDA', 'FFFFF2CC', 'FFF3F3F3', 'FFEFEFEF'


def fill(rgb):
    rgb = rgb.replace('#', '')
    return PatternFill('solid', fgColor=('FF' + rgb) if len(rgb) == 6 else rgb)


bar_f = Font(name='Arial', bold=True, color='FFFFFFFF')
lbl_f = Font(name='Arial', size=9, bold=True)
in_f = Font(name='Arial', size=9)
note_f = Font(name='Arial', size=9, italic=True, color='FF999999')
led_f = Font(name='Arial', size=10)

wb = openpyxl.Workbook()
ws = wb.active
ws.title = 'EcoGainsSim_PlybyPly'
ws.sheet_view.showGridLines = False


def bar(row, text, c0, c1, rgb=F_BAR):
    for c in range(c0, c1 + 1):
        cell = ws.cell(row, c)
        cell.fill = fill(rgb)
        cell.font = bar_f
    ws.cell(row, c0, text)


# ---------------------------------------------------------------- title + inputs
ws.cell(1, 1, 'EcoGainsSim PlybyPly').font = Font(name='Arial', size=14, bold=True)
ws.cell(1, 3, 'Not filled yet. Run menu EcoGainsSim > Fill play-by-play.').font = Font(name='Arial', size=9, color='FF666666')
bar(R_CFG, SPEC['bars']['config'] + '  -  change an input, then run menu EcoGainsSim > Fill play-by-play', 1, P)
INPUTS = [   # label (must START with the engine's input label), default, note
    ('Calendar', 'cal_new',
     'cal_curr = the calendar running today, on the base config sheets; cal_new = the redesign, on the _v2 sheets'),
    ('Day to Simulate', 9,
     'Day of the counted window (day 1 = the first day numbered 1 on cal_new); decides which events run'),
    ('Player Segment', '20-39',
     'Levels completed in the last 7 days. 100+ means 100-249. ALL = one average player on the ladders of the segment their pace falls in'),
    ('Payer', 'NONPAYER',
     'PAYER = has ever spent money (also claims the paid Season Pass track), NONPAYER = never'),
    ('Mode', 'Sampled',
     'Expected = one representative day; Sampled = one random day drawn with Seed'),
    ('Luck (progress + placement)', 'p50',
     'Percentile of event progress at session start and of the leaderboard place: p25 unlucky, p50 typical, p75 lucky'),
    ('Seed', 32,
     'Any whole number: the same seed gives the same day and the same album season (the album uses it in Expected mode too)'),
    ('Levels Played (blank = auto)', None,
     'Number of level attempts today; blank = attempts per active day from data_streaks'),
    ('Starting Saga Level (blank = rnd 100-400)', None,
     'Saga level the player walks in on; sets where the next Saga node is'),
    ('Open envelopes (1 = open, 0 = only count)', 1,
     '1 opens every envelope earned today on its own row (the album); 0 leaves the album out, which makes the run several times faster'),
    ('Hide goals not running (1 = hide)', 0,
     '1 hides the columns of the goals and leaderboards that do not run on this day; 0 keeps every block in place, blank'),
]
assert [x[0] for x in INPUTS] and all(INPUTS[i][0].lower().startswith(SPEC['inputs'][i].lower()) for i in range(len(SPEC['inputs']))), \
    'input labels drifted from PBP_SPEC.inputs'
for i, (label, value, note) in enumerate(INPUTS):
    r = R_CFG + 1 + i
    a = ws.cell(r, 1, label); a.fill = fill(F_LABEL); a.font = lbl_f
    b = ws.cell(r, 2, value); b.fill = fill(F_INPUT); b.font = in_f
    b.alignment = Alignment(horizontal='left')
    ws.cell(r, 3, note).font = note_f
VALID = {'Calendar': '"cal_curr,cal_new"', 'Player Segment': '"0-9,10-19,20-39,40-99,100-249,250+,ALL"',
         'Payer': '"NONPAYER,PAYER"', 'Mode': '"Expected,Sampled"', 'Luck (progress + placement)': '"p25,p50,p75"',
         'Hide goals not running (1 = hide)': '"0,1"', 'Open envelopes (1 = open, 0 = only count)': '"0,1"'}
for i, (label, _, _) in enumerate(INPUTS):
    if label in VALID:
        dv = DataValidation(type='list', formula1=VALID[label], allow_blank=True)
        ws.add_data_validation(dv)
        dv.add(f'B{R_CFG + 1 + i}')

# ---------------------------------------------------------------- profile + today (values come from the fill)
bar(R_PROF, SPEC['bars']['profile'] + ' (what the simulated player looks like)', 1, P)
for r in range(R_PROF + 1, R_TODAY - 1):
    ws.cell(r, 1).fill = fill(F_LABEL); ws.cell(r, 1).font = lbl_f
    ws.cell(r, 2).fill = fill(F_VAL); ws.cell(r, 2).font = in_f
    ws.cell(r, 2).alignment = Alignment(horizontal='left')
    ws.cell(r, 3).font = note_f
bar(R_TODAY, SPEC['bars']['today'] + ': the goals, leaderboards and session-start claims running on this day', 1, P)
for c, name in enumerate(SPEC['todayCols']):
    cell = ws.cell(R_TODAY + 1, 1 + c, name)
    cell.fill = fill(F_LABEL); cell.font = lbl_f
for r in range(R_TODAY + 2, R_LEDGER - 1):
    ws.cell(r, 1).fill = fill(F_LABEL); ws.cell(r, 1).font = lbl_f
    for c in range(2, len(SPEC['todayCols']) + 1):
        ws.cell(r, c).fill = fill(F_SPILL); ws.cell(r, c).font = in_f

# ---------------------------------------------------------------- the ledger: bar + three header rows (mirrors pbpHeader_)
bar(R_LEDGER, SPEC['bars']['ledger'] + ' (one row per play; every further reward or envelope of a play gets its own row)', 1, COLS)
ACT = SPEC['activities']
hdr_f = Font(name='Arial', size=9, bold=True)
hdr_w = Font(name='Arial', size=9, bold=True, color='FFFFFFFF')
for c in range(1, COLS + 1):
    ws.cell(R_HDR, c).fill = fill(F_BAR); ws.cell(R_HDR, c).font = hdr_w
    ws.cell(R_HDR + 1, c).fill = fill('D9EAD3'); ws.cell(R_HDR + 1, c).font = hdr_f
    ws.cell(R_HDR + 2, c).fill = fill(F_LABEL); ws.cell(R_HDR + 2, c).font = hdr_f
for j, name in enumerate(SPEC['playCols']):
    ws.cell(R_HDR + 2, 1 + j, name)
ws.cell(R_HDR, GOAL0, SPEC['groups']['goals'])
ws.cell(R_HDR, BOARD0, SPEC['groups']['boards'])
ws.cell(R_HDR, ALBUM0, SPEC['groups']['album'])
ws.cell(R_HDR, VALUE, SPEC['groups']['inv'])
for j, g in enumerate(SPEC['goals']):
    c, a = GOAL0 + 3 * j, ACT[g['activity']]
    ws.cell(R_HDR + 1, c, g['title']); ws.cell(R_HDR + 1, c + 1, a['label'])
    ws.cell(R_HDR + 2, c, g['n']); ws.cell(R_HDR + 2, c + 1, 'progress'); ws.cell(R_HDR + 2, c + 2, g['unit'])
    for q in range(3):
        ws.cell(R_HDR + 1, c + q).fill = fill(a['color']); ws.cell(R_HDR + 1, c + q).font = hdr_w
for j, b in enumerate(SPEC['boards']):
    c, a = BOARD0 + 2 * j, ACT[b['activity']]
    ws.cell(R_HDR + 1, c, b['title']); ws.cell(R_HDR + 1, c + 1, a['label'])
    ws.cell(R_HDR + 2, c, 'place'); ws.cell(R_HDR + 2, c + 1, 'of')
    for q in range(2):
        ws.cell(R_HDR + 1, c + q).fill = fill(a['color']); ws.cell(R_HDR + 1, c + q).font = hdr_w
ws.cell(R_HDR + 1, ALBUM0, 'Album')
for j, name in enumerate(SPEC['albumCols']):
    ws.cell(R_HDR + 2, ALBUM0 + j, name)
    ws.cell(R_HDR + 1, ALBUM0 + j).fill = fill(ACT['cards']['color']); ws.cell(R_HDR + 1, ALBUM0 + j).font = hdr_w
ws.cell(R_HDR + 1, VALUE, 'Value'); ws.cell(R_HDR + 2, VALUE, 'coins')
for j, r in enumerate(RES):
    ws.cell(R_HDR + 2, INV0 + j, res_name(r))

# data rows: font + number format per column (mirrors pbpFormats_); the row styling is conditional formats
FMT = ['General'] * COLS
FMT[2] = FMT[4] = FMT[5] = '@'
for j in range(G):
    FMT[GOAL0 - 1 + 3 * j] = '0'; FMT[GOAL0 + 1 + 3 * j] = '@'
for j in range(B):
    FMT[BOARD0 + 2 * j] = '@'
FMT[ALBUM0 - 1] = FMT[ALBUM0] = FMT[ALBUM0 + 4] = '@'
FMT[ALBUM0 + 1] = FMT[ALBUM0 + 2] = FMT[ALBUM0 + 3] = '0'
FMT[VALUE - 1] = '#,##0'
for j in range(len(RES)):
    FMT[INV0 - 1 + j] = '#,##0.##'
center = Alignment(horizontal='center')
CENTER_COLS = set([1, 2, 3, 4, 5]) | set(GOAL0 + 3 * j for j in range(G)) | set(GOAL0 + 2 + 3 * j for j in range(G)) \
    | set(BOARD0 + 1 + 2 * j for j in range(B))
for r in range(R_DATA, R_END + 1):
    for c in range(1, COLS + 1):
        cell = ws.cell(r, c)
        cell.font = led_f
        cell.number_format = FMT[c - 1]
        if c in CENTER_COLS:
            cell.alignment = center

# ---------------------------------------------------------------- conditional formats (value-driven styling)
rng_all = f'A{R_DATA}:{CL(COLS)}{R_END}'
rng_play = f'A{R_DATA}:{CL(P)}{R_END}'
r0 = R_DATA


def cf(rng, formula, **kw):
    ws.conditional_formatting.add(rng, FormulaRule(formula=[formula], stopIfTrue=kw.pop('stop', False), **kw))


def bg(rgb):
    rgb = 'FF' + rgb.replace('#', '')
    return PatternFill(start_color=rgb, end_color=rgb, fill_type='solid')


# the Session Summary header and its TOTAL row
cf(rng_all, f'$A{r0}="{SPEC["bars"]["summary"]}"', fill=bg('E2EFDA'), font=Font(bold=True), stop=True)
cf(rng_all, f'$F{r0}="TOTAL"', font=Font(bold=True), fill=bg('F3F3F3'), stop=True)
# session start / day end bands
cf(rng_play, f'OR($A{r0}="S",$A{r0}="E")', fill=bg('D9EAD3'), font=Font(bold=True))
# win / loss
cf(f'C{R_DATA}:C{R_END}', f'$C{r0}="WIN"', font=Font(color='FF38761D', bold=True))
cf(f'C{R_DATA}:C{R_END}', f'$C{r0}="LOSS"', font=Font(color='FFCC0000', bold=True))
cf(f'D{R_DATA}:D{R_END}', f'AND(ISNUMBER($D{r0}),$D{r0}>=5)', font=Font(color='FFB45F06', bold=True))
# a row that carries a reward: the text stands out; an opened envelope: the album cells
cf(f'F{R_DATA}:F{R_END}', f'ISNUMBER(SEARCH("->",$F{r0}))', fill=bg('FFF2CC'))
cf(f'F{R_DATA}:F{R_END}', f'LEFT($F{r0},6)="opened"', fill=bg('FCE5CD'))
cf(f'{CL(ALBUM0)}{R_DATA}:{CL(ALBUM0 + A - 1)}{R_END}', f'${CL(ALBUM0)}{r0}<>""', fill=bg('FCE5CD'))
# a goal that is done
for j in range(G):
    col = CL(GOAL0 + 2 + 3 * j)
    cf(f'{col}{R_DATA}:{col}{R_END}', f'${col}{r0}="done"', font=Font(color='FF38761D', bold=True))

# ---------------------------------------------------------------- chart data block (headers) + the charts
bar(R_CHART, SPEC['bars']['chart'] + ' (written by Fill play-by-play; the charts read this block)', CHART0, CHART_END)
for j, name in enumerate(SPEC['chartPlay']):
    ws.cell(R_CHART + 1, CHART0 + j, name)
for j, name in enumerate(SPEC['chartSource']):
    ws.cell(R_CHART + 1, CHART_SRC0 + j, name)
for j, name in enumerate(SPEC['chartAlbum']):
    ws.cell(R_CHART + 1, CHART_ALB0 + j, name)
for j, name in enumerate(SPEC['barOptions']):
    ws.cell(R_CHART + 1, OPT0 + j, name)
for c in range(CHART0, CHART_END + 1):
    ws.cell(R_CHART + 1, c).font = lbl_f
    if ws.cell(R_CHART + 1, c).value:
        ws.cell(R_CHART + 1, c).fill = fill(F_LABEL)
H = R_CHART + 1                                     # header row of the block
NP, NS, NA = SPEC['chartPlayRows'], SPEC['chartSourceRows'], SPEC['chartAlbumRows']
for r in range(H + 1, H + 1 + NP):
    ws.cell(r, CHART0).number_format = '@'
CW, CHt = 10.4, 7.6                                 # chart size, cm (two fit across four goal blocks)


def series_color(ch, rgb, line=True):
    s = ch.series[-1]
    rgb = rgb.replace('#', '')
    if line:
        s.graphicalProperties.line.solidFill = rgb
        s.graphicalProperties.line.width = 22000
        s.smooth = False
    else:
        s.graphicalProperties.solidFill = rgb
        s.graphicalProperties.line.solidFill = rgb


def play_chart(kind, title, col_offset, rgb, y_title):
    ch = LineChart() if kind == 'line' else BarChart()
    ch.title = title
    ch.width, ch.height = CW, CHt
    ch.legend = None
    ch.y_axis.title = y_title
    ch.x_axis.title = 'play (S = session start, E = day end)'
    ch.add_data(Reference(ws, min_col=CHART0 + col_offset, min_row=H, max_row=H + NP), titles_from_data=True)
    ch.set_categories(Reference(ws, min_col=CHART0, min_row=H + 1, max_row=H + NP))
    series_color(ch, rgb, kind == 'line')
    return ch


# anchors: two charts per row, three rows, over the FIRST FOUR goal blocks of the top band (Saga, Season
# Pass, Album, Night Sky). Those four run every day, so 'Hide goals not running' never hides a column a
# chart is anchored to or sits over - a chart anchored further right slid onto its neighbour when the
# blocks between them were hidden.
anchor_cols = [GOAL0, GOAL0 + 6]
anchor_rows = [R_CFG, R_CFG + 15, R_CFG + 30]
assert all(g['key'] in ('Saga', 'Season Pass', 'Album', 'Daily Night Sky Prize') for g in SPEC['goals'][:4]),     'the charts sit over the first four goal blocks: they must be the always-on ones'
ws.add_chart(play_chart('line', 'Value earned through the day (coins)', 2, ACT['spt']['color'], 'coins'),
             f'{CL(anchor_cols[0])}{anchor_rows[0]}')
ws.add_chart(play_chart('bar', 'Win streak by play', 1, ACT['streak']['color'], 'wins in a row'),
             f'{CL(anchor_cols[1])}{anchor_rows[0]}')
ch3 = play_chart('line', 'Closest goal: % left to the next reward', 6, ACT['wins']['color'], '% of the goal left')
ch3.y_axis.scaling.min = 0
ch3.y_axis.scaling.max = 100
ws.add_chart(ch3, f'{CL(anchor_cols[0])}{anchor_rows[1]}')
ws.add_chart(play_chart('bar', 'Plays since the last reward', 5, ACT['firstTry']['color'], 'plays'),
             f'{CL(anchor_cols[1])}{anchor_rows[1]}')
ch5 = BarChart()
ch5.type = 'bar'
ch5.title = "Where the day's value came from (coins)"
ch5.width, ch5.height = CW, CHt
ch5.legend = None
ch5.add_data(Reference(ws, min_col=CHART_SRC0 + 1, min_row=H, max_row=H + NS), titles_from_data=True)
ch5.set_categories(Reference(ws, min_col=CHART_SRC0, min_row=H + 1, max_row=H + NS))
series_color(ch5, ACT['cards']['color'], False)
ws.add_chart(ch5, f'{CL(anchor_cols[0])}{anchor_rows[2]}')
ch6 = LineChart()
ch6.title = 'Album so far: cards owned and stars by day (last point = today)'
ch6.width, ch6.height = CW, CHt
ch6.x_axis.title = 'day of the season'
ch6.add_data(Reference(ws, min_col=CHART_ALB0 + 1, min_row=H, max_row=H + NA), titles_from_data=True)
series_color(ch6, ACT['cards']['color'])
ch6.add_data(Reference(ws, min_col=CHART_ALB0 + 2, min_row=H, max_row=H + NA), titles_from_data=True)
series_color(ch6, ACT['match']['color'])
ch6.set_categories(Reference(ws, min_col=CHART_ALB0, min_row=H + 1, max_row=H + NA))
ws.add_chart(ch6, f'{CL(anchor_cols[1])}{anchor_rows[2]}')

# ---------------------------------------------------------------- widths
W = {1: 34, 2: 9, 3: 13, 4: 7.5, 5: 13, 6: 74}
for j in range(G):
    W[GOAL0 + 3 * j] = 5.5; W[GOAL0 + 1 + 3 * j] = 13; W[GOAL0 + 2 + 3 * j] = 10.5
for j in range(B):
    W[BOARD0 + 2 * j] = 10; W[BOARD0 + 1 + 2 * j] = 9
for j, w in enumerate([15, 46, 5.5, 10, 6.5, 11]):
    W[ALBUM0 + j] = w
W[VALUE] = 8.5
for j in range(len(RES)):
    W[INV0 + j] = 9
for c in range(CHART0, CHART_END + 1):
    W[c] = 13
for c, w in W.items():
    ws.column_dimensions[CL(c)].width = w
ws.row_dimensions[R_HDR].height = 15

wb.save(OUT)
print('written', OUT)
print(f'  {BUILD}')
print(f'  ledger columns {COLS} (A..{CL(COLS)}): play {P} + goals {G}x3 + boards {B}x2 + album {A} + value + {len(RES)} resources;'
      f' chart data {CL(CHART0)}..{CL(CHART_END)}; ledger rows {R_DATA}..{R_END}')
