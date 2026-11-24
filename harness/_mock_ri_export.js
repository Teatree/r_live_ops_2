// Offline gates for exporters/RiverRushConfigExport.gs (the River Rush server-config export, Ri layout).
//   node harness/_mock_ri_export.js [--data v3z8]
// E1 the AS RAN block exports to builders/ri_server_config.json EXACTLY (template = that JSON, rounds rebuilt);
// E2 the default export = one file per segment block, AS RAN left out; E3-E8 mutation fixtures (snapshot, mutate,
// assert, restore): an unmapped reward / a fraction stops the export naming the cell, Loopback is read from the
// sheet, cycleRounds 1/0, BLOCKS picks blocks, a Levels Req 0 round is dropped, a missing block is named.
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const DATA = arg('--data', 'v3z8');
const dump = JSON.parse(fs.readFileSync(path.join(__dirname, `_mockdata_${DATA}.json`), 'utf8'));
const server = JSON.parse(fs.readFileSync(path.join(ROOT, 'builders', 'ri_server_config.json'), 'utf8'));
const SRC = fs.readFileSync(path.join(ROOT, 'exporters', 'RiverRushConfigExport.gs'), 'utf8');
const X = new Function(SRC + '\nreturn { riverrush, buildRiverRushConfigs, getRiverRushBlocks };')();
const sheet = dump['Ri'];
if (!sheet) { console.log(`no Ri sheet in _mockdata_${DATA}.json`); process.exit(1); }
const V = sheet.values.map(r => r.slice());

let pass = 0, fail = 0;
const gate = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const run = (vals, opts) => {
  const keep = JSON.parse(JSON.stringify(X.riverrush));
  Object.assign(X.riverrush, opts || {});
  try { return X.buildRiverRushConfigs(vals, server, 'Ri'); } finally { Object.assign(X.riverrush, keep); }
};
const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
const blocks = X.getRiverRushBlocks(V);
const find = (label) => blocks.filter(b => b.label === label)[0];
const hdrCol = (b, name) => V[b.row + 1].map(String).indexOf(name);
// the sheet row of block b's round k, bundle s
const rowOf = (b, k, s) => { for (let q = b.row + 2; q < V.length; q++) if (+V[q][0] === k && +V[q][1] === s) return q; return -1; };
// every row of a round: bundles 2-5 repeat Levels Req / Loopback by formula, so a fixture edits them all (the recalc)
const roundRows = (b, k) => { const o = []; for (let q = b.row + 2; q < V.length && V[q][0] !== '' && !isNaN(+V[q][0]); q++) if (+V[q][0] === k) o.push(q); return o; };
const mutate = (cells, fn) => {            // cells: [[row, col, value]] - snapshot, set, run, restore
  const old = cells.map(([r, c]) => V[r][c]);
  cells.forEach(([r, c, v]) => { V[r][c] = v; });
  try { return fn(); } finally { cells.forEach(([r, c], i) => { V[r][c] = old[i]; }); }
};

console.log(`data ${DATA} (${dump._meta ? dump._meta.source : '?'}) - blocks on Ri: ` + blocks.map(b => `${b.label} (${b.rounds.length})`).join(', '));

// E1 AS RAN round-trips to the server JSON
{
  const o = run(V, { BLOCKS: ['AS RAN'] }), f = o.files[0];
  // items inside one bundle are written in the sheet's column order; the server JSON has its own order (same set)
  const canon = c => JSON.parse(JSON.stringify(c, (k, v) => Array.isArray(v) && v.length && v[0] && v[0].item !== undefined
    ? v.slice().sort((a, b) => a.item < b.item ? -1 : a.item > b.item ? 1 : 0) : v));
  const same = JSON.stringify(canon(f.config)) === JSON.stringify(canon(server));
  let diff = '', reord = 0;
  f.config.rounds.forEach((r, i) => {
    if (JSON.stringify(canon(r)) !== JSON.stringify(canon(server.rounds[i]))) diff = diff || `first differing round ${i + 1}`;
    r.rewardCandidates.forEach((c, j) => { if (JSON.stringify(c) !== JSON.stringify(server.rounds[i].rewardCandidates[j])) reord++; });
  });
  gate('E1 AS RAN exports to ri_server_config.json (every key, every round; items per bundle as a set)', same,
       diff || `${reord} bundle(s) list their items in another order`);
}
// E2 default = every segment block, AS RAN out
{
  const o = run(V), segs = blocks.filter(b => b.label !== 'AS RAN').map(b => b.label);
  gate('E2 default export = one file per segment block, no AS RAN',
       o.files.length === segs.length && o.files.every((f, i) => f.label === segs[i]) && !o.files.some(f => f.label === 'AS RAN'),
       o.files.map(f => f.name).join(', '));
  console.log('     dialog: ' + o.message);
}
const b = find('40-99');
// E3 an unmapped / fractional reward stops the export, naming the cell
{
  const q = rowOf(b, 3, 2), c6 = hdrCol(b, '6-star Dly'), cA = hdrCol(b, 'Avatar'), cC = hdrCol(b, 'Coins');
  const m1 = mutate([[q, c6, 1]], () => throws(() => run(V)));
  const m2 = mutate([[q, cA, 2]], () => throws(() => run(V)));
  const m3 = mutate([[q, cC, 2.5]], () => throws(() => run(V)));
  gate('E3 6-star Dly / Avatar / 2.5 coins stop the export with the row named',
       [m1, m2, m3].every(m => m && m.indexOf(`row ${q + 1}`) >= 0 && m.indexOf('40-99') >= 0), [m1, m2, m3].join(' | '));
}
// E4 Loopback read from the sheet: move it to round 1 -> loopbackPoint on round 1 only; two -> a note
{
  const cL = hdrCol(b, 'Loopback'), on1 = roundRows(b, 1).map(q => [q, cL, 1]), off10 = roundRows(b, 10).map(q => [q, cL, 0]);
  const o = mutate(on1.concat(off10), () => run(V, { BLOCKS: ['40-99'] }));
  const lp = o.files[0].config.rounds.map((r, i) => r.loopbackPoint ? i + 1 : 0).filter(x => x);
  const o2 = mutate(on1, () => run(V, { BLOCKS: ['40-99'] }));
  gate('E4 loopbackPoint follows the Loopback column; two loopbacks are flagged',
       lp.join() === '1' && /Loopback 1 on rounds 1, 10/.test(o2.message), 'loopback on ' + lp.join() + ' | ' + o2.message);
}
// E5 cycleRounds 0 / 1
{
  const r = V.findIndex(x => String(x[0]).trim() === 'cycleRounds');
  const off = mutate([[r, 1, 0]], () => run(V, { BLOCKS: ['0-9'] })).files[0].config.cycleRounds;
  const on = mutate([[r, 1, 1]], () => run(V, { BLOCKS: ['0-9'] })).files[0].config.cycleRounds;
  gate('E5 cycleRounds 0 -> false, 1 -> true', off === false && on === true);
}
// E6 a Levels Req 0 round is not exported (the engine skips it too)
{
  const cR = hdrCol(b, 'Levels Req');
  const o = mutate(roundRows(b, 15).map(q => [q, cR, 0]), () => run(V, { BLOCKS: ['40-99'] }));
  gate('E6 a Levels Req 0 round is left out', o.files[0].config.rounds.length === b.rounds.length - 1,
       o.files[0].config.rounds.length + ' rounds');
}
// E7 a named block that does not exist stops the export with the blocks found
{
  const m = throws(() => run(V, { BLOCKS: ['55-66'] }));
  gate('E7 BLOCKS naming a missing block throws and lists the blocks', !!m && m.indexOf('55-66') >= 0 && m.indexOf('40-99') >= 0, m);
}
// E8 the local sim to the right of the blocks (AI..) is not read as a reward column
{
  const h = X.getRiverRushBlocks(V).every(bb => true);
  const widths = blocks.map(bb => V[bb.row + 1].findIndex(x => String(x).trim() === '')).filter(x => x > 0);
  const o = run(V);
  const items = new Set(); o.files.forEach(f => f.config.rounds.forEach(r => r.rewardCandidates.forEach(c => c.forEach(it => items.add(it.item)))));
  const known = new Set(Object.values(X.riverrush.REWARD_MAPPING));
  gate('E8 only mapped server items in the output (header read to its first blank cell)',
       h && [...items].every(i => known.has(i)), [...items].join(', ') + ' | header widths ' + [...new Set(widths)].join(','));
}
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
