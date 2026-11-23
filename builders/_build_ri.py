"""Builds display/Ri_v1.xlsx: the config sheet of RIVER RUSH (sheet 'Ri'), a streak race brought back as a NEW
event (D113, 2026-11-19), from the live server config in builders/ri_server_config.json. It replaces the old
'Total levels 2.0 / Variable Reward / Top..5th' layout of the workbook's Ri sheet.

How the event works (design_pdfs/River Rush.md, source_docs/river-rush.md): five players (real or bots) start a
round together; every level won moves the player one stone; a lost level drops them back to the start of the SAME
round (progress lost, new opponents); the first to win the round's 'levels' in a row picks first from its five
reward bundles, the next from the four left, and so on. After the last round the event loops back to the round
marked loopbackPoint (cycleRounds), so it never runs out.

User decisions (2026-11-19): one block per segment (0-9, 10-19, 20-39, 40-99, 100+; 250+ reads 100+, as on HH_v2 /
NS_v2), every block pre-filled with the server ladder; the requirements WILL change (so the sim replays the real
win sequences on any ladder: data_rr_runs); the event length is an input (EventDuration). Bundle pick (D117,
2026-11-23): each finisher takes the most valuable bundle left (item_vals) 3x as often as the next, that one 3x the
one after, etc. - not an input; the probability table is a note on every block's 'Bundle' header.

Layout:
    A1          title
    row 3       'River Rush - Config Panel' bar: groupSize / EventDuration / cycleRounds / Participation override
    row 9       'River Rush - Rounds and Rewards' bar
    then        one block per segment: label row (segment in A), header row, one row per (round, bundle)
                Round | Bundle | Levels Req | Loopback | Coins .. 6-star Dly | ToF_Ticket   (A..Z)
                Levels Req / Loopback are typed on bundle 1 of each round; bundles 2-5 repeat them (grey formulas)
    'SIM PART'  bar, then the AS RAN block (the ladder the data was measured on = the server config; the local sim
                replays it for the 'As ran' columns), the server config fields the sim
                does not read, and the NOTES (hidden rows)
    AI1         the LOCAL SIM: one row per segment at AI6 and one row per round of the 'Rounds of' segment at AI16,
                VALUES written by the menu run EcoGainsSim > Fill River Rush local sim (engine/RiverRush.gs, D115)

Item mapping (checked against the designer's old table on the same sheet: 0 differences over 75 bundles):
HardCoin -> Coins, SeasonPassToken -> SPT, SeasonPassMultiplier2x -> SPT x2 (minutes, D54), Pre-Red / Pre-Chuck /
Pre-Bomb -> Red / Chuck / Bomb, CherryBomb -> Comet, Shuffle, Slingshot, UnlimitedLives -> Unlimited Lives,
UnlimitedBooster1 / 2 / 3 -> Unlimited Red / Chuck / Bomb. An item with no mapping stops the build.

    python builders/_build_ri.py
"""
import json, os, sys
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule
from openpyxl.comments import Comment
from openpyxl.utils import get_column_letter as L

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'ri_server_config.json')
OUT = os.path.join(ROOT, 'display', 'Ri_v1.xlsx')

NAME, SHEET = 'River Rush', 'Ri'
DURATION = 7                       # days, as it ran weekly; the calendar merge decides the length on cal_new
RES_COLS = ['Coins', 'SPT', 'SPT x2', 'Red', 'Chuck', 'Bomb', 'Slingshot', 'Shuffle', 'Comet',
            'Unlimited Lives', 'Unlimited Red', 'Unlimited Chuck', 'Unlimited Bomb', 'COOP Token', 'Avatar',
            '1-star Dly', '2-star Dly', '3-star Dly', '4-star Dly', '5-star Dly', '6-star Dly', 'ToF_Ticket']
KEY_COLS = ['Round', 'Bundle', 'Levels Req', 'Loopback']
COLS = KEY_COLS + RES_COLS                                  # 26 -> A..Z
ITEM_MAP = {'HardCoin': 'Coins', 'SeasonPassToken': 'SPT', 'SeasonPassMultiplier2x': 'SPT x2',
            'Pre-Red': 'Red', 'Pre-Chuck': 'Chuck', 'Pre-Bomb': 'Bomb', 'CherryBomb': 'Comet',
            'Shuffle': 'Shuffle', 'Slingshot': 'Slingshot', 'UnlimitedLives': 'Unlimited Lives',
            'UnlimitedBooster1': 'Unlimited Red', 'UnlimitedBooster2': 'Unlimited Chuck',
            'UnlimitedBooster3': 'Unlimited Bomb'}
SEG_BLOCKS = ['0-9', '10-19', '20-39', '40-99', '100+']    # 250+ reads 100+ (the engine's SEG_PARENT)
ASRAN = 'AS RAN'                                            # the engine's RR_ASRAN_LABEL - keep in step
# the engine's labels (engine/RiverRush.gs RR_LBL_*) - keep in step
LBL_DUR, LBL_CYCLE, LBL_PART = 'EventDuration', 'cycleRounds', 'Participation override (all segments)'
LS = 35                                                     # local sim first column (AI), as on Mic_v2 / Ki_v2

# palette as on Mic_v2 (the user's, 2026-11-11)
F_BAR, F_LBL, F_VAL, F_HDR, F_DATA = 'FF000000', 'FFFFD966', 'FFFFF2CC', 'FFF7CB4D', 'FFEFEFEF'
F_LSHDR, F_ZEBRA, F_POS = 'FFD9D9D9', 'FFF3F3F3', 'FFB7E1CD'
WHITE, GREY = 'FFFFFFFF', 'FF808080'
fill = lambda rgb: PatternFill('solid', fgColor=rgb)
thin = Side(style='thin')
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
AR = lambda sz=11, **k: Font(name='Arial', size=sz, **k)
CAL = lambda sz=11, **k: Font(name='Calibri', size=sz, **k)
WIDTHS = {'A': 24, 'B': 9, 'C': 11, 'D': 10, 'AA': 4, 'AI': 12, 'AJ': 14}


PICK_RATIO = 3          # D117: mirrors RR_PICK_RATIO in engine/RiverRush.gs (not a sheet input)


def pick_matrix(n, places):
    """M[p][r]: chance the finisher at place p+1 takes the (r+1)-th most valuable of n bundles (rrPickMatrix_)."""
    out = [[0.0] * n for _ in range(places)]
    st = {(1 << n) - 1: 1.0} if n else {}
    for p in range(places):
        nx = {}
        for mk, pr in st.items():
            rem = [r for r in range(n) if mk & (1 << r)]
            W = sum(PICK_RATIO ** -j for j in range(len(rem)))
            for j, x in enumerate(rem):
                q = pr * PICK_RATIO ** -j / W
                out[p][x] += q
                k = mk & ~(1 << x)
                nx[k] = nx.get(k, 0) + q
        st = nx
    return out


def pick_note(n, places):
    """Same text as rrPickNote_ (the menu run rewrites it on the live sheet)."""
    M = pick_matrix(n, places)
    lines = ['Bundle choice (D117): each finisher picks from the bundles still left and takes the most valuable one',
             f'(item_vals row 3) {PICK_RATIO}x as often as the next most valuable, that one {PICK_RATIO}x as often as '
             'the one after, etc.', '',
             f'Chance by finishing place (rows) of taking the k-th most valuable of the {n} bundles (columns):', '',
             ' ' * 8 + ''.join(f'#{r + 1}'.rjust(7) for r in range(n))]
    for p, row in enumerate(M):
        lines.append(f'Place {p + 1}'.rjust(8) + ''.join(f'{100 * x:.1f}%'.rjust(7) for x in row))
    lines += ['', '#1 = the most valuable bundle. Equal values: the lower bundle number counts as more valuable.']
    return '\n'.join(lines)


def ladder_from(cfg):
    """[{levels, loop, bundles: [{col: amount}, ...]}] in server order."""
    out = []
    for i, rd in enumerate(cfg['rounds'], 1):
        bundles = []
        for s, cand in enumerate(rd['rewardCandidates'], 1):
            rew = {}
            for it in cand:
                col = ITEM_MAP.get(it['item'])
                if not col:
                    sys.exit(f"round {i} bundle {s}: item '{it['item']}' has no mapping to a sheet column - add it to ITEM_MAP")
                rew[col] = rew.get(col, 0) + it['amount']
            bundles.append(rew)
        out.append({'levels': rd['levels'], 'loop': 1 if rd.get('loopbackPoint') else 0, 'bundles': bundles})
    return out


def main():
    cfg = json.load(open(SRC, encoding='utf-8'))
    lad = ladder_from(cfg)
    nb = max(len(r['bundles']) for r in lad)
    ncol, lastc = len(COLS), L(len(COLS))

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = SHEET
    ws.sheet_view.showGridLines = False
    for c, w in WIDTHS.items():
        ws.column_dimensions[c].width = w

    def bar(r, text, c0=1, c1=ncol):
        for c in range(c0, c1 + 1):
            ws.cell(r, c).fill = fill(F_BAR)
        ws.cell(r, c0, text).font = AR(bold=True, color=WHITE)

    def label(r, text, val, note=None, c=1, nf=None):
        a = ws.cell(r, c, text); a.font = AR(bold=True); a.fill = fill(F_LBL)
        b = ws.cell(r, c + 1, val); b.font = AR(); b.fill = fill(F_VAL); b.alignment = Alignment(horizontal='center')
        if nf:
            b.number_format = nf
        if note:                                             # the user's style: notes in WHITE (select the cell to read)
            ws.cell(r, c + 2, note).font = AR(9, color=WHITE)

    def hidden_note(r, text, bold=False, color=GREY):
        ws.cell(r, 1, text).font = AR(9, bold=bold, color=color)
        ws.row_dimensions[r].hidden = True

    def block(r0, seg_label):
        """label row r0, header r0+1, one row per (round, bundle) from r0+2. Returns the last row."""
        x = ws.cell(r0, 1, seg_label); x.font = AR(bold=True); x.fill = fill(F_LBL)
        for c, h in enumerate(COLS, 1):
            y = ws.cell(r0 + 1, c, h); y.font = AR(bold=True); y.fill = fill(F_HDR); y.border = BORDER
            y.alignment = Alignment(horizontal='center', wrap_text=True)
            if h == 'Bundle':
                y.comment = Comment(pick_note(nb, 5), 'EcoGainsSim', width=520, height=260)
        r = r0 + 2
        for k, rd in enumerate(lad, 1):
            first = r
            for s in range(1, nb + 1):
                rew = rd['bundles'][s - 1] if s <= len(rd['bundles']) else {}
                for c, h in enumerate(COLS, 1):
                    if h == 'Round':
                        v = k
                    elif h == 'Bundle':
                        v = s
                    elif h == 'Levels Req':
                        v = rd['levels'] if s == 1 else f'=C{first}'
                    elif h == 'Loopback':
                        v = rd['loop'] if s == 1 else f'=D{first}'
                    else:
                        v = rew.get(h, 0)
                    z = ws.cell(r, c, v); z.border = BORDER; z.alignment = Alignment(horizontal='center')
                    z.font = AR(bold=(h in ('Levels Req', 'Loopback') and s == 1),
                                color=(GREY if h in ('Levels Req', 'Loopback') and s > 1 else None))
                    if k % 2 == 0:                           # zebra at the round level (5 rows)
                        z.fill = fill(F_ZEBRA)
                r += 1
        last = r - 1
        ws.conditional_formatting.add(f'E{r0 + 2}:{lastc}{last}',
                                      CellIsRule(operator='greaterThan', formula=['0'], fill=fill(F_POS)))
        return last

    ws['A1'] = NAME
    ws['A1'].font = AR(14, bold=True)
    bar(3, f'{NAME} - Config Panel')
    label(4, 'groupSize', cfg['groupSize'], 'players per round, bots included; fixed in the client (design doc Q&A)')
    label(5, LBL_DUR, DURATION, 'days of one instance; the calendar merge sets the length on cal_new, this cell is the '
                                'length the local sim plays (the data covers days 1-7 of the measured instances)')
    label(6, LBL_CYCLE, 1 if cfg['cycleRounds'] else 0,
          '1 = after the last round the event loops back to the round with Loopback 1 (server cycleRounds); 0 = it stops')
    label(7, LBL_PART, None,
          'blank = each segment\'s measured share of active players who join (data_rr_days); a number (e.g. 0.4) '
          'is used for every segment and payer', nf='0.00%')

    bar(9, f'{NAME} - Rounds and Rewards')
    r = 11
    blocks = []
    for seg in SEG_BLOCKS:
        last = block(r, seg)
        blocks.append((seg, r, last))
        r = last + 2                                         # one blank row before the next segment label

    # ---- SIM PART: the as-ran ladder, the server fields, the notes ------------------------------------
    r += 1
    bar(r, 'SIM PART')
    ws.cell(r + 1, 1, 'AS RAN: the server config the data was measured on (the local sim replays it for its '
                      '"As ran" columns). Do not edit.').font = AR(9, color=GREY)
    ar0 = r + 3
    ar_last = block(ar0, ASRAN)
    r = ar_last + 3
    bar(r, 'Server config (not used by the sim)')
    info = [('configuration', cfg['configuration']), ('assetBundle', cfg['assetBundle']),
            ('requiredPlayerLevel', cfg['requiredPlayerLevel']), ('requiredSagaLevel', cfg['requiredSagaLevel']),
            ('groupMaxFillTimeMinutes', cfg['groupMaxFillTimeMinutes']), ('closingTimeMinutes', cfg['closingTimeMinutes']),
            ('optInEnabled', str(cfg['optInEnabled']).upper()), ('botsEnabled', str(cfg['botsEnabled']).upper()),
            ('botDefinitionFile', cfg['botDefinitionFile'])]
    info += [(f'desiredBotCounts {k}', v) for k, v in cfg['desiredBotCounts'].items()]
    for i, (k, v) in enumerate(info, 1):
        label(r + i, k, v)
    r += len(info) + 2
    notes = [
        'NOTES',
        'A round = win "Levels Req" levels in a row. A lost level sends the player back to the start of the same round '
        '(no checkpoint inside a round); rounds already cleared stay cleared. Progress carries over from one day to the '
        'next.',
        'Places: the order in which the five players of a round reach the last stone (real players and bots). The 1st '
        'picks any bundle, the 2nd one of the four left, and so on; the sheet\'s bundle order is not a ranking. Each '
        'finisher takes the most valuable bundle left (item_vals) 3x as often as the next (table: the note on Bundle).',
        'Rounds per player = the real win sequences of the measured instances (data_rr_runs) replayed on this ladder, '
        'day by day, for EventDuration days. The play is held as it was: a ladder edit does not change how much people '
        'play. A shorter event = the first EventDuration days of a measured one.',
        'Places per round as measured (data_rr_places), pooled over rounds for a round the event never ran. '
        'Value = item_vals row 3 (envelopes priced, tickets at ToF_Value).',
        'The old variable rewards on stones (the previous layout, 20 coins) are not in the server config and are gone.',
        'NOT modelled: +5 moves bought to save a round, boosters spent on it, a second player picking the same bundle '
        '(design doc edge case 1).',
    ]
    for i, t in enumerate(notes):
        hidden_note(r + i, t, bold=(i == 0), color='FF000000' if i == 0 else GREY)

    # ---- local sim (AI..): engine/RiverRush.gs ---------------------------------------------------------
    SH = ['Segment', 'Ladder (block)', 'Rounds in the ladder', 'Levels to finish the first pass', 'Levels per loop',
          'Participation (share of active)', 'Participants replayed', 'Levels played (pct)', 'Rounds completed (pct)',
          'Rounds completed (mean)', 'Loop rounds (mean)', 'As ran: replay (pct)', 'As ran: measured (pct)',
          'Coins (mean)', 'SPT (mean)', 'SPT x2 minutes (mean)', 'Boosters (mean)', 'Unlimited minutes (mean)',
          'VALUE per participant (mean)', 'VALUE per participant (pct)', 'VALUE per player online', 'Status']
    SNF = [None, None, '0', '#,##0', '#,##0', '0.00%', '#,##0', '#,##0', '0.0', '0.00', '0.00', '0.0', '0.0',
           '0.0', '0.0', '0.0', '0.00', '0.0', '0.0', '0.0', '0.0', None]
    RH = ['Round', 'Levels Req', 'Loopback', 'Share of participants who clear it', 'Clears per participant (mean)',
          'Place 1', 'Place 2', 'Place 3', 'Place 4', 'Place 5', 'Bundle chosen by', 'Takes bundle 1', 'Takes bundle 2',
          'Takes bundle 3', 'Takes bundle 4', 'Takes bundle 5', 'Value per clear', 'Coins per clear', 'SPT per clear']
    RNF = ['0', '0', '0', '0.00%', '0.00', '0.00%', '0.00%', '0.00%', '0.00%', '0.00%', None,
           '0.00%', '0.00%', '0.00%', '0.00%', '0.00%', '0.0', '0.0', '0.0']
    nseg = 7
    c1 = LS + len(SH) - 1
    bar(1, 'Player Progress (bottom-up) - SIMULATED', LS, c1)
    ctl = [(2, 'Payer', 'PAYER', '"NONPAYER,PAYER"'),
           (3, 'Percentile', 'p50', '"p10,p25,p50,p75,p90,p95,p98"'),
           (4, 'Rounds of', '40-99', '"0-9,10-19,20-39,40-99,100-249,250+"')]
    for rr, lab, val, lst in ctl:
        x = ws.cell(rr, LS, lab); x.font = AR(bold=True); x.fill = fill(F_LBL)
        y = ws.cell(rr, LS + 1, val); y.font = AR(); y.fill = fill(F_VAL); y.alignment = Alignment(horizontal='center')
        dv = DataValidation(type='list', formula1=lst, allow_blank=False)
        ws.add_data_validation(dv); dv.add(f'{L(LS + 1)}{rr}')
    ws.cell(2, LS + 3, 'one instance of EventDuration days; pct = the Percentile cell; mean = per participant; '
                       'value = item_vals row 3').font = AR(9, color=WHITE)
    HR = 6
    for j, h in enumerate(SH):                               # the spill writes the header text; the style is the sheet's
        x = ws.cell(HR, LS + j); x.font = AR(9, bold=True); x.fill = fill(F_LSHDR)
        x.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        for rr in range(HR + 1, HR + 1 + nseg):
            z = ws.cell(rr, LS + j); z.font = CAL(); z.fill = fill(F_DATA); z.alignment = Alignment(horizontal='center')
            if SNF[j]:
                z.number_format = SNF[j]
    # D115: values, written by the menu run EcoGainsSim > Fill River Rush local sim (no custom function: it re-ran on every recalc)
    ws[f'{L(LS)}{HR}'] = 'Run EcoGainsSim > Fill River Rush local sim'

    R0 = HR + nseg + 3                                       # 16: the rounds table
    bar(R0 - 1, 'Rounds of the segment in "Rounds of" - SIMULATED', LS, LS + len(RH) - 1)
    for j, h in enumerate(RH):
        x = ws.cell(R0, LS + j); x.font = AR(9, bold=True); x.fill = fill(F_LSHDR)
        x.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        for rr in range(R0 + 1, R0 + 1 + len(lad)):
            z = ws.cell(rr, LS + j); z.font = CAL(); z.fill = fill(F_DATA); z.alignment = Alignment(horizontal='center')
            if RNF[j]:
                z.number_format = RNF[j]
    ws[f'{L(LS)}{R0}'] = 'Run EcoGainsSim > Fill River Rush local sim'

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    wb.save(OUT)
    tot = sum(r['levels'] for r in lad)
    lb = next((i for i, r in enumerate(lad) if r['loop']), None)
    loop = sum(r['levels'] for r in lad[lb:]) if lb is not None else 0
    print(f'written {OUT}: {SHEET}, {len(lad)} rounds x {nb} bundles, {tot} levels first pass, {loop} per loop '
          f'(from round {lb + 1 if lb is not None else "-"}); blocks ' +
          ', '.join(f'{s} rows {a}-{b}' for s, a, b in blocks) + f'; AS RAN rows {ar0}-{ar_last}; '
          f'local sim {L(LS)}{HR} (segments) and {L(LS)}{R0} (rounds)')
    return lad


if __name__ == '__main__':
    main()
