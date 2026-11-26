# Decisions log

Order of priority used: (1) PDF Part 2 + grading table, (2) Rule #1 — nothing hard-coded, (3) earlier decisions (steps 0–1), (4) simplest option a grader can see working.

## Steps 0–1 (decided by the product owner)
- One campaign per person for the funnel (registration campaign if registered, else first touch). Check-in campaign_id not used.
- Cost metrics null when spend ≤ 0; zero-spend campaigns decided on show-up/conversion only, with an info flag.
- Blended cost benchmark = net spend of campaigns with spend > 0 ÷ outcomes attributed to them (walk-ins excluded).
- Funnel strictly nested from "confirmed" down; side buckets: attended without confirming, attended without registering, walk-ins.
- Seeded tasks: created_by "seed", label "Sample"; only user-confirmed copilot tasks are created_by "ai".
- Non-IST timezone / non-INR currency / registration before first_seen → warnings, not blocks.
- Email/engagement rates grouped by the interaction's own campaign (label exposed).
- Elasticity overrides paid_social / creators kept as editable defaults, source "assumption (Slide 1)".

## Overnight (steps 2–5)

### M1 Overview + Channels
1. **Required daily pace deadlines.** Identified people and registrations must be reached by the event start date; verified visitors by the last event day, counting only event days after the as-of date. *Options:* one deadline (event end) for all three. *Why:* identification and registration happen before the event, visits only on event days, so one deadline would understate the pace needed. *Reverse:* `targetProgress()` in `engine/overview.ts`.
2. **Target versions shown only if effective on or before the as-of date.** *Options:* show the full history. *Why:* Rule "no later outcome in an earlier snapshot"; a plan made later isn't known earlier. *Reverse:* remove the filter in `targetVersions()`.
3. **Funnel chart** uses a square-root axis, colours events and people differently, and computes drop % only between steps of the same unit (no % from form starts to identified). *Why:* impressions are orders of magnitude larger than admissions, and events are not people. *Reverse:* `funnelSteps()` / `Overview.tsx`.
4. **Outcome share = verified visitors after the event starts, registrations before.** Applies to "spend share vs outcome share" and the share chart. *Options:* always visitors, which is n/a before the event. *Why:* the comparison must work on every as-of date. *Reverse:* `outcomeShares()` and the Channels column.
5. **Share chart uses all attributed verified visitors**, not only the nested "admitted" (confirmed) stage. *Why:* cost per visitor and the benchmark use all attributed visitors, so the chart stays consistent with them. *Reverse:* swap `visitorShare` for a share of `funnel.admitted`.
6. **Personas mapped by channel id, first match wins** if a channel is listed twice. Drop-ins = every identified person and visitor with no campaign (walk-ins plus any other unattributed). Mapped channels missing from the dataset are listed, not errors. *Why:* a new channel must never be dropped. The generated data's `radio` shows as Unmapped and `creators` as absent. *Reverse:* `personaRollup()`; the mapping is in Settings (M3).
7. **Momentum shows "n/a — event started" on Channels from the event's start.** The engine still computes it. *Why:* after registrations close, every campaign shows −100%, which is true but misleading; the decision rules already use momentum before the event only. *Reverse:* the Channels momentum cell.
8. **Bundle size warning accepted.** recharts makes the main chunk about 227 kB gzip. The xlsx parser and Supabase client are lazy-loaded. *Why:* simplest; still loads fast on the free Vercel tier. *Reverse:* add `React.lazy` per page or manual chunks.

### M2 Diagnose
9. **Bottleneck strip = conversion between nested people stages** (identified → registered → confirmed → reached gate → admitted). The gate steps show n/a before the event. *Options:* include marketing event steps. *Why:* events are not people, so rates across them mislead. *Reverse:* `bottleneckStrip()` in `engine/diagnosis.ts`.
10. **Leak "Create task" picks the campaign with the most affected people**, and its owner becomes the task owner. Flags use their own campaign; all-campaign flags go to the current user ("You"). Deadline = as-of + 7 days; the KPI target is left empty for a person to set. *Options:* a fixed owner. *Why:* the brief says owner = campaign owner. Inventing a KPI target number would break "no invented numbers". *Reverse:* `taskDraftFromLeak` / `taskDraftFromFlag`.
11. **The copilot never gets personal lists.** Leaks now carry the full people list for the Diagnose screen (paged 20), but the copilot tool will expose only counts and the by-campaign split. *Why:* the brief says "no personal data dumps". *Reverse:* the `get_leaks` tool (M4).
12. **Weak evidence** = a signal verdict of "too few people to judge" (fewer than `signalMinPeople` on either side) or "insufficient data". It gets a "weak evidence" badge.

### M3 Settings + Bets
13. **Settings uses a draft with explicit Save**: values are validated and stay unsaved until Save; Reset to defaults saves at once. *Options:* apply every keystroke. *Why:* a half-typed threshold would flicker every screen and could be invalid (e.g. SCALE ratio above STOP). *Reverse:* call `mutateWs` from the field `onChange`.
14. **Bet KPIs come from a fixed catalog** of 9 metrics the engine computes (show-up, conversion, confirmed rate, cost per visitor/registration, visitors, registrations, identified, spend), over the linked campaigns or all of them. *Options:* free-text KPIs. *Why:* "adding a bet must be a data change, not code" and a running bet must show a computed current value. *Reverse:* extend `BET_KPIS` / `betKpiValue` in `engine/bets.ts`.
15. **Bet suggestion rule**: stop when at or worse than the stop line; scale when at or better than the scale line; change when worse than the change line; otherwise keep running. "Better" follows the KPI (costs: lower is better). It's shown only for status "running". *Reverse:* `suggestBetStatus()`.
16. **Two placeholder bets** ("Bet n — draft — Part 1 pending") are seeded in every workspace with no numbers, labelled Sample; older saves get them on load. *Reverse:* `seedBets()`.
17. **Saving policy (bug fix)**: localStorage saves immediately; Supabase is debounced 400 ms and flushed on page hide or close. *Why:* the browser check showed a change made just before a reload was lost. *Reverse:* `state/saver.ts`.

### M4 Copilot
18. **Default model `gemini-3.8-flash`** (override with `GEMINI_MODEL`). *Options:* `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3-flash-preview`. *Why:* Google's pricing page (aistudio.google.com/docs/pricing, read 2026-11-26) lists Gemini 3.8 Flash input and output as "Free of charge" on the free tier, and the function-calling docs use it. Free-tier rate limits per model were not published on the rate-limits page. *Reverse:* set `GEMINI_MODEL`.
19. **SDK: `@google/genai` `ai.models.generateContent`** with `functionDeclarations[].parametersJsonSchema`, `toolConfig.functionCallingConfig.mode = AUTO`, temperature 0.2. The newer docs push the Interactions API, but generateContent is in the installed SDK (3.6.1) and its types. *Why:* a stateless server is simplest on Vercel, and the browser keeps the history. *Reverse:* `api/chat.ts` only.
20. **Server owns the key and the system prompt; the browser owns the tools.** The browser sends history, tool declarations and a short context line. The server validates roles, part types (only text / thought / thoughtSignature / functionCall / functionResponse), size, and tool names against an allow-list. It returns the model content untouched, so Gemini 3 thought signatures go back unchanged. *Why:* tools must run on the browser's live dataset, edits and as-of date, and nothing secret is in the declarations. *Reverse:* move declarations server-side (a test already checks name parity).
21. **History is committed only when a turn completes with an answer.** On errors or the 6-round cap the turn is shown with its error, and the history stays as before, so no dangling function call is sent next time. History is trimmed to 40 contents, always starting at a user question.
22. **Grounding check** = every number in the answer must equal, within the rounding of its displayed decimals, a number in that turn's tool results (numeric leaves and numbers inside tool strings), the user's question, or a `calculate` result. Units handled: %, ₹, Indian grouping, lakh/crore/k, ×, pp. ISO dates, ids (C01, K-101) and bare integers ≤ 10 are skipped. **Bug found and fixed:** an earlier "looks like a year" exemption skipped counts such as 2050; it was removed and a test added.
23. **No personal data to the model**: `get_leaks` gives counts by campaign only; `query` row mode drops `person_name` and caps at 20 rows.
24. **`get_schema` "not in data" is generated** by testing a list of commonly asked concepts (cancellation reasons, ticket price, demographics, capacity, feedback, creative, location, competitors) against the active dataset's real column names. Adding a `cancel_reason` column removes it from the list (tested).
25. **Conversation is stored per dataset** in the workspace (last 30 turns, last 40 history contents), so it is saved with everything else and survives a reload.
26. **Evals store no expected numbers**: each expectation is a tool plus a path such as `campaigns[min:show_up_rate].show_up_rate`, computed by the engine at run time. As-of dates are keywords (latest, pre-event). `npm run eval` calls the same server handler in-process and writes `docs/eval-report.md`; without a key it writes "Not run".
27. **The fake model is test-only** (`scripts/fake-model.mjs`, `src/copilot/__tests__/fakeModel.ts`). It reaches the app only through Playwright request interception or test injection; the app has no switch for it. Like the real model, its answers copy numbers from tool results.

### M5 Demo
28. **The demo uses the worst-show-up campaign, computed live**, not a named campaign. The data edit removes up to 3 admissions of that campaign's confirmed registrants, so the second answer must differ and must match the Channels value (checked). *Why:* the same demo works on any dataset.
