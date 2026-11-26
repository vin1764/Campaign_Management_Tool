# Demo: one complete insight → action workflow

This walkthrough shows the copilot answering from live data, separating evidence from assumptions, proposing a task you confirm, reacting to a data edit, handling a follow-up, and admitting when the data cannot answer.
It states **no numbers**: every number comes from the app, as of the date you select, and changes if the data changes.

**Before you start**
- The copilot needs `GEMINI_API_KEY` on the Vercel deployment (see `docs/DEPLOY.md`). Without it, the panel says "Copilot not configured", and the rest of the app still works.
- Use the **Original dataset** (top bar). Click **Latest** next to the as-of date.
- Click **Copilot** (top right) to open the side panel. It stays available on every screen.

## 1. Ask about the show-up problem
Type:

> Which campaign has the worst show-up problem, and what should we do?

What to look for:
- The answer names one campaign and states its show-up rate, registrations and verified visitors under **"From the data:"**. Anything resting on a setting (decision thresholds) appears under **"Assumption:"**.
- The badge under the answer reads **grounded ✓**: every number in the answer was found in that turn's tool results. Expand **show working** to see the tool calls (`get_campaigns`, `diagnose`) and the exact results the answer used.
- Cross-check: open **Channels**, sort by **Show-up** and expand that campaign's row. The figures match.

## 2. Turn it into a task (the copilot only proposes)
Type:

> Turn that into a task for the campaign owner, due in a week.

What to look for:
- A **Proposed task** card appears, with title, owner (the campaign's owner from the data), a deadline one week after the as-of date, the campaign and a KPI. You can edit any field.
- The answer says the task is *proposed* and waiting for you. **Nothing exists yet:** Manage → Tasks has no new row.
- Click **Yes, create task**. The card confirms it.
- Open **Manage → Tasks**. The task is there with the badge **ai** (created by the copilot, confirmed by you). The activity log records who confirmed it.

## 3. Change the data
Open **Manage → Data edits → Check-ins**. Search for a few people who registered through that campaign and attended, and click **Remove** on their admitted check-in. Alternatively, use **Registration status** to cancel some of that campaign's confirmed registrations.
- Each change appears in the **Edit log** (who, when, before → after), with **Undo**.
- The top bar shows the edit count, and **Channels** and **Overview** recompute at once: the campaign's show-up and the verified-visitor total move.

## 4. Ask the same question again
Type exactly the same question as in step 1:

> Which campaign has the worst show-up problem, and what should we do?

What to look for: the show-up figure in the new answer differs from step 1 and matches the Channels screen now. The copilot re-ran its tools on the edited data, so it did not repeat its earlier answer.

## 5. A follow-up
Type:

> How many of its registrants never came?

What to look for: the copilot uses the conversation ("its" = the campaign from the previous answer). It calls `calculate` on values from `get_campaigns` (see **show working**), and the answer is **grounded ✓**.

## 6. A question the data cannot answer
Type:

> Why did students cancel their registrations?

What to look for:
- The answer says plainly that the data **cannot answer** this. It calls `get_schema`, which lists what the dataset does not contain, generated from the real columns (cancellation reasons among them), and suggests the data that would answer it, such as a one-question cancellation reason.
- No guessed reasons are presented as findings.

Other questions the data cannot answer, worth trying: *"What was the ticket price?"*, *"Which age group came the most?"*, *"Did we hit venue capacity?"*

## Reset after the demo
- **Manage → Data edits → Reset all edits** puts the data back. The task you created stays; delete it in Manage → Tasks if you like.
- **Clear** in the copilot panel removes the conversation.

## Repeat it on different data
**Upload .xlsx** another attendee-format file, for example the generated `app/src/engine/__tests__/fixtures/generated-2026.xlsx`, and run steps 1–6 again. The campaign names, owners and numbers in the answers come from that file.

## How this is checked automatically
`app/scripts/browser-check.mjs` runs this exact workflow in a real browser on every milestone. It uses a test-only scripted model (`app/scripts/fake-model.mjs`, injected by intercepting `/api/chat`), which is still restricted to the numbers in the tool results it receives. The check verifies each step above:
- grounding badge;
- task proposed and not created until Yes, then `created_by` = ai;
- data edits change the dashboard and the second answer;
- follow-up uses `calculate`;
- the cannot-answer response calls `get_schema`.

The live model is evaluated separately with `npm run eval` (see `docs/copilot-evals.json`).
