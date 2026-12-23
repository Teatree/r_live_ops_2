// D128: which source's config pays which envelope / ticket on each side, and what the rule does to the row - fast (no card sim).
//   node harness/_probe_zero_cfg.js [--data v3z14] [--res ToF_Ticket] [--all]   (--all: every envelope tier too)
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z14');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const _log = console.log; console.log = () => {}; global.__say = _log;
function PROBE(){
  const say = global.__say, arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const list = process.argv.indexOf('--all') >= 0 ? BOTTOMUP_RES : [arg('--res', TOF_TICKET)];
  const ctx = Context.get();
  say(ENGINE_BUILD);
  Object.keys(LB_R_SPECS).concat(Object.keys(COLL_R_SPECS), ['Rainbow Maker', 'Night Sky']).forEach(cat => list.forEach(r => {
    const segs = segMembers_(ctx.ds), line = [];
    segs.forEach(sg => ['NONPAYER', 'PAYER'].forEach(p => {
      const m = num(ctx.ds.dataRow(cat, sg, p)[r]);
      if (!(m > 0)) return;
      ZERO_CFG_IS_ZERO = false; Context.reset(); const a = num(resultRow_(cat, sg, p, Context.get())[r]);
      ZERO_CFG_IS_ZERO = true; Context.reset(); const b = num(resultRow_(cat, sg, p, Context.get())[r]);
      if (Math.abs(a - b) > 1e-12) line.push(sg + ' ' + p + ' ' + a.toFixed(3) + ' -> ' + b.toFixed(3));
    }));
    const c2 = Context.get();
    say(cat.padEnd(20) + r.padEnd(12) + ' base ' + cfgPays_(cat, r, true, SEG_ALL, c2) + '  redesign ' + cfgPays_(cat, r, false, SEG_ALL, c2) + (line.length ? '   MOVES ' + line.join(' | ') : ''));
  }));
  say(zeroCfgNotes_().join('\n') || 'no notes');
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
