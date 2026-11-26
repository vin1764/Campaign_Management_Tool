# Clutter budget — self-review verdicts (all screens)

Method (every UI part): 1440×900 screenshots on the original (2025) and the generated 2026 dataset, reviewed by a
fresh agent that saw only the screenshots and the clutter budget — never the code. Fix, re-shoot, repeat.

| Screen | Rounds (violations per round) | Final |
|---|---|---|
| Overview | 18* → 1 → 0 → 0 (final pass) | **0** |
| Diagnose | 18* → 0 → 0 → 0 (final pass) | **0** |
| Channels (chart + table) | 11 → 18 → 10 → 5 → 6 → 9 → 2 (final pass) | **2 → fixed / accepted** (see below) |
| Settings | 18 → 10 → 0 → 0 (final pass) | **0** |
| Manage (tasks, campaigns, bets, decision log, data edits) | 19 → 6 → 9 → 0 (final pass) | **0** |

\* the first round reviewed Overview and Diagnose together (18 in total).

**The final pass** (all 9 screens × 2 datasets, `*-2025.png` / `*-2026.png` in this folder) reported 2 violations, both
in the 2026 Channels chart's low-cost cluster. One: a leader line passing a label. That is fixed: the labels now have a
white halo, more spots near the average line, and leaders that never cross each other or run along a zone edge. Two:
two bubbles overlap because their data points nearly coincide (Hostel Captains ₹131 / 60% vs Inter-college Tie-ups
₹138 / 66%). Like the 2025 pair (Student Referrals ₹69 / 79% vs Organic Search ₹72 / 78%), this is an accepted
exception: moving the bubbles would misstate the data. Every bubble has a white outline and a hover tooltip.

**10-second test (final reviewer):** Overview yes · Diagnose yes · Channels yes (2025), mostly (2026 cluster) ·
Manage Tasks mostly · Campaigns yes · Bets no — because of the owner's placeholder names ("Bet 1 — draft — Part 1
pending"), which the Part 1 import replaces · Decision log yes · Data edits yes · Settings yes.

Owner-prescribed elements the reviewers listed but did not count: the Diagnose verdict's "(+N visitors)" next to the
top step's "Could gain +N"; the Overview verdict's goal result; the Settings intro line; the placeholder bet names.

Earlier rounds per part: `docs/review/part0/VERDICT.md` (Overview + Diagnose).
