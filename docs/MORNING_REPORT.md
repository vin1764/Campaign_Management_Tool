# Morning report — overnight build (steps 2–5)

All six milestones are done and pushed to `claude/cool-mayer-0txnwb`: 191/191 offline tests and 85/85 real-browser checks on both datasets pass. The one thing not run is the copilot against the real Gemini model, because there is no key in this environment. Section 4 covers the steps to deploy and run it, and section 5 the risks that remain.

## 1. Milestones
| Milestone | Status | Checkpoint |
|---|---|---|
| M1 Overview + Channels | **done** | `99d6bc1` |
| M2 Diagnose + insight → task | **done** | `d91d1c5` |
| M3 Settings + Bets | **done** | `8af9463` |
| M4 AI copilot | **done**, except the live run against Gemini (no key here; run `npm run eval`) | `2f558d8` |
| M5 Demo workflow | **done** (automated with a test-only scripted model) | `2f558d8` |
| M6 README, deploy guide, final check | **done** | final commit |

## 2. Tests
`cd app && npm test`: **191 / 191 passing**, offline, no keys.

| File | Passing |
|---|---|
| `src/engine/__tests__/engine.test.ts` (original pins) | 14 / 14 |
| `src/engine/__tests__/import.test.ts` | 16 / 16 |
| `src/engine/__tests__/generated.test.ts` (vs Python reference, 296 values) | 14 / 14 |
| `src/engine/__tests__/edge.test.ts` | 40 / 40 |
| `src/engine/__tests__/funnel.test.ts` | 17 / 17 |
| `src/engine/__tests__/overview.test.ts` | 16 / 16 |
| `src/engine/__tests__/diagnosis.test.ts` | 9 / 9 |
| `src/engine/__tests__/settings-bets.test.ts` | 8 / 8 |
| `src/state/__tests__/manage.test.ts` | 18 / 18 |
| `src/copilot/__tests__/copilot.test.ts` | 34 / 34 |
| `src/copilot/__tests__/evals.test.ts` | 5 / 5 |

- **Browser check** (`app/scripts/browser-check.mjs`, Chromium, production build): **85 / 85**. It covers every screen on the original and the uploaded 2026 dataset, plus the full demo workflow. There are 16 screenshots in `docs/screenshots/`.
- **Also clean at every checkpoint:** typecheck (app, tests, api, evals), lint, `npm run build`, and the secret scan.

## 3. Decisions made overnight
Full reasoning and how to reverse each one are in `docs/DECISIONS.md`.
1. **Required pace:** identified people and registrations are due by event start; visitors by the last event day, counting only remaining event days.
2. **Target versions:** only versions effective on or before the as-of date are shown (no leakage).
3. **Funnel chart:** square-root axis, events and people coloured differently, drop % only within the same unit.
4. **Outcome share:** verified visitors once the event starts, registrations before it.
5. **Share chart:** uses all attributed verified visitors, consistent with cost per visitor.
6. **Personas:** mapped by channel id, first match wins. Drop-ins = everyone unattributed. Unmapped channels are shown, never dropped.
7. **Momentum:** shown as "n/a — event started" on Channels once the event starts; otherwise it reads −100% everywhere.
8. **Bundle size:** about 230 kB gzip (recharts) accepted; the parser and Supabase client are lazy-loaded.
9. **Bottleneck strip:** conversion between nested people stages only.
10. **Leak → task:** uses the campaign with the most affected people and its owner. All-campaign flags go to "You". Deadline = as-of + 7 days. The KPI target is left blank.
11. **Copilot privacy:** the copilot never receives person lists; the Diagnose screen pages them for humans.
12. **Weak evidence:** a signal verdict of "too few people" or "insufficient data" gets a weak-evidence badge.
13. **Settings:** edits a draft with an explicit Save after validation; Reset to defaults saves at once.
14. **Bet KPIs:** chosen from a catalog of 9 engine-computed metrics, so adding a bet is data, not code.
15. **Bet suggestion:** stop when at or worse than the stop line, scale when at or better than the scale line, change when worse than the change line, otherwise keep running.
16. **Placeholder bets:** two seeded, labelled "draft — Part 1 pending", with no numbers.
17. **Saving:** localStorage saves immediately; Supabase is debounced and flushed when the page is hidden (bug fix).
18. **Default model:** `gemini-3.8-flash` at the time. *Superseded in STEP 7:* the default is now `gemini-3.5-flash-lite`, because the Flash models' free-tier limit is 20 requests a day (DECISIONS 43, `docs/eval-report.md`).
19. **SDK call:** `@google/genai` `models.generateContent` with `parametersJsonSchema` and AUTO function calling.
20. **Key, prompt, tools:** the server holds the key and system prompt and validates every request against a tool allow-list; the browser runs the tools; thought signatures pass through unchanged.
21. **Conversation history:** committed only when a turn completes; 6-round cap; trimmed to 40 contents starting at a question.
22. **Grounding check:** every number must be found in that turn's tool results, the question, or a `calculate` result, with unit and rounding tolerance. Bug fixed: a "looks like a year" exemption skipped counts such as 2050.
23. **Privacy in tools:** `get_leaks` returns counts only; `query` row mode drops names and caps at 20 rows.
24. **`get_schema` gaps:** "not in the data" is generated from the real columns.
25. **Conversation storage:** kept per dataset in the workspace (last 30 turns).
26. **Evals:** store no expected numbers; the engine computes them at run time from a tool and a path.
27. **Fake model:** test-only, reachable only through Playwright interception or test injection.
28. **Demo:** targets the worst-show-up campaign, computed live; the second answer must match Channels.

## 4. What you need to do, in order
1. **Make the repo private** (you said you would): GitHub → `vin1764/Campaign_Management_Tool` → Settings → General → scroll to **Danger Zone** → **Change visibility** → **Make private**.
2. **Get a Gemini key**: aistudio.google.com → **Get API key** → **Create API key** → copy it.
3. **Deploy on Vercel** (full steps in `docs/DEPLOY.md`):
   - vercel.com → **Add New… → Project** → **Import** `Campaign_Management_Tool`. If the private repo isn't listed, click **Adjust GitHub App Permissions**.
   - **Root Directory → Edit → `app`**. Framework Vite.
   - Environment Variables: `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) → **Deploy**.
4. **Run the 2-minute smoke test** in `docs/DEPLOY.md` §4. In particular, open Copilot and click a starter question: you should get an answer with **grounded ✓**.
5. **Run the live evaluation** on your laptop, from `app/`, PowerShell:
   ```bash
   $env:GEMINI_API_KEY="your-key"; npm run eval
   ```
   It writes `docs/eval-report.md`. Commit it if you want it in the submission. If many cases fail on wording (for example it doesn't write "From the data:"), send me the report and I'll tune the system prompt.
6. **(Optional) Test Supabase**: create the project, run `supabase/schema.sql`, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel, **Redeploy**. Check that the pill says **Saved** and that a task created in one browser appears in another after a reload.
7. **Fill in Part 1**: the `<!-- PART 1: … -->` placeholders in `README.md`, and the two draft bets (Manage → Bets → Edit). The persona mapping (Settings) and the simulator's per-channel saturation are labelled "assumption (Slide 1)", so check they match your slides.

## 5. Known bugs and risks (highest first)
1. **The copilot has never talked to the real model.** Everything around it is tested offline with a scripted model, including the Gemini call via a mocked SDK. Real tool-use behaviour, answer wording and free-tier rate limits are unverified until `npm run eval` runs.
2. **The `/api/chat` function has not been deployed on Vercel yet.** It typechecks, is unit-tested in-process and uses only `@google/genai`, but the first deploy is its first real run. If it fails, the Vercel function logs will show why.
3. **Multi-round function calling depends on thought signatures being returned exactly.** The model's content is passed back untouched, as the SDK requires. If the API rejects a follow-up round, that will show as "model call failed" in the panel.
4. **Supabase saving is untested.** The local save path is fully tested.
5. **Last write wins.** Two people editing the workspace at the same time can overwrite each other (one JSON row).
6. **The grounding check is a heuristic.** It can flag a correct number the model derived without `calculate`; this shows as "n numbers not found", never silently. It could also miss a wrong number that happens to equal another value in the tool results.
7. **Uploaded datasets are per browser** (IndexedDB). Other browsers keep seeing the original.
8. **The repo is public** until you change it.

## 6. Decisions I need from you
1. **Placeholder tasks and bets in the deployed demo:** keep the Sample tasks and the two draft bets visible, or start empty? Graders may prefer seeing the structure; I kept them, clearly labelled Sample.
2. **Default model:** *resolved in STEP 7:* switched to `gemini-3.5-flash-lite` after the live eval (Flash models: 20 requests/day on the free tier).
3. **Persona mapping and elasticity defaults:** confirm they match Slide 1, or send the right mapping; it's a Settings change, not code.
4. **Copilot wording:** after the live eval, do you want stricter output (always the "From the data / Assumption" headings) at the cost of longer answers?
