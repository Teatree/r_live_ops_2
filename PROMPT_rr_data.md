# Prompt: River Rush, the past instances as win sequences, places and picks

Paste this to the analytics LLM. River Rush ran before. We are bringing it back as a new event on the redesigned
calendar, with new round requirements, new rewards per segment and a length that is not decided yet. So the economy
sim prices it **bottom up**: it replays how real participants actually played on any ladder we design. The current
live config is attached at the end (§7). It should be the ladder of the instances you pull (see §1).

---

## 0. How the event works (what the data has to describe)

- After opting in, a player is matched with 4 others (real players or bots, `groupSize` 5). The group starts a
  **round** together.
- Every level won moves the player one stone and grants one token. Round k needs **`levels` wins in a row**.
- A lost level sends the player back to the start of the **same** round. Progress inside the round is lost, and they
  get new opponents. There is no checkpoint inside a round. Rounds already cleared stay cleared.
- The order in which the 5 players reach the last stone is the **pick order**. The 1st picks any of the round's 5
  `rewardCandidates` bundles, the 2nd picks from the 4 left, and so on.
- After the last round the event loops back to the round with `loopbackPoint: true` (round 10). It never runs out.
- Analytics fields named in the design doc (not verified by us): `m_item` (reward index chosen), `m_current_round`,
  `m_score_count` (tokens = levels won in the round), `m_leaderboard_position` (finish place) and
  `m_leaderboard_id` (group id). The event shows as `m_event_name = 'river_rush'` or `m_action_sub1 = 'river_rush'`.

## 1. Instances, population, filters

- **Instances:** the most recent **completed** River Rush instances whose rounds match §7: the same 15 `levels`
  values, `loopbackPoint` on round 10, and the same `rewardCandidates`. Take up to 8, at least 3, all of the same
  length (expected 7 days). List every instance you considered: start and end date, length, whether its config
  matches §7 (and how it differs if not), and why you kept or dropped it.
- **Players:** eligible players (saga level ≥ `requiredSagaLevel` 42 at instance start) who were active on at least
  one instance day. One row per player per instance (a participant-instance). A player in two instances counts twice.
- **`segment`:** `0-9`, `10-19`, `20-39`, `40-99`, `100-249`, `250+`. This is the **modal 7-day saga play-rate
  tier** of `data_seg_beh` (same CASE, same thresholds, `ORDER BY seg_days DESC, seg_rank DESC`), computed over
  each instance's own days. Do not use `player_profile_level`, `avg_levels_7d_bucket` or first-day-seen. No `A. 0`
  rows. Add an `ALL` row wherever §3 asks for one.
- **`payer_flag`:** `NONPAYER` / `PAYER`, lifetime as of the instance's last day, as in `data_seg_beh`.
- **Standard filters:** `t_geo NOT IN ('FI','PL')`, orphans excluded (`reporting.orphans`), `max_level > 200`.
  Use the same amount bands per currency as the existing queries. HC comes from the river_rush gain rows as the
  by-source query attributes it. Remember the `client_events` 0–9999 cap.
- **Arm:** if any kept instance overlaps the A/B test (from 2026-10-13), add `ab_variant` and keep `Variant A`
  only. Otherwise no arm column.
- **Instance day:** day 1 = the instance's start date, in the same timezone and day boundary as `data_econ_daily`.

## 2. Answer first, in prose

1. **The rules.** Does a loss reset progress to the start of the round (not to 0 rounds)? Does progress carry over
   from one day to the next with no reset at midnight? What happens on a +5-move continue, a quit, a closed app, or
   a level abandoned? Which levels count: saga only, or every level that shows the token?
2. **The group.** When an opponent fails, do they leave the group, and can a later player then take a better place?
   How many of the 4 opponents were bots on average, per segment? Do bots always finish?
3. **Places and picks.** Is `m_leaderboard_position` the finish order inside the group (1 = first to finish)? Is
   `m_item` 0- or 1-based, and in the order of `rewardCandidates`? How often did two players take the same bundle
   (design doc edge case 1)?
4. **Sampling.** Whether `data_rr_runs` holds every participant-instance or a sample (§3.1), with the rate per
   stratum.

## 3. Sheets to deliver

Headers exactly as below, data from row 2, one sheet each.

### 3.1 `data_rr_runs` (the main one: every ladder is replayed on it)

One row per participant-instance. Rows with identical values in every column are merged and counted.

| column | meaning |
|---|---|
| `segment`, `payer_flag` | §1 (no `ALL` rows here) |
| `instance_length_days` | the instance's length |
| `join_day` | instance day of the opt-in |
| `participant_instances` | how many participant-instances the row stands for (a sample weight when sampled, may be fractional) |
| `levels` | River Rush levels played over the instance (wins + losses) |
| `wins` | wins over the instance |
| `d1` .. `d7` | that day's **runs of consecutive wins in play order**, comma-separated. Each number is a run ended by a loss. A run still open at the end of the day (the day's last level was a win) is written with a trailing `+`, and **the first number of the next day the player plays continues it**: `0` if that day starts with a loss. A day the player did not play is **blank**. A day played with no win is `0`. Cap any single run at 2000 |

Example (made-up numbers): `d1 = 4,12+`, `d2 = 3,7` is a 4-win run, then a 15-win run over days 1–2, then a 7-win
run. `d1 = 9+`, `d2` blank, `d3 = 0,5` is a 9-win run that a loss ends on day 3, then a 5-win run.

**Size.** If every participant-instance fits in 200,000 rows after merging, deliver all of them. Otherwise, per
(`segment`, `payer_flag`), take a uniform random sample of 5,000 participant-instances (all of them where the
stratum is smaller). Set `participant_instances` = stratum count / sampled count, and merge identical rows inside the
sample. Use the same random seed on every re-run.

### 3.2 `data_rr_days` (participation and the as-ran results by instance day, cumulative)

One row per (`segment`, `payer_flag`, `instance_day`), `instance_day` 1..length, `ALL` rows included. Every value
is cumulative through that day, pooled over the kept instances.

| column | meaning |
|---|---|
| `segment`, `payer_flag`, `instance_day` | §1 |
| `n_instances` | instances pooled |
| `players_in_cell` | eligible players of the cell over the instances (participant-instance grain) |
| `players_active_cum` | of them, active on at least one day in 1..`instance_day` |
| `participants_cum` | of them, opted in by `instance_day` |
| `participation_cum` | `participants_cum / players_active_cum` |
| `levels_cum_mean`, `levels_cum_p10`, `_p25`, `_p50`, `_p75`, `_p90`, `_p95`, `_p98` | River Rush levels played through the day, over `participants_cum` (zeros included) |
| `wins_cum_mean` | the same, wins |
| `rounds_cum_mean`, `rounds_cum_p10` .. `rounds_cum_p98` | rounds cleared through the day, loop rounds included (same percentiles) |
| `loops_cum_mean` | of them, rounds cleared after the first pass |
| `continues_cum_mean` | +5-move continues bought on River Rush levels through the day, per participant |
| `continue_coins_cum_mean` | coins spent on them, per participant |

### 3.3 `data_rr_places` (finish places)

One row per (`segment`, `payer_flag`, `round`, `place`). `round` 1..15 is the config round, all loop cycles pooled.
`place` 1..5. Real players only (bots are not rows, but they do take places).

| column | meaning |
|---|---|
| `segment`, `payer_flag`, `round`, `place` | as above, `ALL` rows included |
| `finishes` | round clears finished at that place |
| `bots_per_group_mean` | mean bots among the 4 opponents in those groups |

### 3.4 `data_rr_picks` (which bundle each place took)

> **No longer needed by the engine (D117, 2026-11-23):** bundle picks are modelled by a rule (most valuable left 3x as often as the next). Keep the query only for comparison (`harness/_probe_rr_pull.js`).

One row per (`segment`, `round`, `place`, `slot`). `slot` 1..5 = the position of the bundle in `rewardCandidates`
(1-based). Both payers pooled, `ALL` rows included.

| column | meaning |
|---|---|
| `segment`, `round`, `place`, `slot` | as above |
| `picks` | clears at that place that took that bundle |

### 3.5 `data_rr_gains` (reconciliation only)

One row per (`segment`, `payer_flag`, `resource`), using the 19 resource names of the existing pulls (`HC`,
`Slingshot`, `Shuffle`, `Comet`, `Red`, `Chuck`, `Bomb`, `UL Bomb`, `UL Chuck`, `UL Red`, `Unlimited Lives`, `SPT`,
`SPTx2`, envelopes, `ToF_Ticket`). Columns: `amount_per_participant` (over the instance, zeros included) and
`recipient_rate` (share of participants with any amount).

## 4. Reconciliation (run it, report the numbers)

1. **Replay = measured.** Replay the §7 ladder on every `data_rr_runs` row, day by day. Start at round 1 with
   progress p = 0. For each run r, clear rounds while p + r ≥ `levels`; each clear uses its remaining wins and resets
   p to 0. Keep the remainder as p, and reset p to 0 when the run ended by a loss (no `+`). After round 15 go to
   round 10. Per (`segment`, `payer_flag`, `instance_day`), the replayed `rounds_cum_mean` should match
   `data_rr_days`: **target within 2%**. Explain any cell outside it.
2. **Rows add up.** `wins` = the sum of a row's runs. `SUM finishes` over places (per cell) = `participants_cum ×
   rounds_cum_mean` on the last day. `SUM picks` (`ALL`) = `SUM finishes` (`ALL`).
3. **Picks pay what was paid.** Σ over picks of the picked bundle's items = `data_rr_gains` per resource, within
   2%. Name the resources outside it.
4. **Population.** `participants_cum` on the last day = the distinct participant-instances of `data_rr_runs`
   (weighted).

## 5. Deliverables

- One query per sheet, composed in labelled blocks like your earlier ones: `sqls/data_rr_runs.sql`,
  `sqls/data_rr_days.sql`, `sqls/data_rr_places.sql`, `sqls/data_rr_picks.sql`, `sqls/data_rr_gains.sql`.
- The five sheets, named exactly as §3, pushed by the same export step as the other `data_*` sheets.
- Notes: the instance list (§1), the answers to §2, the numbers of §4, and anything you approximated.

## 6. How it is used (for your information)

The `Ri` sheet holds one ladder per segment. The engine replays every `data_rr_runs` row on the segment's ladder
for the event's length (its first N days), which gives the rounds each participant clears. The play is held as it
was. Each clear pays the bundle its place takes: the measured picks while the round's bundles are the ones of §7,
otherwise the most valuable bundle left. Participation is `data_rr_days.participation_cum`.
`rounds_cum_*` is the check that the replay is right.

## 7. The live config (the ladder the instances should have run)

`builders/ri_server_config.json` in the repo; the same JSON sits at the bottom of the workbook's old `Ri` sheet.
Rounds: `levels` 5, 6, 10, 15, 8, 10, 12, 15, 17, 8 (loopbackPoint), 10, 12, 15, 17, 25; five `rewardCandidates`
each; `groupSize` 5, `cycleRounds` true, `optInEnabled` true, `botsEnabled` true, `desiredBotCounts` easy / medium /
hard / extreme 1 each, `requiredSagaLevel` 42.
