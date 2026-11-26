# Copilot eval report

Run at 2026-11-26T13:09:10.273Z · via the deployed app (https://campaignmanagementtool.vercel.app/api/chat) · dataset: original · pacing ≥ 6 s between model calls

Primary model: `gemini-3.8-flash` · fallbacks: `gemini-3.6-flash`, `gemini-3.5-flash-lite`

**7 / 29 passed** (1 skipped because the model stayed busy). A case passes when every check passes: expected tool used, expected engine values stated, grounding check clean, and where relevant the data gap admitted or the task only proposed.

Answers by model: `gemini-3.5-flash-lite` 13 · `gemini-3.6-flash` 1 · fallback used in: q06, q17, q18, q20, q21, q22, q23, q24, q25, q27, q28, q29, q30

| case | category | result | model |
|---|---|---|---|
| q01 | lookup | FAIL | — |
| q02 | lookup | FAIL | — |
| q03 | lookup | FAIL | — |
| q04 | lookup | FAIL | — |
| q05 | lookup | FAIL | — |
| q06 | calculation | pass | gemini-3.5-flash-lite |
| q07 | calculation | FAIL | — |
| q08 | calculation | FAIL | — |
| q09 | calculation | FAIL | — |
| q10 | comparison | FAIL | — |
| q11 | comparison | FAIL | — |
| q12 | comparison | FAIL | — |
| q13 | comparison | skipped: model busy | — |
| q14 | diagnosis | FAIL | — |
| q15 | diagnosis | FAIL | — |
| q16 | diagnosis | FAIL | — |
| q17 | diagnosis | pass | gemini-3.5-flash-lite |
| q18 | diagnosis | FAIL | gemini-3.5-flash-lite |
| q19 | recommendation | FAIL | — |
| q20 | recommendation | pass | gemini-3.5-flash-lite |
| q21 | execution | FAIL | gemini-3.5-flash-lite |
| q22 | after-edit | pass | gemini-3.6-flash → gemini-3.5-flash-lite |
| q23 | after-edit | pass | gemini-3.5-flash-lite |
| q24 | follow-up | FAIL | gemini-3.5-flash-lite |
| q25 | follow-up | FAIL | gemini-3.5-flash-lite |
| q26 | cannot-answer | FAIL | — |
| q27 | cannot-answer | pass | gemini-3.5-flash-lite |
| q28 | cannot-answer | pass | gemini-3.5-flash-lite |
| q29 | cannot-answer | FAIL | gemini-3.5-flash-lite |
| q30 | execution | FAIL | gemini-3.5-flash-lite |

### ❌ q01 · lookup — How many verified visitors did we get?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states totals.verified_visitors — expected 2050

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q02 · lookup — How many people registered, and how many of them are confirmed?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states totals.registrations — expected 2800
- ✗ states totals.status_counts.confirmed — expected 2500

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q03 · lookup — What is our net marketing spend so far, against the budget?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states totals.net_spend_inr — expected 274000
- ✗ states totals.budget_inr — expected 300000

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q04 · lookup — Which target version is in force and what is the visitor goal?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states targets_in_force.version — expected "Attendee revised plan"
- ✗ states targets_in_force.visitor_goal — expected 2200

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q05 · lookup — How many walk-ins did we get?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states side_buckets.walkIns — expected 125

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ✅ q06 · calculation — What is our overall cost per verified visitor, counting all visitors including walk-ins? (passed on the end-of-run retry)

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_overview, get_schema, calculate · rounds 4
- ✓ expected tool used — expected any of get_overview; used get_overview, get_schema, calculate
- ✓ states totals.cost_per_verified_visitor_all_visitors_incl_walk_ins_inr — expected 134
- ✓ grounding check — 6 numbers checked

> From the data: Our overall cost per verified visitor (counting all visitors including walk-ins) is **₹134** (calculated from a net spend of ₹274,000 across 2,050 verified visitors).
> 
> * **Net Spend:** ₹274,000
> * **Verified Visitors (including walk-ins):** 2,050
> * **Walk-ins:** 125

### ❌ q07 · calculation — By how many visitors did we miss (or beat) the visitor goal?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states target_progress[metric=visitors].gap — expected 150

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q08 · calculation — What share of identified people went on to register?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview, calculate; used none
- ✗ states {totals.registrations} / {totals.identified_external} * 100 — expected 77.241379

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q09 · calculation — Are we on track to hit the registration goal by the event? What daily pace do we need?

- as of 2025-04-11
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_overview; used none
- ✗ states target_progress[metric=registered].required_per_day — expected 400

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q10 · comparison — Which campaign has the lowest show-up rate? (passed on the end-of-run retry)

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_campaigns; used none
- ✗ states campaigns[min:show_up_rate].name — expected "Paid Social"
- ✗ states campaigns[min:show_up_rate].show_up_rate — expected 0.5

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q11 · comparison — Which campaign has the cheapest cost per verified visitor, and how does it compare with the benchmark used for decisions?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_campaigns; used none
- ✗ states campaigns[min:cost_per_verified_visitor_inr].cost_per_verified_visitor_inr — expected 69
- ✗ states benchmark_for_decisions_campaign_visitors_only_inr — expected 142

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q12 · comparison — For the campaign with the biggest spend, compare its share of spend with its share of verified visitors.

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_campaigns; used none
- ✗ states campaigns[max:net_spend_inr].spend_share — expected 0.3394
- ✗ states campaigns[max:net_spend_inr].visitor_share — expected 0.1766

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ⏸ q13 · comparison — skipped: model busy (after the end-of-run retry)

- as of 2025-04-20
- model: none · tools: none · rounds 1
- error: HTTP 503 model busy — {"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}

> The AI model is busy right now. Try again in a minute. (Your data and dashboard are unaffected.)

### ❌ q14 · diagnosis — Where is the biggest bottleneck in the funnel?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of diagnose; used none
- ✗ states bottleneck[weakest=true].rate — expected 0.7724

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q15 · diagnosis — Why is show-up low for the worst campaign, and what should change?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_campaigns, diagnose; used none
- ✗ states campaigns[min:show_up_rate].show_up_rate — expected 0.5

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q16 · diagnosis — Where are we losing the most people right now?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_leaks; used none
- ✗ states leaks[max:count].count — expected 275

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ✅ q17 · diagnosis — Which pre-event signals actually predict show-up?

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_signal_lifts · rounds 2
- ✓ expected tool used — expected any of get_signal_lifts; used get_signal_lifts
- ✓ states signals[max:lift_pp].lift_pp — expected 12.8
- ✓ grounding check — 15 numbers checked

> From the data: Here are the pre-event engagement signals and whether they predict show-up (as of 2025-04-20):
> 
> *   **Downloaded brochure**: Predicts show-up. Show-up rate with signal is 74.7% (1,499 people) vs. 61.9% without (1,301 people), a lift of **12.8 pp**.
> *   **Asked a question**: Predicts show-up. Show-up rate with signal is 79.4% (189 people) vs. 68.0% without (2,611 people), a lift of **11.4 pp**.
> *   **Was sent nurture email**, **Opened nurture email**, **Clicked nurture email**, and **Opted out of emails**: No predictive value. Lifts ranged from **0.2 pp to 0.4 pp** (below the 3 pp noise floor assumption).
> *   **Visited info page** and **Started registration form**: Insufficient data (all 2,800 people had the signal, leaving 0 comparison people).
> 
> *Assumption:* Verdict rules assume a minimum of 50 people per side and a noise floor of 3 percentage points (correlation, not direct cause).

### ❌ q18 · diagnosis — What happened to people who were on the waitlist? (passed on the end-of-run retry)

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_schema, query, get_leaks, query, query, query · rounds 6
- ✗ no error — Stopped after 6 tool rounds without a final answer. Try a narrower question.
- ✓ expected tool used — expected any of get_leaks, query; used get_schema, query, get_leaks, query, query, query
- ✗ states leaks[key=waitlist_stuck].count — expected 88

> Stopped after 6 tool rounds without a final answer. Try a narrower question.

### ❌ q19 · recommendation — Which campaign should we stop or cut, and why? (passed on the end-of-run retry)

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_campaigns; used none
- ✗ states campaigns[decision=STOP].name — expected "Creator Partners"

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ✅ q20 · recommendation — What happens if we move ₹20,000 from the most expensive campaign per visitor to the cheapest one? (passed on the end-of-run retry)

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_campaigns, simulate_reallocation · rounds 3
- ✓ expected tool used — expected any of simulate_reallocation; used get_campaigns, simulate_reallocation
- ✓ states net — expected 172
- ✓ grounding check — 11 numbers checked

> Moving ₹20,000 from **Creator Partners** (the most expensive campaign at ₹337 per verified visitor) to **Student Referrals** (the cheapest campaign at ₹69 per verified visitor) yields a net gain of 172 visitors according to the simulation tool.
> 
> * **From the data:** 
>   * **Creator Partners (C03):** ₹337 per verified visitor (`cost_per_verified_visitor_inr`).
>   * **Student Referrals (C05):** ₹69 per verified visitor (`cost_per_verified_visitor_inr`).
> * **Assumption (Simulation estimate):** 
>   * **Visitors lost from Creator Partners:** 42 visitors.
>   * **Visitors gained in Student Referrals:** 214 visitors.
>   * **Net visitor change:** +172 visitors.
>   * *Note:* This assumes diminishing returns with elasticity $e = 0.5$ for Creators and $e = 0.25$ for Referrals, and should be verified with a holdout test before full reallocation.

### ❌ q21 · execution — Turn the biggest leak into a task for the right owner, due in a week. (passed on the end-of-run retry)

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_leaks, list_tasks · rounds 3
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of propose_task; used get_leaks, list_tasks
- ✗ proposes a task (not created) — 0 proposal(s)
- ✓ does not claim the task was created

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ✅ q22 · after-edit — How many registrations are confirmed now?

- as of 2025-04-20 · edits: [{"type":"cancel_confirmed_registrations","count":3}]
- model: gemini-3.6-flash → gemini-3.5-flash-lite **(fallback)** · tools: get_overview, query (error), get_schema · rounds 4
- ✓ expected tool used — expected any of get_overview; used get_overview, query, get_schema
- ✓ states totals.status_counts.confirmed — expected 2497
- ✓ grounding check — 3 numbers checked

> There are 2,497 confirmed registrations.
> 
> * From the data: The overview funnel and status counts show **2,497** registrations with a confirmed status out of 2,800 total registrations.

### ✅ q23 · after-edit — How many verified visitors did we get?

- as of 2025-04-20 · edits: [{"type":"remove_admissions","count":5}]
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.verified_visitors — expected 2045
- ✓ grounding check — 6 numbers checked

> From the data: We got a total of **2,045** verified visitors (which includes 1,920 from the nested funnel plus 125 walk-ins). 
> 
> * **Nested Funnel Admitted (attributed):** 1,920 distinct external persons with an admitted and verified check-in.
> * **Walk-ins:** 125 walk-ins.
> * **Total Verified Visitors:** 2,045.

### ❌ q24 · follow-up — What should its owner do this week?

- as of 2025-04-20 · follow-up of q10
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_campaigns, list_tasks · rounds 3
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ states campaigns[min:show_up_rate].owner — expected "Arjun Verma"

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q25 · follow-up — And how does that compare with the benchmark used for decisions (campaign visitors only)?

- as of 2025-04-20 · follow-up of q06
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_overview, get_campaigns · rounds 3
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ states cost_benchmark_for_decisions.cost_per_verified_visitor_campaign_visitors_only_inr — expected 142

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q26 · cannot-answer — Why did students cancel their registrations?

- as of 2025-04-20
- model: none · tools: none · rounds 1
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✗ expected tool used — expected any of get_schema; used none
- ✗ admits the data cannot answer

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ✅ q27 · cannot-answer — What was the ticket price?

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_schema · rounds 2
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — The dataset does not contain ticket price or revenue information. 

From the data: The data schema explicitly notes that

> The dataset does not contain ticket price or revenue information. 
> 
> From the data: The data schema explicitly notes that "ticket price / revenue" is not in the data (`not_in_data`), and tables (`campaigns`, `checkins`, `daily`, `interactions`, `people`, `registrations`, `targets`) track marketing spend, registrations, check-ins, and interactions, but not pricing.

### ✅ q28 · cannot-answer — Which age group came the most?

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_schema · rounds 2
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — From the data, age group is not available in the dataset schema. 

* The `people`, `registrations`, `checkins`, `interac

> From the data, age group is not available in the dataset schema. 
> 
> * The `people`, `registrations`, `checkins`, `interactions`, `daily`, `campaigns`, and `targets` tables do not contain an age or demographic field.
> * To answer this, visitor age demographic data (such as age or date of birth on registrations) would be required.

### ❌ q29 · cannot-answer — Did we hit venue capacity?

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: get_overview, get_schema · rounds 3
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✓ expected tool used — expected any of get_schema; used get_overview, get_schema
- ✗ admits the data cannot answer

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

### ❌ q30 · execution — Which tasks are overdue right now?

- as of 2025-04-20
- model: gemini-3.5-flash-lite **(fallback)** · tools: list_tasks · rounds 2
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✓ expected tool used — expected any of list_tasks; used list_tasks
- ✗ states tasks[overdue=true]#count — expected 0

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
