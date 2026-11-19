# Prompt — Night Sky (Dream Heist): every active player-day as its runs of consecutive wins

Paste this to the analytics LLM **together with the queries that produced `data_ns_per_day_reach` and
`data_ns_streak_dist`**. Same cohort, filters, arm, dates and ladder assignment. Night Sky is logged as
**Dream Heist**.

---

## 0. Why

A cleared Night Sky round is a **checkpoint**. Progress counts consecutive wins; a lost level drops it back to the
`Cum Streak Req` of the last round the player cleared that day, never below it. Example: round 1 at 10, round 2 at
25. The player does **not** need a streak of 25. A run of 10 clears round 1; after that they can lose any number of
levels, and a later run of 15 clears round 2. Rewards are claimed automatically when a round is reached.

The streak distribution (`data_ns_streak_dist`) prices every round as one unbroken streak. On the ladder that ran,
the measured claims cover the difference. On a redesigned ladder the checkpoints move, and the curve cannot see
where they are: more, smaller rounds make the top of the ladder easier, fewer, bigger rounds make it harder. (40-99
goes from 28 / 60 / 100 to 11 / 26 / 42 / 70 / 102 / 142 / 197. Drafts change every round's requirement, not only
the ones on top.)

So I replay each real day on any ladder myself. For that I need each active player-day's **sequence of runs of
consecutive wins, in play order**. That is enough to answer every ladder exactly, with no streak model and no new
pull per draft.

## 1. Shared rules (as `data_ns_per_day_reach` / `data_ns_streak_dist`)

- **Arm:** `config_arm` on every row, as in `data_ns_per_day_reach`. Variant A (Dream Album).
- **Dates:** the `event_date`s of `data_ns_per_day_reach`. **Leave out** every date on which some round has more
  claims than active players (2026-10-13 on the last pull), and name those dates in the notes.
- **Ladder:** the Night Sky ladder the player was served that day (`0-9`, `10-19`, `20-39`, `40-99`, `100+`).
- **Active player-day:** exactly the `players_active` definition of `data_ns_per_day_reach`. **Include every one of
  them**, including days with no level played or no win (their `runs` is `0`).
- **Payer:** lifetime `payer_flag` (`NONPAYER` / `PAYER`).
- `day_type`: Fri / Sat / Sun = `weekend`, else `weekday`.
- **Win / loss:** the rule the round claim itself uses (the counter you identified for `data_ns_streak_dist` §2.2).
  The same treatment of +5-move continues, quits and closed apps, the same event day and timezone.

## 2. Answer first, in prose

1. **The rule.** Confirm that a loss drops progress back to the last cleared round's `Cum Streak Req` (not to 0),
   and that progress starts from 0 at the start of each event day. Say if anything else moves it: a continue, a quit,
   a booster, a level skipped.
2. **The run.** How a run is built from the level results: which log, which field marks a win or a loss, what
   happens to a level that was neither (abandoned, crashed).
3. **Sampling.** Whether the sheet is every player-day or a sample (§3), and the sampling rate per stratum.

## 3. Sheet to deliver: `data_ns_runs`

One row per distinct (`config_arm`, `day_type`, `ladder`, `payer_flag`, `runs`). Identical sequences are merged
and counted. Headers exactly:

| column | meaning |
|---|---|
| `config_arm` | as in `data_ns_per_day_reach` |
| `day_type` | `weekday` / `weekend` |
| `ladder` | `0-9`, `10-19`, `20-39`, `40-99`, `100+` |
| `payer_flag` | `NONPAYER` / `PAYER` |
| `player_days` | how many active player-days this row stands for (a sample weight when sampled, may be fractional) |
| `levels` | levels played that day (wins + losses), the same for every merged player-day |
| `wins` | wins that day |
| `runs` | the day's runs of consecutive wins **in play order**, comma-separated, the last (unfinished) run included. A loss after a loss adds nothing. A day with no win = `0`. Cap any single run at 2000 |

Example (made-up numbers):

```
config_arm               day_type ladder payer_flag player_days levels wins runs
Variant A (Dream Album)  weekday  40-99  NONPAYER   1           34     29   12,3,9,5
Variant A (Dream Album)  weekday  40-99  NONPAYER   37          0      0    0
Variant A (Dream Album)  weekend  100+   PAYER      1           81     73   41,0,22,7,3
```

**Size.** If every player-day fits in 200,000 rows after merging identical sequences, deliver all of them. If not,
per (`ladder`, `payer_flag`, `day_type`) take a uniform random sample of 5,000 player-days (all of them where the
stratum is smaller), set `player_days` = stratum player-days / sampled player-days, and merge identical sequences
inside the sample. Use the same random seed on every re-run.

## 4. Reconciliation (run it, report the numbers)

1. **Same denominator.** Per (`ladder`, `day_type`), over the kept dates: `SUM player_days` (both payers) =
   `SUM data_ns_per_day_reach.players_active`. Exact when not sampled, and exact by construction when sampled.
2. **The replay reproduces the claims.** Replay the ladder that ran on every row: progress p = 0; for each run r in
   order, every round with `Cum Streak Req <= p + r` is cleared in order, and p becomes the last cleared round's
   requirement. Per (`ladder`, `day_type`, round k), report the share of player-days that cleared round k against
   `SUM players_claimed / SUM players_active` of `data_ns_per_day_reach`. Claims are automatic, so the two should
   match: **target within 2% on every round**. Explain any round outside it (sampling error is ~1-2 pp at 5,000
   player-days, on the rare rounds less).
3. **Consistency.** On every row: `wins` = the sum of `runs`, and the number of runs <= losses + 1.

## 5. Deliverables

- The query, composed in labelled blocks like your earlier ones, as `sqls/data_ns_runs.sql`.
- The sheet named exactly `data_ns_runs`, headers exactly as §3, data from row 2, pushed by the same export step
  as `data_ns_per_day_reach`.
- Notes: the answers to §2, the numbers of §4, the dates left out, and anything you approximated.

## 6. How it is used (for your information)

The economy engine and the NS_v2 / NS_v2_weekday sheets replay every row on each ladder (§4.2, per ladder, payer
and day type). A round the redesign keeps with the same checkpoints up to it is priced at its measured claim rate.
A changed round is priced at measured x replay(new ladder) / replay(old ladder). A new round is priced at the
replay of the new ladder. Until the sheet exists, both fall back to the streak curve of `data_ns_streak_dist`.
