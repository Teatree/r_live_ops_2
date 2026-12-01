# Prompt — Season Pass: how far each segment's players get, day by day of the season

Paste this to the analytics LLM **in the conversation that holds the `data_seg_beh` and `data_gains` queries**, so it
can reuse their cohort, arm, segment and payer rules. It asks for one new sheet, `data_sp_progress`. Nothing that
exists today changes.

---

## 0. Why

I simulate the redesigned Season Pass (`SP_v2`: higher tier requirements, more SPT from events) against the
current one (`SP`). The question is **how far each engagement segment's players get, week by week, and what the
Free and Paid tracks are worth to them**.

Today I can only estimate it: each player's season points = the segment's average SPT per active day x that
player's active days. That under-states the spread, because heavy players also play more levels per day. I need
the **measured distribution of season points, per segment, per payer, per day of the season**, for the season that
ran on the current ladder. I then move every player by the redesign's SPT change and place them on the new ladder
myself.

## 1. Shared rules (as `data_seg_beh` / `data_gains`)

- **Arm:** `ab_variant` on every row, both arms, as in `data_gains`. I read Variant A.
- **Segment:** the `data_seg_beh` rule, using its CTEs as they are: the tier held on the most active days of the
  window (7-day saga completion average, `0-9` .. `250+`, tie to the higher tier), plus `ALL` = every player as its
  own rows. **Not** `player_profile_level`. Labels `0-9`, `10-19`, `20-39`, `40-99`, `100-249`, `250+`, `ALL`.
- **Payer:** lifetime `payer_flag` (`NONPAYER` / `PAYER`), same as-of date as `data_seg_beh`.
- **Population of a cell:** every player of the cell who was **active at least once during the season**, including
  those with 0 season points. The segment is decided over the season's days (the same rule, that window).
- **Season:** the Season Pass season that ran on the ladder below (30 tiers, tier 30 at 3,557 points). Day 1 = the
  season's first day, in the game's event timezone. If a COMPLETE season under the A/B exists, deliver it. If not,
  deliver the season in progress up to the last full day, and say so.

The ladder that ran (cumulative points to reach tiers 1..30), for the check in §4:
`10, 24, 44, 72, 107, 177, 247, 317, 387, 487, 587, 687, 787, 887, 1017, 1147, 1277, 1407, 1537, 1697, 1857, 2017,
2177, 2337, 2527, 2717, 2907, 3097, 3287, 3557`

## 2. Answer first, in prose

1. **Points.** Which counter is the pass's progress: the season-points field on the pass state, or the sum of SPT
   gains in the season? Do doubled-SPT buffs (`SPTx2`) count at the doubled value? Can points or tiers be BOUGHT
   (tier skips, point packs)? If so, how many players bought them per cell, and are those points inside the numbers
   below? I want the points the player EARNED, with bought points left out or shown as a separate column.
2. **Season.** The season's first and last day (dates), and whether the delivered season is complete.
3. **Pass buyers.** How a purchase of the Paid (premium) track is logged, and on which day it counts.
4. **Continuity.** Whether points carry over from the previous season (they should not), and whether anything
   resets them during the season.

## 3. Sheet to deliver: `data_sp_progress`

One row per (`ab_variant`, `segment`, `payer_flag`, `group`, `season_day`), `season_day` = 1 .. the season's
last delivered day. Every value is CUMULATIVE season points at the END of that season day. Headers exactly:

| column | meaning |
|---|---|
| `ab_variant` | as in `data_gains` |
| `segment` | `0-9` .. `250+`, `ALL` (TEXT) |
| `payer_flag` | `NONPAYER` / `PAYER` |
| `group` | `all` = every player of the cell (§1); `pass_buyers` = the players of the cell who bought the Paid track at any time in the season (the whole season's buyers on every day, so the same players on every row) |
| `season_day` | 1, 2, ... |
| `season_date` | the date of that day (YYYY-MM-DD, TEXT) |
| `players` | players in the group (the same on every day) |
| `players_active_by_day` | players of the group active at least once on days 1..season_day |
| `players_zero` | players of the group with 0 points at the end of that day |
| `pass_buyers` | (`all` rows) players of the cell who have bought the Paid track by the end of that day; blank on `pass_buyers` rows |
| `points_mean` | mean season points over `players` (zeros included) |
| `points_p10`, `points_p25`, `points_p50`, `points_p75`, `points_p90`, `points_p95`, `points_p98` | percentiles of season points over `players` (zeros included), exact, not approximate |
| `points_purchased_mean` | mean bought points (0 when none can be bought), already LEFT OUT of every column above |
| `players_ge_tier_1` .. `players_ge_tier_30` | players of the group whose points reach that tier's cumulative requirement (list in §1) by the end of that day |

Example (made-up numbers):

```
ab_variant segment payer_flag group       season_day season_date players players_active_by_day players_zero pass_buyers points_mean points_p10 points_p25 points_p50 points_p75 points_p90 points_p95 points_p98 ...
Variant A  20-39   NONPAYER   all         7          2026-10-25  13198   11021                 2405         310         1840        0          320        1210       2650       4100       5300       6900
Variant A  20-39   NONPAYER   pass_buyers 7          2026-10-25  598     597                   4                        3420        1100       2300       3500       4400       5600       6400       7700
```

`segment` and `season_date` as TEXT (`10-19` otherwise becomes a date). No rounding of the percentiles to 10s.

## 4. Reconciliation (run it, report the numbers)

1. **Population.** `players` of `group = all` at the last day, per (ab_variant, segment, payer_flag), against
   `unique_players` of `data_seg_beh` run over the same season window. Show the table.
2. **Level.** `points_mean` at the last day x `players`, summed over the member segments, against the season's
   total SPT gains of the arm from the SPT ledger (all sources). Say what the difference is (bought points, buffs,
   rounding).
3. **Tiers.** `players_ge_tier_30` at the last day / `players` per cell, and the share of players at tier 0 (below
   10 points). If the pass logs the tier itself, compare the tier counts you computed from points with the logged
   tiers, per cell.
4. **Monotone.** Every percentile and every `players_ge_tier_<t>` is non-decreasing in `season_day`. Report any
   row where it is not.

## 5. Why each column

- The percentiles + `players_zero` build each day's points distribution; I move it by the redesign's SPT change
  and count where it lands on the new ladder. Week ends (days 7 / 14 / 21 / 28) are what the sheet shows; the
  other days are there so a different week cut needs no new pull.
- `group = pass_buyers` prices the Paid track on the players who actually buy it (they play more than the cell's
  average payer); `pass_buyers` on the `all` rows gives the buyer share and when they buy.
- `players_ge_tier_<t>` is a check on my reconstruction from the percentiles, not an input.
