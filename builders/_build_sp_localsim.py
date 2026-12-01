"""SP_v2 with the Season Pass local sim (SPLS, 2026-12-01) -> display/SP_v2_LocalSim_v1.xlsx.

SP_v2 copied cell for cell from the newest 'LiveOpsCal_INITIATIVE' workbook (formulas, array formulas, styles, CF;
DUMMYFUNCTION wrappers unwrapped), plus the local sim's frame at AW1:
  AW1          bar 'Player Progress (bottom-up) - Season Pass local sim' (the engine's SPLS_BAR; V2Diff and the SP
               ladder reader stop at a bar starting 'Player Progress (bottom-up)')
  AW2:AX6      inputs - Payer (All / NONPAYER / PAYER), Tier detail of (a segment or ALL), Players per cell, Seed,
               Pass buyer share (blank = data_sp_progress when pulled, else none)
  AZ2:AZ7      status lines (the fill's stamp, which source each row shows, the season, the assumptions)
  AW9 ...      the five tables: where players land by week, tier bands by week, season value, tier detail, how
               this is computed
The tables are VALUES written by the menu run EcoGainsSim > Fill Season Pass local sim (engine/SeasonPassSim.gs).
This builder pre-fills them with the engine's own output on the dump of the same workbook, so the imported sheet
reads right before the first run:
    python harness/_dump_mockdata.py --workbook "<the workbook>" --out harness/_mockdata_v3z13.json
    node harness/_probe_spls.js --data v3z13 --out analysis/out/spls_tables.json
    python builders/_build_sp_localsim.py [--workbook <file>] [--tables analysis/out/spls_tables.json]
"""
import argparse, glob, json, os, sys
import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.comments import Comment
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from _build_rm_sheets import copy_sheet                # the one cell-for-cell copier (unwraps DUMMYFUNCTION)

SHEET = 'SP_v2'
OUT = os.path.join(ROOT, 'display', 'SP_v2_LocalSim_v1.xlsx')
BAR = 'Player Progress (bottom-up) - Season Pass local sim'
BAR_ROW, BAR_COL = 1, 49                               # AW1 (SPLS_DEFAULT in the engine)
WIDTH = 40                                             # SPLS_WIDTH
ARIAL = 'Arial'
BLACK = PatternFill('solid', fgColor='000000')
IN_FILL = PatternFill('solid', fgColor='FFF2CC')
HDR_FILL = PatternFill('solid', fgColor='D9D9D9')
DATA_FILL = PatternFill('solid', fgColor='EFEFEF')
ZEBRA_FILL = PatternFill('solid', fgColor='F7F7F7')
SEGMENTS = ['0-9', '10-19', '20-39', '40-99', '100-249', '250+', 'ALL']
INPUTS = [('Payer', 'All', 'All = NONPAYER + PAYER pooled by players; the Paid track is always priced on payers / pass buyers'),
          ('Tier detail of', '20-39', 'the segment of the TIER DETAIL table (or ALL)'),
          ('Players per cell', 2000, 'simulated players per segment x payer (100 .. 20000); more = smoother, slower'),
          ('Seed', 1, 'the same seed = the same players'),
          ('Pass buyer share', None, 'blank = data_sp_progress (pass_buyers) when pulled, else none; a number = every segment')]


def newest_workbook():
    c = glob.glob(os.path.join(ROOT, 'workbooks', '*LiveOpsCal_INITIATIVE*.xlsx'))
    return max(c, key=os.path.getmtime) if c else None


def font(bold=False, size=10, color='000000', italic=False):
    return Font(name=ARIAL, bold=bold, size=size, color=color, italic=italic)


def write_frame(ws):
    for j in range(WIDTH):
        c = ws.cell(row=BAR_ROW, column=BAR_COL + j)
        c.fill = BLACK
        c.font = font(bold=True, color='FFFFFF')
    ws.cell(row=BAR_ROW, column=BAR_COL, value=BAR)
    for i, (lab, val, note) in enumerate(INPUTS):
        r = BAR_ROW + 1 + i
        a = ws.cell(row=r, column=BAR_COL, value=lab)
        a.font = font(bold=True)
        b = ws.cell(row=r, column=BAR_COL + 1, value=val)
        b.fill, b.font = IN_FILL, font()
        b.alignment = Alignment(horizontal='center')
        if lab == 'Tier detail of':
            b.number_format = '@'                      # '10-19' would read as a date
        if lab == 'Pass buyer share':
            b.number_format = '0.0%'
        b.comment = Comment(note, 'SPLS')
    dv1 = DataValidation(type='list', formula1='"All,NONPAYER,PAYER"', allow_blank=False)
    dv2 = DataValidation(type='list', formula1='"' + ','.join(SEGMENTS) + '"', allow_blank=False)
    ws.add_data_validation(dv1); ws.add_data_validation(dv2)
    dv1.add(ws.cell(row=BAR_ROW + 1, column=BAR_COL + 1))
    dv2.add(ws.cell(row=BAR_ROW + 2, column=BAR_COL + 1))
    ws.column_dimensions[L(BAR_COL)].width = 22
    ws.column_dimensions[L(BAR_COL + 1)].width = 12


def write_status(ws, lines):
    for i, s in enumerate(lines[:6]):
        c = ws.cell(row=BAR_ROW + 1 + i, column=BAR_COL + 3, value=s)
        warn = s.startswith('WARNING') or s.startswith('ASSUMPTION')
        c.font = font(size=9, color=('808080' if i == 0 else ('C00000' if warn else '404040')))


def write_tables(ws, T):
    row = BAR_ROW + T['tablesOffset']                 # the engine: bar row + SPLS_TABLES_OFFSET
    for t in T['tables']:
        rows = t['rows']
        w = max(len(r) for r in rows)
        for j in range(w):
            c = ws.cell(row=row, column=BAR_COL + j)
            c.fill, c.font = BLACK, font(bold=True, color='FFFFFF')
        h = ws.cell(row=row, column=BAR_COL, value=t['title'])
        if t.get('note'):
            h.comment = Comment(t['note'], 'SPLS')
        row += 1
        for i, r in enumerate(rows):
            for j in range(w):
                v = r[j] if j < len(r) else ''
                c = ws.cell(row=row + i, column=BAR_COL + j, value=(None if v == '' else v))
                if t['text']:
                    c.font = font()
                    c.number_format = '@'
                    continue
                if i == 0:
                    c.fill, c.font = HDR_FILL, font(bold=True, size=9)
                    c.alignment = Alignment(wrap_text=True, horizontal='center', vertical='center')
                    c.number_format = '@'
                else:
                    c.fill = DATA_FILL if i % 2 else ZEBRA_FILL
                    c.font = font()
                    c.alignment = Alignment(horizontal='center')
                    nf = (t['nf'] or [])
                    c.number_format = nf[j] if j < len(nf) and nf[j] else 'General'
        row += len(rows) + 1
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--workbook')
    ap.add_argument('--tables', default=os.path.join(ROOT, 'analysis', 'out', 'spls_tables.json'))
    ap.add_argument('--out', default=OUT)
    a = ap.parse_args()
    src_path = a.workbook or newest_workbook()
    print('source:', src_path)
    src = openpyxl.load_workbook(src_path)[SHEET]
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = SHEET
    n = copy_sheet(src, ws, skip=lambda r, c: c >= BAR_COL)   # nothing of the source at AW+ (row 1 ends at AU)
    print('copied', SHEET, src.max_row, 'x', src.max_column, '-', n, 'DUMMYFUNCTION wrappers unwrapped')
    write_frame(ws)
    if os.path.exists(a.tables):
        T = json.load(open(a.tables, encoding='utf-8'))
        if os.path.basename(T.get('source', '')) != os.path.basename(src_path):
            print('WARNING: the tables were computed on', T.get('source'), 'not on', os.path.basename(src_path))
        write_status(ws, ['Pre-filled by builders/_build_sp_localsim.py from ' + T['build'] + ' on ' + T['source'] +
                          ' (' + T['inputs']['payer'] + ', ' + str(T['inputs']['n']) + ' players per cell, seed ' +
                          str(T['inputs']['seed']) + '). Re-run EcoGainsSim > Fill Season Pass local sim in the workbook.']
                     + T['status'])
        end = write_tables(ws, T)
        print('tables:', len(T['tables']), '- last row', end)
    else:
        write_status(ws, ['Not run yet: EcoGainsSim > Fill Season Pass local sim (engine/SeasonPassSim.gs).'])
    ws.sheet_view.showGridLines = False
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    wb.save(a.out)
    print('written', a.out)


if __name__ == '__main__':
    main()
