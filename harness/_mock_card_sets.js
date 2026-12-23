// D127 gates: an album with MORE SETS - a 9th set typed the way a designer would (cards in AlbumConfig_v2's CARD
// CATALOG, a row in PackConfig_v2's SET REWARDS), nothing else touched - reaches every view.
//   node harness/_mock_card_sets.js [--data v3z14]
// The fixture is built from the dump's own sheets; no workbook number is frozen.
const fs = require('fs'), path = require('path');
if (process.argv.indexOf('--data') < 0) process.argv.push('--data', 'v3z14');
const CARDS = fs.readFileSync(path.join(__dirname, '_mock_cards.js'), 'utf8');
const PRELUDE = CARDS.slice(0, CARDS.indexOf('// ---------------------------------------------------------------- 1. PackConfig reader'));
const PBPSRC = fs.readFileSync(path.join(__dirname, '..', 'engine', 'EcoGainsSim_PBP.gs'), 'utf8');
const _log = console.log; console.log = () => {}; global.__say = _log;
function GATES(){
  const say0 = global.__say, t00 = Date.now(), say = (m) => say0(m + (/^(PASS|FAIL)/.test(m) ? '  [' + ((Date.now() - t00) / 1000).toFixed(0) + ' s]' : '')); let bad = 0;
  const check = (n, ok, d) => { if (!ok) bad++; say((ok ? 'PASS ' : 'FAIL ') + n + (d !== undefined ? '  - ' + String(d).slice(0, 300) : '')); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const reload = () => { _sheetValsCache = {}; Context.reset(); if (typeof PBPData !== 'undefined') PBPData.reset(); return Context.get(); };
  const sheet = (n) => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);
  const onSide = (base, fn) => { const w = _baseSide; _baseSide = base; try { return fn(); } finally { _baseSide = w; } };
  const load = (base) => onSide(!!base, () => { const cfg = loadPackConfig_(), cat = loadCardCatalog_(cfg, sheet(cardSheet_('AlbumConfig'))); return { cfg, cat }; });
  delete data['album_gains'];                                    // the Col rows run their own seeded batch here
  const snap = {}; ['AlbumConfig', 'AlbumConfig_v2', 'PackConfig', 'PackConfig_v2'].forEach(n => { snap[n] = clone(data[n]); });
  const restore = () => { Object.keys(snap).forEach(n => { data[n] = clone(snap[n]); }); return reload(); };
  const isCard = (r) => /^CARD/i.test(String((r || [])[0] || ''));
  const at = (n, lab) => data[n].values.findIndex(r => String((r || [])[0] || '').trim() === lab);
  const poolSum = (cat) => { const p = cat.buildFreshPool(); return Object.keys(p).reduce((a, k) => a + p[k], 0); };

  restore();
  const A = load(false), B = load(true);
  const nSets = Object.keys(A.cat.cardKeysBySet).length, NEW = nSets + 1, per = A.cfg.cardsPerSet;
  check('S1 the workbook as it is: the pool is the sheet\'s own Qty Count on both sides', [A, B].every(x => Object.keys(x.cfg.qtyByRarity).every(r => x.cat.poolQty[r] === x.cfg.qtyByRarity[r])), nSets + ' sets, ' + A.cat.totalUnique + ' cards, pool ' + poolSum(A.cat));

  // ---- the designer's edit: rows inserted under the last catalog card, one reward row with Coins left blank on purpose
  const R = A.cfg.rarityOrder, mix = Array.from({ length: per }, (_, i) => R[Math.min(R.length - 1, Math.floor(i * R.length / per))]);
  const COMET = (data['PackConfig_v2'].values[at('PackConfig_v2', 'SET REWARDS') + 1] || []).findIndex(x => String(x).trim() === 'Comet');
  const addSet = (o) => {
    o = o || {};
    const v = data['AlbumConfig_v2'].values; let last = -1; v.forEach((r, i) => { if (isCard(r)) last = i; });
    v.splice(last + 1, 0, ...mix.map((rar, i) => ['CARD_' + (900 + i) + '_s' + NEW, o.blankNames ? '' : 'New Isle - Item ' + (i + 1), NEW, 'New Isle', o.blankNames ? '' : rar]));
    if (o.blankNames){ v.push(['New Isle (Set ' + NEW + ')'], ['Card Name', 'Rarity', 'Card ID']); mix.forEach((rar, i) => v.push(['New Isle - Item ' + (i + 1), rar, 'CARD_' + (900 + i) + '_s' + NEW])); }
    if (!o.noReward){
      const p = data['PackConfig_v2'].values, s0 = at('PackConfig_v2', 'SET REWARDS'); let q = s0 + 2; while (/^Set/i.test(String((p[q] || [])[0] || ''))) q++;
      const row = p[q - 1].map(() => ''); row[0] = 'Set ' + NEW; row[COMET] = 40; p.splice(q, 0, row);
    }
    return reload();
  };
  let ctx = addSet();
  const C = load(false), D = load(true);
  const addBy = {}; mix.forEach(r => { addBy[r] = (addBy[r] || 0) + 1; });
  check('S2 set ' + NEW + ' is in the catalog with its cards; the current side (base sheets) is untouched',
        Object.keys(C.cat.cardKeysBySet).length === NEW && C.cat.cardKeysBySet[NEW].length === per && C.cat.totalUnique === A.cat.totalUnique + per &&
        D.cat.totalUnique === B.cat.totalUnique && poolSum(D.cat) === poolSum(B.cat));
  check('S3 the snap pool grew by Copies x the new cards of each rarity, though Qty Count still reads the old count',
        R.every(r => C.cat.poolQty[r] === C.cfg.qtyByRarity[r] + num(C.cfg.copiesByRarity[r]) * num(addBy[r])) && poolSum(C.cat) > poolSum(A.cat),
        'pool ' + poolSum(A.cat) + ' -> ' + poolSum(C.cat));
  check('S4 the reward row counts with its Coins cell blank', !!C.cfg.setRewards.map['Set ' + NEW] && C.cfg.setRewards.map['Set ' + NEW]['Comet'] === 40);

  // ---- the season
  const seg = '40-99', payer = 'PAYER', pre = cardSeasonPre_(seg, payer, ctx), N = 24, seasons = [];
  const play = (x, i) => runOneCardSeason_(seg, payer, 1000 + i * 7919, x.cfg, x.cat, pre);
  let done9 = 0, comet = 0, cards9 = 0, comet0 = 0, okSum = true;
  for (let i = 0; i < N; i++){
    const r = play(C, i); seasons.push(r); const g = colGainsToRow_(r.setRewardGains), g0 = colGainsToRow_(play(A, i).setRewardGains);
    comet += num(g.Comet); comet0 += num(g0.Comet);
    if (r.log.some(l => l.some(c => /New Isle/.test(String(c))))) cards9++;
    if (num(g.Comet) >= 40) done9++;
  }
  check('S5 the season draws the new cards, and completing set ' + NEW + ' pays its reward', cards9 > N / 2 && done9 > 0 && comet >= 40 * done9 && comet > comet0, cards9 + '/' + N + ' seasons drew a new card, ' + done9 + ' completed it, Comet ' + comet0 + ' -> ' + comet);
  // ---- album completion takes all sets
  let badAlb = 0, albs = 0;
  for (let i = 0; i < N; i++){ const r = seasons[i]; if (r.albumIdx > 0){ albs++;
    const seen = {}; r.log.forEach(l => l.forEach(c => { C.cat.catalog.forEach(k => { if (k.setNum === NEW && String(c).indexOf(k.name) >= 0) seen[k.key] = 1; }); })); if (Object.keys(seen).length < per) badAlb++; } }
  check('S6 no album completes without every card of set ' + NEW, badAlb === 0, albs + ' seasons finished album 1');

  // ---- the change summary's rows
  const rowN = resultRow_('Col - Sets', seg, payer, ctx), rowC = measuredRow_('Col - Sets', seg, payer, ctx.ds);
  ctx = restore();
  const rowN0 = resultRow_('Col - Sets', seg, payer, ctx), rowC0 = measuredRow_('Col - Sets', seg, payer, ctx.ds);
  check('S7 Col - Sets on the redesign side carries the new set\'s Comets; CURRENT is unchanged', num(rowN.Comet) > num(rowN0.Comet) && RESOURCES.every(r => num(rowC[r]) === num(rowC0[r])),
        'NEW Comet ' + num(rowN0.Comet).toFixed(2) + ' -> ' + num(rowN.Comet).toFixed(2));

  // ---- Album completion (the menu run's own set-up and players)
  // three cells are enough to see the run take the larger catalog (its own gates are in _mock_album.js)
  const allPerms = cloudPermutations_; cloudPermutations_ = function(){ return allPerms().filter(p => p.payer === 'PAYER').slice(2, 5); };
  const D0 = 28, prob = () => { const prep = albumPrepare_('redesign', 7, D0, {}), r = albumRunPrepared_(prep, 30, 7, D0, {}); return { prep, r }; };
  ctx = addSet(); const P1 = prob(); ctx = restore(); const P0 = prob(); cloudPermutations_ = allPerms;
  const cells = Object.keys(P1.r).filter(k => P1.r[k] && P1.r[k].full), avg = (P, f) => cells.reduce((a, k) => a + P.r[k].full[f], 0) / cells.length;
  check('S8 the Album completion run plays ' + NEW + ' sets: more unique cards to find, album 1 no easier',
        cells.length > 0 && P1.prep.cat.totalUnique === P0.prep.cat.totalUnique + per && avg(P1, 'album1') <= avg(P0, 'album1') + 1e-9,
        cells.length + ' cells, album 1 ' + avg(P0, 'album1').toFixed(4) + ' -> ' + avg(P1, 'album1').toFixed(4) + ', unique ' + avg(P0, 'unique').toFixed(1) + ' -> ' + avg(P1, 'unique').toFixed(1));

  // ---- play-by-play
  ctx = addSet();
  let hit = null, sets = 0;
  for (let sd = 1; sd <= 25 && !hit; sd++){
    const d = pbpDay_(pbpArgs_('cal_new', 9, seg, payer, 'Sampled', 'p50', sd, 0, 0), { album: true });
    sets = d.album.res.resume.state().setsInAlbum;
    if (d.rows.some(r => r.album && /New Isle/.test(String(r.album[1])))) hit = { sd, d };
  }
  check('S9 the play-by-play opens the new cards by name and its album has ' + NEW + ' sets', !!hit && sets === NEW, hit ? 'seed ' + hit.sd : 'no new card in 25 seeds, sets ' + sets);
  const total = hit ? String(hit.d.rows.filter(r => r.album)[0].album[5]).split('/')[1] : '';
  check('S10 ...and counts cards owned out of the larger album', Number(total) === A.cat.totalUnique + per, total);

  // ---- what is said when the sheets disagree
  const noteOf = () => cardNotes_().join(' | ');
  check('S11 the pool re-size is named', /snap pool was sized/.test(noteOf()));
  restore(); addSet({ noReward: true });
  check('S12 a set with cards and no reward row is named, and pays nothing', new RegExp('no SET REWARDS row for set ' + NEW).test(noteOf()));
  restore(); addSet({ blankNames: true });
  { const x = load(false); check('S13 a name / rarity left blank in the catalog is taken from SET DETAIL VIEWS', x.cat.totalUnique === A.cat.totalUnique + per && x.cat.catalog.filter(c => c.setNum === NEW).every((c, i) => c.name === 'New Isle - Item ' + (i + 1) && c.rarity === mix[i])); }
  restore(); { const p = data['PackConfig_v2'].values, s0 = at('PackConfig_v2', 'SNAP POOL'); p[s0 + 2][1] = Number(p[s0 + 2][1]) + 7; reload();
    const x = load(false), r0 = String(p[s0 + 2][0]).trim(); check('S14 a Qty Count typed by hand is used as typed, and named', x.cat.poolQty[r0] === A.cat.poolQty[r0] + 7 && /used as typed/.test(noteOf())); }
  restore(); addSet(); CARD_POOL_FOLLOWS_CATALOG = false;
  { const x = load(false); check('S15 the switch off reads Qty Count as it stands', R.every(r => x.cat.poolQty[r] === x.cfg.qtyByRarity[r])); } CARD_POOL_FOLLOWS_CATALOG = true;
  restore();
  check('S16 the workbook as it is raises no set note', !/no SET REWARDS|snap pool was sized|NOT IN THE GAME/.test(noteOf()), noteOf() || 'none');

  // ---- FEWER cards per set: the row stays, its entry is emptied (one card of every set), and two more sets are added
  const emptyOne = (whole) => {
    const v = data['AlbumConfig_v2'].values, seen = {}, gone = [];
    for (let i = v.findIndex(isCard), end = v.findIndex(r => String((r || [])[0]).trim() === 'SET DETAIL VIEWS'); i < end; i++){
      if (!/^CARD_/i.test(String(v[i][0]))) continue; const s = v[i][2]; if (seen[s]) continue; seen[s] = 1; gone.push(String(v[i][0]).trim());
      if (whole) for (let c = 0; c < 5; c++) v[i][c] = ''; else { v[i][1] = ''; v[i][4] = ''; } }
    v.forEach(r => { if (r && gone.indexOf(String(r[2]).trim()) >= 0){ r[0] = ''; r[1] = ''; if (whole) r[2] = ''; } });   // the detail views are formulas over the catalog
    return gone;
  };
  const expectPool = (x) => R.every(r => x.cat.poolQty[r] === num(x.cfg.copiesByRarity[r]) * x.cat.catalog.filter(c => c.rarity === r).length);
  [false, true].forEach(whole => {
    restore(); const gone = emptyOne(whole); data['PackConfig_v2'].values[at('PackConfig_v2', 'Cards per Set')][1] = per - 1; reload();
    const x = load(false), n = Object.keys(x.cat.cardKeysBySet).map(k => x.cat.cardKeysBySet[k].length), nt = noteOf();
    check('S17 ' + (whole ? 'a row emptied completely' : 'a row that keeps its Card ID with name and rarity emptied') + ': every set needs one card fewer, the pool shrinks with it',
          n.length === nSets && n.every(k => k === per - 1) && x.cat.totalUnique === A.cat.totalUnique - nSets && expectPool(x) && load(true).cat.totalUnique === B.cat.totalUnique &&
          (whole ? !/NOT IN THE GAME/.test(nt) : gone.every(g => nt.indexOf(g) >= 0)), n.join(',') + ', pool ' + poolSum(A.cat) + ' -> ' + poolSum(x.cat));
    let done = 0, done0 = 0; for (let i = 0; i < N; i++){ done += play(x, i).setsCompletedTotal; done0 += play(A, i).setsCompletedTotal; }
    check('S18 ...the season plays it, and sets one card smaller are completed more often', done > done0, N + ' seasons: ' + done0 + ' -> ' + done + ' sets');
  });
  restore(); check('S19 restoring the sheets restores the catalog', load(false).cat.totalUnique === A.cat.totalUnique);
  say('\n' + (bad ? bad + ' FAILED' : 'ALL D127 CHECKS PASSED')); process.exit(bad ? 1 : 0);
}
eval(PRELUDE + '\n' + PBPSRC + '\n(' + GATES.toString() + ')();\n');
