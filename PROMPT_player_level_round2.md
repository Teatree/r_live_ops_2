# Prompt — Player Level pull, round 2: three fixes

Paste this to the analytics LLM **in the same conversation as the Player Level pull**, so it still has the
queries. It concerns the sheets delivered on 2026-11-27: `data_gains`, `data_econ_daily_by_source`,
`data_ply_lvl`, `data_ply_lvl_table` (window 2026-10-13 .. 2026-11-03, both arms).

---

## 0. What is right — keep it

- `data_ply_lvl` and `data_ply_lvl_table` have the columns I asked for, and they are consistent with each
  other: the table's level-ups x coins equals the old `Core` coins of both arms to the unit (29,194,669
  against 29,194,670).
- `data_econ_daily_by_source` has the new source `Player Level`.
- XP: 100 per completed match-3 level, `xp_from_levels` = `xp_earned` on every row. Good.

Three things have to change. Nothing else.

## 1. `data_gains` has no `Player Level` category

In `data_econ_daily_by_source` every `Core` row except SPT became `Player Level`. In `data_gains` the same
amounts are still under `Core`, and there is no `Player Level` category at all. My model reads the category
from `data_gains`, so the source shows 0.

**Do:** apply to `data_gains` the same category branch you applied to the by-source query. Same rows,
columns, arms and segments as today.

**Check, per (ab_variant, segment, payer_flag, resource), and show me the result:**

| check | pass when |
|---|---|
| `data_gains` `category_amount` of `Player Level` = the sum over days of `gain_total` for source `Player Level` in `data_econ_daily_by_source` | equal to the unit |
| `Core` in `data_gains` | keeps SPT only (as in the by-source sheet) |
| `resource_pool_amount` per (arm, segment, payer, resource) | unchanged: the amounts moved, nothing was added or lost |

## 2. The three sheets use another segment rule than every other sheet

`data_gains`, `data_econ_daily_by_source` and `data_ply_lvl` count the same players as before overall, but
split them into segments differently from `data_seg_beh` (and from every other sheet of the workbook, which
you did not re-pull). Players per cell, Variant A:

| segment | payer | `data_seg_beh` (and the previous `data_gains`) | this pull |
|---|---|---|---|
| 0-9 | NONPAYER | 84,143 | 98,022 |
| 0-9 | PAYER | 46,028 | 53,097 |
| 10-19 | NONPAYER | 26,446 | 16,788 |
| 10-19 | PAYER | 13,257 | 9,264 |
| 20-39 | NONPAYER | 17,699 | 13,198 |
| 20-39 | PAYER | 8,936 | 6,613 |
| 40-99 | NONPAYER | 7,609 | 7,337 |
| 40-99 | PAYER | 3,715 | 3,462 |
| 100-249 | NONPAYER | 932 | 936 |
| 100-249 | PAYER | 416 | 464 |
| 250+ | NONPAYER | 32 | 32 |
| 250+ | PAYER | 16 | 16 |
| ALL | NONPAYER | 136,861 | 136,313 |
| ALL | PAYER | 72,368 | 72,916 |

The segments must be the ones of `data_seg_beh`. A segment's gains and its behaviour are read together, so
they have to describe the same players.

**The rule (the `data_seg_beh` query, use its CTEs as they are):**

1. Per player and active day: the average of daily saga completions over the trailing 7 calendar days
   (`avg_completions_7d`: the day itself and the 6 before it; the window is seeded 6 days early).
2. That day's tier: 0 -> `A. 0`, under 10 -> `B. 1-9`, under 20 -> `C. 10-19`, under 40 -> `D. 20-39`,
   under 100 -> `E. 40-99`, under 250 -> `F. 100-249`, else `G. 250+`.
3. The player's segment = the tier they held on the **most active days** of the window; a tie goes to the
   higher tier (`player_modal`).
4. `ALL` = every player, its own rows.

Not `avg_levels_completed_last_7_active_days`, not a value taken on one date, not `player_profile_level`.

**Payer:** 548 Variant A players also moved from NONPAYER to PAYER (136,861 / 72,368 -> 136,313 / 72,916).
Use the same lifetime payer rule and the same as-of date as `data_seg_beh`.

**Do:** re-pull `data_gains`, `data_econ_daily_by_source` and `data_ply_lvl` on that rule.

**Check:** `players_in_cell` per (ab_variant, segment, payer_flag) in all three sheets = `unique_players` of
`data_seg_beh` for that cell, exactly. Show me the table. If your numbers differ, stop and tell me which
definition differs; do not deliver.

## 3. `start_xp` is 0 on every row of `data_ply_lvl`

All 39,571 rows have `start_xp` = 0. A player almost never starts the window with an empty level, so I
cannot tell how far each player was from their next level-up. Replaying them from 0 loses up to half of the
level-ups in the low segments.

**Do:** fill `start_xp` = the XP the player already had inside `start_level` at `window_start_date`.
Either way works, say which you used:

- **Look back.** 100 x the match-3 levels the player completed between their last level-up before
  `window_start_date` and `window_start_date`.
- **Work back from the first level-up in the window.** For a player with at least one level-up in the
  window: the XP requirement of `start_level` minus the XP earned in the window before that first level-up
  (100 x the levels completed before it).

Rules:

- A player for whom neither works (no level-up before or inside the window): leave `start_xp` **blank**,
  never 0. I need to tell "not known" from "zero".
- `start_xp` is at least 0 and below the XP requirement of `start_level`.
- Tell me the share of players per (arm, segment, payer) whose `start_xp` is blank.

**Check:** for players with a known `start_xp`, the number of level-ups you get by spending
`start_xp + xp_earned` on the requirements of the levels from `start_level` upward = `level_ups`, for at
least 95% of them. Use the requirements the game ran (your `xp_between_p50` per level is close to them).
Show the distribution of the difference.

Also: 9% of the players have a **blank `start_level`** (19,060 of 209,229 in Variant A `ALL`), almost all
with 0 XP. Say what they are (never opened the game after the level system existed, no event carrying the
level, something else).

## 4. One line of prose, no data

Your table shows that past level 28 the XP requirement keeps growing by 52 per level up to about level 256
and is about 4,000 from there, and that the rewards of levels 4-28 repeat every 25 levels. Is that the
game's configuration? Confirm or correct it, and say what happens at level 257. `xp_required` is blank on
every row of `data_ply_lvl_table`: fill it if the game has the number.

## 5. What to send back

1. The check tables of sections 1, 2 and 3.
2. `data_gains`, `data_econ_daily_by_source`, `data_ply_lvl` re-pulled. Same columns as delivered.
3. The answer to section 4, and `data_ply_lvl_table` only if `xp_required` could be filled.

Formatting, as before: push `segment` and every other label as TEXT (`10-19` becomes a date otherwise).
