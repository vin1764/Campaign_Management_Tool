# Submission — Growth Center (Challenge A: Attendee Growth)

- **Live app:** https://campaignmanagementtool.vercel.app
- **Repository:** https://github.com/vin1764/Campaign_Management_Tool (production branch: see the morning report for the switch to `main`)
- **Contact:** <!-- fill: name · email · phone -->

## What to open first
1. The live app → read the one verdict line on Overview, then top bar → **How to test this**.
2. [docs/DEMO.md](DEMO.md) — a 3-minute click path (no numbers written in; it works on any data).
3. [README.md](../README.md) — what each screen is for, how numbers are defined (with a plain-language glossary), what was verified live vs offline, and Part 1.

## How to test with a changed dataset
1. Top bar → **Data → Download data (.xlsx)** (the active data with your edits, in the upload format).
2. Change anything in Excel (statuses, check-ins, spend, targets, add a campaign).
3. Top bar → **Data → Upload .xlsx**. The validator says, by sheet and column, what is wrong and how to fix it.
4. Every screen, verdict, chart axis, task KPI and copilot answer recomputes. Nothing from the original data is written in the code (proven by tests on a generated 2026 dataset and 30 perturbed files).

## If the free AI quota runs out
The dashboard works without the copilot. A recorded walkthrough of the demo path (with real copilot answers) is the
backup: `docs/demo/growth-center-demo.mp4` (and an 8-frame contact sheet, `docs/demo/contact-sheet.png`) — see the
morning report for where the video file lives if it is too large for the repository.

## Known limitations
- The copilot uses the free Gemini tier: few requests per day per model; the panel limits each browser (6 questions per 10 minutes), caches repeated questions and says plainly when the quota is used up.
- Shared saving (Supabase) is one JSON document per team: last-write-wins per field after a three-way merge; good for a small team, not for many simultaneous editors.
- Decisions change the plan, not the data; planned budgets default to what is already spent until the team enters a plan.
- Timestamps are interpreted as IST, per the dataset's Field guide.
- Part 1 (strategy) is filled in separately: the README section and the bets import are ready for it.
