# Growth Center: a command center for a college fest's attendee growth

RISA Labs Growth APM assignment, **Challenge A: Attendee Growth**.
Part 1 is the three-slide strategy. Part 2, this repo, is the working product: an analytics dashboard, a campaign and task manager, and an embedded AI copilot, all running on the provided attendee dataset or any file in the same format.

**Part 1 in one paragraph:** the 2026 plan targets 3,010 confirmed people (base) and 4,200 (stretch), paced on last year's confirmation curve, with five funded bets (₹20,500, 8.1 of ~10 owner-weeks) whose indicators the app tracks live. The plan's remaining values arrive with the Part 1 hand-off (pending).
→ full Part 1 below: [Part 1 — the strategy behind the product](#part-1--the-strategy-behind-the-product).

**Live app:** https://campaignmanagementtool.vercel.app (deploy your own: [docs/DEPLOY.md](docs/DEPLOY.md))
**Demo script:** [docs/DEMO.md](docs/DEMO.md) · **Decisions log:** [docs/DECISIONS.md](docs/DECISIONS.md) · **Screenshots:** [docs/screenshots/](docs/screenshots/)

---

## How to evaluate

The same guide is in the app: top bar → **How to test this**. A 3-minute click path is in [docs/DEMO.md](docs/DEMO.md).

**What you can change**

| What | How |
|---|---|
| Upload a file | Top bar → **Data → Upload .xlsx**: any workbook in the attendee format. The validator names the sheet and column of every problem and says how to fix it. |
| Download, edit in Excel, re-upload | Top bar → **Data → Download data (.xlsx)**: the active dataset with your data edits applied, in the upload format. Change anything, then upload it. |
| Edit the data here, with undo | **Manage → Data edits → New data edit**: registration status, add/remove a check-in, daily spend, targets (incl. budget); campaign owner and dates in Manage → Campaigns. Every edit is logged (what changed, before → after) and can be undone from its ⋯ menu; **Reset all edits** goes back to the source. |
| Change the assumptions | **Settings**: venue capacity, expected show-up before the fest, walk-ins, the cost rule (Invest more below × · Stop above ×), the Fix floor; everything else under Advanced. Every screen and the copilot recompute. |
| Apply a decision to the plan | **Channels**: click a decision (Invest more / Keep / Fix / Stop) → confirm sheet → Apply. Plan only, never the data; undo in **Manage → Decision log**. |
| Replay history | Top bar → **Data up to** (or **Before the fest** / **Latest**). Nothing after that date is used. |
| Start over | Top bar → **Data → Reset to original** (asks first; with shared saving it resets the workspace for everyone using the link). |

**Five checks to try** (no numbers are written here: they come from whatever data is loaded)

1. **A data edit moves every screen.** Note the visitors on Overview. In Manage → Data edits → New data edit → Check-ins, remove one admitted check-in: Overview, Channels (that campaign's show-up), any task's live KPI and the copilot's answer change together; Undo restores them.
2. **The decision follows the rules.** In Settings, lower "Stop above" and save: decisions change on Channels (and the chart's zones) and Diagnose. Advanced → Reset to defaults restores them.
3. **Replay to before the fest.** Click **Before the fest**: visitors become a projection marked est., steps after Confirmed say "not yet", and Could gain covers only the steps before the fest.
4. **Close the loop.** On Diagnose, **Create task** on the top problem. In Manage → Tasks open it: the drawer shows the KPI baseline → now → target. Make a data edit that touches that campaign and watch "now" move.
5. **Ask the copilot, then check it.** Click the speech-bubble **Ask** on any card: an "About" chip and three suggestions appear (no AI call yet). Pick one; open **Sources** under the answer: every number is matched to a tool result (✓ Numbers checked). Ask something the data cannot answer (a ticket price): it says so.

## Status: what was verified, and how

| Area | Verified live (deployed site) | Verified offline only |
|---|---|---|
| Dashboard, data edits, upload, download, replay, settings, tasks, decisions | Built and deployed on Vercel (the live bundle was checked to contain the latest build); browser-checked against the production build: **240 checks** on the original data, the uploaded 2026 dataset and an odd-but-valid file | — |
| Shared saving (Supabase) | Pill shows "Saved" on the live site (checked by hand) | Fallback (network error, 5xx, timeout, malformed row), two-tab merge (tasks, bets, decisions), refetch, shared reset: real supabase-js client against a fake PostgREST (this build environment cannot reach supabase.co) |
| Copilot | 30-question eval through the deployed `/api/chat`: 7/29 → 23/30 → **29/30** ([docs/eval-report.md](docs/eval-report.md)); final smoke test in [docs/smoke-report.md](docs/smoke-report.md) | Section-aware Ask (no call on click; About line in the payload), pre-fetch (1.00 model calls per vague question with the About chip vs 2.36 without, scripted model), rate limit, cache, quota message, error paths: mocked |
| UI clarity | — | A clutter budget on every screen, reviewed from 1440×900 screenshots by fresh reviewers that never saw the code, until zero violations ([docs/review/](docs/review/)) |

**Model and quota.** Default model `gemini-3.5-flash-lite` (fallbacks `gemini-3.8-flash`, `gemini-3.6-flash`). The Flash models allow only 20 free requests a day each. The panel limits each browser to 6 questions per 10 minutes, reuses cached answers for repeated questions, and pre-fetches the tools a question (or the card it was asked from) needs, so most questions need one model call. If the day's free quota runs out, it says so and points to the dashboard. A recorded walkthrough is the fallback: see [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Who it is for and which screen does what

| User | Their job | Screen |
|---|---|---|
| Growth lead | "Are we on track? Where do we lose people? What do we change?" | **Overview**: one verdict line, four tiles (visitors, registrations, spend vs budget, average cost per visitor), the funnel with Lost / % lost / Could gain, cost per visitor by campaign with the decision, and "Do this week" (before the fest) or "Fix for next edition" (after it). More detail (targets, projection, who the visitors are, trends, target history) is one collapsed line. |
| Growth lead, campaign owners | "How is my channel doing? Where should money go?" | **Channels**: the verdict (decision counts), a cost-vs-show-up chart with decision zones, the campaigns table (click a decision to apply it to the plan; Decisions | Plan toggle with Unallocated budget), share of spend vs visitors, the budget-shift simulator, a persona view. |
| Growth lead, campaign owners | "Where are we losing people? What do we act on?" | **Diagnose**: the biggest win, where we lose people (one row per step), one ranked list of problems to act on (leaks and flags merged) with Create task, and what predicts turning up. |
| Everyone, including volunteers | "What's my task, is it working, and when is it due?" | **Manage**: tasks (one line each, grouped by status, a status circle; a drawer with the live KPI baseline → now → target, evidence and history; list or board), campaigns, bets (import from CSV/JSON), the decision log (result so far, undo), data edits; the "You" picker. |
| Growth lead | "Change an assumption and see what moves" | **Settings**: five rows (capacity, expected show-up, walk-ins, the cost rule, the Fix floor) and Advanced. |
| Everyone | "Ask the data" | **Copilot** on every screen, and an **Ask** button on every data card: answers only from tool calls on the live data, checks every number, proposes tasks you confirm, previews decisions. |

Numbers come from the data (hover any number for its source). Only values that rest on an editable assumption carry the small **est.** marker.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React screens] --> ENG[Engine<br/>pure TypeScript]
    COP[Copilot panel] --> LOOP[Tool loop]
    LOOP --> TOOLS[14 tools] --> ENG
    ENG --> DS[(Dataset<br/>original JSON or uploaded .xlsx<br/>+ edit overlay)]
    UI --> STORE[(Workspace document<br/>tasks, bets, decisions, edits, settings)]
  end
  LOOP -- history + tool results --> API[/api/chat<br/>Vercel function/]
  API -- system prompt + tools --> GEM[Google Gemini<br/>function calling]
  STORE -- keys set --> SB[(Supabase<br/>one JSON row)]
  STORE -- no keys --> LS[(localStorage)]
  DS -. uploads .-> IDB[(IndexedDB)]
```

- **Engine** (`app/src/engine/`): cleaning, snapshot metrics, funnel, decisions, leaks, signals, simulator, bets and their import, task KPI progress (`taskKpi.ts`), decisions applied to the plan (`decisions.ts`), plain action titles (`plain.ts`). All pure functions of (dataset, edits, as-of date, assumptions). No numbers from the data live in code.
- **Presentation** (`app/src/ui/`): computed verdicts and titles (`verdicts.ts`), the merged problems list (`problems.ts`), this-week / next-edition actions (`actions.ts`), fitted chart axes (`chartAxes.ts`), the glossary, and the layout kit (Card with an "i" tooltip and Ask button, ActionRow, RowMenu, Drawer).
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

The screens and the copilot use plain words (`app/src/ui/glossary.ts`; system prompt rule 16). The precise definition is in the table above and in each label's tooltip.

| On screen | Precise term |
|---|---|
| Gave contact details | Identified (campaign-identified) |
| Registered | Registration |
| Confirmed their spot | Confirmed |
| Came to the fest | Reached the gate (confirmed and any check-in) |
| Let in (ticket verified) | Admitted (confirmed, admitted + verified) |
| Visitors | Verified visitors |
| Walk-ins (came without registering) / Other visitors | Walk-ins / side buckets |
| Show-up (of confirmed) | Confirmed people who reached the gate (any check-in record) ÷ confirmed — the Part 1 deck's definition |
| Attend (of identified) | Verified visitors ÷ people who gave contact details — the Part 1 deck's definition |
| Plan (Part 1) est. | A team input from `app/src/config/plan-2026.json`, not a measurement |
| Could gain … (est.) | Recoverable visitors: an upper bound for that step alone; the steps can't be added up (the funnel is strictly nested) |
| Where we lose people | Leaks |
| Average cost per visitor across paid campaigns | Blended cost benchmark |
| Invest more / Keep / Fix / Stop | SCALE / KEEP / FIX / STOP (the codes stay in the tooltip and the copilot's tool output) |
| Data up to <date> · Before / During / After the fest | As-of date · pre-event / event days / post-event |
| est. (tooltip "Estimate based on an editable assumption") | The assumption marker |
| Gave details → Registered, Registered → Confirmed, Confirmed → Came, Came → Let in | The four funnel steps |

## Part 1 — the strategy behind the product

> **Status of this section.** Part 1 is locked; its hand-off (`part1_handoff.md`) is the source for the plan file and
> this section, but it has **not been added to the repository yet** (`docs/part1-handoff.md` is missing). Everything
> the brief states is filled in below and in `app/src/config/plan-2026.json`; everything only the hand-off holds is
> marked *pending* — in the app it shows as "pending", never as a guess (`pendingFields()` lists them). Research and
> sources, the findings, the framework, tier values, channel spend, bet details and open questions 11 and 12 are
> pasted here once the hand-off is in the repository.

### Two layers, never mixed
- **Engine** (`app/src/engine/`): measures, diagnoses and recommends from the data only. No Part 1 conclusion is
  written into it; changing the data can change every recommendation.
- **Plan** (`app/src/config/plan-2026.json`, editable in the app under Settings → Advanced → 2026 plan): targets, tiers,
  guardrails, channel spend, persona calls, the five bets and their scale / change / stop rules, labelled
  **"Plan (Part 1)"** with the est. marker. Changing the plan changes only targets, pace, guardrails and bet flags.
  Where the data contradicts the plan, the screen says so (verdict "Plan: …", red / amber bet flags, "data disagrees"
  on a persona call).

### Numbers check
Every number the deck states that the 2025 data can reproduce is computed by the engine and asserted in
`app/src/engine/__tests__/deck.test.ts`. Nothing below is typed into the app.

| Deck number | App value (2025 data) | Where it appears | Check |
|---|---|---|---|
| 2,050 verified visitors | 2,050 | Overview Visitors tile; Tiers "Actual (this data)" | ✓ |
| ₹134 per visitor | ₹134 (₹2,74,000 ÷ 2,050 = ₹133.7) | Tiers "₹ / visitor, all"; guardrail "Cost per visitor (all)" | ✓ The Overview tile shows ₹142: it is the *average across paid campaigns* (walk-ins and unattributed visitors excluded), a different measure — both are labelled |
| Show-up 79% | 79.4% (1,985 reached the gate ÷ 2,500 confirmed) | Funnel "Confirmed → Came" (515 lost · 20.6%); copilot `get_overview` | ✓ |
| Scrollers 59–60% show-up | Paid Social 58.6%, Creator Partners 60.3% (Scrollers 59.2%) | Channels table "Show-up of confirmed"; Personas | ✓ |
| Scrollers 36% attend | 35.5% (515 ÷ 1,450) | Personas "Attend of identified" | ✓ |
| Plus-ones / Crew / Seekers rates | show-up 90.6% / 90.9% / 86.7%; attend 65.8% / 73.3% / 67.2% | Personas | computed and pinned; the deck's values are in the hand-off (pending comparison) |
| Confirmation curve 39 / 53 / 78% at 6 / 4 / 2 weeks out | 39.3 / 53.2 / 78.2% | Pace chart tooltip; `get_plan` | ✓ Definition that reproduces it: of the people confirmed at the end, the share who had registered *before* that date. (Confirmed-status-at-that-date gives 37 / 51 / 75%.) |
| Pace 1,170 / 1,600 / 2,350 (base 3,010) and 1,640 / 2,230 / 3,280 (stretch 4,200) | identical | Pace chart tooltip; pace flag | ✓ target × curve share in whole percent, rounded to tens — the deck's rounding |
| 60 gate rejections via ambassadors | 60 (450 reached the gate − 390 let in; 0 for every other campaign) | Funnel "Came → Let in"; bet 4 "Gate pass rate" 86.7% | ✓ |
| 425 never opened the form / 275 quit | 425 / 275 | Diagnose "275 people started registering, never finished"; `formFunnel()` | ✓ |
| Form completion 91% | 91.1% (2,800 ÷ 3,075 who opened it) | Bet 5 indicator | ✓ |
| Referred per 100 identified | 11.7 (410 ÷ 3,500 × 100) | Bet 3 indicator | computed; the deck's value is in the hand-off (pending comparison) |
| Bridge 2,050 → ~2,630 = +127 + 239 + ~214 | 2,050 computed; the three steps are plan values | `plan-2026.json` → `bridge` | start ✓; step names pending |

**Decisions that moved with the deck's show-up** (DECISIONS #117): total show-up 68.8% → 79.4%; Paid Social 50.0% →
58.6% (stays **Fix**); Creator Partners 50.0% → 60.3% (**Stop → Fix**, just above the 60% floor); the five other
campaigns stay **Invest more**. Neither paid channel became Invest more. On 2025 no campaign meets the Stop rule now.

### Calculations
- **Funnel model.** Gave details → Registered → Confirmed → Came (reached the gate) → Let in, strictly nested, one
  campaign per person. **Show-up** = came ÷ confirmed; **Attend** = verified visitors ÷ people who gave details.
- **Forecast of visitors** at any date = confirmed people × each channel's show-up + walk-ins. Show-up is measured once
  the fest starts; before it, the last finished edition's rate for that channel (`engine/pace.ts`).
- **Pace.** Confirmation curve of the last finished edition × the plan's confirmed targets (3,010 base, 4,200
  stretch). Behind base → the plan rule "spend the reserve; move money to the cheapest channel"; ahead of stretch →
  "check the busiest day against the 3,000 cap" (the cap and rule texts come from the plan file).
- **Guardrails.** Busiest day vs the cap (busiest-day share of the last edition, 69.8% in 2025, × the forecast before
  the fest); spend vs plan ±10% (plan spend × the last edition's cumulative spend curve); ₹ per visitor vs ₹134.
- **Tiers** (Base → Expected → Stretch → Ceiling) and **the optimiser** that built them: *pending — hand-off*. The
  app's budget-shift simulator (diminishing returns, editable saturation per channel) is the Part 2 tool for moving
  money; it is not the Part 1 optimiser.

### The five bets
Live in Manage → Bets (and `docs/bets-2026.csv`, generated from the plan file). Names are working titles until the
hand-off is in.

| # | Working name | Indicators (live = from the data, manual = entered by the owner) | Call · owner · ₹ · owner-weeks · rules |
|---|---|---|---|
| 1 | Peer over paid | live: paid vs peer ₹ per expected visitor (with every channel's value); live: ad click rate | pending |
| 2 | Show-up reminders | live: show-up (outcome); manual: WhatsApp opt-in, D−3 replies, block rate | pending |
| 3 | Referrals | live: referred per 100 identified | pending |
| 4 | Ambassadors | live: gate pass rate of ambassador sign-ups; manual: eligibility pass at sign-up, sign-ups per ambassador by pay | pending |
| 5 | Registration form | live: form completion (started → registered) | pending |

Funded: ₹20,500 · 8.1 of ~10 owner-weeks · 1.9 in reserve. Holdout where a bet has one: 15% ≈ 450 people, ~6-point
change detectable. **Not doing:** shuttle, refundable deposit, early sign-up nudges, more creator money (reasons:
pending). Flags: red (stop) is checked first, then green (scale), then amber (change); a red or amber flag offers
**Create task** (owner = bet owner, KPI = that indicator, due = as-of + 7 days, category = the bet).

### Research, assumptions, framework, findings, open questions
*Pending — hand-off.* Research and sources, the labelled assumptions, the prioritisation framework, the findings and
open questions 11 and 12 are pasted here from `docs/part1-handoff.md`. The assumptions the app itself uses are listed
with their sources in Settings and in [Data rules](#data-rules-and-metric-definitions).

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
  - `list_tasks` (with live KPI progress), `list_bets`, `list_decisions` (decision log with result so far);
  - `propose_task` and `propose_decision`, which **change nothing** (the person confirms / applies).
- **Loop:** browser → `/api/chat` (history + tool results) → Gemini returns text or function calls → the browser runs them → repeat, capped at 4 model calls (the last answers with tools off). Before the first call the app pre-fetches the tools the question obviously needs, so most questions take one call. Thought signatures are passed back unchanged.
- **Grounding check (client side):** every number in an answer is matched against that turn's tool results, tolerating rounding, %, ₹, lakh/crore and ×. The answer shows **✓ Numbers checked** or "⚠ N number(s) couldn't be checked", and a collapsed **Sources** toggle lists the tools in plain words, the model, and the raw tool calls and results.
- **Execution with confirmation:** `propose_task` shows an editable card. Only **Yes** creates the task, as `created_by: ai`, and the activity log records who confirmed it. Seeded example tasks are `created_by: seed` and labelled Sample.
- **Section-aware Ask:** every data card (and campaign, problem and bet rows) has an Ask button. It opens the copilot with an "About: …" chip and up to three computed suggestions; nothing is sent until the person picks one or types. The About line (section id, entity ids, as-of date) travels with the question and stays in the history, the section's tools are pre-fetched, and the answer shows the chip; New chat clears it.
- **Follow-ups** use the conversation history. **Conversations stay in each browser** (localStorage, per dataset); they are never written to the shared Supabase workspace (an older shared row's conversation is dropped on load). **Starter questions** are generated from the current diagnosis.
- **No key, no answers:** without `GEMINI_API_KEY` the panel says "Copilot not configured", with setup steps. It never shows canned replies.
- **Overload handling:** when Google returns 503 "high demand", 429, other 5xx errors or a timeout, the server retries up to 3 times per model with exponential backoff and jitter (≈1 s, 2 s, 4 s), inside a 25 s budget (the function is capped at 60 s; Vercel Hobby allows 300 s). It then falls back to `GEMINI_FALLBACK_MODELS` (default `gemini-3.8-flash,gemini-3.6-flash`, both labelled Stable by Google). A 429 "quota exceeded" moves to the next model at once. A 400 is never retried. The panel shows "The AI model is busy — retrying…" while it retries once more, then a friendly message with **Retry**, never raw JSON (that goes under "show working"). Each answer shows which model replied.
- **Quota protection:** 6 questions per 10 minutes per browser ("To save the free AI quota for everyone, wait N s"), an answer cache for identical questions on identical data (marked "(cached answer)", cleared when the data changes), and a plain "today's free AI quota is used up" message pointing to the dashboard and [docs/DEMO.md](docs/DEMO.md).
- **Evaluation:** [docs/copilot-evals.json](docs/copilot-evals.json) holds 32 questions (30 + two task-progress cases): lookups, calculations, comparisons, diagnosis, recommendations, after-edit, follow-ups, cannot-answer and execution. Expected numbers are **not stored**: each names a tool and path, and the engine computes the value at run time. `cd app && npm run eval` runs them against the live model and writes `docs/eval-report.md`.

## Testing

`cd app && npm test` runs offline (no network, no keys): **427 tests** in 32 files.

| Area | Files (tests) | What |
|---|---|---|
| Engine numbers | engine (14), funnel (17), overview (20), diagnosis (13), noshow (10), generated (14), edge (40), capacity-budget (11) | 2025 pins, nested funnel and side buckets, targets and pace, could-gain ranking, leaks, TS vs an independent Python reference (296 values), pre-event, zero spend, division audit, regressions |
| Robustness | fuzz (33), import (16), upload-messages (7), export (7) | 30 perturbed datasets with no NaN anywhere (engine, verdicts ≤ 25 words, every tool); xlsx import = source cell for cell; plain upload messages; download → upload = identical |
| Plan and tasks | decisions (10), taskKpi (6), qa-fixes (10), settings-bets (8), betsImport (4) | apply Stop / Fix / Invest more / Keep, exact undo, plan never over budget, data untouched; task KPI baseline → now moved by a data edit; sample tasks; bets KPIs; bets import per-row errors |
| Presentation | verdicts (9), problems (11), actions (8), chartAxes (4), listFormat (1) | computed verdicts on every dataset and date, leaks + flags merged and ranked like the funnel, plain action titles ≤ 60 chars, fitted axes |
| Saving | sync (19), manage (20) | Supabase fallback and three-way merge (tasks, bets, decisions), no write on open, edits → analytics, undo / reset |
| Copilot | copilot (41), ask (8), retry (16), quota (8), evals (8), why (4), help (3) | every tool on both datasets, scripted-model loop, grounding, section-aware Ask (suggestions on 3 datasets, About in the payload, 1.00 vs 2.36 calls), retries and fallbacks, quota, eval set validity |

**Browser check** (`app/scripts/browser-check.mjs`, Playwright + Chromium, against the production build): **240 checks** across every screen on the original data, the uploaded 2026 dataset and an odd-but-valid file, plus the copilot workflow with a test-only scripted model, section-aware Ask on every card (0 model calls on click), task drawer edits and status cycling that persist after a reload, the task KPI moved by a data edit, apply a decision → undo, the 2026 plan layer (plan cards, pace, guardrails, persona calls, the five bets with an owner-entered value, a plan rule turning a flag red → Create task, reset to the plan file), the 0d half-width layout at 1440 and stacked below 1280, the bets import, the clutter budget (no subtitles, ≤ 8-word titles, one button + ⋯ per row) and an alignment audit at 1280 / 1440 / 1920 px. All pass.

Other gates at every checkpoint: `tsc` (app, tests, api, evals), `oxlint`, `npm run build`, and a secret scan before every commit.

## Screenshots

Taken by the browser check from the production build (original data unless noted); the clutter-budget review shots are in [docs/review/](docs/review/).

| | |
|---|---|
| Overview ![Overview](docs/screenshots/01-overview-2025.png) | Channels ![Channels](docs/screenshots/02-channels-2025.png) |
| Diagnose ![Diagnose](docs/screenshots/02b-diagnose-2025.png) | Before the fest ![Before the fest](docs/screenshots/03-overview-2025-pre-event.png) |
| Manage → Tasks ![Tasks](docs/screenshots/08-manage-tasks.png) | Task KPI baseline → now ![Task KPI](docs/screenshots/18-task-kpi-progress.png) |
| Apply a decision ![Apply Stop](docs/screenshots/19-apply-stop.png) | Ask about a card ![Ask](docs/screenshots/16-ask-chip-channels.png) |
| Copilot answer with sources ![Copilot](docs/screenshots/13-copilot-demo.png) | Uploaded 2026 data ![2026](docs/screenshots/06-overview-2026.png) |
| Bets ![Bets](docs/screenshots/10-manage-bets.png) | Upload validator ![Upload](docs/screenshots/04-upload-dialog.png) |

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
