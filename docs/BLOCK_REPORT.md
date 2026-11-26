# Autonomous block report (submission eve)

All six milestones are **done**. Every milestone was checkpointed after the full gate: tests, typecheck (app, tests, api, evals), lint (0 warnings), build, browser check, secret audit, then commit as vin1764 and push.

| Milestone | Status | Commit |
|---|---|---|
| M1 Supabase hardening | done | `4c46c5f` |
| M2 Graders change the data | done | `edfdffb` |
| M3 Robustness on unfamiliar data | done | `179db76` |
| M4 Protect the copilot quota | done | `d70af1c` |
| M5 Grader experience + docs | done | `8aefef2` |
| M6 Final check | done | `72ab0af` (gate), and this report |

**Tests:** 316 offline tests in 19 files (was 237 at the start of the block); browser check **123 / 123** on the original, the uploaded 2026 dataset and an odd-but-valid file; 20 screenshots in `docs/screenshots/`.

**Pinned numbers moved: none.** Every 2025 pin and the Python-reference comparison pass unchanged. The new venue-capacity assumption is unset by default, and a test proves the snapshot is byte-identical when it is unset.

## Decisions (one line each; details in docs/DECISIONS.md)
- 48 `VITE_SUPABASE_URL` normalised (trim, trailing `/`, trailing `/rest/v1`).
- 49 Supabase fallback: 5 s timeout. Network error, 5xx, timeout or malformed row → this browser's copy, with the pill "Offline (this browser only) — shared save unavailable". A malformed row is never overwritten. Every change is also saved locally at once.
- 50 Conflict guard via the existing `updated_at` column (no SQL re-run): a three-way merge by id for tasks, edits, bets, campaign notes and copilot turns. Deletions and resets are not resurrected.
- 51 Refetch on window focus and every 20 s.
- 52 Reset to original is always visible, resets the shared workspace, and the confirmation says it affects everyone using the link.
- 53 Download data (.xlsx): the edits applied to raw rows, in the upload format; export → import is identical on both datasets.
- 54 Venue capacity per day = an assumption, empty by default. When set it caps the pre-event projection (visitors spread evenly, stated), says binds / does not bind on the peak day in the waitlist leak, and is returned by `get_overview`.
- 55 A budget edit flows to pacing, flags and the copilot (tested).
- 56 Fuzz: 30 variants, no throw / NaN / Infinity, invariants hold. No engine change was needed.
- 57 Error boundaries per page, for the copilot, and around the app; proven with a session-only crash switch.
- 58 Odd-but-valid upload fixture; export now zip-compressed (the 2025 file shrank from 12.8 MB to 3.4 MB).
- 59 Every upload issue has a sheet, a column and "How to fix".
- 60 6 questions per 10 minutes per browser.
- 61 Answer cache (follow-ups keyed by the previous answer; errors and proposals never cached; cleared on data change).
- 62 A local pre-fetch router instead of a "cheap" model round (the free tier is limited by requests, not tokens), and a 4-call cap. Scripted measurement: **2.00 → 1.07 model calls per question**.
- 63 Every model out of quota → "today's free AI quota is used up", pointing to the dashboard and DEMO.md.
- 64 A "How to test this" panel (no numbers in the checks) plus the README "How to evaluate" section.
- 65 Responsive: tables scroll inside cards; no sideways scroll at 1280 px; the copilot never covers content at 1366 px.
- 66 README live URL filled in; the Part 1 placeholders and draft bets are untouched.

## Live smoke test (3 model calls in total; [docs/smoke-report.md](smoke-report.md))
| Question | Calls | Result |
|---|---|---|
| How many verified visitors did we get? | 1 | ✅ correct number, grounded; answered from the pre-fetched `get_overview` |
| What was the ticket price? | 1 | ✅ says the data cannot answer and names the missing field (pre-fetched `get_schema`) |
| Turn the biggest leak into a task for the right owner, due in a week. | 1 | ✅ `propose_task` called with an owner and a deadline; not confirmed, nothing created |

All three were answered by `gemini-3.5-flash-lite`, with one model call each: the pre-fetch router works on the real model.

## Check by hand on the live site (https://campaignmanagementtool.vercel.app)
These paths were only tested with mocks here (this container cannot reach supabase.co).
1. **Saving:** make any change (e.g. Manage → Tasks → New task → Create). The pill turns **Saved**. Reload: the task is still there.
2. **Second grader sees changes:** open the link in a second browser or a private window. In window A, create a task. Click into window B (focus) or wait 20 s: the task appears without a reload.
3. **Both edits survive:** in A, change task 1's status. In B (without reloading), change task 2's owner. Reload both: both changes are there.
4. **Shared reset:** Top bar → Reset to original. The dialog says "Reset the SHARED workspace for everyone using this link?" → OK. Window B shows the reset after a focus.
5. **Download / re-upload:** add a data edit (Manage → Data edits) → Download data (.xlsx) → open in Excel → change a value → save → Upload .xlsx → the dialog says "passed validation" → Accept. The numbers include your edit. Reset to original afterwards.
6. **Capacity:** Settings → Venue capacity per event day = 400 → Save → Overview's projection panel mentions it, and Diagnose's waitlist leak says binds / does not bind. Clear it → Save.
7. **Copilot quota guard:** ask a question. "show working" says "… pre-fetched by the app". Ask the identical question again: it shows **(cached answer)** instantly.
8. **How to test this** (top bar link) opens the guide.

## Risks, ranked
1. **Shared saving is verified live only for the basic save** ("Saved"). Merge, refetch and fallback were tested with the real supabase-js client against a fake server. If the live table's columns differed from `supabase/schema.sql`, saves would fail and fall back to this browser (visible in the pill).
2. **Reset to original wipes the shared workspace for everyone** (by design, behind a confirmation). One grader can erase another's tasks.
3. **Free AI quota:** flash-lite's daily free limit is not published. If it runs out, the copilot shows the quota message; the dashboard is unaffected. The per-browser limit is a courtesy (it can be cleared), not a server limit.
4. **Pre-fetch changes what the model sees.** Verified live on only 3 questions (all pass). The full eval was not re-run, to save quota.
5. **The merge is not atomic:** two saves within milliseconds can still lose one side's change to the same document.
6. **Exported timestamps are text** (ISO with +05:30). Excel shows them as text; edits keep working as long as the format is kept.
7. `fixtures/odd-valid.xlsx` adds 2 MB to the repository.
