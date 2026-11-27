# Player Level (level-up rewards) — D122, 2026-11-26

**Status (2026-11-27): still 0.** `LiveOpsCal_INITIATIVE (5)` brought `data_ply_lvl`, `data_ply_lvl_table` and the
`Player Level` source in `data_econ_daily_by_source`, but `data_gains` was NOT re-categorised, and the row waits for
that sheet (`plyExportOn_`). The row's Model key says `waiting for data_gains`; the notes row starts with the reason.

## What the first pull says (D122b, `node harness/_probe_ply_lvl.js`)

| reading (D122) | the data |
|---|---|
| `XP req` is the XP inside each level | confirmed: median XP between two level-ups = the level's requirement, minus carry-over |
| 100 XP per completed level, all XP from levels | confirmed: `xp_from_levels` = `xp_earned` = 100 x `levels_completed` on every row |
| past level 28 the last row repeats | **WRONG.** The requirement keeps growing 52 per level (3,334 + 52 x (L - 28), to ~15,100 at level 256, then ~4,000 flat); the rewards repeat levels 4-28 in a 25-level cycle (265 of 276 levels checked). 28-94% of a cell's players START past level 28 |
| row N is paid when level N is filled | consistent (level 1 pays 20 coins + Chuck; XP between matches row N) |
| the sheet is the game's table | one difference: level 9 (and every repeat of it) pays **Bomb** + Slingshot, the sheet says Chuck + Slingshot. The table's per-grant booster / Unlimited Lives means are 4-8% under the sheet's amounts, and its totals 4-8% under `data_gains`' `Core` totals (coins match to the unit) |

- `start_xp` is 0 on every row: where a player stood inside their level at the start is not measured.
- Replayed vs measured level-ups per player, Variant A: `repeat` (the engine today) +18% .. +100%; the cycle rule from 0 XP
  0% .. -48%; the cycle rule from half a level within 8% in every cell.
- Where the rewards were: all of `Core` bar SPT. The by-source feed's `Player Level` equals `data_gains`' `Core` rows cell for
  cell (8 resources), and the table's level-ups x coins = `Core` coins of both arms to the unit.
- The same pull re-assigned the segments (`data_gains`, the by-source feed and `data_ply_lvl` against `data_seg_beh`) and left
  the previous paste's tail under `data_gains` (82 rows) and the by-source sheet (880): `dataNotes_` names both.

## What it is

Every player has a player level (account / profile level). Completing a match-3 level gives XP;
filling the level's XP requirement levels the player up and pays that level's row (coins, a booster,
sometimes Unlimited Lives minutes). Always on: it never appears on a calendar.

## Decisions on the first pull (user, 2026-11-27)

| question | decision |
|---|---|
| `data_gains` lacks the category | the analyst re-pulls it (`PROMPT_player_level_round2.md`) |
| the rule past level 28 | LEFT at 'the last row repeats' for now. Right for a redesign that only removes coins; wrong for a requirement change or a single-level edit |
| the starting XP the pull does not measure | asked for; spread evenly inside the level until it lands (D123) |
| the segment split | `data_seg_beh`'s; the three re-pulled sheets go back to it |

D123: with `start_xp` 0 on every row, each sampled player is replayed from 8 evenly spaced points inside their starting level
(midpoints of 8 slices of the BASE requirement; the same XP on both ladders); the play-by-play's player starts mid-level.
One row with a `start_xp` above 0 switches it off. Panel label `Start XP when the pull has none` + `0` = replay from 0.
With 'the last row repeats' still in place the replay is +37% .. +125% above the measured level-ups; the notes say so.

## Config sheets: `ply_lvl` (today) / `ply_lvl_v2` (redesign)

Read by header, not by position (`plyLadder_`).

| cell | meaning |
|---|---|
| panel label `Xp per Level` + value | XP one completed match-3 level gives (100 on the sheet, **unverified**) |
| panel label `Levels past the table` + `repeat` / `stop` | optional; what applies above the last row. Missing = `repeat`, named as ASSUMED |
| panel label `Start XP when the pull has none` + `0` | optional (D123); `0` replays every player from 0 XP when the pull has no `start_xp`. Missing = the even spread, named as ASSUMED |
| header `Player level` | the level the row belongs to |
| header `XP req` | XP needed INSIDE that level (not a cumulative total) |
| `Coins` .. `ToF_Ticket` | the reward of one level-up, the usual reward columns (`RES_MAP`) |

`XP incre` is a helper column (the difference between two requirements); nothing reads it.

The table as exported 2026-11-26: 28 levels, requirements 500, 671, 792, then +121 per level to 2,970
at level 21, then +52 to 3,334 at level 28. `ply_lvl_v2` = the same requirements with every coin removed.

## Readings that are assumptions until the analyst answers

1. **`XP req` is per level.** Read as cumulative, the steps are 121 and 52 XP: a level-up per completed
   match-3 level, ~30 coins each. The whole `Core` category of `data_gains` pays 0.48-0.94 coins per
   completed level, which rules that out. Check c of the prompt settles it.
2. **Past level 28 the last row repeats.** The sheet lists nothing above 28. `stop` on the panel pays nothing there.
3. **100 XP per completed level, every XP from completed levels.** `data_ply_lvl` carries `xp_earned`
   and `xp_from_levels` separately so that other XP sources stay fixed when `Xp per Level` is edited.
4. **Row N is paid when level N is filled** (the player leaves it), a new player starts on level 1.

## Where the rewards are today (the double-count rule)

The level-up grants are inside another `data_gains` category today: most likely `Core`
(`PlayerLevelUpChest` in the May 2026 queries, `player_level_up` in the A/B exports), possibly `Other`.
User rule: never shown twice. So `plyExportOn_` keeps the row at 0 on both sides until the export has
the category, and `ply_lvl_v2` edits show nowhere until then.

## Data

| sheet | role |
|---|---|
| `data_gains` | new category `Player Level`; the category that held the grants goes down by the same amounts |
| `data_econ_daily_by_source` | new source `Player Level` (export scale, daily placement checks) |
| `data_col_envelopes` | NOT touched (user, 2026-11-26: envelopes from level-ups are not simulated) |
| `data_ply_lvl` (new) | a weighted sample of real players per arm x segment x payer: `start_level`, `start_xp`, `xp_earned`, `xp_from_levels`, `levels_completed`, `level_ups`, `players` |
| `data_ply_lvl_table` (new) | the table as the game ran it, per level. A check of the config sheet, never a pricing input |

## Model (`EcoGainsSim_v4.gs`, block above `simDailyGift`)

Each sampled player is replayed on a ladder: `xp = start_xp + xp_earned`; while `xp >= XP req` of the
current level: pay the row, subtract the requirement, level up (`plyReplay_`). `E` = the mean payout per
player of the cell.

| case, per resource | TODAY | REDESIGN |
|---|---|---|
| the export carries it, the base ladder pays it | export | export x E(v2) / E(base) |
| the export carries it, the base ladder never pays it | export | export + E(v2) x span-to-window scale |
| the export is silent | E(base) x scale | E(v2) x scale |

- Requirement edits change the number of level-ups in the same XP; reward edits change what each pays;
  `Xp per Level` edits scale the XP from completed levels (`xp_earned - xp_from_levels + xp_from_levels x v2 / base`).
- Identical sheets: DIFF exactly 0. No sample for a cell: the export carried, named in the notes.
- 250+ replays its parent's players when the pull has none; ALL replays its own rows.
- D = T = 1. Daily view: spread over the window by activity.
- Envelopes / SPT / tickets typed on `ply_lvl_v2` reach the card sim (per active day), the Season Pass
  total and ToF's ticket income.
- Group: CORE (`Sim per Segment`, `change_summary`).
- Grid sheets (`EcoGainsSim`, `EcoGainsSim_so_far`): Fill all sims inserts one row under each table for the label
  (no blank row is left under them since Mighty Ice Cream).

`plyNotes_` (change_summary row 4, Fill all sims' pop-up): how the ladder was read, what data is missing,
replayed vs measured level-ups when more than 10% apart, the share of players already past the table,
the config sheet against `data_ply_lvl_table` level by level.

## Play-by-play

Goal block `Player level` (level | XP bar | XP / requirement). The player starts where the Luck-percentile
player of the cell stood at the pull's start (by level, then XP), carried to the morning of the day by the
share of that player's XP the earlier days hold; each win adds `Xp per Level`; the level's row is paid on
the play that fills it, on the sheet of the calendar's side. No `data_ply_lvl`: the block is blank and the
day's notes say what is missing.

## Open questions (all in the prompt)

- XP per completed level; XP from anything else; failed levels.
- The table above level 28; the highest level seen; the share of players above 28 per segment.
- Automatic grant or a chest opened later.
- Same table in both arms; any change inside the window.

Gates: `node harness/_mock_ply_lvl.js` (34, on a synthetic pull; W1-W4 = D122b, S1-S5 = D123).
