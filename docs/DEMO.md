# Growth Center — the bet 1 workflow (3 minutes)

The demo follows one bet of the 2026 plan from signal to action: **Bet 1 — peer over paid** (is paid money buying
visitors at a worse price than peer channels?). Every step names the click and what to look for. No numbers are
written here: they come from whatever data is loaded, so the same path works on the original data, after your
edits and on an uploaded file.

Live app: https://campaignmanagementtool.vercel.app · A recorded walkthrough of this path is in [docs/demo](demo/).

> **Plan values.** Bet 1's scale / change / stop rules come from the Part 1 hand-off (`part1_handoff.md`, section 5),
> which is not in the repository yet. Until it is, the plan file has no rule for bet 1, so step 4 first enters one in
> the app (Settings → Advanced → Edit plan). Once the hand-off's rules are in `app/src/config/plan-2026.json`, skip
> that sub-step: the flag is already there.

## 1 · Overview — where do we stand against the plan? (0:00)
Read the verdict line: the goal result, the biggest win and, when the data breaks the plan, a short **"Plan: …"**
clause. Scroll to **2026 plan**: the tiers (last edition's actual is computed; the plan tiers are labelled
*Plan (Part 1)*), three guardrails (busiest day vs the cap, spend vs plan, cost per visitor vs the plan's maximum) and
**confirmed people vs the 2026 pace**. On the 2025 data the replay sits behind the base pace, and the footer shows
the plan rule (*spend the reserve; move money to the cheapest channel*).

## 2 · Ask why (0:30)
On the pace card, click the speech-bubble **Ask** button and pick **"Why are we below base?"**. The answer names
the funnel step and the campaign/channel losing the most people, keeps **From the data** apart from
**Assumption** (the plan target, last year's timing), and proposes a task. Click **Confirm** on the task card.
(If the model answers in text, ask **"Create that as a task"**.)

## 3 · Bet 1 in Manage (1:00)
Left nav → **Manage → Bets**. Open **Bet 1**: *Paid vs peer: ₹ per expected visitor* is **live from the data**
(expected visitor = confirmed × show-up), with the ₹ per expected visitor of every channel underneath; *Ad click
rate* is live too. Manual indicators of the other bets say **entered by owner** with who and when.

## 4 · The rule turns the flag (1:30)
If bet 1 has no rule yet: **Settings → Advanced → 2026 plan → Edit plan**, give `bet1 / b1-ratio` its scale /
change / stop rules from the hand-off, **Save plan**. Back on Bet 1 the indicator shows a green / amber / red dot
with the rule text and the action.

## 5 · A data edit moves the flag (2:00)
**Manage → Data edits → New data edit → Daily spend**: pick a paid campaign (Paid Social) and a day, enter a much
higher amount, **Save** (logged, can be undone). Back on Bet 1: the ratio has moved, and so has the flag when it
crosses a rule. Overview's cost guardrail and Channels move too — the plan did not change, the data did.

## 6 · Act and close the loop (2:30)
On the amber or red indicator click **Create task**: owner = the bet owner, KPI = that indicator, deadline = the
as-of date + 7 days, category = Bet 1. **Manage → Tasks**: filter by category *Bet 1*, open the task: its KPI shows
baseline → now. Undo the data edit and *now* moves back. Finally **Data → Reset to original** (asks first) so the
next person starts clean.

---

**Also worth a look:** Channels → **Personas** (attend, show-up, spend → plan, base visitors and the plan's call;
"data disagrees" appears when the data contradicts a call); Channels → **Plan** (2026 base / stretch spend per
channel next to 2025 spend); Diagnose (one ranked list of problems). Show-up = confirmed people who reached the gate
÷ confirmed; Attend = visitors ÷ people who gave contact details — the deck's definitions, everywhere.

**Try it on a changed dataset:** Data → Download data (.xlsx) → change anything → Data → Upload .xlsx. Every screen,
verdict, bet indicator and copilot answer recomputes from the file; the plan stays the plan.
