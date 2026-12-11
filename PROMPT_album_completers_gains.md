# Prompt — The gains of the players who completed the album: one new sheet, `data_gains_album`

Paste this to the analytics LLM **in the conversation that holds the query behind the workbook's current
`data_gains`**. It asks for one new sheet, made by that same query with one filter added. Nothing else is re-pulled.

---

## 0. Why

The change summary shows, for every engagement segment, how a player's gains split across sources (Saga, Night Sky,
Kite Festival, the album rewards, …). We now want the same split for **the players who completed the album**: what
share of their gains comes from each source, per resource.

All we need is their gains, cut exactly like `data_gains`. Nothing about their behaviour (activity, ranks, balances,
streaks) is needed, so no other sheet is touched.

## 1. What to do: the `data_gains` query, unchanged, plus one filter

Run the query that produced the `data_gains` sheet in the workbook again **exactly as it is**: the same arms, window
(`window_start_date` .. `data_through_date`), filters, category CASE (including the `Player Level` branch), segment
rule, payer rule, columns and column order. Add **one** filter: keep only the **album completers**.

**Album completer** = a player who received **at least one `Col - Albums` grant** between `window_start_date` and
`data_through_date`. `Col - Albums` is the source your category CASE already maps to that name: the
album-completion reward (500 coins + Red + Chuck + Bomb). Completing album 1 pays the first grant. A later album pays
another grant to the same player, so "at least one grant" counts each album-1 completer once.

- **Filter the players, before any aggregation.** Keep every category and resource of those players (their Saga,
  Night Sky, Kite, Daily Gift, …), not only their `Col - Albums` rows.
- `players_in_cell` and `resource_earners` are then counted over the completers only. `players_in_cell` = the number
  of completers in the cell.
- Keep every segment row **and** the `ALL` rows, both payer flags and both arms, exactly as the query emits them today.
  Control will have few or no completers; that is fine.
- Count every completer over the **whole** window, the days before they completed included. Do not start the window at
  the completion day.

## 2. Sheet to deliver: `data_gains_album`

The same headers, in the same order, as `data_gains`:

`payer_flag, resource, category, resource_earners, recipients, player_days, ab_variant, players_in_cell,
window_start_date, data_through_date, days_available, engagement_segment, unit, recipient_rate_pct,
pct_of_resource_pool, mean_share_all_earners_pct, category_amount, resource_pool_amount, amount_per_earner,
amount_per_recipient, category_amount_uncorrected, resource_pool_amount_uncorrected, amount_per_earner_uncorrected`

One row per (`ab_variant`, `engagement_segment`, `payer_flag`, `category`, `resource`), only amounts above 0, as
before. Push `engagement_segment` and the two dates as TEXT: a spreadsheet reads `10-19` as 19 October.

## 3. Checks (run them, report the numbers)

1. **Population.** Per (`ab_variant`, `engagement_segment`, `payer_flag`): `players_in_cell` of `data_gains_album` =
   `recipients` of the `category = 'Col - Albums'`, `resource = 'HC'` row of `data_gains`. On the workbook's current
   pull (Variant A, to 2026-11-03) that is:

   | segment | NONPAYER | PAYER |
   |---|---|---|
   | ALL | 2,117 | 1,181 |
   | B. 1-9 | 6 | 5 |
   | C. 10-19 | 12 | 28 |
   | D. 20-39 | 395 | 327 |
   | E. 40-99 | 1,429 | 690 |
   | F. 100-249 | 270 | 128 |
   | G. 250+ | 5 | 3 |

   If your numbers differ, say why before delivering.
2. **Subset.** For every key: `category_amount` in `data_gains_album` ≤ `category_amount` in `data_gains`, and the
   `Col - Albums` rows are equal in both sheets.
3. **Segments add up.** Per arm × payer: the sum of `players_in_cell` over the segments = the `ALL` row's.
4. **Sanity line, one per cell.** The completers' share of the cell's players, and their share of the cell's coins
   (`category_amount` of HC summed over categories).

## 4. Not wanted

- No re-pull of `data_seg_beh`, `data_event_inst` or any other sheet.
- If `data_gains` itself is re-pulled (`PROMPT_player_level_round2.md`), deliver `data_gains_album` **from the same
  run**: same window, same segment rule. The workbook reads the two together.

## 5. What the workbook does with it (for context)

`change_summary` gains an `Album completers` band (All payers / NONPAYER / PAYER) right after the whole-population
band. CURRENT is these players' own gains per player. NEW is CURRENT times the redesign's change for the segment cells
they come from, weighted by how many completers each cell holds; `players_in_cell` per segment is that weight.
