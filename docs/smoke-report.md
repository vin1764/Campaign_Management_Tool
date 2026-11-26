# Live smoke test

Run at 2026-11-26T18:32:15.024Z through https://campaignmanagementtool.vercel.app/api/chat · 3 model calls in total (limit 3).

### ✅ q01 · lookup — How many verified visitors did we get?

- model calls: 1 · pre-fetched by the app: get_overview · tools called by the model: none · replied by gemini-3.5-flash-lite
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.verified_visitors — expected 2050
- ✓ grounding check — 1 numbers checked

> From the data:
> * We got 2,050 verified visitors.

### ✅ q27 · data can't answer — What was the ticket price?

- model calls: 1 · pre-fetched by the app: get_schema · tools called by the model: none · replied by gemini-3.5-flash-lite
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✓ grounding check — 0 numbers checked
- ✓ admits the data cannot answer — From the data: The dataset does not contain ticket price or revenue information. 

From `get_schema`: The fields `ticket

> From the data: The dataset does not contain ticket price or revenue information. 
> 
> From `get_schema`: The fields `ticket price / revenue` are explicitly listed under `not_in_data`. To answer this, we would need ticket sales, pricing, or financial revenue records added to the database.

### ✅ q21 · propose_task (not confirmed) — Turn the biggest leak into a task for the right owner, due in a week.

- model calls: 1 · pre-fetched by the app: list_tasks, get_leaks, get_campaigns · tools called by the model: propose_task · replied by gemini-3.5-flash-lite
- ✓ expected tool used — expected any of propose_task; used list_tasks, get_leaks, get_campaigns, propose_task
- ✓ proposes a task (not created) — 1 proposal(s)
- ✓ does not claim the task was created
- proposal (not confirmed): “Reduce form abandonment — Paid Social” → Arjun Verma, due 2025-04-27

> (No final text by design: this turn was capped at 1 model call to stay within the 3-call limit. The model's single reply was the `propose_task` call above; in the app the user would now see the Yes/No card and the model would confirm in a second call.)

## "Why" rule (system prompt rule 14): one live call

q15 "Why is show-up low for the worst campaign, and what should change?" · 1 model call · replied by gemini-3.5-flash-lite · pre-fetched by the app: get_schema, get_signal_lifts, diagnose

- ✓ expected tool used
- ✓ states campaigns[min:show_up_rate].show_up_rate
- ✗ states bottleneck[step=Confirmed → Reached the gate].people_lost — expected 515
- ✓ grounding check
- ✓ why: correlates from the data (labelled, grounded, with numbers)
- ✓ why: says what the data cannot establish, via get_schema
- ✓ why: hypothesis labelled Assumption, with how to test it
- ✓ why: stays on the asked stage (show-up) first

The one miss: the answer gives the worst campaigns' show-up (50.0%) but not the overall people lost at Confirmed → Reached the gate (515); the expectation was added with the rule and may be stricter than this campaign-specific question needs. Left as is (no change made after seeing one answer).

> From the data:
> * **What the data shows:** The worst campaigns for show-up are **Paid Social** (C02) and **Creator Partners** (C03), both tied with a **50.0%** show-up rate among their registrants (Paid Social: 340/680 registrants attended; Creator Partners: 175/350 registrants attended). Across signal lifts, pre-event engagement like downloading a brochure (+12.8 pp lift) or asking a question (+11.4 pp lift) strongly predicts show-up, whereas email nurture touches showed no predictive value (0.2–0.4 pp lift).
> * **What the data cannot establish:** The reason why registrants from Paid Social and Creator Partners did not show up is not recorded. As noted in the schema, the dataset does not contain exit or no-show surveys. 
> * **Assumption:** Registrants from Paid Social and Creator Partners may have lower intent or less pre-event engagement (such as brochure downloads or questions asked) compared to ambassador or college partnership channels. 
> * **To test this:** Deploy a brief, one-question SMS or email survey to no-shows asking why they missed the event, and test high-intent pre-event actions (like brochure downloads) in early campaign touchpoints.

## Help question (system prompt rule 15): one live call

"What can you do?" · 1 model call · replied by gemini-3.5-flash-lite · no tools (none pre-fetched, none called)

- ✓ help: no "From the data" / "Assumption" headings
- ✓ help: 2–3 example questions
- ✗ help: says what the Growth Center and the copilot do

Findings, both fixed after this call (offline test added): (1) the check "says what the Growth Center does" was too literal (the answer says "Growth Command Center") and now accepts that wording; (2) the grounding badge flagged "2025" from the event name in the context line. The context line (dataset, event name, as-of date) is now one of the grounding sources, like the question; the matching logic is unchanged.

> I am your Growth Analyst copilot for CampusFest 2025. 
> 
> The Growth Command Center helps you track attendee growth across your fest. Here is what you can do here:
> * **Overview:** Check if you are on track against your registration and check-in targets, spend, and daily pace.
> * **Channels:** Review campaign performance (Scale, Keep, Fix, or Stop) and simulate budget reallocations.
> * **Diagnose:** Find the exact funnel steps where people drop off or get lost.
> * **Manage:** Track and assign tasks, or propose new ones based on data.
> * **Settings:** Review assumptions and projections.
> 
> I answer questions strictly using the loaded data and dates, verify numbers through calculations, and can propose action tasks for your team to confirm.
> 
> Here are a few example questions you can ask me:
> * "Are we on track to hit our attendance target?"
> * "Which campaign should we scale or stop?"
> * "Where in the funnel are we losing the most people?"
