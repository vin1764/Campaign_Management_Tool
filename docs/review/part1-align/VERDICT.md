# Self-review — Part 1 alignment + 0d content-width cards

Method as before: 1440×900 screenshots of every changed screen on the 2025 and the generated 2026 data, reviewed by a
fresh agent that saw only the screenshots and the rules (clutter budget + rule 11, content width). Fix, re-shoot,
repeat with a new reviewer. Final screenshots: `r6/`.

| Round | Violations | Main findings → fixes |
|---|---|---|
| 1 | 27 | plan cards peeking above the fold, status paragraphs under titles, "Plan (Part 1)" badge repeated, 12 "pending" cells → section heading carries the badge once, titles state the finding, pace rule as one footer row |
| 2 | 17 | jargon in the verdict ("base pace"), two cost-per-visitor figures unexplained, Show-up vs Attend unclear, bets rows full of "pending" → plain clause, "₹ / visitor, all" labels, "i" on both columns, bets rows quiet |
| 3 (with 0d width rule) | 35 | wide label columns in half-width tables, lone half card on Channels, Manage lists stretched, forecast drawn at 0 before the data starts, 10-word bets title → content-width tables, chart + simulator pair, share chart full, bets + team experiments pair, no forecast before the data starts |
| 4 | 14 | advice after the fest that can no longer be acted on, tiers note as a paragraph, long column headers, bets rows of metric names → "Ended behind base: N vs M", one-line pending row, short headers with "i", indicator counts per bet; half-card tables now size to their content |

Accepted on purpose (owner-prescribed or a rule conflict, not fixed):
- **Verdict number repeated in its source row** (Diagnose "+348" in the verdict and in the funnel row) — owner-approved in part 0.
- **Channels row controls**: the decision pill (click to apply) and the small Ask icon are the row's two controls; the task-count chip is a status, not a control.
- **Two cost-per-visitor figures** on Overview: the tile is the *average across paid campaigns* (₹142 on 2025); the plan's ₹134 is *net spend ÷ all visitors* (the deck's measure). Both are labelled.
- **Decisions vs the Stop ratio**: Creator Partners at 2.4× is Fix, not Stop, because Stop also needs show-up below the 60% floor (60.3%); the row's "Why" says so.
- **Rule 3 with the 0d layout**: the owner's half-width pairs put two rows of paired cards above the fold (funnel | pace, money | actions); counted as rows.
- **Manage and Settings widths**: Manage lists are capped at a content width (880px), the Bets tab is a half-width pair; Settings stays one form column.

Card widths (0d), at ≥ 1280px:

| Screen | Card | Width |
|---|---|---|
| Overview | Where we lose people (3 columns) | half, beside 2026 plan: forecast vs pace (half) |
| Overview | Cost per visitor, top paid campaigns (4 columns) | half, beside Fix for next edition / Do this week (half) |
| Overview | 2026 plan → Tiers | half, beside Plan guardrails (half) |
| Channels | Cost vs show-up chart | half, beside Budget-shift simulator (half) |
| Channels | Campaigns and decisions (7 columns) / Personas (8 columns) | full |
| Channels | Share of spend vs visitors (21 bars) | full |
| Diagnose | Where we lose people | half, beside Problems to act on (half) |
| Manage | Tasks, Campaigns, Decision log, Data edits | one list, content width (max 880px) |
| Manage | 2026 bets | half, beside Team experiments (half) |
| Settings | the form | one column (max 720px) |
