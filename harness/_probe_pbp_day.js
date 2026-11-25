// D120: one play-by-play day as the sheet view sees it (pbpDay_), printed as text.
//   node harness/_probe_pbp_day.js [--data v3z11] [--cal cal_new] [--day 9] [--seg 20-39] [--payer NONPAYER]
//                                  [--mode Sampled] [--luck p50] [--seed 32] [--noalbum] [--rows 60]
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z11');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const PBP = fs.readFileSync(path.join(__dirname, '..', 'engine', 'EcoGainsSim_PBP.gs'), 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log;
function PROBE(){
  const say = global.__say, arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const a = pbpArgs_(arg('--cal', 'cal_new'), +arg('--day', 9), arg('--seg', '20-39'), arg('--payer', 'NONPAYER'),
                     arg('--mode', 'Sampled'), arg('--luck', 'p50'), +arg('--seed', 32), 0, 0);
  const t0 = Date.now();
  const d = pbpDay_(a, { album: process.argv.indexOf('--noalbum') < 0 });
  say(`${PBP_BUILD} | ${data._meta ? data._meta.source : '?'} | ${a.cal} day ${a.day} ${a.seg} ${a.payer} ${a.sampled ? 'Sampled ' + a.seed : 'Expected'} ${a.luck} | ${Date.now() - t0} ms`);
  say('--- today');
  d.today.forEach(r => say('  ' + r.map(x => String(x).slice(0, 70)).join(' | ')));
  say('--- rows (' + d.rows.length + ')');
  const cell = s => !s ? '.' : (s.max ? s.n + ' done' : s.n + ' ' + pbpNum_(s.done) + '/' + pbpNum_(s.req));
  const keys = PBP_SPEC.goals.filter(G => d.goalsRun[G.key]);
  say('  play lvl res st | ' + keys.map(G => G.title).join(' | ') + ' | value | what happened');
  d.rows.slice(0, +arg('--rows', 60)).forEach(r => say('  ' + [String(r.tag).padEnd(3), String(r.level).padEnd(4), String(r.result).slice(0, 4).padEnd(4), String(r.streak).padEnd(2)].join(' ') +
    ' | ' + keys.map(G => cell(r.goals[G.key]).padEnd(G.title.length)).join(' | ') + ' | ' + String(Math.round(r.value)).padStart(5) + ' | ' + r.text.slice(0, 110) +
    (r.album ? '  [' + r.album[0] + ': ' + r.album[2] + ' new, ' + r.album[3] + ' dupes, ' + r.album[4] + ' stars, ' + r.album[5] + ']' : '')));
  say('--- boards: ' + Object.keys(d.boards).map(k => `${k} ${d.boards[k].place} of ${d.boards[k].size}${d.boards[k].paid ? ' (paid)' : ''}`).join(', '));
  say('--- summary');
  d.summary.forEach(s => say('  ' + s.cat.padEnd(24) + String(Math.round(s.value * 10) / 10).padStart(8) + '  ' + pbpBundle_(s.row)));
  say('--- chart rows: ' + d.plays.length + '; last ' + JSON.stringify(d.plays[d.plays.length - 1]) + '; album days ' + d.albumDays.length);
  if (d.sp) say('--- Season Pass: start ' + pbpNum_(d.sp.start) + ' SPT (tier ' + d.sp.tier0 + '), end ' + pbpNum_(d.sp.points) + ' (tier ' + d.sp.tier + '), ' + pbpNum_(d.sp.perDay) + ' per active day x ' + pbpNum_(d.sp.before) + ' days');
  d.notes.forEach(n => say('NOTE ' + n));
}
eval(PRELUDE + '\n' + PBP + '\n(' + PROBE.toString() + ')();\n');
