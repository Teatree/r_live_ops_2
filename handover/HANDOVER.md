# Handover: Angry Birds Dream Blast LiveOps configs

**Workbook:** `LiveOps_Configs_live.xlsx` (in this folder).
**Built from:** `🐸 LiveOpsCal_INITIATIVE (latest_latest).xlsx`, on 2026-12-10, by `builders/_build_config_handover.py`.

## 0. What this is and how to use it

The workbook holds the economy configuration of every live event, plus the always-on reward systems, in **Angry
Birds Dream Blast** (ABDB, Rovio). Each config appears once, **as it runs today** (the "base" or "live" version).
There is also a calendar (`cal_curr`) that shows which event runs on which day.

Your job: read the values from the cells described below and write them into the game's **server JSON configs**.
This document tells you three things for each sheet:

1. which in-game event it is, under every name it goes by;
2. where every value sits (sheet, cells, columns);
3. which JSON field the value goes into.

Rules that hold for every sheet:

- **Everything is a value.** No formulas; any number you see was computed in the source workbook and frozen.
- **0 means "this reward is not given".** Leave zero-amount items out of the JSON. The sheets list every currency as
  a column, even unused ones, so most cells are 0.
- **Find reward columns by their header text, never by column letter.** Column sets differ from sheet to sheet
  (some have `COOP Token`, some do not; `SP` has no `COOP Token`; `c_saga` has no `Coins` column in the shared item
  block). The header row of every table is given below.
- **Segments.** Where a config is split by player engagement segment, the labels are `0-9`, `10-19`, `20-39`,
  `40-99`, `100+`. They are the player's average saga (main-map) levels completed per day over the last 7 days:
  `0-9` = under 10 a day, `100+` = 100 or more. Newer data splits `100+` into `100-249` and `250+`. No config here
  has a separate `250+` block, and those players use the `100+` one. Write the labels as TEXT: a spreadsheet turns
  `10-19` into 19 October.
- **Units.** `Unlimited Lives`, `Unlimited Red / Chuck / Bomb` and `SPT x2` are **minutes** of a timed effect.
  Every other column is a count.

### 0.1 Reward column → server item id

Events use `{"item": "<id>", "amount": n}`. Saga, Daily Gift and the Dream Album rules use
`{"type": "<type>", "id": "<id>", "amount": n}`; the types are given in brackets.

| Sheet column | Event JSON `item` | Saga / Daily / Album-rules `type` + `id` |
|---|---|---|
| Coins (`Coin` on c_day, `HC Reward` on c_saga / NS) | `HardCoin` (the Flash Race template writes `Coin`) | `Currency` `HardCoin` |
| SPT (Season Pass tokens) | `SeasonPassToken` | - |
| SPT x2 (minutes of doubled SPT) | `SeasonPassMultiplier2x` | - |
| Red | `Pre-Red` | `PreLevelBooster` `Booster1` |
| Chuck | `Pre-Chuck` | `PreLevelBooster` `Booster2` |
| Bomb | `Pre-Bomb` | `PreLevelBooster` `Booster3` |
| Slingshot | `Hammer` (River Rush's template writes `Slingshot`) | `PowerUp` `Hammer` |
| Shuffle | `Shuffle` | `PowerUp` `Shuffle` |
| Comet | `CherryBomb` | `PowerUp` `CherryBomb` |
| Unlimited Lives (min) | `UnlimitedLives` | `Progress` `UnlimitedLives` |
| Unlimited Red / Chuck / Bomb (min) | `UnlimitedBooster1` / `2` / `3` | `Timed` `UnlimitedBooster1` / `2` / `3` |
| COOP Token | `CoopToken` | - |
| Avatar | `Avatar<id>`, e.g. `Avatar1352`. The id is not on the sheet; ask | - |
| 1-star Dly … 5-star Dly (album envelopes) | `EnvelopeCommon`, `EnvelopeUncommon`, `EnvelopeRare`, `EnvelopeEpic`, `EnvelopeLegendary` | `Envelope` + the same ids |
| 6-star Dly | **no server item**: must stay 0 | - |
| ToF_Ticket (Mighty Doors ticket) | `TowerTicket` (the id the River Rush exporter uses; no template carries it, so confirm it) | - |

"Dly" in the envelope headers is an old abbreviation; read `1-star Dly` as "1-star envelope".

### 0.2 What was left out of the source workbook

- Every redesign sheet (`*_v2`, and the redesign-only Kite variants `Ki_2d_v2`, `Ki_2d_v2_weekend`), plus the
  redesign calendar `cal_new`.
- Inside the kept sheets, every non-config block: local simulations, `Coin Value` / `val` columns, image viewers,
  "HC per streak" helper columns, total rows, sim inputs (assumed difficulty mix, participation overrides,
  chest-buying behaviour), envelope valuation tables, and all `data_*` sheets.
- `AlbumConfig`'s old set- and album-reward tables (source rows 185–222). They disagree with `PackConfig`, and
  `PackConfig` is the one that matches the live server template (see §4.2).
- `CardPoolConfig` (a hidden scratch sheet nothing reads), `item_vals` (coin value per item) and the `jsons` sheet
  of server templates.

Cells keep their **original positions** from the source workbook. A table that started at row 15 still starts at row
15, so the references below are valid in both workbooks.

---

## 1. Calendar: `cal_curr`

The current LiveOps calendar, one column per day.

- **H1** = the date of day 1: **2026-10-19** (a Monday).
- **Row 2**: `WEEKEND` over each Fri–Sun. **Row 3**: weekday names (`AF3` says `Jueves`, a typo for Thursday).
  **Row 4**: day numbers 1..28 in **H4:AI4**.
- **Columns H..AI** are the 28-day comparison window (Mon 2026-10-19 .. Sun 2026-11-15). **Columns B..G** are the 6
  days before it (Tue 2026-10-13 .. Sun 2026-10-18), with no day numbers.
- **Rows 5–25** are the lanes, one row per event. Each instance is the event's name typed in a cell. A **merged
  range is one instance**, and its width is the number of days. A single unmerged cell is a 1-day instance.

| Row | Label in the cells | Config sheet |
|---|---|---|
| 5 | Season Pass (H:AI, 28 days) | `SP`, `SP_lb` |
| 6 | Team Race | none |
| 7 | Team Event | `TE` |
| 8 | Top Teams Leaderboard | none |
| 9 | Chuck's Flash Race (1-day, Fri/Sat/Sun) | `Race`, Flash Race block |
| 10 | Red's Challenge | `Race`, Red's block |
| 11 | Bomb's Challenge | `Race`, Bomb's block |
| 12 | Flock Flurry (1-day, Mon–Thu) | `F` |
| 13 | Level Race | `Race`, Level Challenge block |
| 14 | Red's Challenge (second lane) | `Race`, Red's block |
| 15 | Kite Festival (3-day) | `Ki` |
| 16 | Top Players Leaderboard | none |
| 17 | Mystery Puzzle / Jigsaw Puzzle / Bomb's Ballet Show (3-day, alternating) | `J` / `BB` |
| 18 | Rainbow Maker (4-day) | `RM_1st` or `RM_2nd`, by the start date (see §3.4) |
| 19 | Target Day (1-day, Fri/Sat/Sun) | `TaD` |
| 20 | Hatchling Hideaway (4-day, Thu–Sun) | `HH` |
| 21 | Night Sky (every day) | `NS` (Fri/Sat/Sun), `NS_weekday` (Mon–Thu) |
| 22 | ToF (H:AI, 28 days) | `ToF` |
| 23–25 | Season Offers, Progress Pack, Special Offer (shop offers) | none |

Not on this calendar, but configured: Photoshoot (`Ph`), River Rush (`Ri`), Mighty Ice Cream (`Mic`),
Chuck's Challenge (`Race`), and the `Ki_Tr` Kite variant.

---

## 2. Always-on systems

### 2.1 `c_saga`: Saga progression (main-map chapter chests)

**What it is:** beating saga levels fills a chest; each "node" is a chest paid after `Levels Req` more levels.
There are 10 nodes per chapter.
**Segmentation:** per segment, the node's levels, chest visual and coins. Today all five segments hold the same
values.

- Header rows **3–4**. Row 3 holds the segment labels at `B3` (0-9), `E3` (10-19), `H3` (20-39), `K3` (40-99) and
  `N3` (100+), and `AB3` "all segs".
- Rows **5–14** = nodes 1–10 (`A` = node number).
- Per segment, three columns: `Levels Req | RewardChestId | HC Reward`. These are `B:D` (0-9), `E:G` (10-19),
  `H:J` (20-39), `K:M` (40-99) and `N:P` (100+).
- **AB:AS** = the node's other items, the same for every segment: `SPT, Red, Chuck, Bomb, Slingshot, Shuffle,
  Comet, Unlimited Lives, Unlimited Red, Unlimited Chuck, Unlimited Bomb, 1-star..6-star Dly, ToF_Ticket`.

**JSON (`GameConfigs.ChapterConfigData.Rewards[0].Rewards[10]`):** one entry per node:
`{"RewardChestId": <chest id>, "Rewards": [ {type,id,amount}… ]}`. The coins come from the segment's `HC Reward`,
the other items from AB:AS, typed as in §0.1. `Levels Req` (10 for every node) is the chest's level count. It is not
in the template; ask where the server keeps it. One JSON per segment, if the server takes segmented configs.

### 2.2 `c_day`: Daily Gift (daily login rewards)

**What it is:** a 7-day escalating login gift, claimed at session start.
**Variants:** five 7-day variants (`Variant 1` … `Variant 5`), all segments ("all segs", `L2`).

| Variant | Label | Header | Days 1–7 |
|---|---|---|---|
| 1 | L3 | L4 | rows 5–11 |
| 2 | L13 | L14 | rows 15–21 |
| 3 | L23 | L24 | rows 25–31 |
| 4 | L33 | L34 | rows 35–41 |
| 5 | L43 | L44 | rows 45–51 |

Columns: `L = Day`, then `M Coin, N SPT, O Red, P Chuck, Q Bomb, R Slingshot, S Shuffle, T Comet, U Unlimited Lives,
V/W/X Unlimited Red/Chuck/Bomb, Y..AD 1-star..6-star Dly, AE ToF_Ticket`.

**JSON (`GameConfigs.RewardConfigData.DailyRewardConfig[5]`):** variant k → `DailyRewardConfig[k-1]`, with
`days[7]` in day order and `items[]` = that day's non-zero cells (`{type,id,amount}`).

### 2.3 `ply_lvl`: Player Level (level-up rewards)

**What it is:** every completed level earns XP (`B3` = **Xp per Level**, 100). Each level-up pays that level's row.

- **A7:Y7** header: `Player level | XP req | XP incre | Coins | SPT | SPT x2 | Red | Chuck | Bomb | Slingshot |
  Shuffle | Comet | Unlimited Lives | Unlimited Red/Chuck/Bomb | COOP Token | Avatar | 1..6-star Dly | ToF_Ticket`.
- Rows **8–35** = levels 1–28. `B` (`XP req`) is the XP needed **inside** that level (it carries over).
  `C` (`XP incre`) is its step from the previous level.
- Beyond level 28 the live game keeps raising the requirement (+52 per level) and repeats the level 4–28 rewards
  in a cycle. **That rule is not on the sheet.**
- No template was provided; ask for the target JSON.

---

## 3. Events

### 3.1 `SP` + `SP_lb`: Season Pass (in-game "Dream Pass")

**What it is:** the season-long track (28 days, `B3`). Players collect **SPT** (Season Pass tokens) from levels
and events and climb 30 tiers. Every tier pays a **Free** reward, plus a **Paid** reward for pass buyers. `SP_lb` is
the end-of-season challenge leaderboard.

`SP`:
- **A3:B3** `Season Length (days)` = 28.
- **A4:C6**: SPT paid per completed level by difficulty. Rows are `Normal`, `Hard`, `Extreme`. **B** = second half
  of the season, **C** = first half (`C3` reads "1st season half"). Today that is 10 / 15 / 25 (2nd half) and
  8 / 12 / 18 (1st half). This is the level-reward SPT and is not part of the DreamPass JSON; ask where it goes.
- **Header row 14.** `A Tier | B Incr real | C Cumul`. Free track **D:X** = `Coins, SPT, SPT x2, Red, Chuck, Bomb,
  Slingshot, Shuffle, Comet, Unlimited Lives, Unlimited Red/Chuck/Bomb, Avatar, 1..6-star Dly, ToF_Ticket`. Paid
  track **Y:AS** has the same 21 columns. Row 13 labels them `Free Track` (D13) and `Paid Track` (Y13).
- Rows **15–44** = tiers 1–30. `B` = SPT needed for this tier; `C` = cumulative SPT (tier 30 = 3,557).

**JSON (`DreamPass`):** `dreamPassRewards[30]`, one per tier in order: `price` = **C (Cumul)** (the template's
second tier is 24 = 10 + 14), `items` = the Free track (D:X), and `dreamPassItems` = the Paid track (Y:AS).

`SP_lb`:
- **B3** `Leaderboard Size` = 50 → `eocConfig.leagueGroupSize` and `eocConfig.leaderboardSize`.
- Header **A6:W6** (`Rank | Coins | SPT | … | ToF_Ticket`); rows **7–21** = ranks 1–15 →
  `eocConfig.rewards[15]`, each an item list.

### 3.2 `NS` + `NS_weekday`: Night Sky (logged as "Dream Heist"; server `configuration: "Heist"`)

**What it is:** a daily event that resets every day. Players chain level wins; each round is a streak milestone.
Clearing a round banks its reward and acts as a checkpoint: a loss sends progress back to the last cleared round.
**Two types:** `NS` is the **weekend** ladder (Fri/Sat/Sun) and `NS_weekday` the **weekday** ladder (Mon–Thu).
`NS_weekday`'s title (A1) reads "... - weekeDAY". The two differ only in the envelope tier of some rounds.
**Segmentation:** one block per segment.

- Panel: `B3` numberOfSegments = 5, `B4` roundsPerSegment = 3, `B5` milestonesPerRound = 1.

| Segment | Label | Header | Rounds 1–3 |
|---|---|---|---|
| 0-9 | A8 | row 9 | rows 10–12 |
| 10-19 | A14 | row 15 | rows 16–18 |
| 20-39 | A20 | row 21 | rows 22–24 |
| 40-99 | A26 | row 27 | rows 28–30 |
| 100+ | A32 | row 33 | rows 34–36 |

- Columns: `A Round | B Milestone | C Path | D Streak Req | E Cum Streak Req | F HC Reward`, then rewards in
  **I:AC** = `SPT, Red, Chuck, Bomb, Slingshot, Shuffle, Comet, Unlimited Lives, Unlimited Red/Chuck/Bomb, SPT x2,
  COOP Token, Avatar, 1..6-star Dly, ToF_Ticket`. Column G (a helper) was left out, so G and H are empty.
  **Note the order: SPT x2 is at T, after the Unlimited columns.**

**JSON (`Heist`):** one config per (segment × day type). `rounds[3]`: each round has one path,
`"pathType": "Center"` (not on the sheet), whose `nodes[0]` = `{"nodeType": C (the sheet's `Path` column holds
"Final"), "checkpoint": false, "level": D (Streak Req), "reward": [items from F and I:AC]}`. `E` (Cum Streak Req) is the running total of D; the
server counts per round (D).

### 3.3 `Race`: All leaderboard challenges (one sheet, five events)

**What they are:** short bucketed leaderboards. In Red's / Chuck's / Bomb's Challenge, players score by creating
that bird in levels. In **Level Race**, players score by completing levels. **Flash Race** ("Chuck's Flash Race" on
the calendar) is a 7-player sprint race to a target score.

| Block | Config panel (A:B) | Header | Positions | Server config |
|---|---|---|---|---|
| Red's Challenge | rows 3–6 | row 9 | rows 10–19 (1–10) | `eventType`/`configuration` `Red` |
| Chuck's Challenge (titled "Chunk's", a typo) | rows 21–24 | row 27 | rows 28–37 | `Chuck` |
| Bomb's Challenge | rows 39–42 | row 45 | rows 46–55 | `Bomb` |
| Level Challenge (= Level Race) | rows 57–60 | row 63 | rows 64–73 | `LevelRace`, `eventType: Level` |
| Flash Race | rows 75–78 | row 81 | rows 82–88 (1–7) | `FlashRace` |

- Panel rows: `numberOfPositions` (= the length of `rewards[]`), `LBSize` (→ `leagueGroupSize`), and
  `EventDuration` (days, scheduling only).
- Columns `A Position | B Coins | C SPT | D SPT x2 | E Red | F Chuck | G Bomb | H Slingshot | I Shuffle | J Comet |
  K..N Unlimited Lives/Red/Chuck/Bomb | O COOP Token | P Avatar | Q..V 1..6-star Dly | W ToF_Ticket`.

**JSON:** `rewards[numberOfPositions]`, one item list per position. Flash Race also has
`roundRewards[0].rewards[7]` (same lists) and writes coins as `Coin`.

### 3.4 `RM_1st` + `RM_2nd`: Rainbow Maker (server `configuration: "Milestone"`)

**What it is:** a 4-day progression event (`B3` EventDuration = 4). Matchables (bubbles popped during normal play)
fill a ladder of 30 cumulative milestones.
**Two types, by the half of the season:** an instance that **starts on days 1–14** of the season uses `RM_1st`
("First Half of the Season"). One starting on **days 15–28** uses `RM_2nd`. `RM_2nd` pays `SPT x2` on 2 milestones;
`RM_1st` never does. No segmentation.

- Header **row 15**: `A Milestone | B Matchables Req | C Req Accum | E Coins | F SPT | G SPT x2 | H Red | I Chuck |
  J Bomb | K Slingshot | L Shuffle | M Comet | N Unlimited Lives | O/P/Q Unlimited Red/Chuck/Bomb | R COOP Token |
  S Avatar | T..Y 1..6-star Dly | Z ToF_Ticket`. Column D (a check column) was left out.
- Rows **16–45** = milestones 1–30. `B` = matchables for this step; `C` = cumulative (checked: C is the running sum
  of B on both sheets).

**JSON (`Milestone`):** `milestones[30]`: `{"targetScore": C (cumulative), "type": "ANY_MATCHABLE",
"calendarReward": [items]}`.

### 3.5 `HH`: Hatchling Hideaway (server `HatchlingHideaway`)

**What it is:** a 4-day mini-game (`B3`). Tokens from beaten levels uncover tiles on a board; each cleared board
(a "gate") pays a reward.
**Segmentation:** one block of 5 gates per segment. Today all blocks are identical. Only the first block has a
header row; the others use **row 12**'s header.

- Panel: `B4` requiredPlayerLevel, `B5` requiredSagaLevel, and `B6:B8` tokens per Normal / Hard / Extreme level
  (1 / 2 / 3) → `levelDifficultyTokens {normal, hard, extreme}`.

| Segment | Label | Gates 1–5 |
|---|---|---|
| 0-9 | A11 | rows 13–17 |
| 10-19 | A19 | rows 21–25 |
| 20-39 | A27 | rows 29–33 |
| 40-99 | A35 | rows 37–41 |
| 100+ | A43 | rows 45–49 |

- Columns: `A Gate number | B Coins … W ToF_Ticket` (as in §3.3, from Coins), then `Y Tiles` (tiles on that
  board) and `AC Board Size`.

**JSON:** `rewards[5]`, one item list per gate.

### 3.6 `J`: Jigsaw (calendar "Mystery Puzzle" / "Jigsaw Puzzle", also "Mystery Box"; server `Jigsaw`, `eventType: Special`)

**What it is:** a 3-day collection event (`B3`). Tokens from levels fill a ladder of milestones.
- Panel: `B4` requiredPlayerLevel, `B5` requiredSagaLevel, `B6` tokenMultiplier (2) and `B7` scoreDoubler (TRUE).
- Header **row 10**: `A Milestone | B Cumul token req | C Coins | D SPT | … | X ToF_Ticket`. Rows **11–22** =
  milestones 1–12.

**JSON:** `rewards[12]`: `{"price": B, "items": […], "seasonPassItems": []}`. The template also has
`completionReward[]`, which this sheet has no row for; ask.

### 3.7 `BB`: Bomb's Ballet (calendar "Bomb's Ballet Show"; server `MusicBoxes`)

**What it is:** a 3-day collection event (`B3`). Tokens from levels (`B4` tokensPerLevel = 5, only on the first try
when `B5` = TRUE) open music boxes in order.
- Header **row 8**: `A Reward level | B price | C Coins | … | X ToF_Ticket`. Rows **9–23** = boxes 1–15.
  **Row 24** = the completion reward.

**JSON:** `rewards[15]` = `{"price": B, "items": […]}`, and `completionReward` = row 24's items.
`tokensPerLevel` = B4; `spawnTokensOnlyOnFirstTry` = B5.

### 3.8 `Ph`: Photoshoot (server `Photoshoot`)

**What it is:** a 3-day collection event (`B3`). Tokens buy outfits for Red, Chuck and Bomb (30 items in 10 sets).
Every 3rd item unlocked pays a milestone reward. After completion, 3 "endless" shop lanes take over.
- Panel **B3:B13**: EventDuration, requiredPlayerLevel, requiredSagaLevel, lastTierUnlockRequirement,
  manualRewardClaiming, assetBundle, numberOfItems (30), numberOfMilestoneTiers (10), numberOfEndlessLanes (3),
  endlessRewardsPerLane (15), and itemLevelUnlocks (`B13`, a comma list → `itemLevelUnlocks[10]`).
- Streak multipliers **A17:B21**: tier 1..5 → `1x, 2x, 4x, 6x, 10x` (written as text) → `streakMultipliers[5]` =
  1, 2, 4, 6, 10.
- Items, header **row 24**: `A Item Id | B Set # | C Set Name | D Item name | E Items to unlock set |
  F itemPrices (tokens) | G Items Unlocked | H Coins | … | AC ToF_Ticket`. Rows **25–54** = items 1–30.
  `itemPrices[30]` = F25:F54. The rewards sit on the rows where G = 3, 6, …, 30 (rows 27, 30, … 54) →
  `rewards[10]` = `{"price": G, "items": […]}`.
- Endless lanes: **lane 1** header row 57, rewards rows 58–72. **Lane 2**: row 75, rows 76–90. **Lane 3**: row 93,
  rows 94–108. Columns `A Reward # | B Price (tokens) | H Coins … AC ToF_Ticket` →
  `endlessRewards[3][15]` = `{"price": B, "items": […]}`.

### 3.9 `Ki` + `Ki_Tr`: Kite Festival (server `KiteFestival`)

**What it is:** a score leaderboard (league of 60, `B5`). Each win in a streak scores more. Reaching the milestone
score (`B23`) puts the player on the board; the top 25 places are paid.
**Two types:** `Ki` is the version on the calendar (3 days, `B6`, envelopes on the leaderboard). `Ki_Tr` has the
same layout: 7 days (`B6`), with SPT on the leaderboard instead of envelopes. It is not on `cal_curr`.

- Panel **B3:B10**: requiredPlayerLevel, requiredSagaLevel, leagueGroupSize, Event Duration (days),
  milestonesRequiredForLeaderboard, scoreAddition, assetBundle, configuration.
- Score per streak step **A14:B19**: steps 1, 2, 3, 4, 5, 6+ → 1, 10, 100, 200, 500, 1000 → `scorePerLevel[6]`.
- Milestone, header **row 22**: `A Milestone | B Score Req | C Coins … X ToF_Ticket`. **Row 23** = milestone 1 →
  `milestoneRewards[0]` = `{"price": B23, "visual": 0, "items": […]}`.
- Leaderboard, header **row 26**: `A Position | (B empty) | C Coins … X ToF_Ticket`. Rows **27–86** = places 1–60;
  only places 1–25 carry rewards → `rewards[25]`.

### 3.10 `F`: Flock Flurry (internal "Flock Rush"; server `FlockRush`)

**What it is:** a 1-hour sprint between 5 players for the most tokens.
- Panel **B3:B7**: Total Players (5 → `leagueGroupSize`), Days, Player level, Level unlock (27 →
  `requiredSagaLevel`), EventDuration (days).
- Header **row 10**: `A Position | B Coins … W ToF_Ticket`. Rows **11–15** = places 1–5 → `rewards[]`.

### 3.11 `TaD`: Target Day (internal "Archery Arena"; server `ArcheryArena`)

**What it is:** a 1-day score event (`B7`) with a 20-player league. A win streak multiplies the score.
- Panel: `B3` winStreakMultipliers (text list "1, 5, 10, 20, 100" → `winStreakMultipliers[5]`),
  `B4` levelDifficultyMultiplier (JSON fragment), `B5` desiredBotCounts (JSON fragment), `B6` requiredSagaLevel.
- Milestones, header **row 10**: `A Milestone | B Total score requirement | C Coins … X ToF_Ticket`. Rows **11–30**
  = milestones 1–20. **Every reward is 0 today**, which matches the template's empty `milestoneRewards[]`.
- League, header **row 35**: `A LB# | (B empty) | C Coins … X ToF_Ticket`. Rows **36–55** = places 1–20 →
  `leagueRewards[]`. The template has 10; the sheet lists 20, and places past 10 may be zero.

### 3.12 `TE`: Team Event

**What it is:** a team leaderboard (`B3` eventType `LevelVersus`, `B4` 7 teams per league).
- Panel **B3:B9**: eventType, leagueGroupSize, rewardTiers (3), contributionRewardTiers (3),
  sendStartNotifications, sendEndNotifications, hoursBeforeEndNotification. B10:B12 are totals, for reading only.
- Team places, header **row 15** (`A Place | B Coins … W ToF_Ticket`); rows **16–22** = 1st–7th.
- Contribution (best contributors inside the team), header **row 25**; rows **26–28** = 1st–3rd.
- No template was provided; ask for the target JSON.

### 3.13 `Ri`: River Rush (server `RiverRush`)

**What it is:** a race of 5 players (`B4` groupSize) across rounds. A round is "win `Levels Req` levels in a row".
The order in which players finish a round decides who picks first from its 5 reward bundles. After the last
round it loops back to the round marked `Loopback` (`B6` cycleRounds = 1). Not on `cal_curr`.
**Segmentation:** one ladder per segment, plus **AS RAN** = the last config that actually ran on the server.

- Panel: `B4` groupSize, `B5` EventDuration (days), `B6` cycleRounds (1 = true). Column C holds notes.

| Block | Label | Header | Rows |
|---|---|---|---|
| 0-9 | A11 | row 12 | 13–87 |
| 10-19 | A89 | row 90 | 91–165 |
| 20-39 | A167 | row 168 | 169–243 |
| 40-99 | A245 | row 246 | 247–321 |
| 100+ | A323 | row 324 | 325–399 |
| AS RAN | A405 | row 406 | 407–481 |

  Each block is 15 rounds × 5 bundles, one row per (round, bundle).
- Columns: `A Round | B Bundle | C Levels Req | D Loopback | E Coins | F SPT | G SPT x2 | H Red | I Chuck | J Bomb |
  K Slingshot | L Shuffle | M Comet | N..Q Unlimited Lives/Red/Chuck/Bomb | R COOP Token | S Avatar |
  T..Y 1..6-star Dly | Z ToF_Ticket`.
- The fixed server fields are in **A485:B497**: configuration, assetBundle, requiredPlayerLevel,
  requiredSagaLevel, groupMaxFillTimeMinutes, closingTimeMinutes, optInEnabled, botsEnabled, botDefinitionFile,
  and desiredBotCounts easy/medium/hard/extreme.

**JSON:** one file per block (`riverrush_<segment>.json`), each with `rounds[15]`. Per round:
`{"levels": C (bundle 1's row), "loopbackPoint": D = 1, "rewardCandidates": [one item list per bundle 1..5]}`.
Leave out an all-zero bundle. This is the format the existing exporter `exporters/RiverRushConfigExport.gs` writes;
it uses `Slingshot` as the item id here.

### 3.14 `Mic`: Mighty Ice Cream (server `eventType`/`configuration: "Wager"`)

**What it is:** a leaderboard. Every bird created in a won level scores (Red 1, Chuck 2, Bomb 4). After each win the
player banks the score or risks it on the next level; a loss resets it. Places are paid on the banked score.
(The source sheet was `Mic_v2`, built from the live server JSON; there was no base sheet.) Not on `cal_curr`.

- Panel: `B4` numberOfPositions (25 → length of `rewards[]`), `B5` LBSize (60 → `leagueGroupSize`),
  `B6` EventDuration (days).
- Header **row 9**: `A Position | B Coins … W ToF_Ticket`. Rows **10–34** = places 1–25 → `rewards[25]`.
- Fixed server fields **A65:B76**: eventType, configuration, assetBundle, requiredPlayerLevel,
  requiredSagaLevel, closingTimeMinutes, countCreatedBoosters, scoreDoubler, movesLeftMax, and
  boosterMultiplier red / chuck / bomb (1 / 2 / 4 → `boosterMultipliers`).

### 3.15 `ToF`: Mighty Doors (internal "Tower of Fortune"; server `TowerOfFortune`)

**What it is:** a push-your-luck tower, open for the whole season (calendar row 22). A ticket starts a run. At each
stage the player picks a door: a reward, or a pig that ends the run unless they pay coins to continue. They may
cash out at any stage.

- Run config **A5:B10**: Safe Stage Every N Stages (5), Major Milestone Stage (30 → `milestones`), Last Stage (60),
  Reward Tier Size (10), Starting Tickets (1), Cash-Out Variant (A).
- Continue costs: `B13` growth multiplier and `B14` growth stops after #. **A17:B26** = continue 1–10 → cost in
  coins (C = cumulative) → `towerContinuationConfig.coinCosts`.
- Stages, header **row 29**: `A Stage | B Type (Safe / Standard / Milestone) | C Tier | D card type (reward / pig) |
  E Empty Slots | F p | G Coins … AB ToF_Ticket`. Rows **30–169**: 4 rows per stage (each row is one door
  candidate), stages 1–35.

**JSON:** `stages[]`, one per stage: `itemWeights[]` = the candidates' `p`, and `revealCandidates[]` = each
candidate's item (`Pig` for a pig door).
**Flags:** the sheet defines **35** stages while `B7` says 60 and the template has 60 entries; ask. The template's
`coinCosts` (50, 100, 200, 400) is only a format example; the sheet's costs are 33, 100, 250, 500, …

---

## 4. Dream Album (card collection)

### 4.1 `AlbumConfig`: card catalog

**A2:E2** header `Card ID | Card Name | Set # | Set Name | Rarity`. Rows **3–74** = the 72 cards: 8 sets × 9 cards,
rarity `1★`..`6★`.

**JSON (`DreamAlbum.chapterSnapRarities[8][9]`):** per set (chapter), the star count of each of its 9 cards, in
card order.

### 4.2 `PackConfig`: album rules, envelopes, chests, rewards

| Block | Cells | Goes to |
|---|---|---|
| Season basics | B5:B8 (total cards 72, sets 8, cards per set 9, album count before loop 3) | structure check |
| Rarity definitions | A13:B18: 1★..6★ → Stars on Duplicate (1, 2, 3, 4, 5, 10) | `DreamAlbumRulesConfig.starConversionRates[6]` |
| Snap pool | A22:D27: per rarity, B Qty Count, C **Copies**, D initial proportion | `poolCopiesPerRarity[6]` = C22:C27 |
| Pack definitions | rows 32–36 (1-star .. 5-star envelope): B Cards/Open, C GuaranteedMinRarity, D GuaranteedNewSnap (0/1), E RarityWeights (text list) | `envelopeDefinitions[5]`: `snapCount`, `guaranteedMinRarity`, `guaranteedNewSnap` (bool), `snapRarityWeights` |
| Pack pity | rows 41–45: B PityProbabilities (text list), C PityForceHighestRarity | the same 5 entries: `pityProbabilities`, `pityForceHighestRarity` |
| Star chests | rows 50–52 (Bronze / Silver / Gold): B Cost (Stars), C Reward Pack Type, D:X items | `starJarDefinitions[3]`: `starCost`, `rewards` (the envelope + the items) |
| Set rewards | rows 62–69 (Set 1..8), B:V | `DreamAlbum.tiers[*].chapterRewards[8]` |
| Album rewards | rows 73–75 (Album 1, Album 2, Album 3 inf) | `DreamAlbum.tiers[0..2].completionReward` (album 1 = `regular`, 2 = `grand`, 3+ = `superior`) |
| Album set skew | rows 79–80 (Album 1, Album 2), B:I = SET #1..#8 | `chapterWeights[2].weights[8]` |
| Weight details | rows 87–89 (87–88 repeat 79–80; 89 = chapterWeightsAfterCompletion) | `chapterWeightsAfterCompletion[0].weights[8]` |
| Full album completion | row 83 (empty) | - |

Envelope tiers: 1-star = `common`, 2 = `uncommon`, 3 = `rare`, 4 = `epic`, 5 = `legendary`. The star chests'
`Reward Pack Type` (C50:C52) is written as text, `1-star Pack` … `5-star Pack`; it maps to `EnvelopeCommon` …
`EnvelopeLegendary` with `"type": "Envelope"`. The text lists in E32:E36 and B41:B45 are written like
`[0.45, 0.28, …]`; parse them as JSON arrays.
**Set / album rewards:** these PackConfig rows match the live DreamAlbum template (set 1 = Red + Shuffle; set 2 =
25 coins + Red + 15 min Unlimited Lives; album = 500 coins + Red + Chuck + Bomb). The source workbook also had
different set-reward tables in `AlbumConfig` (rows 185–222, e.g. 100 coins per set). Those were left out as stale.

---

## 5. Open points to raise before exporting

1. `Avatar` amounts need an avatar id (`Avatar<id>`), and `ToF_Ticket` needs its server id confirmed
   (`TowerTicket`?).
2. `6-star Dly` has no server item; it must be 0 everywhere (it is today).
3. Saga `Levels Req`, the level-reward SPT (`SP` A4:C6), Player Level and Team Event have no JSON template here.
4. Jigsaw has no completion-reward row, while its template has `completionReward[]`.
5. Mighty Doors: 35 stages defined against `Last Stage` = 60.
6. `Slingshot` is `Hammer` everywhere except River Rush (`Slingshot`). Coins are `Coin` in the Flash Race template.
7. The server JSONs in the source workbook's `jsons` sheet are examples of the format, not of today's values.
   Always take the values from this workbook.
