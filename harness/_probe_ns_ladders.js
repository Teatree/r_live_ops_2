// Night Sky's redesign ladders against the base ones they replace, round by round, as the ENGINE reads them
// (nsLadderOn_: per segment block, header-less blocks included): weekend NS_v2 vs NS, weekday NS_v2_weekday vs
// NS_weekday (else NS). Prints every round whose requirement or reward differs.
//   node harness/_probe_ns_ladders.js [--data v3z3]
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z3');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const CUT = '// ---------------------------------------------------------------- 1. PackConfig reader';
const PRELUDE = CARDS.slice(0, CARDS.indexOf(CUT));
const _log = console.log; console.log = () => {}; global.__say = _log;
function PROBE(){
  const say = global.__say, ctx = Context.get();
  const fmt = (rew) => Object.keys(rew || {}).filter(k => num(rew[k])).map(k => k + ' ' + rew[k]).join(', ') || '-';
  segMembers_(ctx.ds).forEach(seg => {
    [['weekend', 'NS', NS_V2_SHEET], ['weekday', (nsBaseWeekdayLadder_(seg) ? NS_WEEKDAY_SHEET : 'NS'), NS_V2_WEEKDAY_SHEET]].forEach(([dt, bs, vs]) => {
      const b = nsLadderOn_(bs, seg), v = nsLadderOn_(vs, seg).length ? nsLadderOn_(vs, seg) : b;
      const n = Math.max(b.length, v.length), lines = [];
      for (let k = 0; k < n; k++){
        const x = b[k], y = v[k];
        const same = x && y && x.req === y.req && JSON.stringify(x.rew) === JSON.stringify(y.rew);
        if (same) continue;
        lines.push('   round ' + (k + 1) + ': ' + (x ? 'req ' + x.req + ' [' + fmt(x.rew) + ']' : '(not in the base)') +
                   '  ->  ' + (y ? 'req ' + y.req + ' [' + fmt(y.rew) + ']' : '(removed)'));
      }
      say(segLabel_(seg, ctx.ds).padEnd(8) + dt.padEnd(8) + vs + ' vs ' + bs + ': ' + (lines.length ? lines.length + ' round(s) differ' : 'identical'));
      lines.forEach(l => say(l));
    });
  });
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
