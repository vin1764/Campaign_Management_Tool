# Growth Center — a 3-minute grader path

Every step names the exact click and what to look for. No numbers are written here: they come from whatever data
is loaded, so the same path works on the original data, after your edits, and on an uploaded file.

Live app: https://campaignmanagementtool.vercel.app · If the free AI quota runs out, a recorded walkthrough of this
same path is listed in [SUBMISSION.md](SUBMISSION.md).

## 0:00 — Overview (are we on track?)
1. Open the app. Read the **one verdict line** at the top: the goal result and the biggest win.
2. The four tiles: visitors, registrations, spend vs budget, average cost per visitor. Hover any number: it says where it comes from.
3. **Where we lose people**: the red row is the step where matching our best channel would add the most visitors (the "i" explains Could gain). Lost and % lost are counted for you.
4. **Fix for next edition** (after the fest) lists three computed actions; **Create task** on any of them.

## 0:40 — Diagnose (what do we act on?)
5. Left nav → **Diagnose**. The verdict names the biggest win and its estimate.
6. **Problems to act on**: leaks and flags merged into one ranked list (the turn-up flags and the no-show leak are one problem).
7. On the first problem: **⋯ → Show people** (the actual people, paged), then **Create task**. Save it.

## 1:10 — Ask about a card (the copilot)
8. On the **Problems to act on** card, click the small speech-bubble **Ask** button. The copilot opens with an "About: Problems to act on" chip and three suggestions. Nothing has been sent yet.
9. Click the first suggestion. Under the answer, **Sources** lists the tools in plain words and **✓ Numbers checked** confirms every number matches the dashboard.
10. Ask: **"Turn that into a task for the campaign owner, due in a week."** A task card appears; it is only proposed. Click **Confirm**.

## 1:50 — Close the loop (Manage)
11. Left nav → **Manage** → Tasks. The task you confirmed is there (one line: status circle, title, campaign, due date, owner). Click it: the drawer shows the **KPI baseline → now → target** and its history.
12. **Data edits → New data edit → Check-ins**: search a confirmed registrant of that campaign and remove their admission.
13. Back in Tasks, open the same task: **now** has moved; the baseline has not. Overview and Channels moved too.
14. Ask the copilot the same question again: the answer changes and still matches the dashboard.
15. Ask: **"Why did students cancel their registrations?"** It says the data cannot answer and names the missing field.

## 2:30 — Decide (Channels)
16. Left nav → **Channels**. The chart's green and red zones come from the rules in Settings.
17. Click a **Stop** decision in the table → the sheet says exactly what changes in the plan (never the data) → **Apply**. Switch the table to **Plan**: the campaign is stopped, Unallocated is shown.
18. **Manage → Decision log**: the entry with "result so far". **⋯ → Undo** restores the plan.

## 3:00 — Start clean
19. Top bar → **Data → Reset to original**.

**Try it on a changed dataset:** Data → Download data (.xlsx) → change anything in Excel → Data → Upload .xlsx. Every screen, verdict and copilot answer recomputes from the file.
