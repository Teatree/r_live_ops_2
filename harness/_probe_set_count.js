// What more / other card sets do to how close players are to finishing one (2026-12-23 question; no engine change).
//   node harness/_probe_set_count.js [--data v3z14] [--n 100] [--scn base,E2w13,...] [--which current|redesign] [--out f.json]
// Every scenario replays the SAME players (same seeds, same envelopes granted, album players' own attendance, the album
// calibration) on another catalog. Per album day, over the players who play that day: the share with an unfinished set at
// most 1 / 2 / 3 cards short, sets completed so far, new cards per active player; plus album 1 completion.
// Scenario names: <rarity><count>w<skew>, joined by '+', e.g. E2w13 = two easy sets at skew 13. SK:a,b,.. = skew only.
//   E = 4/3/2 cards of 1-2-3 star (as set 1), F = 3/3/2/1 (as set 2), M = 2/2/2/1/1/1 (as set 4), H = 1/1/1/2/2/2 (as set 8)
//   X:<rarities>@<skew>,... = every set written out card by card, e.g. X:11112223@75,11122234@25
//     (@250/13 = skew in album 1 / album 2; ^5,5,4,4,3,2 after the last set = the SNAP POOL's Copies per rarity)
//   e / f = a SIX-card set of 3/2/1 / 2/2/1/1.  S6 = the same 72 cards in 12 sets of 6 (S8, S4 ... likewise)
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z14');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const _rf = fs.readFileSync;
// the core's day record, with the collection state beside it (probe only: the shipped file is not changed)
fs.readFileSync = function(f){ let t = _rf.apply(fs, arguments);
  if (/CardOpenings\.gs$/.test(String(f)) && typeof t === 'string'){ const a = 'dailyCloud.push({ packs: packsOpenedTotal,'; if (t.split(a).length !== 2) throw new Error('hook point moved');
    t = t.replace(a, 'if (global.__dayHook) global.__dayHook(day, playedOn, collection, setsCompletedInAlbum, albumIdx, setsCompletedTotal, totalNew);\n    ' + a); } return t; };
let PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const _log = console.log; console.log = () => {}; global.__say = _log;
function PROBE(){
  const say = global.__say, arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const N = +arg('--n', 100), SEED = 932341729, WHICH = arg('--which', 'current'), names = arg('--scn', 'base').split(';');
  const clone = (x) => JSON.parse(JSON.stringify(x)); Logger.log = () => {};
  delete data[ALBUM_GAINS_SHEET]; delete data[ALBUM_CALIB_SHEET];
  const SUF = WHICH === 'current' ? '' : '_v2', AC = 'AlbumConfig' + SUF, PC = 'PackConfig' + SUF;
  const snap = { a: clone(data[AC]), p: clone(data[PC]) };
  const RAR = { E: [4, 3, 2, 0, 0, 0], F: [3, 3, 2, 1, 0, 0], M: [2, 2, 2, 1, 1, 1], H: [1, 1, 1, 2, 2, 2], e: [3, 2, 1, 0, 0, 0], f: [2, 2, 1, 1, 0, 0] };
  const w2of = (w) => w >= 75 ? 13 : w >= 25 ? 6 : w >= 13 ? 3 : w >= 8 ? 2 : 1;
  const lab = (r) => String((r || [])[0] == null ? '' : r[0]).trim();
  const row = (v, l) => v.findIndex(r => lab(r) === l);
  const build = (name) => {
    data[AC] = clone(snap.a); data[PC] = clone(snap.p);
    const a = data[AC].values, p = data[PC].values, sk = row(p, 'ALBUM SET SKEW');
    const stars = p.slice(row(p, 'RARITY DEFINITIONS') + 2, row(p, 'RARITY DEFINITIONS') + 8).map(r => lab(r));
    let last = -1; a.forEach((r, i) => { if (/^CARD_/.test(lab(r))) last = i; });
    const addCol = (n, w) => { p[sk + 1][n] = 'SET #' + n; p[sk + 2][n] = w; p[sk + 3][n] = w2of(w); };
    const sz = /^S(\d+)$/.exec(name);
    if (sz){
      const Z = +sz[1];
      // the same cards, dealt in their own order into sets of Z; the skew is read at the same place in the album (interpolated)
      const cards = a.filter(r => /^CARD_/.test(lab(r)));
      cards.forEach((r, i) => { r[2] = Math.floor(i / Z) + 1; });
      const W9 = [75, 25, 13, 8, 5, 4, 3, 3], nS = Math.ceil(72 / Z);
      for (let q = 0; q < nS; q++){ const x = q * 7 / (nS - 1), lo = Math.floor(x), hi = Math.min(7, lo + 1); addCol(q + 1, Math.round(Math.exp(Math.log(W9[lo]) * (1 - (x - lo)) + Math.log(W9[hi]) * (x - lo)))); }
      p[row(p, 'Cards per Set')][1] = Z;
    } else if (/^X:/.test(name)){
      // every set written out: X:11112223@75,11122234@25,... = the rarity of each card @ the set's skew
      const first = a.findIndex(r => /^CARD_/.test(lab(r))), sets = name.slice(2).split('^')[0].split(','), cop = (name.split('^')[1] || '').split(',').map(Number), rows = [];
      sets.forEach((x, i) => { const [mix, ww] = x.split('@'), w = ww.split('/'); addCol(i + 1, +w[0]); if (w[1]) p[sk + 3][i + 1] = +w[1]; mix.split('').forEach((c, q) => rows.push(['CARD_' + ((i + 1) * 100 + q) + '_s' + (i + 1), 'S' + (i + 1) + ' card ' + q, i + 1, 'Set ' + (i + 1), stars[+c - 1]])); });
      a.splice(first, last - first + 1, ...rows); p[row(p, 'Cards per Set')][1] = sets[0].split('@')[0].length;
      // Qty Count = Copies x THIS catalog's cards: on the current side the scenario edits AlbumConfig itself, so the engine cannot
      // recognise the old formula's number any more and would play the old pool (it did until 2026-12-23: album 1 read too easy)
      const pq = row(p, 'SNAP POOL') + 2; stars.forEach((st, i) => { if (cop[i] > 0) p[pq + i][2] = cop[i]; p[pq + i][1] = Number(p[pq + i][2]) * rows.filter(r => r[4] === st).length; });
    } else if (/^SK:/.test(name)) name.slice(3).split(',').forEach((w, i) => addCol(i + 1, +w));
    else if (name !== 'base'){
      let k = 8;
      name.split('+').forEach(part => { const m = /^([EFMHef])(\d+)w([\d.]+)$/.exec(part); if (!m) throw new Error('scenario ' + part);
        for (let s = 0; s < +m[2]; s++){ k++; const rows = []; RAR[m[1]].forEach((c, ri) => { for (let q = 0; q < c; q++) rows.push(['CARD_X' + k + '_' + rows.length, 'x', k, 'New ' + k, stars[ri]]); });
          rows.forEach((r, i) => { r[0] = 'CARD_' + (k * 100 + i) + '_s' + k; r[1] = 'New ' + k + ' - ' + i; }); a.splice(last + 1, 0, ...rows); last += rows.length; addCol(k, +m[3]); } });
    }
    _sheetValsCache = {};
    const was = _baseSide; _baseSide = WHICH === 'current';
    try { const cfg = loadPackConfig_(), cat = loadCardCatalog_(cfg, SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AC)); return { cfg, cat }; } finally { _baseSide = was; }
  };
  const all = cloudPermutations_; cloudPermutations_ = () => all().filter(p => p.seg !== '250+');
  const perms = cloudPermutations_(); Context.get();
  const D = albumDataDays_(), meas = albumMeasured_(), ms = albumMeasuredSeason_();
  const prepC = albumPrepare_('current', SEED, D, { calibrate: { meas: meas, nCal: 150 } });
  let prep = prepC;
  if (WHICH !== 'current'){ albumWriteCalib_(SpreadsheetApp.getActiveSpreadsheet(), prepC._calRows, albumFingerprint_(), D, 150, meas._carriedNames); _sheetValsCache = {}; Context.reset(); Context.get(); prep = albumPrepare_('redesign', SEED, D, {}); }
  const out = { which: WHICH, n: N, scn: {} };
  names.forEach(name => {
    const { cfg, cat } = build(name), keys = Object.keys(cat.cardKeysBySet).map(Number);
    const R = {};
    albumInSeason_(WHICH, true, () => { perms.forEach((p, pi) => {
      const w = num((ms[p.label] || {}).players) / N, c = { d: {}, alb: 0, w: num((ms[p.label] || {}).players), act: 0, stars: 0, setGain: 0, cd: {} };
      for (let i = 0; i < N; i++){
        let seen = 0;
        global.__dayHook = (day, on, col, done, idx, sets, uniq) => {
          const o = c.d[day] = c.d[day] || { a: 0, n1: 0, n2: 0, n3: 0, sets: 0, s1: 0, nu: 0, x1: 0, all: 0, uq: 0, setsAll: 0 };
          o.all += w; o.uq += w * uniq; o.setsAll += w * sets; o.nu += w * (uniq - seen); seen = uniq;
          if (!on[day]) return;
          let mn = 99, cl = 0; keys.forEach(s => { if (done[s]) return; let miss = 0; cat.cardKeysBySet[s].forEach(k => { if (col[k] !== true) miss++; }); if (miss < mn) mn = miss; if (miss <= 1) cl++; });
          o.a += w; if (mn <= 1) o.n1 += w; if (mn <= 2) o.n2 += w; if (mn <= 3) o.n3 += w; if (sets > 0) o.s1 += w; o.sets += w * sets; o.x1 += w * cl;
        };
        const r = runOneCardSeason_(p.seg, p.payer, playerSeed_(SEED, pi, i), cfg, cat, prep.pres[pi]);
        if (r.albumIdx >= 1) c.alb++; c.stars += r.starsEarned / N;
      }
      c.alb /= N; R[p.label] = c;
    }); });
    global.__dayHook = null;
    out.scn[name] = { mix: keys.map(s => cat.cardKeysBySet[s].map(k => cat.rarityRank[cat.rarityOf[k]] + 1).join('')), skew: (cfg.albumSetSkew[0] || []), sets: keys.length, cards: cat.totalUnique, cells: R };
  });
  const f = arg('--out', ''); if (f) fs.writeFileSync(f, JSON.stringify(out));
  names.forEach(name => { const x = out.scn[name], days = [1, 3, 7, 14, 21, 28], cells = Object.values(x.cells);
    const s = (d, k) => cells.reduce((a, c) => a + ((c.d[d] || {})[k] || 0), 0), W = cells.reduce((a, c) => a + c.w, 0);
    say(((name.length > 60 ? name.slice(0, 200) + (name.split('^')[1] ? ' ^' + name.split('^')[1] : '') : name) + ' (' + x.sets + ' sets, ' + x.cards + ')').padEnd(30) + ' <=1 ' + days.map(d => (100 * s(d, 'n1') / s(d, 'a')).toFixed(0).padStart(3)).join(' ') + ' | <=2 ' + days.map(d => (100 * s(d, 'n2') / s(d, 'a')).toFixed(0).padStart(3)).join(' ') +
      ' | <=3 ' + days.map(d => (100 * s(d, 'n3') / s(d, 'a')).toFixed(0).padStart(3)).join(' ') + ' | sets/player ' + [7, 14, 28].map(d => (s(d, 'setsAll') / s(d, 'all')).toFixed(2)).join(' ') +
      ' | any set ' + [3, 7, 14, 28].map(d => (100 * s(d, 's1') / s(d, 'a')).toFixed(0)).join(' ') + ' | new cards ' + (s(28, 'uq') / s(28, 'all')).toFixed(1) + ' | album1 ' + (100 * cells.reduce((a, c) => a + c.w * c.alb, 0) / W).toFixed(1) + '% | stars ' + (cells.reduce((a, c) => a + c.w * c.stars, 0) / W).toFixed(0)); });
}
eval(PRELUDE + '\n(' + PROBE.toString() + ')();\n');
