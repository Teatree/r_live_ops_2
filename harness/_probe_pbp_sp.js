const fs = require('fs'), path = require('path');
const H = __dirname + '/';
const CARDS = fs.readFileSync(H + '_mock_cards.js', 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const ENG = f => fs.readFileSync(H + '../engine/' + f, 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log;
function TEST(){
  const say = global.__say;
  _sheetValsCache = {}; Context.reset(); const ctx = Context.get();
  say('data ' + data._meta.source + ' window days ' + windowDays_() + ' span ' + JSON.stringify(ctx.dataSpan || null));
  const seg = '20-39';
  ['NONPAYER', 'PAYER'].forEach(py => {
    const tot = sptTotals_(seg, py, ctx), b = ctx.ds.beh(seg, py), wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate), exp = pDaySum_(1, windowDays_(), wd, we);
    say(`${seg} ${py}: SPT total meas ${Math.round(tot.meas)} sim ${Math.round(tot.sim)} | expected active days in window ${exp.toFixed(2)} (data_seg_beh active_days_mean ${b.active_days_mean}) | per active day ${(tot.meas/exp).toFixed(0)} / ${(tot.sim/exp).toFixed(0)}`);
    const inst = (ctx.calNew['Season Pass'] || []).map(x => JSON.stringify(x)).join(' ');
    say('  cal_new Season Pass: ' + inst.slice(0, 300));
    const m = {}; CATEGORY_ORDER.forEach(c => { const r = measuredRow_(c, seg, py, ctx.ds); if (num(r.SPT) > 20) m[c] = Math.round(num(r.SPT)); }); say('  measured SPT by source: ' + JSON.stringify(m));
  });
  const CAL = (process.argv.indexOf('--cal') >= 0) ? process.argv[process.argv.indexOf('--cal') + 1] : 'cal_new';
  { const sp = spPaidTracks_(), tr = CAL === 'cal_curr' ? sp.base : sp.v2; say(CAL + ' track: tier 10 / 20 / 30 at ' + [9, 19, 29].map(i => tr.cum[i]).join(' / ') + ' SPT'); }
  [7, 13, 20, 28].forEach(day => {
    let line = CAL + ' day ' + String(day).padStart(2) + ' PAYER p50, seeds 1..7: ';
    for (let s = 1; s <= 7; s++){
      const a = pbpArgs_(CAL, day, seg, 'PAYER', 'Sampled', 'p50', s, 0, 1), d = pbpDay_(a, { album: true });
      const row = d.today.find(r => r[0] === 'Season Pass');
      line += (d.sp ? d.sp.tier0 + ' (' + Math.round(d.sp.start) + ', ' + d.sp.before.toFixed(0) + 'd)' : (row ? row[4] : '?')) + ' | ';
    }
    say(line);
  });
}
eval(PRELUDE + '\n' + ENG('EcoGainsSim_PBP.gs') + '\n(' + TEST.toString() + ')();\n');
