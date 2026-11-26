# Morning report 2 — the night after the UI parts

Live: https://campaignmanagementtool.vercel.app (serves the latest build — checked by text in the live bundle).
Branches: `claude/cool-mayer-0txnwb` (what Vercel deploys today, untouched history) and **`main`** (new: the same
final tree in 15 clean, foundations-first commits as vin1764 — `git diff` between the two is empty).

## Parts: done / partial / skipped

| Part | Status | Notes |
|---|---|---|
| Plain language + funnel clarity | done | glossary everywhere (UI, verdicts, charts, copilot tools, system prompt); Lost / % lost / Could gain; "Turn-up rate" keeps the engine's definition (tooltip says so) |
| Items 5–6 | done | "Fix for next edition" after the fest; You picker in Manage; "Targets in force" removed |
| 0 Clutter budget (Overview, Diagnose) | done | Diagnose rebuilt: step-loss card, ONE merged "Problems to act on" list, one signals line |
| 0b Settings | done | one column, 5 rows + Advanced, save bar only when changed, plain inline validation |
| 0c Channels chart | done | fitted axes, zones from the actual rules, inline average, chips, every bubble labelled |
| 3b Manage declutter | done | one-line rows + drawers for Tasks / Campaigns / Bets / Decision log / Data edits; plain task titles |
| 4 Section-aware Ask | done | Ask on every data card + rows; About chip, 3 suggestions, no call on click; 1.00 vs 2.36 model calls (scripted) |
| 5 Task tracking | done | live KPI baseline → now → target (moved by data edits), summary strip, owners, list/board, history, recent activity, open-task counts on Channels, list_tasks progress, 2 eval cases |
| 6 Apply decisions | done | confirm sheet (Stop / Fix / Invest more with a budget move / Keep), decision log with result so far + Undo, Plan view with Unallocated, propose_decision / list_decisions |
| 7 Part 1 plug-in slot | done | Import bets (CSV/JSON, per-row errors, preview, replaces the drafts), `docs/bets-template.csv` + `.md`, README Part 1 skeleton |
| 8 README + docs | done | README, DEMO.md, SUBMISSION.md, in-app guide, screenshots of every screen |
| 9 Backup video | done (spliced) | see "Video" below |
| 10 Final live smoke | **partial: 3/5** | see "Live calls" below |
| 11 Clean history | done | `main` pushed; production switch is your click (below) |

## Numbers
- **Unit tests: 400 / 400** (31 files, offline). **Browser check: 211 / 211** (original, uploaded 2026 and an odd file;
  includes section-Ask with 0 model calls on click, task drawer edits + status cycling persisting after reload,
  task KPI moved by a data edit, apply Stop → Undo, bets import, alignment at 1280/1440/1920).
- Typecheck, lint (0 warnings), build: clean at every checkpoint; secret audit clean before every push.

## Self-review verdicts (fresh reviewer, screenshots only, 1440×900, both datasets)
Overview 0 · Diagnose 0 · Settings 0 · Manage (all tabs) 0 · Channels 2 in the final pass, both in the 2026 low-cost
cluster: a leader passing a label (fixed: label halos, more spots, leaders never cross) and two bubbles whose data
points nearly coincide (accepted, like the 2025 pair — moving them would misstate the data). Details:
`docs/review/final/VERDICT.md` and `docs/review/part0/VERDICT.md`. Reviewer's 10-second test: yes for every screen
except Bets (the placeholder bet names — replaced by your import) and "mostly" for the 2026 chart and Tasks.

## Live calls used (Gemini, free tier): 11
- **Video: 6** (the whole budget). In that take the model answered "turn that into a task" in text instead of
  proposing one, so the task/KPI segment was re-recorded with **no** model call and spliced in.
- **Final smoke: 5** (`docs/smoke-report.md`): lookup ✓ · section-Ask ✓ (1 call, 14/14 numbers checked) · help ✓ ·
  "why" ✗ (2 calls; it derived two percentages not in any tool result — flagged by the badge — and left out the 515) ·
  "data can't answer" **not sent** (budget reached; shown live in the video instead).

## Video
`docs/demo/growth-center-demo.mp4` (2 min 15 s, 1440×900, 2.9 MB — committed) and `docs/demo/contact-sheet.png`
(8 frames). How it was made: `docs/demo/README.md`. Note: the recording browser ran here, where Supabase is
unreachable, so the top bar in the video reads "Offline — shared save unavailable", and nothing it did reached the
shared live workspace.

## Steps left for you, in order
1. **Switch Vercel production to `main`.** Vercel → your project → **Settings → Git → Production Branch** → type
   `main` → **Save**. Then **Deployments** → the newest deployment of `main` (pushing it created one) → **⋯ →
   Promote to Production** (or push any small commit to `main`). Check the live URL still loads and top bar →
   How to test this shows "Five checks to try". Environment variables are project-wide, so `GEMINI_API_KEY` and
   the Supabase keys carry over (Settings → Environment Variables: make sure they are ticked for Production).
2. **Start the live workspace clean.** Open the live site → top bar **Data → Reset to original** (asks first; resets
   the shared workspace for everyone). Then Manage → Tasks should show only the sample banner and sample tasks.
   (I could not do this from here: this environment cannot reach Supabase.)
3. **Import your bets.** Fill `docs/bets-template.csv` (one row per bet; KPI ids and units in
   `docs/bets-template.md`) → live site → **Manage → Bets → Import bets** → choose the file → check the preview →
   **Add N bets and replace the drafts**.
4. **README Part 1 text.** In `README.md`, replace every `<!-- fill -->` under "Part 1 — the strategy behind the
   product" and the one-paragraph summary at the top (text only; tables are ready). Add your contact line in
   `docs/SUBMISSION.md`.
5. **Repo visibility at submission.** GitHub → the repository → **Settings → General → Danger Zone → Change
   visibility** → Public (or add the graders as collaborators: Settings → Collaborators → Add people).
   Optionally set `main` as the default branch: Settings → General → Default branch → switch to `main`.
6. **Final check.** Live site: walk `docs/DEMO.md` (3 minutes); ask one copilot question from a card's Ask button
   and confirm "✓ Numbers checked"; Data → Reset to original at the end. Locally (optional): `cd app && npm ci &&
   npm test` → 400 passed.
