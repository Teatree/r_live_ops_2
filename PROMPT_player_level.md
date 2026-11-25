# Prompt — Player Level: the level-up rewards as their own source

Paste this to the analytics LLM **together with the queries that produced `data_gains` and
`data_econ_daily_by_source`** (the current A/B pull: both arms, seven segments, `window_start_date` ..
`data_through_date`). Same cohort, filters, arms, window, segment rule and payer rule as those two.

---

## 0. Why

Players have a **player level** (account / profile level). Completing match-3 levels gives XP; filling a level's
XP requirement levels the player up and pays a reward (coins, a booster, sometimes Unlimited Lives).

The economy sim is getting this as its own source, **`Player Level`**. Today its rewards are counted inside
another category of `data_gains` (most likely `Core`, possibly `Other`), so they cannot be simulated or
changed. I have a config table for it (section 8) but I do not know:

- how fast players level up, per segment;
- whether a match-3 level really gives 100 XP;
- what the table looks like past level 28;
- which category these rewards sit in today.

I will replay real players on the ladder myself (old requirements and new ones), so I need each player's
starting point and XP earned, not an average.

## 1. First: find the data and PROVE it is the right data

I had trouble finding this before. **Do not deliver anything until the four checks in 1.3 pass, and show me the
numbers of each check.** If a check cannot pass, stop and tell me what you found instead.

### 1.1 Find the reward grant

List every distinct grant source name (the field your `data_gains` CASE reads, plus any `source_main` /
reason field) that could be a level-up reward, over the pull window, with events, players and coins granted.
Search for `level`, `lvl`, `xp`, `profile`, `rank`. Names seen in earlier pulls, as a start, not as the answer:

| name | where it was seen | category it was given |
|---|---|---|
| `PlayerLevelUpChest` | the May 2026 queries | `Core` |
| `player_level_up` | the A/B exports | `Core` |
| `chapter_complete` | both | `Core` (this one is the saga chapter reward, NOT the level-up: keep it in `Core`) |

For each name say what it is, and which category your CURRENT `data_gains` query gives it (`Core`, `Other`, ...).

### 1.2 Find the level and the XP

- **Level.** `player_profile_level` exists (earlier pulls read it off `event_progress` with
  `MIN_BY(player_profile_level, o_ts)`). It is my best guess for the player level. Prove it or name the right field.
- **XP.** Find the field or event that carries XP: XP gained by an action, current XP inside the level, XP needed
  for the next level. If no XP field exists anywhere, say so plainly - then XP has to be inferred (1.3 c).

### 1.3 The four checks (report the numbers)

| # | check | pass when |
|---|---|---|
| a | For players with at least one level-up grant in the window: number of grants = rise of the level field over the window | equal for >= 98% of players; show the distribution of the difference |
| b | The reward of each grant, by the level it was paid at, against the table in section 8 | every level 1-28 matches item for item, or you list each difference |
| c | Match-3 levels completed between two consecutive level-ups x 100 against the `XP req` of that level (p10 / p50 / p90 per level) | p50 within 5% of `XP req`; if not, say what the data implies (another XP per level, XP from other actions, or `XP req` being cumulative) |
| d | After the re-categorisation of section 3: new `Player Level` + the reduced old category = the old category, per (arm, segment, payer, resource) | equal to the unit, both arms |

## 2. Answer in prose, before the sheets

1. **XP per action.** How much XP one completed match-3 level gives. Does it depend on difficulty (Normal / Hard /
   Extreme), on first-time vs replayed levels, on a win streak? Does a failed level give XP? Does anything else
   give XP (events, daily gift, purchases, Dream Peak levels)? Give the share of all XP that comes from completed
   match-3 levels.
2. **`XP req`.** Is it the XP needed INSIDE that level (500 for level 1, then 671 for level 2, ...) or a
   cumulative total? Does XP above the requirement carry over into the next level?
3. **Which row pays when.** Is the row "Player level N" paid when the player REACHES level N or when they LEAVE it?
   What level does a new player start on (0 or 1)?
4. **Past the table.** The highest player level seen in the window, and the share of players above level 28 at
   the start of the window, per segment. What requirement and reward apply above level 28: does the last row
   repeat, does a pattern continue, is there a cap?
5. **Claiming.** Is the reward granted automatically at the level-up, or opened by the player later (a chest)?
   If later: is the grant logged at the claim? What share is never claimed?
6. **Arms and time.** Is the table the same in Control and Variant A? Did it change inside the window?
7. **Today's category.** Which `data_gains` category holds these rewards today, and what share of that category's
   coins, each booster and Unlimited Lives minutes they are, per arm.

## 3. Existing sheets to re-pull

The rule for all of them: **the level-up rewards move to `Player Level` and leave the category they were in.
Nothing may be counted twice and nothing may disappear** (check d).

| sheet | change |
|---|---|
| `data_gains` | new `category` value **`Player Level`** (exact spelling). Every resource the grant pays: coins, boosters, Unlimited Lives minutes, and envelopes / SPT / tickets if a level-up ever pays them. Same rows, columns, arms and segments as today. The category that held them (`Core` or `Other`) goes down by the same amounts |
| `data_econ_daily_by_source` | new `source` value **`Player Level`**, same split, same dates |
| `data_col_envelopes` | add the same branch to its source CASE. If no level-up pays an envelope there are no rows, and that is fine; say so |

Not affected (no category / source column): `data_econ`, `data_econ_daily`, `data_econ_daily_live`, `data_seg_beh`,
`data_streaks`, `data_core_spt`. If any other pull of yours has a source CASE, add the branch and tell me which.

## 4. New sheet: `data_ply_lvl` (the players I replay)

A uniform random sample of players per (`ab_variant`, `segment`, `payer_flag`): **2,000 players per cell**, or
every player where the cell is smaller. The cell is the same population as `players_in_cell` of `data_gains`,
**players who earned no XP included** (their `xp_earned` is 0). Identical rows may be merged (add `players`).

| column | meaning |
|---|---|
| `ab_variant` | as in `data_gains` (`Control`, `Variant A`) |
| `segment` | `0-9`, `10-19`, `20-39`, `40-99`, `100-249`, `250+`, `ALL` - the `data_seg_beh` rule. `ALL` is its own sample of the whole population |
| `payer_flag` | `NONPAYER` / `PAYER` |
| `start_level` | the player level at `window_start_date` (for a player first seen later: at first sight) |
| `start_xp` | XP already collected inside `start_level` at that moment (0 if it cannot be known - then say so in the notes) |
| `xp_earned` | all XP earned from that moment to `data_through_date` |
| `xp_from_levels` | the part of `xp_earned` that came from completed match-3 levels |
| `levels_completed` | match-3 levels completed in the same period |
| `level_ups` | level-up grants received in the same period (check a) |
| `players` | players this row stands for: cell players / sampled players, summed over merged rows (may be fractional) |
| `players_in_cell` | the cell's players, as in `data_gains` |
| `window_start_date`, `data_through_date`, `days_available` | as in `data_gains` |
| `status` | `MEASURED` |

Example (made-up numbers):

```
ab_variant  segment  payer_flag  start_level  start_xp  xp_earned  xp_from_levels  levels_completed  level_ups  players
Variant A   40-99    NONPAYER    41           1250      44200      44200           442               13         18.7
Variant A   40-99    NONPAYER    17           0         0          0               0                 0          18.7
```

If there is no XP field (1.2), set `xp_earned` = `xp_from_levels` = `levels_completed` x the XP per level you
measured in check c, set `start_xp` to 0, and say so.

## 5. New sheet: `data_ply_lvl_table` (the table as the game ran it)

One row per player level that had at least one level-up in the window, **every level seen, past 28 included**.
Pool the arms unless the table differs by arm (then add `ab_variant`).

| column | meaning |
|---|---|
| `player_level` | the level the reward row belongs to, in the config's own numbering (answer 2.3 says which) |
| `level_ups` | level-up grants at this level in the window |
| `xp_required` | the XP requirement of this level, from the game's own config or field if one exists, else blank |
| `xp_between_p50` | median XP earned between the previous level-up and this one (players with both inside the window) |
| `levels_between_p50` | median match-3 levels completed between the two |
| `Coins`, `SPT`, `SPT x2`, `Red`, `Chuck`, `Bomb`, `Slingshot`, `Shuffle`, `Comet`, `Unlimited Lives`, `Unlimited Red`, `Unlimited Chuck`, `Unlimited Bomb`, `1-star Dly` .. `6-star Dly`, `ToF_Ticket` | the amount ONE level-up at this level pays (mean per grant; minutes for the Unlimited columns). 0 where it pays none |
| `other` | anything it pays that has no column above, as text |

## 6. Shared rules

- **Window, arms, cohort, filters:** exactly those of `data_gains`. Both arms.
- **Segment:** the modal 7-day saga play-rate tier of `data_seg_beh`. Not `player_profile_level`, not a level
  bucket: the player level is the thing being measured here, never the segment.
- **Payer:** lifetime `payer_flag`.
- **Text cells.** Push `segment` and any other label as TEXT. Sheets turned `10-19` into the date 19 October in
  the last pull, and `1,100` into the number 1100.

## 7. What to send back

1. The checks of 1.3 with their numbers, and the answers of section 2.
2. The SQL you ended up with for the grant, the level and the XP, so the next pull does not start from zero.
3. `data_gains`, `data_econ_daily_by_source` (and `data_col_envelopes` if touched) re-pulled.
4. `data_ply_lvl` and `data_ply_lvl_table`.

## 8. The config table I have (`ply_lvl`: is it what the game runs?)

`Xp per Level` = 100 (XP for one completed match-3 level; unverified).

| Player level | XP req | reward |
|---|---|---|
| 1 | 500 | 20 coins, 2 Chuck |
| 2 | 671 | 25 coins, 2 Bomb |
| 3 | 792 | 30 coins, 1 Red |
| 4 | 913 | 35 coins, 1 Slingshot, 60 min Unlimited Lives |
| 5 | 1034 | 25 coins, 1 Shuffle |
| 6 | 1155 | 30 coins, 1 Slingshot, 30 min Unlimited Lives |
| 7 | 1276 | 40 coins, 1 Chuck, 1 Shuffle |
| 8 | 1397 | 35 coins, 1 Comet, 30 min Unlimited Lives |
| 9 | 1518 | 25 coins, 1 Chuck, 1 Slingshot |
| 10 | 1639 | 40 coins, 1 Shuffle, 60 min Unlimited Lives |
| 11 | 1760 | 45 coins, 1 Chuck, 1 Slingshot |
| 12 | 1881 | 30 coins, 1 Chuck, 30 min Unlimited Lives |
| 13 | 2002 | 35 coins, 1 Shuffle |
| 14 | 2123 | 40 coins, 1 Slingshot, 60 min Unlimited Lives |
| 15 | 2244 | 45 coins, 1 Bomb, 1 Shuffle |
| 16 | 2365 | 35 coins, 1 Red, 30 min Unlimited Lives |
| 17 | 2486 | 30 coins, 1 Comet |
| 18 | 2607 | 35 coins, 1 Shuffle, 60 min Unlimited Lives |
| 19 | 2728 | 30 coins, 1 Chuck, 1 Slingshot |
| 20 | 2849 | 40 coins, 1 Shuffle, 30 min Unlimited Lives |
| 21 | 2970 | 45 coins, 1 Comet |
| 22 | 3022 | 30 coins, 1 Red, 60 min Unlimited Lives |
| 23 | 3074 | 50 coins, 1 Shuffle |
| 24 | 3126 | 40 coins, 1 Slingshot, 30 min Unlimited Lives |
| 25 | 3178 | 45 coins, 1 Red, 1 Shuffle |
| 26 | 3230 | 35 coins, 1 Bomb, 60 min Unlimited Lives |
| 27 | 3282 | 30 coins, 1 Comet |
| 28 | 3334 | 35 coins, 1 Shuffle, 30 min Unlimited Lives |

Nothing is listed past level 28. I read `XP req` as the XP needed inside that level. Under the other reading (a
cumulative total) the steps between levels are 121 and then 52 XP, so a player would level up about once per
completed match-3 level and earn ~30 coins each time; the whole `Core` category of `data_gains` pays under 1
coin per completed level, which rules that out. Check c settles it.
