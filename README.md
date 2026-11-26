# Growth Center: a command center for a college fest's attendee growth

RISA Labs Growth APM assignment, **Challenge A: Attendee Growth**.
Part 1 is the three-slide strategy. Part 2, this repo, is the working product: an analytics dashboard, a campaign and task manager, and an embedded AI copilot, all running on the provided attendee dataset or any file in the same format.

**Part 1 in one paragraph:** <!-- fill: city choice, the visitor target (base vs stretch), the five bets in one line each -->
→ full Part 1 below: [Part 1 — the strategy behind the product](#part-1--the-strategy-behind-the-product).

**Live app:** https://campaignmanagementtool.vercel.app (deploy your own: [docs/DEPLOY.md](docs/DEPLOY.md))
**Demo script:** [docs/DEMO.md](docs/DEMO.md) · **Decisions log:** [docs/DECISIONS.md](docs/DECISIONS.md) · **Screenshots:** [docs/screenshots/](docs/screenshots/)

---

## How to evaluate

The same guide is in the app: top bar → **How to test this**.

**What you can change**

| What | How |
|---|---|
| Upload a file | Top bar → **Upload .xlsx**: any workbook in the attendee format. The validator names the sheet and column of every problem and says how to fix it. |
| Download, edit in Excel, re-upload | Top bar → **Download data (.xlsx)**: the active dataset with your data edits applied, in the upload format. Change anything, then upload it. |
| Edit the data here, with undo | **Manage → Data edits**: registration status, add/remove a check-in, daily spend, targets (incl. budget), campaign fields. Every edit is logged and can be undone; **Reset all edits** goes back to the source. |
| Change the assumptions | **Settings**: show-up and walk-in assumptions, venue capacity, decision thresholds, elasticity, persona mapping. Every screen and the copilot recompute. |
| Replay history | Top bar → **As of** (or Pre-event / Latest). Nothing after that date is used. |
| Start over | Top bar → **Reset to original** (asks first; with shared saving it resets the workspace for everyone using the link). |

**Four checks to try** (no numbers are written here: they come from whatever data is loaded)

1. **A data edit moves every screen.** Note verified visitors on Overview. In Manage → Data edits, remove one admitted check-in: Overview, Channels (that campaign's show-up) and the copilot's answer change together; Undo restores them.
2. **The decision follows the rules.** On Channels, open a campaign's "Why". In Settings, lower the STOP cost ratio and save: decisions change on Channels and Diagnose; Reset to defaults restores them.
3. **Replay to before the event.** Click Pre-event: visitors become a projection marked as an assumption, stages after Confirmed say "not yet", and the bottleneck ranks only the pre-event steps.
4. **Ask the copilot, then check it.** Ask "Which campaign has the worst show-up problem, and what should we do?" and open "show working": every number is in a tool result (grounded ✓). Ask something the data cannot answer (a ticket price): it says so.

## Status: what was verified, and how

| Area | Verified live (deployed site) | Verified offline only |
|---|---|---|
| Dashboard, data edits, upload, download, replay, settings | Built and deployed on Vercel; browser-checked locally against the production build (123 checks, both datasets plus an odd file) | — |
| Shared saving (Supabase) | Pill shows "Saved" on the live site (checked by hand) | Fallback (network error, 5xx, timeout, malformed row), two-tab merge, refetch, shared reset: real supabase-js client against a fake PostgREST (this build environment cannot reach supabase.co) |
| Copilot | 30-question eval through the deployed `/api/chat`: 7/29 → 23/30 → **29/30** ([docs/eval-report.md](docs/eval-report.md)), plus a 3-question smoke test after the last changes, 3/3 with one model call each ([docs/smoke-report.md](docs/smoke-report.md)) | Rate limit, cache, pre-fetch router (2.00 → 1.07 calls per question with a scripted model), quota-used-up message, error paths: mocked |

**Model and quota.** Default model `gemini-3.5-flash-lite` (fallbacks `gemini-3.8-flash`, `gemini-3.6-flash`). The Flash models allow only 20 free requests a day each, which the live eval exhausted; flash-lite answered every eval case. The panel limits each browser to 6 questions per 10 minutes, reuses cached answers for repeated questions, and pre-fetches the obvious tools so most questions need one model call. If the day's free quota runs out, it says so and points to the dashboard. On a paid key, set `GEMINI_MODEL=gemini-3.8-flash`.

## Who it is for and which screen does what

| User | Their job | Screen |
|---|---|---|
| Growth lead | "Are we on track? What will we end at?" | **Overview**: visitors, registrations and identified people against the targets in force, the gap, the required daily pace to the deadline, target version history, projection (actual vs projected, with its assumptions), the events → people funnel with drop %, side buckets, and registration and spend trends. A phase badge shows pre-event / event days / post-event. |
| Growth lead, campaign owners | "How is my channel doing? Where should money go?" | **Channels**: sortable per-campaign table (identified → visitors, show-up, cost per registration and visitor, spend share vs outcome share, momentum, SCALE/KEEP/FIX/STOP with reasons), persona view, share chart, budget-shift simulator. |
| Growth lead, campaign owners | "Where are we losing people? What do we do this week?" | **Diagnose**: bottleneck strip, flags by severity with evidence, leaks (count, computed why, action, paged list of affected people), show-up signals, and **Create task** on every leak and flag. |
| Everyone, including volunteers | "What's my task, and when is it due?" | **Manage**: tasks (owner, deadline, status, KPI and target, filters: mine / overdue / due in 7 days), campaigns (owner, dates, planned budget, status, notes), bets / experiments, and data edits with an edit log (undo, reset). |
| Growth lead | "Change an assumption and see what moves" | **Settings**: expected show-up, walk-in share, windows, decision thresholds, simulator saturation per channel, persona mapping, Reset to defaults. |
| Everyone | "Ask the data" | **Copilot** side panel on every screen: answers only from tool calls on the live data, shows its working, checks every number, proposes tasks you confirm. |

Every number on screen carries a marker: **D** = computed from the data (with your edits, as of the selected date), **A** = an assumption or plan.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React screens] --> ENG[Engine<br/>pure TypeScript]
    COP[Copilot panel] --> LOOP[Tool loop]
    LOOP --> TOOLS[12 tools] --> ENG
    ENG --> DS[(Dataset<br/>original JSON or uploaded .xlsx<br/>+ edit overlay)]
    UI --> STORE[(Workspace document<br/>tasks, bets, edits, settings, chat)]
  end
  LOOP -- history + tool results --> API[/api/chat<br/>Vercel function/]
  API -- system prompt + tools --> GEM[Google Gemini<br/>function calling]
  STORE -- keys set --> SB[(Supabase<br/>one JSON row)]
  STORE -- no keys --> LS[(localStorage)]
  DS -. uploads .-> IDB[(IndexedDB)]
```

- **Engine** (`app/src/engine/`): cleaning, snapshot metrics, funnel, decisions, leaks, signals, simulator, bets. All pure functions of (dataset, edits, as-of date, assumptions). No numbers from the data live in code.
- **Data**: the original attendee workbook ships as `app/public/data/source.json`. **Upload .xlsx** parses any attendee-format workbook in the browser (SheetJS CE 0.20.3 from the vendor CDN) and validates it against the Field guide. Errors block the file entirely; warnings are shown. Uploads stay in this browser's IndexedDB. **Download data (.xlsx)** exports the active dataset with every data edit applied, in exactly the upload format (same sheets and columns, plus Read me and Field guide), so it can be changed in Excel and uploaded again. Export → import gives the identical snapshot on both datasets (tested).
- **Edits** are an overlay (`engine/edits.ts`): the source is never modified, and every edit is logged with who, when and before → after, with undo per edit.
- **Saving**: one JSON document per team (`supabase/schema.sql`). It saves to Supabase when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set, otherwise to localStorage. The status pill shows Saved / Saving / Offline (this browser only).
- **Copilot**: the model runs on the server; **tools run in the browser** on exactly what you see. See [Copilot design](#copilot-design).

## Data rules and metric definitions

All rules come from the dataset's own "Read me" and "Field guide" sheets, plus product decisions logged in [docs/DECISIONS.md](docs/DECISIONS.md).

| Term | Definition |
|---|---|
| **As-of date** | End of that day in IST. Nothing after it is used, so moving the date replays history without leakage. Target versions and status history use the latest version on or before the date. |
| **Duplicates** | Rows repeating the same stable ID (activity, history, check-in, …) are import copies and count once. |
| **Identified** | Distinct external people first seen on or before the date. The **funnel and its rates use campaign-identified people only** (attributed to a campaign); walk-ins are a side bucket. The Identified **goal counts only people identified on or before its deadline** (the event opening); people identified later, such as walk-ins at the gate, are shown separately on the card. |
| **Registration** | Distinct external people with a registration on or before the date (earliest registration if several). |
| **Verified visitor** | Distinct external person with an **admitted + verified** check-in on or before the date. Internal/staff/test people, denied, pending and unverified scans never count. |
| **Attribution** | One campaign per person for the whole funnel: the campaign on their registration if they registered, otherwise their first-touch campaign. People with neither (walk-ins) are unattributed. Email and engagement rates use each interaction's own campaign (labelled in the UI). |
| **Nested funnel** | Identified ⊇ registered ⊇ confirmed ⊇ **reached gate** (confirmed and any check-in) ⊇ **admitted** (confirmed and verified). |
| **Side buckets** | Verified visitors outside the nested funnel: attended without confirming (registered, not confirmed), attended without registering (not walk-ins), walk-ins. **Admitted + the three side buckets = verified visitors** (tested on every date of both datasets). |
| **Show-up rate** | Registered verified visitors ÷ registrations. Not available before the event. |
| **Cost per registration / visitor** | Net spend ÷ outcomes. **Null ("not available") when spend ≤ 0**, never ₹0. |
| **Blended cost benchmark** | Net spend of campaigns with spend > 0 ÷ the outcomes attributed to those campaigns. Walk-ins and zero-spend campaigns are excluded. Used by the SCALE/FIX/STOP rules. Labelled "campaign visitors only, benchmark for decisions". It differs from the Overview's headline cost per verified visitor, labelled "all visitors incl. walk-ins", which divides all spend by every visitor. Both labels appear in the UI (with an ⓘ explanation) and in the copilot's tool outputs. |
| **Decisions** | SCALE / KEEP / FIX / STOP from cost ratio vs the benchmark, show-up and conversion. Every threshold is an editable assumption (Settings). Zero-spend campaigns are decided on show-up and conversion only. |
| **Bottleneck** | Ranked by **recoverable visitors**, not raw rate: for each step, +N = people entering × (best campaign's rate − overall rate) × conversion from the next stage to admitted. Only campaigns with ≥ `bottleneckMinPeople` (assumption, 50) people at the step can be "best". Each +N is an upper bound for that step alone; the values are not additive. Before the event, only the pre-event steps are ranked. |
| **Projection** | Before the event: registration run-rate × expected show-up (assumption) + walk-in share (assumption). From the event's start: actuals. |

### Glossary: the words on screen

The screens and the copilot use plain words (`app/src/ui/glossary.ts`; system prompt rule 16). The precise definition is in the table above and in each label's tooltip. Only words changed; no number or rule changed.

| On screen | Precise term |
|---|---|
| Gave contact details | Identified (campaign-identified) |
| Registered | Registration |
| Confirmed their spot | Confirmed |
| Came to the fest | Reached the gate (confirmed and any check-in) |
| Let in (ticket verified) | Admitted (confirmed, admitted + verified) |
| Visitors | Verified visitors |
| Walk-ins (came without registering) / Other visitors | Walk-ins / side buckets |
| Turn-up rate | Show-up rate (registered verified visitors ÷ registrations). Note: the rate is per registration, not per confirmed person; the tooltip says so. |
| Could gain … (est.) | Recoverable visitors: an upper bound for that step alone; the steps can't be added up (the funnel is strictly nested) |
| Where we lose people | Leaks |
| Average cost per visitor across paid campaigns | Blended cost benchmark |
| Invest more / Keep / Fix / Stop | SCALE / KEEP / FIX / STOP (the codes stay in the tooltip and the copilot's tool output) |
| Data up to <date> · Before / During / After the fest | As-of date · pre-event / event days / post-event |
| est. (tooltip "Estimate based on an editable assumption") | The assumption marker |
| Gave details → Registered, Registered → Confirmed, Confirmed → Came, Came → Let in | The four funnel steps |

## Part 1 — the strategy behind the product

Filling this section is text only: replace each `<!-- fill -->` marker. The bets themselves go into the app with
Manage → Bets → **Import bets** ([template](docs/bets-template.csv), [columns and KPI ids](docs/bets-template.md)).

### Research
<!-- fill: what was looked at (the dataset, comparable fests, no-show benchmarks), 3–5 findings, each with its source number -->

### Target model
<!-- fill: the funnel math — gave details → registered → confirmed → came → let in — with base vs stretch rates and the resulting visitor target -->

| Step | Base rate | Stretch rate | Source / reasoning |
|---|---|---|---|
| Gave details → Registered | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| Registered → Confirmed | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| Confirmed → Came | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| Came → Let in | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| **Visitors** | <!-- fill --> | <!-- fill --> | |

### Five bets and the prioritization framework
<!-- fill: the framework (e.g. impact × confidence × cost) in two sentences -->

| # | Bet | Hypothesis | KPI (id) | Owner | Budget | Score |
|---|---|---|---|---|---|---|
| 1 | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| 2 | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| 3 | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| 4 | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> |
| 5 | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> | <!-- fill --> |

### Indicators and thresholds
<!-- fill: for each bet, the leading indicator, the scale / change / stop thresholds and when they are checked; these match the Import bets columns -->

### Assumptions
| Assumption | Value | Why / source | Where it lives in the app |
|---|---|---|---|
| <!-- fill --> | <!-- fill --> | <!-- fill --> | Settings / Import bets |

### Sources
<!-- fill: the three-slide PDF link and every research source, numbered as referenced above -->

## How "nothing hard-coded" is proven

Graders may change the data, so no number, campaign, channel, date or event length from the provided file appears in code, UI text, the copilot prompt or insight wording. The provided 2025 numbers appear **only in tests**, as regression pins.

1. **A second, different dataset**: `verification/generate_dataset.py` writes a seeded workbook that changes everything the 2025 file fixes:
   - renamed campaigns with new IDs, one channel removed and one added (`radio`);
   - 2026 dates and a **three-day** event across a month boundary;
   - three target versions, a zero-spend campaign, vendor credits and planted duplicates;
   - traps: internal people registered under a campaign, staff/test scans, denied/pending/unverified scans, re-attributed registrations, cancelled people who still come, unregistered people admitted at the gate.
2. **An independent reference calculator**: `verification/reference_calc.py` (pandas) is written from the Field guide rules, not ported from the TypeScript. The engine must match it on every metric, on four dates of the generated file: **296 comparisons, 0 mismatches** (`generated.test.ts`). The same script reproduces the verified 2025 numbers from the original workbook.
3. **Invariants on both datasets, every week and every event day**: the nested funnel never increases; admitted + side buckets = verified visitors; campaign totals plus unattributed = totals.
4. **A scan for leftovers**: no 2025 campaign, owner or event name, and no "2025" as a token, appears anywhere in the engine output on the 2026 data (`generated.test.ts`).
5. **Settings over constants**: every policy number (thresholds, expected show-up, windows, elasticity, persona mapping) lives in one editable config (`engine/config.ts`), labelled as an assumption with its source.

The browser check runs every screen on both datasets (see Testing).

## Copilot design

- **Grounding rule:** the model may only use tool results from the current conversation; every number must come from a tool or from `calculate`. Answers separate **"From the data:"** from **"Assumption:"**. When the data can't answer, the copilot says so, names the missing field (via `get_schema`) and suggests what data would answer it. The system prompt lives on the server (`app/api/chat.ts`).
- **Tools** (`app/src/copilot/tools.ts`), run in the browser on the current dataset, edits and as-of date, with strict argument validation:
  - `get_overview`, `get_campaigns`, `diagnose`, `get_leaks` (counts only, no personal data), `get_signal_lifts`;
  - `simulate_reallocation` (labelled an assumption);
  - `query` (safe aggregates; row mode drops names) and `calculate`;
  - `get_schema` (includes what the data does **not** contain, generated from the real columns);
  - `list_tasks`, `list_bets`;
  - `propose_task`, which **creates nothing**.
- **Loop:** browser → `/api/chat` (history + tool results) → Gemini returns text or function calls → the browser runs them → repeat, capped at 4 model calls (the last answers with tools off). Before the first call the app pre-fetches the tools the question obviously needs, so most questions take one call. Thought signatures are passed back unchanged.
- **Grounding check (client side):** every number in an answer is matched against that turn's tool results, tolerating rounding, %, ₹, lakh/crore and ×. The answer shows **✓ Numbers checked** or "⚠ N number(s) couldn't be checked", and a collapsed **Sources** toggle lists the tools in plain words, the model, and the raw tool calls and results.
- **Execution with confirmation:** `propose_task` shows an editable card. Only **Yes** creates the task, as `created_by: ai`, and the activity log records who confirmed it. Seeded example tasks are `created_by: seed` and labelled Sample.
- **Follow-ups** use the conversation history. **Conversations stay in each browser** (localStorage, per dataset); they are never written to the shared Supabase workspace (an older shared row's conversation is dropped on load). **Starter questions** are generated from the current diagnosis.
- **No key, no answers:** without `GEMINI_API_KEY` the panel says "Copilot not configured", with setup steps. It never shows canned replies.
- **Overload handling:** when Google returns 503 "high demand", 429, other 5xx errors or a timeout, the server retries up to 3 times per model with exponential backoff and jitter (≈1 s, 2 s, 4 s), inside a 25 s budget (the function is capped at 60 s; Vercel Hobby allows 300 s). It then falls back to `GEMINI_FALLBACK_MODELS` (default `gemini-3.8-flash,gemini-3.6-flash`, both labelled Stable by Google). A 429 "quota exceeded" moves to the next model at once. A 400 is never retried. The panel shows "The AI model is busy — retrying…" while it retries once more, then a friendly message with **Retry**, never raw JSON (that goes under "show working"). Each answer shows which model replied.
- **Quota protection:** 6 questions per 10 minutes per browser ("To save the free AI quota for everyone, wait N s"), an answer cache for identical questions on identical data (marked "(cached answer)", cleared when the data changes), and a plain "today's free AI quota is used up" message pointing to the dashboard and [docs/DEMO.md](docs/DEMO.md).
- **Evaluation:** [docs/copilot-evals.json](docs/copilot-evals.json) holds 30 questions: lookups, calculations, comparisons, diagnosis, recommendations, after-edit, follow-ups, cannot-answer and execution. Expected numbers are **not stored**: each names a tool and path, and the engine computes the value at run time. `cd app && npm run eval` runs them against the live model and writes `docs/eval-report.md`.

## Testing

`cd app && npm test` runs offline (no network, no keys): **354 tests**.

| File | Tests | What |
|---|---|---|
| `engine/__tests__/engine.test.ts` | 14 | original regression pins (2025) |
| `engine/__tests__/import.test.ts` | 16 | xlsx import = source.json cell for cell; every validation error/warning path |
| `engine/__tests__/fuzz.test.ts` | 33 | 30 perturbed variants of both datasets (dropped rows, deleted campaign, no-spend campaign, refunds, zero budget, no targets, all cancelled, no check-ins, one-day event, dates +1 year, conflicting duplicate IDs, random nulls): nothing throws, no NaN/Infinity anywhere (engine + every tool), funnel invariants hold; scanner self-test; writes the odd-but-valid upload |
| `engine/__tests__/upload-messages.test.ts` | 7 | every upload problem names the sheet and column and says how to fix it |
| `engine/__tests__/export.test.ts` | 7 | Download data (.xlsx) → re-import = identical snapshot on every replay date, with and without edits, both datasets |
| `engine/__tests__/capacity-budget.test.ts` | 11 | venue capacity assumption (unset = unchanged; caps the pre-event projection; binds / does not bind on the peak day; copilot), budget edit → pacing, flags, copilot |
| `engine/__tests__/generated.test.ts` | 14 | TS engine vs independent Python reference (296 values), adaptability, no 2025 leftovers |
| `engine/__tests__/edge.test.ts` | 40 | pre-event, zero spend, single/no target, empty optional sheet, division audit, regressions for every bug fixed |
| `engine/__tests__/funnel.test.ts` | 17 | nested funnel + side-bucket invariants on both datasets; 2025 pins incl. decisions |
| `engine/__tests__/overview.test.ts` | 20 | targets/pace, deadline split (walk-ins), pre-event projected visitors and "not yet" stages, version history (no leakage), funnel steps, personas, shares |
| `engine/__tests__/diagnosis.test.ts` | 13 | bottleneck ranked by recoverable visitors (formula, threshold, pre-event steps), leak people lists, insight → task drafts |
| `engine/__tests__/qa-fixes.test.ts` | 10 | Sample tasks before the event with owners spread, workspace upgrade, untestable signals, Channels default order (both datasets) |
| `engine/__tests__/settings-bets.test.ts` | 8 | assumption validation, bets KPIs on both datasets, suggestions |
| `state/__tests__/sync.test.ts` | 13 | Supabase fallback (network, 5xx, timeout, malformed row — never overwritten), failed save kept locally, two tabs editing → both survive, deletions and resets not resurrected, merge rules |
| `state/__tests__/manage.test.ts` | 20 | data edits flow into analytics, undo/reset, reload persistence, saving policy, API stub, Supabase URL normalisation (request URL checked) |
| `copilot/__tests__/copilot.test.ts` | 39 | every tool on both datasets and after an edit, scripted-model loop (confirmation, round cap, errors, follow-ups), grounding, server validation + mocked Gemini call, cost labels, Identified by deadline |
| `copilot/__tests__/retry.test.ts` | 16 | mocked SDK: 503 → success, 429 → success, quota 429 → next model at once, primary exhausted → fallback, all fail → friendly busy, 400 not retried, 404 skips model, time budget; client busy retry + messages |
| `copilot/__tests__/quota.test.ts` | 8 | per-browser limit, answer cache (follow-ups keyed by context; errors and proposals never cached; cleared on data change), pre-fetch router (1 model call), calls per question before → after, "quota used up" message |
| `copilot/__tests__/evals.test.ts` | 8 | eval set validity; every expectation resolves on both datasets; scoring |

**Browser check** (`app/scripts/browser-check.mjs`, Playwright + Chromium, against the production build): **159 checks** across every screen on the original **and** the uploaded 2026 dataset, plus the full demo workflow with a test-only scripted model. All pass. Screenshots are in `docs/screenshots/`.

Other gates at every checkpoint: `tsc` (app, tests, api, evals), `oxlint`, `npm run build`, and a secret scan before every commit.

## Run it locally

```bash
cd app && npm ci
```

```bash
npm run dev
```

The app opens with the original dataset and saves to localStorage. The copilot needs the serverless function: use `vercel dev` with `GEMINI_API_KEY` set, or deploy. Other commands: `npm test`, `npm run build`, `npm run eval` (live copilot evaluation; needs `GEMINI_API_KEY`).

To rebuild the verification fixtures (Python 3 with `pandas` and `openpyxl`), see [verification/README.md](verification/README.md).

**Deploy:** [docs/DEPLOY.md](docs/DEPLOY.md), click by click.

## Tools used (all free tiers)

| Tool | Plan | Used for |
|---|---|---|
| React 19 + TypeScript + Vite | open source | app |
| recharts | open source | charts |
| SheetJS CE 0.20.3 (cdn.sheetjs.com) | open source | .xlsx parsing (the npm `xlsx` 0.18.5 has unpatched advisories) |
| Google Gemini API, `@google/genai` | free tier (`gemini-3.5-flash-lite` default, chosen by the live eval) | copilot |
| Vercel | Hobby | hosting + `/api/chat` function |
| Supabase | Free | optional shared saving (one JSON row) |
| Vitest, Playwright, oxlint | open source | tests, browser check, lint |
| pandas, openpyxl | open source | dataset generator + independent reference calculator |
| Claude Code | — | AI pair-programmer used to build and test the code |

**Reused, modified, verified:** the starter bundle contained a TypeScript engine and the dataset converted to JSON. The engine was reworked so that nothing depends on the 2025 data. The literal audit and every change are listed in `docs/DECISIONS.md` and the step reports. It was verified against the independent Python reference and on a generated dataset. The Vite template was replaced.

## Known limitations

- **Supabase: verified live by hand, otherwise mocks only.** On the deployed site the pill shows "Saved". The fallback, timeout, merge and refetch logic is tested against a fake PostgREST running the real supabase-js client; this build environment cannot reach supabase.co.
- **Shared saving is a merge, not real-time.** Changes from someone else appear on window focus or within 20 s. Two saves at the same moment merge item by item (tasks, data edits, bets, campaign notes, copilot turns); if both change the *same* item, the later save wins for that item. Settings (assumptions) merge as one value. The check-then-write is not atomic, so two saves within the same few milliseconds can still lose one side's item.
- **Fallback when Supabase is down.** If Supabase is unreachable, paused, slower than 5 s, returns an error or a malformed row, the app loads this browser's copy and the pill says "Offline (this browser only) — shared save unavailable". A malformed remote row is never overwritten. Every change is also written to this browser at once.
- **Uploads are per browser.** An uploaded dataset lives in that browser's IndexedDB. Another browser sees the original dataset; the upload's workspace (tasks, edits) is saved and comes back if the same file is uploaded again.
- **Open demo access.** With Supabase, the demo RLS policy lets anyone with the anon key read and write the workspace. Real use needs Supabase Auth.
- **Copilot evaluated live once.** The 30-question eval ran through the deployed app (29/30 after fixes). The later quota changes (pre-fetch router, 4-call cap, cache) were tested with scripted models and a 3-question live smoke test only, to save the free quota. Model wording varies; the grounding badge and "show working" make each answer checkable.
- **Free-tier limits and overload.** The free Gemini tier allows few requests per day per model (20 for the Flash models). The per-browser limit, cache and pre-fetch stretch it, and when it runs out the panel says so. Google sometimes returns "high demand" (503); retries and fallback models absorb short spikes. Switching to a fallback model in the middle of a tool-calling turn has not been tested against the live API.
- **IST only.** Snapshots use end-of-day IST, per the Field guide. A file declaring another timezone imports with a warning.
- **Bundle size.** The main bundle is about 230 kB gzip (recharts). The xlsx parser and Supabase client load only when used.

Part 1 sources and the three-slide PDF: see [Part 1 → Sources](#sources).
