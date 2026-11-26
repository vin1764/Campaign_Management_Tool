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


## Final smoke test (after the UI and feature blocks)

Run at 2026-11-26T23:48:44.123Z through https://campaignmanagementtool.vercel.app/api/chat · 5 model calls in total (limit 5).

### ✅ plain lookup — How many verified visitors did we get?

- model calls: 1 · pre-fetched by the app: get_overview · replied by gemini-3.5-flash-lite
- ✓ expected tool used — expected any of get_overview; used get_overview
- ✓ states totals.verified_visitors — expected 2050
- ✓ grounding check — 1 numbers checked

> From the data: We got 2,050 visitors.

### ✅ section-Ask (About chip) — How is Paid Social doing on cost and turn-up?

- About chip: Campaigns and decisions · Paid Social (section id, entity id and as-of sent with the question)
- model calls: 1 · pre-fetched by the app: get_campaigns · replied by gemini-3.5-flash-lite
- ✓ no error
- ✓ section tools pre-fetched — get_campaigns
- ✓ numbers checked against tool results — 14 checked, 0 unmatched

> Paid Social is underperforming on both cost and turn-up, carrying a "Fix" decision.
> 
> * **Cost:** Its cost per verified visitor is ₹274, which is 1.9× (₹131 higher than) the average across paid campaigns of ₹142.
> * **Turn-up rate:** Only 50.0% of its confirmed attendees came to the fest (340 verified visitors out of 680 registrations / 580 confirmed), which is below the 75.0% threshold.
> * **Funnel conversion:** It identified 960 people, registered 680 (70.8% conversion, below the 75.0% target), and had an 8.8% cancel rate.

### ❌ "why" question — Why is show-up low for the worst campaign, and what should change?

- model calls: 2 · pre-fetched by the app: get_schema, get_signal_lifts, diagnose · replied by gemini-3.5-flash-lite
- ✓ expected tool used — expected any of get_campaigns, diagnose, get_signal_lifts; used get_schema, get_signal_lifts, diagnose, get_campaigns
- ✓ states campaigns[min:show_up_rate].show_up_rate — expected 0.5
- ✗ states bottleneck[step=Confirmed → Came].people_lost — expected 515
- ✗ grounding check — not found: 71.4%, 61.8%
- ✗ why: correlates from the data (labelled, grounded, with numbers) — 21 numbers checked
- ✓ why: says what the data cannot establish, via get_schema — get_schema, get_signal_lifts, diagnose, get_campaigns
- ✓ why: hypothesis labelled Assumption, with how to test it
- ✓ why: stays on the asked stage (show-up) first — asked at 69, other stages at Infinity

> Paid Social and Creator Partners are tied as the worst campaigns for show-up, both with a turn-up rate of 50.0% (340 out of 680 registrants for Paid Social and 175 out of 350 registrants for Creator Partners attended).
> 
> From the data:
> - Paid Social had a turn-up rate of 50.0%, an identified-to-registered rate of 70.8%, and a cost per visitor of ₹274 (which is 1.9 times the average cost per visitor across paid campaigns of ₹142).
> - Creator Partners had a turn-up rate of 50.0%, an identified-to-registered rate of 71.4%, and a cost per visitor of ₹337.
> - Across all campaigns, downloading a brochure predicted show-up with a 12.8 pp lift (74.7% vs 61.8%), and asking a question predicted show-up with an 11.4 pp lift (79.4% vs 68.0%). Nurture emails had no predictive value (0.2 pp to 0.4 pp lift).
> 
> What the data cannot establish:
> - The dataset does not record why registrants failed to show up, as there is no exit or no-show survey field.
> 
> Assumption:
> - Registrants dropped out because they lacked engagement or clear incentives closer to the event date.
> - To test this, run a quick post-event or pre-event survey asking non-attendees why they missed it, and test higher-intent triggers (like brochure downloads or Q&A prompts) earlier in the campaign workflow for the next fest.

### ✅ help question — What can you do?

- model calls: 1 · pre-fetched by the app: none · replied by gemini-3.5-flash-lite
- ✓ no error
- ✓ help: no "From the data" / "Assumption" headings
- ✓ help: 2–3 example questions — 3 found
- ✓ help: says what the Growth Center and the copilot do

> The Growth Center is a dashboard for tracking and growing college fest attendance. 
> 
> I answer questions about the loaded data and date, check every number against the dashboard's calculations, and can propose tasks for the user to confirm. 
> 
> Here are a few things you can ask me:
> * Are we on track to hit our target, and what is our average cost per visitor across paid campaigns?
> * Where do we lose the most people in our funnel, and what should we fix first?
> * Which campaigns should we invest more in, keep, fix, or stop?

### ❌ data can't answer — What was the ticket price?

- model calls: 0 · pre-fetched by the app: get_schema · replied by —
- ✗ no error — The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)
- ✓ expected tool used — expected any of get_schema; used get_schema
- ✗ admits the data cannot answer
- error detail: HTTP 599 not sent: the smoke test is limited to 5 model calls

> The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)

**Reading this run (honest):** 3 of 5 passed with one model call each (the section-Ask question was answered from the
pre-fetched `get_campaigns` in one call, 14/14 numbers checked). The "why" answer needed 2 calls, did not state the
people lost at Confirmed → Came, and used two percentages it derived itself (71.4%, 61.8%) that are not in any tool
result — the grounding badge flagged them as "couldn't be checked", which is what the badge is for. That used the
budget, so the "data can't answer" question was not sent (the harness refuses a 6th call); the same behaviour was
answered live in the demo video ("Why did students cancel…" → the data contains no cancellation reason) and in the
earlier smoke test. No extra calls were made to re-run it.
