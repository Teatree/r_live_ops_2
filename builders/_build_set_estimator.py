"""display/Set_Count_Estimator_v1.xlsx - what another number of card sets / cards per set does to: the share of active players
close to an unfinished set, levels per new card, sets completed, album 1 completion.

Sheets: Results (pick a design) | Designs (one row per set; add your own) | Inputs (constants, each with its reason) |
Data (measured per day) | Calc_Now / Calc_New (the same formulas for the two designs) | Check (the sheet against the full card sim).
Sources: the three album CSVs in workbooks/, data_col_daily + data_col_envelopes of a harness dump, and
builders/_set_estimator_sim.json (runs of harness/_probe_set_count.js).
Needs Excel (COM) to store calculated values and to fill Check; without it the formulas still ship, uncalculated.
  python builders/_build_set_estimator.py [--data v3z14]
"""
import csv, glob, json, math, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DUMP = sys.argv[sys.argv.index('--data') + 1] if '--data' in sys.argv else 'v3z14'
OUT = os.path.join(ROOT, 'display', 'Set_Count_Estimator_v1.xlsx')
SIM = json.load(open(os.path.join(ROOT, 'builders', '_set_estimator_sim.json'), encoding='utf8')); RED = SIM.pop('_redesign')
dump = json.load(open(os.path.join(ROOT, 'harness', '_mockdata_%s.json' % DUMP), encoding='utf8'))
NOW, NEW = 'Current: 8 sets of 9', '10 sets of 8'
MAXS, NG, ND = 20, 7, 6                       # sets per design, player groups, days shown
STAR = ['%d★' % i for i in range(1, 7)]

DATA, CALC, INP, HEAD = (PatternFill('solid', fgColor=c) for c in ('CFE2F3', 'E2EFDA', 'FFF2CC', 'D9D9D9'))
thin = Side(style='thin', color='BFBFBF'); BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
wb = Workbook(); wb.remove(wb.active)
def sheet(name, widths):
    ws = wb.create_sheet(name); ws.sheet_view.showGridLines = False
    for i, w in enumerate(widths, 1): ws.column_dimensions[L(i)].width = w
    return ws
def put(ws, ref, v, fill=None, fmt=None, bold=False, wrap=False, size=10, box=None, color=None):
    c = ws[ref]; c.value = v; c.font = Font(name='Arial', size=size, bold=bold, color=color)
    if fill: c.fill = fill
    if fmt: c.number_format = fmt
    if wrap: c.alignment = Alignment(wrap_text=True, vertical='top')
    if box if box is not None else bool(fill): c.border = BOX
    return c
def head(ws, row, col, labels):
    for i, t in enumerate(labels): put(ws, L(col + i) + str(row), t, HEAD, bold=True)

# order fixes the tab order
R = sheet('Results', [44] + [12] * 9); D = sheet('Designs', [36, 6] + [7] * 6 + [8, 8, 3, 36] + [7] * 6 + [14, 8, 11, 11, 13])
I = sheet('Inputs', [38, 13, 11] + [9] * 6 + [90]); T = sheet('Data', [8] + [13] * 14)
C1 = sheet('Calc_Now', [12] + [10] * 100); C2 = sheet('Calc_New', [12] + [10] * 100); K = sheet('Check', [36, 34] + [11] * 9)

# ------------------------------------------------------------------ Designs
put(D, 'A1', 'Album designs - one row per set', bold=True, size=14, box=False)
put(D, 'A2', "Type cards per rarity and the set's skew. To add a design: pick a new name, add its row on the right table and one row per set on the left (any free yellow rows).", box=False)
head(D, 4, 1, ['Design', 'Set'] + STAR + ['Skew', 'Cards']); head(D, 4, 12, ['Design'] + ['Copies ' + s for s in STAR] + ['Cards drawn x', 'Sets', 'Total cards', 'Cards per set', 'Pool copies'])
D0, D1, S0, S1 = 5, 304, 5, 24
COPIES = [5, 5, 4, 4, 3, 2]
lib = [(n, SIM[n]['sets']) for n in SIM] + [('My design', SIM[NEW]['sets'])]
r = D0
for n, sets in lib:
    for i, (mix, w) in enumerate(sets):
        for c, v in enumerate([n, i + 1] + [mix.count(str(q)) for q in range(1, 7)] + [w], 1): put(D, L(c) + str(r), v, INP)
        r += 1
for q in range(r, D1 + 1):
    for c in range(1, 10): put(D, L(c) + str(q), None, INP)
for q in range(D0, D1 + 1): put(D, 'J%d' % q, '=IF(A%d="","",SUM(C%d:H%d))' % (q, q, q), CALC)
for i in range(S0, S1 + 1):
    n = lib[i - S0][0] if i - S0 < len(lib) else None
    for c, v in enumerate([n] + (COPIES + [1] if n else [None] * 7), 12): put(D, L(c) + str(i), v, INP)
    f = {'T': '=IF(L{0}="","",COUNTIFS($A${1}:$A${2},L{0},$J${1}:$J${2},">0"))', 'U': '=IF(L{0}="","",SUMIFS($J${1}:$J${2},$A${1}:$A${2},L{0}))',
         'V': '=IF(L{0}="","",IF(T{0}=0,0,U{0}/T{0}))',
         'W': '=IF(L{0}="","",' + '+'.join('SUMIFS(${c}${{1}}:${c}${{2}},$A${{1}}:$A${{2}},L{{0}})*{k}{{0}}'.format(c=L(3 + q), k=L(13 + q)) for q in range(6)) + ')'}
    for c, t in f.items(): put(D, c + str(i), t.format(i, D0, D1), CALC, '0.0' if c == 'V' else '0')
put(D, 'L26', 'Copies = PackConfig SNAP POOL "Copies": how many of each card are in the pool.', box=False)
put(D, 'L27', '"Cards drawn x": 1 = players draw as many cards as today; 1.1 = 10% more (more or bigger envelopes).', box=False)
put(D, 'L28', 'Skew = PackConfig ALBUM SET SKEW, Album 1: a set with a higher number is drawn more often. At most %d sets per design.' % MAXS, box=False)

# ------------------------------------------------------------------ Inputs
put(I, 'A1', 'Inputs', bold=True, size=14, box=False)
put(I, 'A2', 'Yellow = typed value (change it if you know better). Blue = measured data.', box=False)
head(I, 4, 1, ['Constant', 'Value']); put(I, 'J4', 'Why this number', HEAD, bold=True)
CONST = [
 (5, 'Skew strength', .73, 'FITTED. 1 = the skew counts in full all season. Below 1 because a set drops to weight 1 once it is completed, and because its cards run out of the pool, so the favourite set loses its lead during the season.'),
 (6, 'Draw strength', .44, 'FITTED. Turns "cards drawn" into the chance of owning a card. Fitted together with the next row; neither means much alone.'),
 (7, 'Draw power', 1.27, 'FITTED. Above 1 because cards are drawn WITHOUT replacement: the more a player has drawn, the more likely the next one is new, compared with plain random draws.'),
 (8, 'Rarity flattening', .62, 'FITTED. Below 1 because common cards run out of the pool first, so rare cards come up more often later than the envelope weights alone say.'),
 (9, 'Active-player weighting', .67, 'FITTED. The measured shares are of players ACTIVE that day, who hold more cards than the average album player. 0 = no difference.'),
 (10, 'Album 1 completed today', SIM[NOW]['album1'], 'Full card simulation of the CURRENT season, 500 players per segment x payer cell. The CSVs do not carry this figure.')]
for q, a, v, why in CONST:
    put(I, 'A%d' % q, a, HEAD); put(I, 'B%d' % q, v, INP, '0.0%' if q == 10 else '0.00'); put(I, 'J%d' % q, why, wrap=True)
    I.row_dimensions[q].height = 27
put(I, 'J11', 'FITTED = the values that make this sheet agree best with the full card simulation on 16 designs (8x9, 9x8, 12x6, 10x9 and twelve 10x8). How close it gets: see Check. Only DIFFERENCES between two designs use them; the level is measured.', wrap=True)
I.row_dimensions[11].height = 40
put(I, 'A13', 'Days shown on Results', HEAD)
for i, d in enumerate([1, 3, 7, 14, 21, 28]): put(I, L(2 + i) + '13', d, INP)
put(I, 'J13', 'Any six rising days from 1 to 28. All tables follow.')
head(I, 16, 1, ['Envelope', 'Opened (data)', 'Cards/open'] + STAR)
ev = {}
rows = dump['data_col_envelopes']['values']; hd = [str(x).strip() for x in rows[0]]
MIX = [1198212, 857150, 491484, 344452, 40196]
W = [[.45, .28, .15, .05, 0, 0], [.30, .35, .20, .15, 0, 0], [.20, .30, .40, .20, .10, .025], [.05, .20, .35, .40, .20, .10], [0, .025, .25, .40, .35, .15]]
for i in range(5):
    q = 17 + i; put(I, 'A%d' % q, '%d-star Pack' % (i + 1), HEAD); put(I, 'B%d' % q, MIX[i], DATA, '#,##0'); put(I, 'C%d' % q, i + 2, INP)
    for c in range(6): put(I, L(4 + c) + str(q), W[i][c], INP)
put(I, 'J17', 'Opened = envelopes_total of data_col_envelopes. Only the mix between tiers matters here; it is held at today\'s mix.', wrap=True)
put(I, 'J18', 'Cards/open and the six rarity weights are PackConfig PACK DEFINITIONS. Change them here if you change them there.', wrap=True)
head(I, 24, 1, ['Player group'] + ['p10', 'p25', 'p50', 'p75', 'p90', 'p95', 'p98'])
GW = [.175, .2, .25, .2, .1, .04, .035]; put(I, 'A25', 'Share of players', HEAD)
for i, v in enumerate(GW): put(I, L(2 + i) + '25', v, INP, '0.0%')
put(I, 'J25', 'Every player is counted as the nearest measured percentile of cards drawn: p10 stands for 0-17.5%, p25 for 17.5-37.5%, ... p98 for the top 3.5%. The shares add up to 100%.', wrap=True); I.row_dimensions[25].height = 27

# ------------------------------------------------------------------ Data
put(T, 'A1', 'Measured per album day', bold=True, size=14, box=False)
put(T, 'A2', 'B:F = the album CSVs of 2026-12-23. G:M = data_col_daily, metric "cards" (non-payers and payers weighted by players). N:O = the full simulation of the current season (not in the CSVs). Days 27-28 of G:M continue the last week\'s pace.', box=False)
head(T, 4, 1, ['Day', '<=1 (data)', '<=2 (data)', '<=3 (data)', 'Levels (data)', 'New cards (data)'] + ['Drawn ' + p for p in ('p10', 'p25', 'p50', 'p75', 'p90', 'p95', 'p98')] + ['Sets/player (sim)', '1+ set (sim)'])
rd = lambda p: list(csv.DictReader(open(glob.glob(os.path.join(ROOT, 'workbooks', p))[0], encoding='utf8')))
sh = {(int(x['album_day']), int(''.join(c for c in x['threshold'] if c.isdigit()))): float(x['pct']) for x in rd('share_of_active_participants*')}
lv = {int(x['album_day']): x for x in rd('level_completes_per_new*')}
v = dump['data_col_daily']['values']; h = [str(x).strip() for x in v[0]]; ci = {n: h.index(n) for n in h if n}
seg = ci.get('segment', 0); pay = ci.get('payer_flag', 1); dc = ci.get('day', 2); mc = ci.get('metric', 3); nc = ci.get('players_in_cell', ci.get('players'))
cd = {(x[pay], int(x[dc])): x for x in v[1:] if x[seg] == 'ALL' and x[mc] == 'cards'}
last = max(d for _, d in cd)
for d in range(1, 29):
    q = 4 + d; put(T, 'A%d' % q, d, HEAD)
    for k in (1, 2, 3): put(T, L(1 + k) + str(q), sh[(d, k)], DATA, '0.0%')
    put(T, 'E%d' % q, float(lv[d]['level_completes']), DATA, '#,##0'); put(T, 'F%d' % q, float(lv[d]['new_cards']), DATA, '#,##0')
    for i, p in enumerate(('p10', 'p25', 'p50', 'p75', 'p90', 'p95', 'p98')):
        c = L(7 + i)
        if d <= last:
            a, b = cd[('NONPAYER', d)], cd[('PAYER', d)]; j = ci['actual_' + p]; na, nb = (float(a[nc]), float(b[nc])) if nc is not None else (1, 1)
            put(T, c + str(q), round((float(a[j]) * na + float(b[j]) * nb) / (na + nb), 2), DATA, '0.0')
        else: put(T, c + str(q), '=%s%d+(%s$%d-%s$%d)/7' % (c, q - 1, c, 4 + last, c, 4 + last - 7), CALC, '0.0')
    x = SIM[NOW]['days'][str(d)]; put(T, 'N%d' % q, x[4], DATA, '0.00'); put(T, 'O%d' % q, x[3], DATA, '0.0%')

# ------------------------------------------------------------------ Calc
B0, B1 = 6, 5 + MAXS                         # the set table
E0 = B1 + 8                                  # the envelope block
G0 = E0 + 9                                  # player-group rows
Q0 = G0 + NG * ND + 3                        # per-day results
OFF = [15 + i * (MAXS + 1) for i in range(4)]
def calc(ws, src):
    put(ws, 'A1', 'Design', bold=True); put(ws, 'B1', src, CALC)
    put(ws, 'A2', 'Nothing to type here. 1) chance to own each card, per player group and day  2) from it the chance that a set is complete or 1-3 cards short  3) averages over the players.', box=False)
    head(ws, 5, 1, ['Set'] + STAR + ['Skew', 'Skew used', 'Cards'] + ['Pull ' + s for s in STAR])
    dn = 'Designs!$A$%d:$A$%d' % (D0, D1); ds = 'Designs!$B$%d:$B$%d' % (D0, D1)
    den, flat = B1 + 2, B1 + 4
    for i in range(MAXS):
        q = B0 + i; put(ws, 'A%d' % q, i + 1, HEAD)
        for c in range(7): put(ws, L(2 + c) + str(q), '=SUMIFS(Designs!%s$%d:%s$%d,%s,$B$1,%s,$A%d)' % (L(3 + c), D0, L(3 + c), D1, dn, ds, q), CALC)
        put(ws, 'J%d' % q, '=SUM(B%d:G%d)' % (q, q), CALC); put(ws, 'I%d' % q, '=IF(OR(J%d=0,H%d<=0),0,H%d^Inputs!$B$5)' % (q, q, q), CALC, '0.00')
        for c in range(6):
            b = L(2 + c); put(ws, L(11 + c) + str(q), '=IF(OR(%s%d=0,I%d=0),0.01,I%d*%s$%d/%s$%d)' % (b, q, q, q, b, flat, b, den), CALC, '0.0000')
    put(ws, 'A%d' % den, 'Sum of skew'); put(ws, 'A%d' % (den + 1), 'Rarity share'); put(ws, 'A%d' % flat, 'Share used')
    for c in range(6):
        b = L(2 + c)
        put(ws, b + str(den), '=SUMPRODUCT($I$%d:$I$%d,%s%d:%s%d)' % (B0, B1, b, B0, b, B1), CALC, '0.0')
        put(ws, b + str(den + 1), '=SUMPRODUCT($I$%d:$I$%d,%s%d:%s%d/$H$%d:$H$%d)/SUM($I$%d:$I$%d)' % (E0, E0 + 4, b, E0, b, E0 + 4, E0, E0 + 4, E0, E0 + 4), CALC, '0.0%')
        put(ws, b + str(flat), '=IF({b}{r}=0,0,{b}{r}^Inputs!$B$8)/SUMPRODUCT(($B{r}:$G{r}>0)*($B{r}:$G{r}+($B{r}:$G{r}=0))^Inputs!$B$8)'.format(b=b, r=den + 1), CALC, '0.0%')
    head(ws, E0 - 1, 1, ['Envelope'] + STAR + ['Sum', 'Cards drawn'])
    st = 'Designs!$L$%d:$L$%d' % (S0, S1)
    for i in range(5):
        q = E0 + i; put(ws, 'A%d' % q, '%d-star' % (i + 1), HEAD)
        for c in range(6):
            b = L(2 + c); put(ws, b + str(q), '=Inputs!%s%d*SUM(%s$%d:%s$%d)*INDEX(Designs!%s$%d:%s$%d,MATCH($B$1,%s,0))' % (L(4 + c), 17 + i, b, B0, b, B1, L(13 + c), S0, L(13 + c), S1, st), CALC, '0.0')
        put(ws, 'H%d' % q, '=SUM(B%d:G%d)' % (q, q), CALC, '0.0'); put(ws, 'I%d' % q, '=Inputs!B%d*Inputs!C%d' % (17 + i, 17 + i), CALC, '#,##0')
    head(ws, G0 - 1, 1, ['Day', 'Group', 'Drawn', 'Strength', 'Players', 'Active', 'Sets done', '1+ set', '<=1', '<=2', '<=3', 'Unique', 'Album 1'])
    for o, t in zip(OFF, ('Complete, set ', '<=1 short, set ', '<=2 short, set ', '<=3 short, set ')): head(ws, G0 - 1, o, [t + str(i + 1) for i in range(MAXS)])
    cnt = '$B$%d:$G$%d' % (B0, B1); rate = '$K$%d:$P$%d' % (B0, B1)
    for d in range(ND):
        for g in range(NG):
            q = G0 + d * NG + g
            put(ws, 'A%d' % q, '=Inputs!%s$13' % L(2 + d), CALC); put(ws, 'B%d' % q, '=Inputs!%s$24' % L(2 + g), CALC)
            put(ws, 'C%d' % q, '=INDEX(Data!%s$5:%s$32,MATCH(A%d,Data!$A$5:$A$32,0))*INDEX(Designs!$S$%d:$S$%d,MATCH($B$1,%s,0))' % (L(7 + g), L(7 + g), q, S0, S1, st), CALC, '0.0')
            put(ws, 'D%d' % q, '=Inputs!$B$6*MAX(C%d,0.05)^Inputs!$B$7' % q, CALC, '0.00')
            put(ws, 'E%d' % q, '=Inputs!%s$25' % L(2 + g), CALC, '0.0%'); put(ws, 'F%d' % q, '=E%d*MAX(C%d,0.05)^Inputs!$B$9' % (q, q), CALC, '0.00')
            rng = ['%s%d:%s%d' % (L(o), q, L(o + MAXS - 1), q) for o in OFF]
            put(ws, 'G%d' % q, '=SUM(%s)' % rng[0], CALC, '0.00')
            for c, x in zip('HIJK', rng): put(ws, c + str(q), '=1-EXP(SUMPRODUCT(LN(1-(%s)*0.999999)))' % x, CALC, '0.0%')
            put(ws, 'L%d' % q, '=SUMPRODUCT(%s,1-EXP(-$D%d*%s))' % (cnt, q, rate), CALC, '0.0')
            put(ws, 'M%d' % q, '=EXP(SUMPRODUCT(%s,LN(1-EXP(-$D%d*%s))))' % (cnt, q, rate), CALC, '0.0%')
            for i in range(MAXS):
                n = '$B$%d:$G$%d' % (B0 + i, B0 + i); e = 'EXP(-$D%d*$K$%d:$P$%d)' % (q, B0 + i, B0 + i); x = '(%s/(1-%s))' % (e, e); j = '$J$%d' % (B0 + i)
                p0 = L(OFF[0] + i) + str(q); p1 = L(OFF[1] + i) + str(q); p2 = L(OFF[2] + i) + str(q)
                s1, s2, s3 = ('SUMPRODUCT(%s,%s%s)' % (n, x, '' if k == 1 else '^%d' % k) for k in (1, 2, 3))
                put(ws, p0, '=IF(%s=0,0,EXP(SUMPRODUCT(%s,LN(1-%s))))' % (j, n, e), CALC, '0.0%')
                put(ws, p1, '=IF(%s=0,0,MIN(1,%s*%s))' % (j, p0, s1), CALC, '0.0%')
                put(ws, p2, '=IF(%s=0,0,MIN(1,%s+%s*(%s^2-%s)/2))' % (j, p1, p0, s1, s2), CALC, '0.0%')
                put(ws, L(OFF[3] + i) + str(q), '=IF(%s=0,0,MIN(1,%s+%s*(%s^3-3*%s*%s+2*%s)/6))' % (j, p2, p0, s1, s1, s2, s3), CALC, '0.0%')
    head(ws, Q0 - 1, 1, ['Day', 'Sets done', '1+ set', '<=1', '<=2', '<=3', 'Unique', 'Album 1'])
    for d in range(ND):
        q = Q0 + d; a, b = G0 + d * NG, G0 + d * NG + NG - 1; put(ws, 'A%d' % q, '=Inputs!%s$13' % L(2 + d), CALC)
        for c, s, w, f in (('B', 'G', 'E', '0.00'), ('C', 'H', 'E', '0.0%'), ('D', 'I', 'F', '0.0%'), ('E', 'J', 'F', '0.0%'), ('F', 'K', 'F', '0.0%'), ('G', 'L', 'E', '0.0'), ('H', 'M', 'E', '0.00%')):
            put(ws, c + str(q), '=SUMPRODUCT({w}{a}:{w}{b},{s}{a}:{s}{b})/SUM({w}{a}:{w}{b})'.format(w=w, s=s, a=a, b=b), CALC, f)
calc(C1, '=Results!$B$4'); calc(C2, '=Results!$B$5')

# ------------------------------------------------------------------ Results
put(R, 'A1', 'Card sets: what a different number of sets / cards per set does', bold=True, size=14, box=False)
put(R, 'A2', 'Pick the new design in B5 (or edit "My design" on Designs). Blue = measured or simulated today, green = estimate for the new design.', box=False)
put(R, 'A4', 'Now (the album the data was measured on)', HEAD); put(R, 'B4', NOW, DATA)
put(R, 'A5', 'New design', HEAD, bold=True); put(R, 'B5', NEW, INP, bold=True)
dv = DataValidation(type='list', formula1='$L$8:$L$%d' % (7 + S1 - S0 + 1), allow_blank=False); R.add_data_validation(dv); dv.add('B5')
put(R, 'L7', 'Designs to pick from', HEAD, bold=True); R.column_dimensions['L'].width = 38
for i in range(S0, S1 + 1): put(R, 'L%d' % (8 + i - S0), '=IF(Designs!L%d="","",Designs!L%d)' % (i, i), CALC)
head(R, 7, 1, ['Album', 'Sets', 'Cards/set', 'Cards'] + STAR)
for q, n, cs, fl in ((8, 'Now', 'Calc_Now', DATA), (9, 'New', 'Calc_New', CALC)):
    put(R, 'A%d' % q, n, HEAD)
    put(R, 'B%d' % q, '=COUNTIF(%s!$J$%d:$J$%d,">0")' % (cs, B0, B1), fl); put(R, 'D%d' % q, '=SUM(%s!$J$%d:$J$%d)' % (cs, B0, B1), fl); put(R, 'C%d' % q, '=IF(B%d=0,0,D%d/B%d)' % (q, q, q), fl, '0.0')
    for c in range(6): put(R, L(5 + c) + str(q), '=SUM(%s!%s$%d:%s$%d)' % (cs, L(2 + c), B0, L(2 + c), B1), fl)
days = [L(2 + d) for d in range(ND)]
def look(col, c, row=11): return 'INDEX(Data!$%s$5:$%s$32,MATCH(%s$%d,Data!$A$5:$A$32,0))' % (col, col, c, row)
def lg(x): return 'LN(MAX(0.0001,MIN(0.9999,{0}))/(1-MAX(0.0001,MIN(0.9999,{0}))))'.format(x)
def shift(base, col, d): return '1/(1+EXP(-(%s+%s-%s)))' % (lg(base), lg('Calc_New!$%s$%d' % (col, Q0 + d)), lg('Calc_Now!$%s$%d' % (col, Q0 + d)))
put(R, 'A11', 'Album day', HEAD, bold=True)
for d, c in enumerate(days): put(R, c + '11', '=Inputs!%s13' % c, HEAD, bold=True)
q = 13; KEY = {}
def block(title, base, new, fmt, diff, dfmt, key, basename='Now (data)'):
    global q
    put(R, 'A%d' % q, title, bold=True, box=False); KEY[key] = q + 2
    for i, n in enumerate((basename, 'New (estimate)', 'Change')): put(R, 'A%d' % (q + 1 + i), n, HEAD)
    for d, c in enumerate(days):
        put(R, c + str(q + 1), '=' + base(d, c), DATA, fmt); put(R, c + str(q + 2), '=' + new(d, c, c + str(q + 1)), CALC, fmt)
        put(R, c + str(q + 3), '=' + diff.format(n=c + str(q + 2), b=c + str(q + 1)), CALC, dfmt)
    q += 5
PP = '+0.0" pp";-0.0" pp";0.0" pp"'; PC = '+0%;-0%;0%'
for k, col, mc_ in ((1, 'B', 'D'), (2, 'C', 'E'), (3, 'D', 'F')):
    block('Active players at most %d card%s from completing an unfinished set' % (k, '' if k == 1 else 's'), lambda d, c, col=col: look(col, c), lambda d, c, b, m=mc_: shift(b, m, d), '0.0%', '({n}-{b})*100', PP, 'le%d' % k)
def lev(d, c, whole):
    lo = '0' if d == 0 or whole else days[d - 1] + '$11'
    s = 'SUMIFS(Data!$%s$5:$%s$32,Data!$A$5:$A$32,">"&' + lo + ',Data!$A$5:$A$32,"<="&' + c + '$11)'
    return s % ('E', 'E') + '/' + s % ('F', 'F')
def levn(d, b, whole):
    u = lambda cs: '%s!$G$%d' % (cs, Q0 + d) + ('' if d == 0 or whole else '-%s!$G$%d' % (cs, Q0 + d - 1))
    return '%s*(%s)/(%s)' % (b, u('Calc_Now'), u('Calc_New'))
block('Levels per new card, since the previous day shown', lambda d, c: lev(d, c, False), lambda d, c, b: levn(d, b, False), '0.00', 'IF({b}=0,"",{n}/{b}-1)', PC, 'lvl')
block('Levels per new card, from day 1 to this day', lambda d, c: lev(d, c, True), lambda d, c, b: levn(d, b, True), '0.00', 'IF({b}=0,"",{n}/{b}-1)', PC, 'lvlcum')
block('Sets completed per album player so far (an average, not a share of players)', lambda d, c: look('N', c), lambda d, c, b: '%s*Calc_New!$B$%d/MAX(0.000001,Calc_Now!$B$%d)' % (b, Q0 + d, Q0 + d), '0.00', 'IF({b}=0,"",{n}/{b}-1)', PC, 'sets', 'Now (simulated)')
block('Active players with at least one set completed', lambda d, c: look('O', c), lambda d, c, b: shift(b, 'C', d), '0.0%', '({n}-{b})*100', PP, 'any', 'Now (simulated)')
put(R, 'A%d' % q, 'Album 1 completed by the last day shown', bold=True, box=False)
for i, n in enumerate(('Now (simulated)', 'New (estimate)', 'Change')): put(R, 'A%d' % (q + 1 + i), n, HEAD)
put(R, 'B%d' % (q + 1), '=Inputs!B10', DATA, '0.0%'); put(R, 'B%d' % (q + 2), '=' + shift('B%d' % (q + 1), 'H', ND - 1), CALC, '0.0%'); put(R, 'B%d' % (q + 3), '=(B%d-B%d)*100' % (q + 2, q + 1), CALC, PP)
KEY['alb'] = q + 2; q += 5
put(R, 'A%d' % q, 'How the estimate is made', bold=True, box=False)
for i, t in enumerate((
    'The sheet models both designs the same way and moves TODAY\'S number by the difference between them, so the level is the measured one (simulated where the row says so).',
    'Shares move on the log-odds scale (a share near 0% or 100% moves less). Levels per new card = today\'s x new cards found now / new cards found with the new design.',
    'Playing time and the number of envelopes are held at today\'s level ("Cards drawn x" on Designs changes that). See Check for how far the sheet is from the full simulation.',
    'The Album 1 line is the least certain one. Keep the last day shown at 28 for it: the 5.0% is a day-28 figure.')): put(R, 'A%d' % (q + 1 + i), t, box=False)

# ------------------------------------------------------------------ Check
put(K, 'A1', 'This sheet against the full card simulation', bold=True, size=14, box=False)
put(K, 'A2', 'Both moved to today\'s measured level the same way. "This sheet" = values stored when the file was built, with the constants on Inputs. The full simulation has its own noise of about 2 points.', box=False)
head(K, 4, 1, ['Design', 'Figure', 'Sim day 7', 'Sim day 14', 'Sim day 28', 'Sheet day 7', 'Sheet day 14', 'Sheet day 28', 'Diff 7', 'Diff 14', 'Diff 28'])
sg = lambda y: 1 / (1 + math.exp(-y)); lo = lambda p: math.log(max(1e-4, min(.9999, p)) / (1 - max(1e-4, min(.9999, p))))
FIG = [('le1', 'At most 1 card away', 0), ('le2', 'At most 2 cards away', 1), ('le3', 'At most 3 cards away', 2), ('any', 'At least one set done', 3), ('sets', 'Sets per player', 4), ('lvlcum', 'Levels per new card from day 1', 5), ('alb', 'Album 1', None)]
def full(n, key, i, d):
    s, b = SIM[n], SIM[NOW]
    if key == 'alb': return s['album1'] if d == 28 else None
    a, z = s['days'][str(d)][i], b['days'][str(d)][i]
    if key == 'sets': return a
    if key == 'lvlcum': return sum(float(lv[x]['level_completes']) for x in range(1, d + 1)) / sum(float(lv[x]['new_cards']) for x in range(1, d + 1)) * z / a
    return a if key == 'any' else sg(lo(sh[(d, i + 1)]) + lo(a) - lo(z))
CK = {}; q = 5
for n in SIM:
    if n == NOW: continue
    for key, t, i in FIG:
        put(K, 'A%d' % q, n, HEAD); put(K, 'B%d' % q, t, HEAD); f = '0.00' if key in ('sets', 'lvlcum') else '0.0%'
        for j, d in enumerate((7, 14, 28)):
            x = full(n, key, i, d); c = 'CDE'[j]; put(K, c + str(q), x, DATA, f); put(K, 'FGH'[j] + str(q), None, CALC, f)
            if x is not None: put(K, 'IJK'[j] + str(q), '=%s%d-%s%d' % ('FGH'[j], q, c, q), CALC, f)
        CK[(n, key)] = q; q += 1
q += 1; put(K, 'A%d' % q, 'By segment, full simulation (not modelled by this sheet), day 28', bold=True, box=False); q += 1
head(K, q, 1, ['Design', 'Figure', '0-9', '10-19', '20-39', '40-99', '100-249']); q += 1
for n in SIM:
    for key, t, f in (('sets', 'Sets per player', '0.00'), ('album1', 'Album 1', '0.0%')):
        put(K, 'A%d' % q, n, HEAD); put(K, 'B%d' % q, t, HEAD)
        for j, g in enumerate(('0-9', '10-19', '20-39', '40-99', '100-249')): put(K, L(3 + j) + str(q), SIM[n]['seg'][g][key], DATA, f)
        q += 1
q += 1; put(K, 'A%d' % q, 'Album 1 on the NEW calendar, full simulation, day 28 (it grants more envelopes, so the level is higher)', bold=True, box=False); q += 1
head(K, q, 1, ['Design', 'Figure', '0-9', '10-19', '20-39', '40-99', '100-249', 'All']); q += 1
for n, o in RED.items():
    put(K, 'A%d' % q, n, HEAD, wrap=True); put(K, 'B%d' % q, 'Album 1', HEAD); K.row_dimensions[q].height = 27
    for j, g in enumerate(('0-9', '10-19', '20-39', '40-99', '100-249')): put(K, L(3 + j) + str(q), o['seg'][g]['album1'], DATA, '0.0%')
    put(K, 'H%d' % q, o['album1'], DATA, '0.0%'); q += 1
os.makedirs(os.path.dirname(OUT), exist_ok=True); wb.save(OUT)

# ------------------------------------------------------------------ calculate in Excel, fill Check, look for errors
try:
    import win32com.client
except ImportError:
    print('pywin32 missing: shipped without calculated values'); sys.exit()
xl = win32com.client.DispatchEx('Excel.Application'); xl.Visible = False; xl.DisplayAlerts = False
try:
    b = xl.Workbooks.Open(OUT); rs, ck = b.Worksheets('Results'), b.Worksheets('Check'); tab = {}
    for n in [x[0] for x in lib]:
        rs.Range('B5').Value = n; xl.Calculate(); tab[n] = {k: [rs.Range(c + str(r_)).Value for c in 'BCDEFG'] for k, r_ in KEY.items()}
        for key, _, _ in FIG:
            if (n, key) not in CK: continue
            for j, c in enumerate('DEG'):
                if key == 'alb': 
                    if j == 2: ck.Range('H%d' % CK[(n, key)]).Value = rs.Range('B%d' % KEY['alb']).Value
                else: ck.Range('FGH'[j] + str(CK[(n, key)])).Value = rs.Range(c + str(KEY[key])).Value
    rs.Range('B5').Value = NEW; xl.Calculate(); bad = 0
    for s in b.Worksheets:
        u = s.UsedRange.Value
        bad += sum(1 for row in u for x in row if isinstance(x, int) and x < -2146826200)
    rs.Activate(); b.Save(); b.Close(False)
    json.dump(tab, open(os.path.join(ROOT, 'analysis', 'out', 'set_estimator_values.json'), 'w'), indent=0)
    print('saved', OUT, '| error cells:', bad)
    for n, t in tab.items(): print(n, {k: [None if x is None else round(x, 3) for x in y] for k, y in t.items()})
finally: xl.Quit()
