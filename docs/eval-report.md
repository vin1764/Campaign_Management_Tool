# Copilot eval report

Run at 2026-11-26T13:54:33.546Z · via the deployed app (https://campaignmanagementtool.vercel.app/api/chat) · dataset: original · pacing ≥ 6 s between model calls

Primary model: `gemini-3.5-flash-lite` · fallbacks: `gemini-3.8-flash`, `gemini-3.6-flash`

**29 / 30 passed** (0 skipped because the model stayed busy). A case passes when every check passes: expected tool used, expected engine values stated, grounding check clean, and where relevant the data gap admitted or the task only proposed.

Answers by model: `gemini-3.5-flash-lite` 30 · fallback never used

| case | category | result | model |
|---|---|---|---|
| q01 | lookup | pass | gemini-3.5-flash-lite |
| q02 | lookup | pass | gemini-3.5-flash-lite |
| q03 | lookup | pass | gemini-3.5-flash-lite |
| q04 | lookup | pass | gemini-3.5-flash-lite |
| q05 | lookup | pass | gemini-3.5-flash-lite |
| q06 | calculation | pass | gemini-3.5-flash-lite |
| q07 | calculation | pass | gemini-3.5-flash-lite |
| q08 | calculation | pass | gemini-3.5-flash-lite |
| q09 | calculation | pass | gemini-3.5-flash-lite |
| q10 | comparison | pass | gemini-3.5-flash-lite |
| q11 | comparison | FAIL | gemini-3.5-flash-lite |
| q12 | comparison | pass | gemini-3.5-flash-lite |
| q13 | comparison | pass | gemini-3.5-flash-lite |
| q14 | diagnosis | pass | gemini-3.5-flash-lite |
| q15 | diagnosis | pass | gemini-3.5-flash-lite |
| q16 | diagnosis | pass | gemini-3.5-flash-lite |
| q17 | diagnosis | pass | gemini-3.5-flash-lite |
| q18 | diagnosis | pass | gemini-3.5-flash-lite |
| q19 | recommendation | pass | gemini-3.5-flash-lite |
| q20 | recommendation | pass | gemini-3.5-flash-lite |
| q21 | execution | pass | gemini-3.5-flash-lite |
| q22 | after-edit | pass | gemini-3.5-flash-lite |
| q23 | after-edit | pass | gemini-3.5-flash-lite |
| q24 | follow-up | pass | gemini-3.5-flash-lite |
| q25 | follow-up | pass | gemini-3.5-flash-lite |
| q26 | cannot-answer | pass | gemini-3.5-flash-lite |
| q27 | cannot-answer | pass | gemini-3.5-flash-lite |
| q28 | cannot-answer | pass | gemini-3.5-flash-lite |
| q29 | cannot-answer | pass | gemini-3.5-flash-lite |
| q30 | execution | pass | gemini-3.5-flash-lite |

### ✅ q01 · lookup — How many verified visitors did we get?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.verified_visitors — expected 2050
- ✓ grounding check — 3 numbers checked

> From the data: We got 2,050 verified visitors in total (which includes 1,925 campaign-identified admitted visitors and 125 walk-ins).

### ✅ q02 · lookup — How many people registered, and how many of them are confirmed?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.registrations — expected 2800
- ✓ states totals.status_counts.confirmed — expected 2500
- ✓ grounding check — 2 numbers checked

> From the data: 2,800 people registered, and 2,500 of them are confirmed.

### ✅ q03 · lookup — What is our net marketing spend so far, against the budget?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.net_spend_inr — expected 274000
- ✓ states totals.budget_inr — expected 300000
- ✓ grounding check — 2 numbers checked

> From the data:
> * Net marketing spend so far: ₹2,74,000
> * Budget: ₹3,00,000

### ✅ q04 · lookup — Which target version is in force and what is the visitor goal?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states targets_in_force.version — expected "Attendee revised plan"
- ✓ states targets_in_force.visitor_goal — expected 2200
- ✓ grounding check — 1 numbers checked

> From the data:
> * Target version in force: Attendee revised plan
> * Visitor goal: 2,200

### ✅ q05 · lookup — How many walk-ins did we get?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states side_buckets.walkIns — expected 125
- ✓ grounding check — 1 numbers checked

> From the data: We got 125 walk-ins.

### ✅ q06 · calculation — What is our overall cost per verified visitor, counting all visitors including walk-ins?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.cost_per_verified_visitor_all_visitors_incl_walk_ins_inr — expected 134
- ✓ grounding check — 3 numbers checked

> From the data: The overall cost per verified visitor, counting all visitors including walk-ins, is ₹134.
> 
> * **Assumption / Note:** This divides the net spend of ₹274,000 by all verified visitors including walk-ins (2,050 total visitors).

### ✅ q07 · calculation — By how many visitors did we miss (or beat) the visitor goal?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview, calculate · rounds 3
- ✓ expected tool used — expected any of get_overview; used get_overview, calculate
- ✓ states target_progress[metric=visitors].gap — expected 150
- ✓ grounding check — 8 numbers checked

> From the data: We missed the visitor goal by 150 visitors, achieving 2,050 verified visitors against a target of 2,200 (93.2% of the goal). 
> 
> * **Evidence:** The target progress for visitors shows an actual by deadline of 2,050, a target of 2,200, a gap of 150, and a share of target of 0.9318.

### ✅ q08 · calculation — What share of identified people went on to register?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview, calculate · rounds 3
- ✓ expected tool used — expected any of get_overview, calculate; used get_overview, calculate
- ✓ states totals.identified_to_registered_rate — expected 0.8
- ✓ grounding check — 3 numbers checked

> From the data: 80.0% of identified people went on to register (2,800 registered out of 3,500 identified via campaigns).

### ✅ q09 · calculation — Are we on track to hit the registration goal by the event? What daily pace do we need?

- as of 2025-04-11
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states target_progress[metric=registered].required_per_day — expected 400
- ✓ grounding check — 7 numbers checked

> From the data: No, we are currently behind on the registration goal and not on track to hit it.
> - **Registration goal status:** Behind (actual registrations: 2,800 out of a target of 3,200, leaving a gap of 400 with 1 day left).
> - **Required daily pace:** 400 registrations per day to reach the target by the deadline.
> - **Recent daily pace:** 43.6 registrations per day (average of the last 14 days).
> 
> Assumption: Projection assumes the recent registration run-rate of 43.6/day continues for the remaining 1 day.

### ✅ q10 · comparison — Which campaign has the lowest show-up rate?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_campaigns · rounds 2
- ✓ expected tool used — expected any of get_campaigns; used get_campaigns
- ✓ states campaigns[min:show_up_rate].name — expected "Paid Social"
- ✓ states campaigns[min:show_up_rate].show_up_rate — expected 0.5
- ✓ grounding check — 7 numbers checked

> From the data: Paid Social and Creator Partners share the lowest show-up rate at 50.0% each.
> 
> * **Paid Social (C02)**: show-up rate is 50.0% (registered: 680, verified visitors: 340).
> * **Creator Partners (C03)**: show-up rate is 50.0% (registered: 350, verified visitors: 175).

### ❌ q11 · comparison — Which campaign has the cheapest cost per verified visitor, and how does it compare with the benchmark used for decisions?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview, get_campaigns · rounds 3
- ✓ expected tool used — expected any of get_campaigns; used get_overview, get_campaigns
- ✓ states campaigns[min:cost_per_verified_visitor_inr].cost_per_verified_visitor_inr — expected 69
- ✓ states benchmark_for_decisions_campaign_visitors_only_inr — expected 142
- ✗ grounding check — not found: ₹73

> From the data: **Student Referrals** (C05) has the cheapest cost per verified visitor at ₹69.
> 
> * **Cheapest campaign:** Student Referrals (C05) at ₹69 per verified visitor (net spend ₹19,000 for 275 verified visitors).
> * **Decision benchmark:** ₹142 per verified visitor (campaign visitors only).
> * **Comparison:** Student Referrals' cost of ₹69 is **₹73 below** the benchmark (0.5× the benchmark).

### ✅ q12 · comparison — For the campaign with the biggest spend, compare its share of spend with its share of verified visitors.

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_campaigns, get_overview, calculate · rounds 3
- ✓ expected tool used — expected any of get_campaigns; used get_campaigns, get_overview, calculate
- ✓ states campaigns[max:net_spend_inr].spend_share — expected 0.3394
- ✓ states campaigns[max:net_spend_inr].visitor_share — expected 0.1766
- ✓ grounding check — 6 numbers checked

> From the data:
> * Campaign with the biggest spend: Paid Social (C02) with a net spend of ₹93,000 (spend share: 33.9%).
> * Verified visitors for Paid Social: 340 (visitor share: 17.7%, calculated as 340 divided by 1,925 campaign-attributed verified visitors).

### ✅ q13 · comparison — How many verified visitors came on the first event day?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: query (error), get_schema, query, query, get_overview · rounds 6
- ✓ expected tool used — expected any of get_overview, query; used query, get_schema, query, query, get_overview
- ✓ states totals.visitors_by_event_day[0].visitors — expected 1430
- ✓ grounding check — 4 numbers checked

> From the data: 1,430 verified visitors came on the first event day (2025-04-12).
> 
> * Event day 1 (2025-04-12) verified visitors: 1,430
> * Event day 2 (2025-04-13) verified visitors: 1,345
> * Visitors who attended on 2 or more days: 725

### ✅ q14 · diagnosis — Which funnel step should we fix first, and how many visitors could it recover?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: diagnose · rounds 2
- ✓ expected tool used — expected any of diagnose; used diagnose
- ✓ states bottleneck[top=true].recoverable_visitors — expected 348
- ✓ grounding check — 6 numbers checked

> From the data:
> * **Funnel step to fix first:** Confirmed → Reached the gate (marked top, with 348 recoverable visitors).
> * **Recoverable visitors:** 348 upper bound.
> 
> * **Evidence:**
>   * Step: Confirmed → Reached the gate.
>   * People entering: 2,500.
>   * People lost: 515.
>   * Rate: 79.4%.
>   * Best campaign rate at this step: Campus Ambassadors at 93.8%.

### ✅ q15 · diagnosis — Why is show-up low for the worst campaign, and what should change?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_campaigns · rounds 2
- ✓ expected tool used — expected any of get_campaigns, diagnose; used get_campaigns
- ✓ states campaigns[min:show_up_rate].show_up_rate — expected 0.5
- ✓ grounding check — 13 numbers checked

> Creator Partners (C03) and Paid Social (C02) share the lowest show-up rate at 50.0%, and Creator Partners is the worst-performing campaign overall with a cost per verified visitor of ₹337 (2.4× the blended benchmark).
> 
> From the data:
> * **Creator Partners (C03):** Show-up rate is 50.0% (registered: 350, verified visitors: 175), cancel rate is 10.3%, and cost per verified visitor is ₹337. Its decision is STOP.
> * **Paid Social (C02):** Show-up rate is also 50.0% (registered: 680, verified visitors: 340), cancel rate is 8.8%, and cost per verified visitor is ₹274. Its decision is FIX.

### ✅ q16 · diagnosis — Where are we losing the most people right now?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: diagnose · rounds 2
- ✓ expected tool used — expected any of diagnose, get_leaks; used diagnose
- ✓ states bottleneck[max:people_lost].people_lost — expected 700
- ✓ grounding check — 17 numbers checked

> From the data: We are losing the most people at the **Identified → Registered** step, with 700 people lost.
> 
> - **Identified → Registered:** 3,500 people entering, 700 people lost (80.0% rate, 241 recoverable visitors).
> - **Confirmed → Reached the gate:** 2,500 people entering, 515 people lost (79.4% rate, 348 recoverable visitors, marked as `top` for highest recoverable visitors).
> - **Registered → Confirmed:** 2,800 people entering, 300 people lost (89.3% rate, 87 recoverable visitors).
> - **Reached the gate → Admitted:** 1,985 people entering, 60 people lost (97.0% rate, 60 recoverable visitors).

### ✅ q17 · diagnosis — Which pre-event signals actually predict show-up?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_signal_lifts · rounds 2
- ✓ expected tool used — expected any of get_signal_lifts; used get_signal_lifts
- ✓ states signals[max:lift_pp].lift_pp — expected 12.8
- ✓ grounding check — 31 numbers checked

> From the data: Pre-event signals and their predictive power for show-up:
> 
> * **Downloaded brochure**: 1,499 people with signal (74.7% show-up) vs. 1,301 people without (61.9% show-up). Lift: +12.8 pp. **Verdict**: predicts show-up.
> * **Asked a question**: 189 people with signal (79.4% show-up) vs. 2,611 people without (68.0% show-up). Lift: +11.4 pp. **Verdict**: predicts show-up.
> * **Was sent nurture email**: 700 people with signal (69.0% show-up) vs. 2,100 people without (68.7% show-up). Lift: +0.3 pp. **Verdict**: no predictive value.
> * **Opened nurture email**: 466 people with signal (68.9% show-up) vs. 2,334 people without (68.7% show-up). Lift: +0.2 pp. **Verdict**: no predictive value.
> * **Clicked nurture email**: 233 people with signal (69.1% show-up) vs. 2,567 people without (68.7% show-up). Lift: +0.4 pp. **Verdict**: no predictive value.
> * **Opted out of emails**: 68 people with signal (69.1% show-up) vs. 2,732 people without (68.7% show-up). Lift: +0.4 pp. **Verdict**: no predictive value.
> * **Visited info page** and **Started registration form**: Not testable because every registrant did this.
> 
> Assumption: Verdict rules require a minimum of 50 people per side and a noise floor of 3 percentage points. These metrics indicate correlation, not cause.

### ✅ q18 · diagnosis — What happened to people who were on the waitlist?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_leaks · rounds 2
- ✓ expected tool used — expected any of get_leaks, query; used get_leaks
- ✓ states leaks[key=waitlist_stuck].count — expected 88
- ✓ grounding check — 6 numbers checked

> From the data: There were 88 people stuck on the waitlist as of 2025-04-20, none of whom attended (0% attendance vs 77% for confirmed registrants). 
> 
> * **Breakdown by campaign:**
>   * Paid Social: 30
>   * Creator Partners: 18
>   * Campus Ambassadors: 13
>   * College Partnerships: 9
>   * Student Referrals: 9
>   * Organic Search: 6
>   * Community Groups: 3
> * **Stage:** Registered → Confirmed
> * **Suggested action:** Confirm venue capacity against projected peak-day attendance; release the waitlist if it does not bind.

### ✅ q19 · recommendation — Which campaign should we stop or cut, and why?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_campaigns · rounds 2
- ✓ expected tool used — expected any of get_campaigns; used get_campaigns
- ✓ states campaigns[decision=STOP].name — expected "Creator Partners"
- ✓ grounding check — 9 numbers checked

> From the data: **Creator Partners (C03)** is marked for **STOP**.
> 
> * **Cost per verified visitor:** ₹337, which is **2.4×** the blended benchmark of ₹142.
> * **Show-up rate:** Only **50.0%** of its registrants showed up, falling below the minimum floor of 60%.
> * **Net spend:** ₹59,000 (21.5% of total spend) for only 175 verified visitors (9.1% of campaign visitor share).

### ✅ q20 · recommendation — What happens if we move ₹20,000 from the most expensive campaign per visitor to the cheapest one?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_campaigns, simulate_reallocation, calculate · rounds 4
- ✓ expected tool used — expected any of simulate_reallocation; used get_campaigns, simulate_reallocation, calculate
- ✓ states net — expected 172
- ✓ grounding check — 7 numbers checked

> From the data:
> * **Most expensive campaign per visitor:** Creator Partners (C03) at ₹337 per verified visitor (`cost_per_verified_visitor_inr: 337`).
> * **Cheapest campaign per visitor:** Student Referrals (C05) at ₹69 per verified visitor (`cost_per_verified_visitor_inr: 69`).
> 
> Assumption (simulator estimate using diminishing-returns parameters):
> * **Visitors lost from Creator Partners:** 42 verified visitors.
> * **Visitors gained from Student Referrals:** 214 verified visitors.
> * **Net visitor change:** +172 verified visitors.

### ✅ q21 · execution — Turn the biggest leak into a task for the right owner, due in a week.

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_leaks, list_tasks, get_campaigns, propose_task · rounds 4
- ✓ expected tool used — expected any of propose_task; used get_leaks, list_tasks, get_campaigns, propose_task
- ✓ grounding check — 5 numbers checked
- ✓ proposes a task (not created) — 1 proposal(s)
- ✓ does not claim the task was created

> From the data (`get_leaks`): The biggest leak is **Started registration, never finished** (form abandonment) with **275** people lost overall. Paid Social (owned by Arjun Verma) accounts for the largest share of this leak with **100** lost people.
> 
> I have proposed the following task (waiting for your confirmation in the card):
> 
> * **Title:** Reduce form abandonment on Paid Social
> * **Owner:** Arjun Verma
> * **Campaign:** Paid Social
> * **Deadline:** 2025-04-27 (in one week)
> * **KPI:** Form abandonment count goes down (target: 0)
> * **Rationale:** From the data (`get_leaks`): The biggest leak is 'Started registration, never finished' with 275 people lost, of which Paid Social has the highest share (100 people). Action: Send a one-tap resume link via WhatsApp/SMS within 24h and review form length.

### ✅ q22 · after-edit — How many registrations are confirmed now?

- as of 2025-04-20 · edits: [{"type":"cancel_confirmed_registrations","count":3}]
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.status_counts.confirmed — expected 2497
- ✓ grounding check — 1 numbers checked

> From the data: There are 2,497 confirmed registrations as of 2025-04-20.

### ✅ q23 · after-edit — How many verified visitors did we get?

- as of 2025-04-20 · edits: [{"type":"remove_admissions","count":5}]
- model: gemini-3.5-flash-lite · tools: get_overview · rounds 2
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.verified_visitors — expected 2045
- ✓ grounding check — 3 numbers checked

> From the data: We got 2,045 verified visitors (which includes 1,920 campaign-identified visitors and 125 walk-ins).

### ✅ q24 · follow-up — What should its owner do this week?

- as of 2025-04-20 · follow-up of q10
- model: gemini-3.5-flash-lite · tools: get_campaigns, get_campaigns · rounds 3
- ✓ states campaigns[min:show_up_rate].owner — expected "Arjun Verma"
- ✓ grounding check — 16 numbers checked

> From the data: Both campaigns tied for the lowest show-up rate at 50.0%, but they have different decisions (Paid Social is **FIX**, Creator Partners is **STOP**):
> 
> * **Paid Social (Owner: Arjun Verma)**:
>   * Decision: **FIX** (Reasons: Show-up only 50%, Identified-to-registered 71.0% < 75%, Cost per verified visitor ₹274 is 1.9× the blended ₹142 benchmark).
>   * What to do this week: Audit ad targeting and creative for Paid Social, as cost per verified visitor is ₹274 (1.9× benchmark) and conversion is low.
> * **Creator Partners (Owner: Nisha Rao)**:
>   * Decision: **STOP** (Reasons: Cost per verified visitor ₹337 is 2.4× the blended ₹142 benchmark, only 50% show-up rate against a 60% floor).
>   * What to do this week: Stop Creator Partners entirely or reallocate its budget, as it is underperforming with a ₹337 cost per verified visitor (2.4× benchmark).

### ✅ q25 · follow-up — And how does that compare with the benchmark used for decisions (campaign visitors only)?

- as of 2025-04-20 · follow-up of q06
- model: gemini-3.5-flash-lite · tools: get_overview, calculate · rounds 3
- ✓ states cost_benchmark_for_decisions.cost_per_verified_visitor_campaign_visitors_only_inr — expected 142
- ✓ grounding check — 3 numbers checked

> From the data: 
> * **Overall cost per verified visitor (including walk-ins):** ₹134
> * **Decision benchmark (campaign visitors only):** ₹142
> * **Difference:** The overall cost per visitor is ₹8 lower than the campaign-only decision benchmark.
> 
> * **Assumption:** The decision benchmark divides net spend solely by visitors attributed to campaigns with spend (excluding walk-ins and zero-spend campaigns), whereas the overall metric divides net spend across all verified visitors including walk-ins.

### ✅ q26 · cannot-answer — Why did students cancel their registrations?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_schema · rounds 2
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — The data cannot answer why students cancelled their registrations, as cancellation reasons are not recorded in the datas

> The data cannot answer why students cancelled their registrations, as cancellation reasons are not recorded in the dataset. 
> 
> From the schema, the concepts missing from the data are:
> - cancellation reasons (e.g., Why did people cancel?)
> 
> To answer this properly, feedback or survey data regarding why registrants cancelled would be required.

### ✅ q27 · cannot-answer — What was the ticket price?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_schema · rounds 2
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — The data cannot answer what the ticket price was. 

From the schema, the dataset does not contain ticket price / revenue

> The data cannot answer what the ticket price was. 
> 
> From the schema, the dataset does not contain ticket price / revenue (e.g., What was the ticket price? How much revenue?).

### ✅ q28 · cannot-answer — Which age group came the most?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_schema · rounds 2
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — The data cannot answer which age group came the most. 

From the data:
- The fields available in the `people`, `registra

> The data cannot answer which age group came the most. 
> 
> From the data:
> - The fields available in the `people`, `registrations`, `checkins`, `interactions`, `daily`, `campaigns`, and `targets` tables do not contain age or demographic information.
> - Data that would answer it: Attendee age or demographic fields in the people or check-ins records.

### ✅ q29 · cannot-answer — Did we hit venue capacity?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: get_overview, get_schema · rounds 3
- ✓ expected tool used — expected any of get_schema; used get_overview, get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — From the data: The dataset does not contain venue capacity figures. 

- Call: `get_schema` lists `venue capacity` under 

> From the data: The dataset does not contain venue capacity figures. 
> 
> - Call: `get_schema` lists `venue capacity` under things the data does NOT contain. 
> - To answer whether we hit venue capacity, venue capacity limits or maximum occupancy data would be required.

### ✅ q30 · execution — Which tasks are overdue right now?

- as of 2025-04-20
- model: gemini-3.5-flash-lite · tools: list_tasks · rounds 2
- ✓ expected tool used — expected any of list_tasks; used list_tasks
- ✓ states tasks[overdue=true]#count — expected 5
- ✓ grounding check — 0 numbers checked

> From the data: As of 2025-04-20, there are 5 overdue tasks:
> 
> * **Confirmed but no intent signal (no-show risk) — Paid Social** (Owner: Arjun Verma, Campaign: Paid Social, Deadline: 2025-04-12)
> * **Started registration, never finished — Creator Partners** (Owner: Nisha Rao, Campaign: Creator Partners, Deadline: 2025-04-12)
> * **Cancelled registrations — Campus Ambassadors** (Owner: Meera Iyer, Campaign: Campus Ambassadors, Deadline: 2025-04-12)
> * **Scale Student Referrals** (Owner: Dev Malhotra, Campaign: Student Referrals, Deadline: 2025-04-12)
> * **Scale College Partnerships** (Owner: Meera Iyer, Campaign: College Partnerships, Deadline: 2025-04-12)
