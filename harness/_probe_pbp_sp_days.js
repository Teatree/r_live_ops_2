const fs = require('fs'); const H = __dirname + '/';
const CARDS = fs.readFileSync(H + '_mock_cards.js', 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const ENG = f => fs.readFileSync(H + '../engine/' + f, 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log;
function TEST(){
  const say = global.__say; _sheetValsCache = {}; Context.reset(); const ctx = Context.get();
  const seg = '20-39', py = 'PAYER', b = ctx.ds.beh(seg, py);
  say('data ' + data._meta.source);
  say('data_seg_beh 20-39 PAYER active days of ' + attDataDays_() + ': mean ' + b.active_days_mean + ' p25 ' + b.active_days_p25 + ' p50 ' + b.active_days_p50 + ' p75 ' + b.active_days_p75 + ' p90 ' + b.active_days_p90 + ' p95 ' + b.active_days_p95 + ' p98 ' + b.active_days_p98 + ' | weekday / weekend rate ' + b.weekday_active_rate + ' / ' + b.weekend_active_rate);
  const N = +(process.argv[process.argv.indexOf('--n') + 1]) || 60, days = [], pts = [];
  for (let s = 1; s <= N; s++){ const d = pbpDay_(pbpArgs_('cal_curr', 28, seg, py, 'Sampled', 'p50', s, 0, 1), { album: true }); days.push(d.sp.before); pts.push(d.sp.start); }
  const srt = days.slice().sort((x, y) => x - y), q = p => srt[Math.min(srt.length - 1, Math.floor(p * srt.length))];
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  say(N + ' seeds, days played before day 28 (of 27): mean ' + mean(days).toFixed(1) + ' p25 ' + q(.25) + ' p50 ' + q(.5) + ' p75 ' + q(.75) + ' p90 ' + q(.9));
  const wd = num(b.weekday_active_rate), we = num(b.weekend_active_rate);
  say('expected from the activity rates: ' + pDaySum_(1, 27, wd, we).toFixed(1) + ' days; from the percentiles scaled 27/' + attDataDays_() + ': p25 ' + (b.active_days_p25 * 27 / attDataDays_()).toFixed(1) + ' p50 ' + (b.active_days_p50 * 27 / attDataDays_()).toFixed(1) + ' p75 ' + (b.active_days_p75 * 27 / attDataDays_()).toFixed(1));
  const tot = sptTotals_(seg, py, ctx);
  say('points at the start of day 28: mean ' + Math.round(mean(pts)) + ' against the cell\'s measured total ' + Math.round(tot.meas) + ' x 27/28; share at tier 30: ' + (pts.filter(x => x >= 3557).length / N * 100).toFixed(0) + '%');
  say('first 20 seeds, days: ' + days.slice(0, 20).join(' '));
}
eval(PRELUDE + '\n' + ENG('EcoGainsSim_PBP.gs') + '\n(' + TEST.toString() + ')();\n');
