"""Builds display/HH_v2_Fixed_v1.xlsx (2026-11-20): the user's own HH_v2 sheet, copied from a workbook cell for cell
(values, styles, conditional formatting, dropdowns, column widths, freeze), with ONLY the formulas that were wrong
rewritten. Nothing is added: no completion table, no notes block. Supersedes _build_hh_localsim.py, whose sheet
carried an extra gate-completion table and a notes block the user does not use.

What is rewritten (everything else is the workbook's own):

  AF:AI on each block's first two gate rows ('tokens earned' avg / p25 / p50 / p75, NONPAYER row then PAYER row)
      WAS  one array formula per row reading data_event_inst!$N$72:$R$83 - fixed rows, no event filter, so a re-pull
           that moves Hatchling Hideaway's rows silently reads another event's balances
      NOW  one cell per statistic: AVERAGEIFS on the column found by its HEADER (avg_final_token_balance,
           final_balance_p25 / p50 / p75), filtered on event 'Hatchling Hideaway', the payer and the block's label
           ('100+' reads 100-249)
  AK6:AT12 local sim ('Player Reach Simulation (per event day)'), gates column of each segment
      WAS  the balance was always avg_final_token_balance (column N) - the Percentile cell AK2 only picked which
           accrual-share column paced the days, and every share column reaches 1 by day 3-4, so p25 / p50 / p75 / Avg
           all gave the same gates by the end of the event
      NOW  balance = the block's own 'tokens earned' cell for AK2 (Avg / p25 / p50 / p75) and AK3 (payer);
           tokens by day d = balance x A(d) / A(L_old), A = data_event_accrual cum_token_share_p50 (the engine's pace,
           the same curve for every player), L_old = HH!B3 (the event length the balance was measured on), capped at
           the full balance; gates = gates of THIS block whose 'cum real token req' (Z) <= tokens
  reward column of each segment
      WAS  MMULT(SEQUENCE(1, m), $B$13:$W$17) for EVERY segment - the 0-9 block's rewards (40-99 at 3 gates showed
           10 coins, its own block pays 15)
      NOW  the first m gate rows of the segment's OWN block
  dropped  AV4:AX9 (a one-ladder Gate | Tiles | Cum tokens helper left from an older build; nothing reads it - Z reads
           the accuracy in AW2, which stays) and a conditional-format rule over AJ17:AZ31 (cells that are empty)

    python builders/_build_hh_v2_fixed.py [--workbook "workbooks/<file>.xlsx"] [--out display/HH_v2_Fixed_v1.xlsx]
"""
import argparse, glob, os, re, sys
import openpyxl
from openpyxl.formatting.formatting import ConditionalFormattingList
from openpyxl.utils import column_index_from_string as CI, get_column_letter as L

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'display', 'HH_v2_Fixed_v1.xlsx')
SHEET, EV = 'HH_v2', 'Hatchling Hideaway'
REW0, REW1 = 'B', 'W'                       # reward columns of a gate row
REQ = 'Z'                                   # cum real token req
TOK = ['AF', 'AG', 'AH', 'AI']              # tokens earned: avg, p25, p50, p75
TOK_HDR = ['avg_final_token_balance', 'final_balance_p25', 'final_balance_p50', 'final_balance_p75']
SIM_ROW0, SIM_ROW1 = 6, 12                  # local sim day rows
PCT_CELL, PAY_CELL = '$AK$2', '$AK$3'
EI, AC = 'data_event_inst', 'data_event_accrual'


def newest_workbook():
    c = [p for p in glob.glob(os.path.join(ROOT, 'workbooks', '*.xlsx')) if 'NS_HH_segs' in os.path.basename(p)]
    return max(c, key=os.path.getmtime) if c else None


def hdr_col(sheet, name):
    return 'INDEX(%s!$A:$Z,0,MATCH("%s",%s!$1:$1,0))' % (sheet, name, sheet)


def blocks(ws):
    """[(label_row, first_gate_row, last_gate_row)] in sheet order: a label in A followed (after an optional header
    row) by 'Gate n' rows."""
    out, r, n = [], 1, ws.max_row
    is_gate = lambda v: isinstance(v, str) and re.match(r'^Gate \d+$', v.strip())
    while r <= n:
        a = ws.cell(r, 1).value
        if isinstance(a, str) and a.strip() and not is_gate(a) and a.strip() != 'Gate number':
            q = r + 1                                   # a header row, or the blank row the other blocks leave there
            if str(ws.cell(q, 1).value or '').strip() in ('Gate number', ''):
                q += 1
            if is_gate(ws.cell(q, 1).value):
                e = q
                while e + 1 <= n and is_gate(ws.cell(e + 1, 1).value):
                    e += 1
                out.append((r, q, e))
                r = e + 1
                continue
        r += 1
    return out


def seg_expr(lab_row):
    return 'IF($A$%d="100+","100-249",$A$%d)' % (lab_row, lab_row)


def tok_formula(lab_row, payer, i):
    return ('=IFERROR(AVERAGEIFS(%s,%s!$A:$A,"%s",%s!$B:$B,"%s",%s!$C:$C,%s),"")'
            % (hdr_col(EI, TOK_HDR[i]), EI, EV, EI, payer, EI, seg_expr(lab_row)))


def gates_formula(r, blk):
    lab, g0, g1 = blk
    share = hdr_col(AC, 'cum_token_share_p50')
    crit = ('%s!$A:$A,"%s",%s!$B:$B,%s,%s!$C:$C,seg' % (AC, EV, AC, PAY_CELL, AC))
    return ('=IF($AJ%d="","",LET(bal,INDEX($%s$%d:$%s$%d,MATCH(%s,{"NONPAYER","PAYER"},0),MATCH(%s,{"Avg","p25","p50","p75"},0)),'
            'seg,%s,sh,%s,'
            'a,IFERROR(AVERAGEIFS(sh,%s,%s!$E:$E,$AJ%d),1),'
            'aL,IFERROR(AVERAGEIFS(sh,%s,%s!$E:$E,HH!$B$3),1),'
            'IF(ISNUMBER(bal),COUNTIF($%s$%d:$%s$%d,"<="&bal*MIN(1,a/aL)),"no data")))'
            % (r, TOK[0], g0, TOK[-1], g0 + 1, PAY_CELL, PCT_CELL, seg_expr(lab), share,
               crit, AC, r, crit, AC, REQ, g0, REQ, g1))


def reward_formula(r, gcol, blk, hdr_row):
    lab, g0, g1 = blk
    return ('=IF($AJ%d="","",IF(N(%s%d)=0,"{}",LET(m,%s%d,blk,$%s$%d:$%s$%d,'
            's,MMULT(--(SEQUENCE(1,ROWS(blk))<=m),blk),'
            '"{"&TEXTJOIN(", ",TRUE,IF(s>0,$%s$%d:$%s$%d&": "&ROUND(s,2),""))&"}")))'
            % (r, gcol, r, gcol, r, REW0, g0, REW1, g1, REW0, hdr_row, REW1, hdr_row))


# ---- an offline emulation of the same formulas, printed so the import can be checked ----------------------------
def emulate(vals, blks, payer, pct):
    ws = vals[SHEET]
    ei = {}
    rows = list(vals[EI].iter_rows(values_only=True))
    h = {v: i for i, v in enumerate(rows[0]) if v}
    for r in rows[1:]:
        if r[h['event_name']] == EV:
            ei[(r[h['payer_flag']], r[h['segment']])] = r
    arows = list(vals[AC].iter_rows(values_only=True))
    ah = {v: i for i, v in enumerate(arows[0]) if v}
    acc = {}
    for r in arows[1:]:
        if r[ah['event_name']] == EV:
            acc.setdefault((r[ah['payer_flag']], r[ah['segment']], int(r[ah['event_day']])), []).append(r[ah['cum_token_share_p50']])
    A = lambda k: (sum(acc[k]) / len(acc[k])) if k in acc else None
    L_old = int(vals['HH']['B3'].value)
    D = int(ws['B3'].value)
    out = {}
    for lab, g0, g1 in blks:
        name = str(ws.cell(lab, 1).value).strip()
        seg = '100-249' if name == '100+' else name
        e = ei.get((payer, seg))
        bal = float(e[h[TOK_HDR[['Avg', 'p25', 'p50', 'p75'].index(pct)]]]) if e else None
        req = [float(ws['%s%d' % (REQ, r)].value) for r in range(g0, g1 + 1)]
        aL = A((payer, seg, L_old)) or 1
        res = []
        for d in range(1, min(D, SIM_ROW1 - SIM_ROW0 + 1) + 1):
            a = A((payer, seg, d))
            a = 1 if a is None else a
            tok = bal * min(1, a / aL) if bal is not None else None
            res.append(sum(1 for x in req if x <= tok + 1e-9) if tok is not None else 'no data')
        out[name] = res
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--workbook', default=None)
    ap.add_argument('--out', default=OUT)
    a = ap.parse_args()
    src = a.workbook or newest_workbook()
    print('reading', os.path.basename(src))
    wb = openpyxl.load_workbook(src)
    vals = openpyxl.load_workbook(src, data_only=True)
    ws = wb[SHEET]
    blks = blocks(ws)
    hdr_row = blks[0][1] - 1
    assert str(ws.cell(hdr_row, 1).value).strip() == 'Gate number', 'no header row above the first block'
    assert ws['%s%d' % (REQ, hdr_row)].value and 'cum' in str(ws['%s%d' % (REQ, hdr_row)].value).lower(), \
        'column %s is not the cumulative requirement' % REQ
    print('blocks:', ', '.join('%s rows %d-%d' % (ws.cell(l, 1).value, g0, g1) for l, g0, g1 in blks))

    # 1. tokens earned, per block (NONPAYER row, PAYER row)
    for lab, g0, g1 in blks:
        for k, payer in enumerate(('NONPAYER', 'PAYER')):
            for i, col in enumerate(TOK):
                ws['%s%d' % (col, g0 + k)] = tok_formula(lab, payer, i)

    # 2. local sim: the gates / reward column pair of each segment, matched on the header text in row 5
    hdr5 = {str(ws.cell(SIM_ROW0 - 1, c).value or '').strip(): c for c in range(CI('AK'), CI('AZ'))}
    for blk in blks:
        name = str(ws.cell(blk[0], 1).value).strip()
        key = (name.rstrip('+') if name.endswith('+') else name) + '_ms'
        gc = hdr5.get(key)
        assert gc, 'no local sim column "%s" for block %s' % (key, name)
        assert str(ws.cell(SIM_ROW0 - 1, gc + 1).value).strip().endswith('_reward')
        gcol, rcol = L(gc), L(gc + 1)
        for r in range(SIM_ROW0, SIM_ROW1 + 1):
            ws['%s%d' % (gcol, r)] = gates_formula(r, blk)
            ws['%s%d' % (rcol, r)] = reward_formula(r, gcol, blk, hdr_row)
        print('  %-6s -> %s / %s, gates %s%d:%s%d, rewards %s%d:%s%d' % (name, gcol, rcol, REQ, blk[1], REQ, blk[2],
                                                                        REW0, blk[1], REW1, blk[2]))

    # 3. drop the unread helper and the empty-range CF rule
    if str(ws['AV4'].value or '').strip() == 'Gate':
        for r in range(4, 10):
            for c in ('AV', 'AW', 'AX'):
                ws['%s%d' % (c, r)].value = None
        print('dropped the unread helper AV4:AX9')
    cf = ConditionalFormattingList()
    for rng, rules in ws.conditional_formatting._cf_rules.items():
        if 'AJ17' in str(rng.sqref):
            print('dropped conditional format', rng.sqref)
            continue
        for rule in rules:
            cf.add(str(rng.sqref), rule)
    ws.conditional_formatting = cf

    for name in [s for s in wb.sheetnames if s != SHEET]:
        del wb[name]
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    wb.save(a.out)
    print('written', a.out)

    # read the file back: every rewritten cell holds the formula written, nothing else on the sheet changed
    back = openpyxl.load_workbook(a.out)[SHEET]
    orig = openpyxl.load_workbook(src)[SHEET]
    own = set()
    for lab, g0, g1 in blks:
        own |= {'%s%d' % (c, g0 + k) for c in TOK for k in (0, 1)}
    for c in range(CI('AK'), CI('AU')):
        own |= {'%s%d' % (L(c), r) for r in range(SIM_ROW0, SIM_ROW1 + 1)}
    own |= {'%s%d' % (c, r) for c in ('AV', 'AW', 'AX') for r in range(4, 10)}
    diff = []
    for row in orig.iter_rows(min_row=1, max_row=max(orig.max_row, back.max_row), max_col=max(orig.max_column, back.max_column)):
        for c in row:
            if c.coordinate in own:
                continue
            v0, v1 = c.value, back[c.coordinate].value
            if getattr(v0, 'text', v0) != getattr(v1, 'text', v1):
                diff.append(c.coordinate)
    print('cells outside the rewritten ones that differ from the source: %d %s' % (len(diff), diff[:10]))
    print('formula lengths: gates %d, reward %d chars' % (len(gates_formula(6, blks[-1])), len(reward_formula(6, 'AS', blks[-1], hdr_row))))

    print('\nexpected gates by day (offline emulation of the same formulas):')
    for payer in ('NONPAYER', 'PAYER'):
        for pct in ('p25', 'p50', 'Avg', 'p75'):
            e = emulate(vals, blks, payer, pct)
            print('  %-8s %-4s ' % (payer, pct) + ' | '.join('%s %s' % (k, '/'.join(str(x) for x in v)) for k, v in e.items()))


if __name__ == '__main__':
    main()
