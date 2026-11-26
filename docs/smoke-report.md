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
