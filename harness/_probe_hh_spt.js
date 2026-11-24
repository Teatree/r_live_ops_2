// Hatchling SPT: E (both sides), the measured / simulated row, how the row is priced, data_gains' Hatchling SPT rows.
//   node harness/_probe_hh_spt.js [--data v3z9] [--res SPT]
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z9');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const _log = console.log; console.log = () => {}; global.__say = _log;
function PROBE(){
  const say = global.__say, CAT = 'Hatchling Hideaway', i = process.argv.indexOf('--res'), R = i >= 0 ? process.argv[i + 1] : 'SPT';
  const ctx = Context.get(), ds = ctx.ds;
  say('engine ' + ENGINE_BUILD + '   data: ' + (data._meta ? data._meta.source : '?') + '   resource ' + R);
  say('cal_curr HH instances ' + ((ctx.calCur['Hatchling Hideaway'] || []).length) + ', cal_new ' + ((ctx.calNew['Hatchling Hideaway'] || []).length));
  const g = data['data_gains'].values, h = {}; g[0].forEach((x, j) => h[x] = j);
  say('data_gains Hatchling rows for ' + R + ': ' + g.filter((r, j) => j && /hatch/i.test(String(r[h.category] || r[h.source] || '')) && String(r[h.resource]) === R).length);
  segMembers_(ds).concat(['ALL']).forEach(seg => ['NONPAYER', 'PAYER'].forEach(p => {
    const E = rewardE_(CAT, seg, p, ds), m = measuredRow_(CAT, seg, p, ds), s = resultRow_(CAT, seg, p, ctx);
    say((seg + ' ' + p).padEnd(18) + ' E ' + (E ? num(E.eBase[R]).toFixed(2) + ' -> ' + num(E.eV2[R]).toFixed(2) : 'n/a') +
        '   row ' + num(m[R]).toFixed(2) + ' -> ' + num(s[R]).toFixed(2) + '   coins ' + num(m.HC).toFixed(1) + ' -> ' + num(s.HC).toFixed(1));
  }));
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
