# Growth Center: a command center for a college fest's attendee growth

RISA Labs Growth APM assignment, **Challenge A: Attendee Growth**. By **Vinayak Virmani, IIT Kharagpur**.

Part 1 is the three-slide strategy. Part 2, this repo, is the working product: an analytics dashboard, a campaign and task manager, and an embedded AI copilot, all running on the provided attendee dataset or any file in the same format.

**Part 1 in one paragraph:** CampusFest moves to Bengaluru on the same ₹3.0L and 12 weeks. The plan grows verified visitors from 2,050 in 2025 to ~2,630 in the base case and ~3,840 at stretch (3,010 and 4,200 confirmed people), with the venue capping us at ~4,300. Most of the gain comes from show-up (79% to 85%) and from moving money from paid ads to peer channels. Five bets cost ₹20,500 and 8.1 of ~10 owner-weeks, and the app tracks every bet's indicators live. Full detail: [Part 1](#part-1-the-strategy-behind-the-product).

**Live app:** https://campaignmanagementtool.vercel.app (deploy your own: [docs/DEPLOY.md](docs/DEPLOY.md))
**Demo video (narrated, 2.5 min):** [docs/demo/growth-center-demo.mp4](docs/demo/growth-center-demo.mp4) · **Demo script:** [docs/DEMO.md](docs/DEMO.md) · **Decisions log:** [docs/DECISIONS.md](docs/DECISIONS.md) · **Screenshots:** [docs/screenshots/](docs/screenshots/)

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

## Part 1: the strategy behind the product

Part 1 is the three-slide deck (submitted as a PDF). This section carries the research, assumptions, calculations and framework behind it. Every number here matches the deck. Tags: **[DATA]** comes from the CampusFest 2025 dataset, **[SRC]** from a published source, **[HYP]** is our assumption.

### The setup

| Input | Value | Type |
|---|---|---|
| Challenge | A: grow verified attendees | Brief |
| City | Bengaluru, campus venue on a Namma Metro line | Decision |
| Fest window | Mid-March to mid-April, dates in late March to avoid end-semester exams at autonomous colleges | Decision |
| How the dataset is used | CampusFest 2025 is treated as last year's edition. It gives how each channel and funnel step behaves. The city gives the size of the audience. | Decision |
| Budget and time | ₹3.0L (2025's revised budget), 12-week campaign | [DATA] |
| Team | 4 campaign owners plus student volunteers | [DATA] |
| Team time for new work | ~10 owner-weeks (4 owners × 12 weeks × 20%) | [HYP] |
| Entry | Free. The data has no price, ticket or payment field. | [HYP] |
| Capacity | ~3,000 people a day, ~4,300 unique visitors over two days (2025's busiest day held 70% of visitors) | [HYP] |
| Visitor | A distinct external person with an admitted and verified check-in. No staff, test or internal people. | Decision |

### Why Bengaluru

We scored all eight Tier 1 cities (India's top HRA class) on four criteria. Each criterion comes from a funnel problem, and the weights were fixed before any city was scored.

| Criterion | Weight | Why it matters | Measured by |
|---|---|---|---|
| Student density | 35% | More students in reach of one venue, and the peer channels that show up best need dense campuses | AISHE colleges per district, enrolment |
| Competing events | 25% | Same students, other fests, exams and IPL home matches in the same weeks (5 = least crowded) | Large fests in the window, university exam calendars, IPL home teams |
| Ease of travel | 25% | Show-up is the biggest lever, and travel is the main reason to skip | Operational metro km, TomTom 2025 congestion |
| Comfort and safety | 15% | Show-up, especially for women travelling back at night | April average max temperature, NARI 2025 women's safety |

| City | Student density | Competing events | Ease of travel | Comfort and safety | Score |
|---|---|---|---|---|---|
| **Bengaluru** | **5** | **3.5** | **2** | **4** | **3.73** |
| Hyderabad | 4.5 | 3.5 | 3 | 3 | 3.65 |
| Pune | 4 | 4.5 | 1.5 | 2.5 | 3.28 |
| Delhi NCR | 5 | 1 | 4 | 1.5 | 3.22 |
| Mumbai | 4 | 2 | 2.75 | 4 | 3.19 |
| Chennai | 3 | 4 | 2.5 | 3 | 3.13 |
| Ahmedabad | 2.5 | 4 | 3.25 | 2.5 | 3.06 |
| Kolkata | 3 | 3 | 2.75 | 2 | 2.79 |

- **Density:** Bengaluru Urban has 1,106 colleges, the most of any district in India [SRC].
- **Competition:** PES University's Aatmatrisha (early April) is the main clash, so the dates sit in late March and avoid RCB home-match days.
- **Travel is Bengaluru's weak spot:** 104 km of metro, but the world's second-worst congestion. This is why the venue sits on a metro line and why show-up gets its own bet.
- **Is it robust?** Moving 10 weight points between every pair of criteria (12 variations), Bengaluru stays first in 8. Hyderabad wins the other 4, and only when ease of travel gains weight.
- **What would change the answer:** a venue-level count showing far fewer colleges within 45 minutes of a Bengaluru venue than of a Hyderabad one. Not checked, so it's listed as a limitation.

### How big is the audience

| Step | Students | Source |
|---|---|---|
| Colleges in Bengaluru Urban | 1,106 colleges | AISHE 2021–22 [SRC] |
| × 433 students per Karnataka college | ~4.8 lakh | AISHE 2023–24: ~23.2 lakh in Karnataka colleges [SRC] |
| Add universities and standalone institutions | ~6.2 lakh | Karnataka's all-institution total is ~29% above its college total, same ratio applied [SRC + estimate] |
| Remove distance learners (~11%) | ~5.5 lakh | AISHE distance share [SRC] |
| × within reasonable travel of the venue (50%, range 40–60%) | ~2.75 lakh | [HYP] |
| × go to inter-college fests at all (50%, range 40–60%) | **~1.4 lakh** (range 0.9–2 lakh) | [HYP] |

- Sanity check: Bangalore University alone affiliates 500+ colleges with 3 lakh+ students, so ~6.2 lakh in total is plausible.
- Even the stretch target needs only ~5,400 identified students, under 4% of the reachable pool. **The target is limited by conversion, money, team time and the venue, not by the market.**

### Who we target

Personas are defined by how a student finds us, because that is what the data records and what decides whether they turn up. "Show up" = reached the gate ÷ confirmed. "Attend" = visitors ÷ identified.

| Persona | Who they are | Channels | 2025 visitors | Show up | Attend | ₹ per visitor | Spend 2025 to plan | Call |
|---|---|---|---|---|---|---|---|---|
| Plus-ones | Come because a friend vouched | Campus Ambassadors, Student Referrals | 665 | 90% | 66% | ₹92 | ₹61K to ₹95K | Double down |
| Crew | Plan and arrive as a group | College Partnerships, Community Groups | 550 | 91% | 73% | ₹85 | ₹47K to ₹72K | Grow partners |
| Seekers | Already looking, find us on their own | Organic Search | 195 | 87% | 67% | ₹72 | ₹14K to ₹20K | Cheap, small |
| Scrollers | Sign up on impulse, come alone | Paid Social, Creator Partners | 515 | 59% | 36% | ₹295 | ₹152K to ₹90K | Cut and fix |

Peer personas convert about twice as well at about a third of the cost. That single finding drives most of the plan.

### How high we can aim

On the same ₹3L: from 2,050 visitors to **~2,630 (base)** and **~3,840 (stretch)**. The venue caps us at ~4,300.

| Tier | How it's built | Visitors | vs 2025 | ₹ per visitor |
|---|---|---|---|---|
| 2025 | Actual [DATA] | 2,050 | | ₹134 |
| Base | Each fix at the low end of its evidence × confidence | ~2,630 | +28% | ₹114 |
| Expected | Each fix at the midpoint × confidence | ~2,820 | +38% | ₹106 |
| Stretch | Each fix at the high end, plus the squad pass (P4) | ~3,840 | +87% | ₹78 |
| Ceiling | Venue, two days | ~4,300 | | |

**The funnel**

| Step | 2025 [DATA] | Base | Stretch | Step rate, 2025 to base |
|---|---|---|---|---|
| Views | 10.3L | 10.7L | 14.8L | |
| Identified | 3,500 | 3,940 | 5,430 | +13% |
| Started the form | 3,075 | 3,500 | 4,770 | 88% to 89% |
| Registered | 2,800 | 3,270 | 4,540 | 91% to 93% |
| Confirmed | 2,500 | 3,010 | 4,200 | 89% to 92% |
| Reached the gate | 1,985 | 2,560 | 3,730 | 79% to 85% (show up) |
| Visitors (incl. ~125 walk-ins) | 2,050 | 2,630 | 3,840 | |

- **Biggest lever: show-up**, from 79% to 85–89%. No planned step rate is higher than the best 2025 channel's rate for that step.
- **Bridge from 2,050 to ~2,630:** +127 from the extra budget at the 2025 channel mix, +239 from moving money to peer channels, +~214 from the fixes.
- **Capacity check:** the stretch puts ~2,690 people on the busiest day, under the 3,000 cap.
- **Downside risks:** base falls to ~2,500 if peer channels can absorb only 1.3× their 2025 money. Stretch falls to ~3,590 if the new ads (L1, L2) land mid-range.

**Channel spend**

| Channel | Owner | 2025 spend | Base plan | Stretch plan |
|---|---|---|---|---|
| Campus Ambassadors | Meera Iyer | ₹42K | ₹65K | ₹45K |
| Student Referrals | Dev Malhotra | ₹19K | ₹30K | ₹30K |
| College Partnerships | Meera Iyer | ₹31K | ₹47.5K | ₹47.5K |
| Community Groups | Nisha Rao | ₹16K | ₹25K | ₹22.5K |
| Organic Search | Arjun Verma | ₹14K | ₹20K | ₹20K |
| Paid Social | Arjun Verma | ₹93K | ₹77.5K | ₹1.075L |
| Creator Partners | Nisha Rao | ₹59K | ₹12.5K | ₹5K |
| Fixes (the bets) | | | ₹20.5K | ₹20.5K |
| **Total** | | **₹2.74L** | **₹2.98L** | **₹2.98L** |

### Calculations

- **Funnel model.** Identified, started the form, registered, confirmed, reached the gate, let in. Each step is strictly nested and each person belongs to one campaign. Visitors = people let in + walk-ins. Each channel keeps its own 2025 step rates [DATA], and those rates are assumed to carry over to Bengaluru [HYP].
- **Spend response.** Extra money buys less: visitors grow with spend to the power 0.5 for Paid Social and Creators and 0.25 for the other channels [HYP]. Cutting a channel loses visitors at the same curve.
- **Fixes.** Each fix (for example WhatsApp reminders or a shorter form) moves one step rate. Its effect is a range from evidence (low, mid, high), multiplied by a confidence weight: high 1, medium 0.7, low 0.4.
- **Optimiser.** Searches budget splits across the seven channels in ₹2,500 steps, plus which fixes to fund, inside two limits: ₹3.0L and ~10 owner-weeks. It keeps the split with the most expected visitors and counts overlapping fixes once. Base uses every fix at its low end, expected at its midpoint, stretch at its high end plus the squad pass.
- **Forecast during the campaign.** Expected visitors = confirmed students × each channel's show-up rate + ~125 walk-ins. D−3 "still coming?" replies sharpen it.
- **Pace.** 2025's confirmation curve: 39% of final confirmations by 6 weeks out, 53% by 4 weeks, 78% by 2 weeks [DATA]. Multiplied by the confirmed target, this gives the pace lines below.
- **Holdout size.** A 15% holdout (~450 people) on reminders can detect a ~6-point show-up gain. A 10% holdout detects only ~7 points.

### Prioritisation framework

**Expected visitors = students reached × lift from evidence × confidence (high 1, medium 0.7, low 0.4)**, ranked inside two budgets (money and owner-weeks), live before the fest, with overlaps counted once.

- Each idea is scored on the extra visitors it adds and what it costs in money and owner time.
- **Dependencies:** the phone-number-first form (T1) unlocks seven fixes across bets 2, 3 and 5, so it ships in week 1.
- **Overlap:** bets overlap, so their extra visitors don't add up. Each number is what we'd lose if that bet were dropped.
- **Reserve:** 1.9 owner-weeks are kept back to scale whichever test wins.

### The five bets

Funded plan: ₹20.5K and 8.1 of ~10 owner-weeks.

| # | Bet | Call | What we do | ₹ and owner-weeks | Timing | Owner | Extra visitors, expected (base to stretch) |
|---|---|---|---|---|---|---|---|
| 1 | Move the money | Double down | Peers ₹1.22L to ₹1.88L, scrollers ₹1.52L to ₹90K. Fresh student-made ads every 2 weeks (L1). Reels-first placement (L2). | ₹8K, 1.5 | At launch, new ads every 2 weeks | Arjun + channel owners | ~335 (305–525) |
| 2 | WhatsApp to the gate | Double down | Number-first form (T1). WhatsApp reminders and re-confirm (S1). Plan your visit: pass, route, 4–5 reminders (S2). No waitlist while there's room (Q1). Tap to confirm (Q2). Offer the other day on cancel (Q3). | ₹6K, 2.3 | Form in week 1, messages until the day before | APM | ~240 (150–790) |
| 3 | Grow the peer loop | Test small | Invite step at confirmation with a perk per friend who comes (P1). Squad pass from the reserve if it works (P4). | ₹5K, 1 (+1 reserve) | Test weeks 2–3, scale week 4 | Dev | ~60 (25–290) |
| 4 | Reward attendance | Double down | Eligibility check at sign-up (G1). Verification help desk at the gate (G2). Pay ambassadors per checked-in visitor (P5). Pay creators per verified visitor (L4). | ₹0, 1.8 | Terms before launch, test in month 1 | Meera | ~40 (30–50) |
| 5 | Registration that doesn't leak | Deprioritise | Shorter form (R2). Save and resume, with a nudge (R3). One-tap only if time allows. | ₹0.5K, 1 | Week 2 | APM | ~35 (15–200) |

Also funded, outside the five: event listings for Seekers (P3, ₹1K, 0.5 weeks). It closes the totals to ₹20.5K and 8.1 weeks.

**Evidence behind each bet [DATA]**
- Bet 1: peers convert about 2× at about a third of the cost.
- Bet 2: 515 confirmed students never came, and email didn't change that.
- Bet 3: referrals attend at 67%, and 227 people asked about groups.
- Bet 4: all 60 gate rejections came through ambassadors.
- Bet 5: 425 people never opened the form and 275 quit it.

**Biggest risk per bet**
- Bet 1: peer channels may not absorb 1.5× their money.
- Bet 2: WhatsApp blocks cut sending limits, so we send at most one message a day.
- Bet 3: the perk evidence comes from vendors, and some friends would come anyway.
- Bet 4: ambassador recruiting may slow, so part of the pay comes on confirmation.
- Bet 5: the evidence is weak, and the full set of fixes costs 2.5 weeks.

**Not doing**
- Evening shuttle: ₹28K–1.1L for a small and uncertain lift.
- Refundable deposit: only works if entry is paid.
- Early sign-up nudges: no effect in the 2025 data.
- More creator money: ₹337 per visitor and 60% show-up.

### How we know what's working

North star: verified visitors. The weekly forecast (above) is checked against the pace lines.

| Weeks before the fest | Base (confirmed needed) | Stretch |
|---|---|---|
| 6 | 1,170 | 1,640 |
| 4 | 1,600 | 2,230 |
| 2 | 2,350 | 3,280 |
| Fest | 3,010 | 4,200 |

- Behind base pace: spend the reserve and move money to the cheapest channel.
- Ahead of stretch: check the busiest day against the 3,000 cap.
- About 20% of the money is held until 6 weeks out, then moved by these rules.

**Signals and thresholds per bet (starting rules)**

| Bet | Owner | Early signal | Scale | Change | Stop |
|---|---|---|---|---|---|
| 1 Move the money | Arjun + channel owners | ₹ per expected visitor by channel, ad click rate | Peer under half of Paid's: next ₹10K to peers | Half to equal: hold. Ad click rate under 2%: new ad | Peer above Paid's: move money back |
| 2 WhatsApp to the gate | APM | Opt-in at sign-up, D−3 replies, blocks | Opt-in 70%+ and blocks under 1%: send all messages | Opt-in under 50%: move the number field | Quality rating Low: pass and route only |
| 3 Grow the peer loop | Dev | Referred per 100, invite half vs holdout, weeks 2–3 | +2 per 100: squad pass from the reserve | Shares but no sign-ups: change the perk | Under +1 per 100 by week 3: end perks |
| 4 Reward attendance | Meera | Eligibility pass rate, sign-ups per ambassador by pay | 95%+ pass and volume holds: everyone on the new pay | Volume down 15–30%: pay part on confirming | Volume down 30%+: old pay, keep the check |
| 5 Registration | APM | Form completion by step, weekly | 94%+: add one-tap if time allows | 91–94%: fix the worst step | No gain in 2 weeks: keep the short form |

**Guardrails:** busiest day at most 3,000. Spend within ±10% of plan. At most ₹134 per visitor (2025's level).

**How the Growth Center runs this:** the plan lives in `app/src/config/plan-2026.json` (editable in Settings, then Advanced, then 2026 plan) and is labelled "Plan (Part 1)". Manage, then Bets shows a live green, amber or red flag for each indicator. Indicators the data has (cost per visitor by channel, ad click rate, form completion, referral rate, gate pass rate, show-up) update live. Ones it doesn't have (WhatsApp opt-in, D−3 replies, blocks, sign-ups per ambassador) are typed in weekly by the owner and labelled as manual. A red or amber flag offers Create task with the bet owner, the indicator as the KPI and a due date 7 days out.

### Two layers, never mixed

- **Engine** (`app/src/engine/`): measures, diagnoses and recommends from the data only. No Part 1 conclusion is written into it, so changing the data can change every recommendation.
- **Plan** (`plan-2026.json`): targets, tiers, guardrails, channel spend, persona calls and the five bets with their rules. Changing the plan changes only targets, pace, guardrails and bet flags. Where the data disagrees with the plan, the screen says so.

### Numbers check

Every deck number that the 2025 data can reproduce is computed by the engine and checked in `app/src/engine/__tests__/deck.test.ts`. None of them is typed into the app.

| Deck number | App value (2025 data) | Where it appears | Match |
|---|---|---|---|
| 2,050 verified visitors | 2,050 | Overview visitors tile, tiers | ✓ |
| ₹134 per visitor | ₹134 (₹2,74,000 ÷ 2,050) | Tiers, cost guardrail | ✓ The Overview tile shows ₹142, the average across paid campaigns only. Both are labelled. |
| Show-up 79% | 79.4% (1,985 ÷ 2,500) | Funnel, copilot | ✓ |
| Scrollers 59% show-up | Paid Social 58.6%, Creator Partners 60.3%, together 59.2% | Channels, personas | ✓ |
| Scrollers 36% attend | 35.5% (515 ÷ 1,450) | Personas | ✓ |
| Plus-ones, Crew, Seekers show-up 90 / 91 / 87% | 90.6 / 90.9 / 86.7% | Personas | ✓ |
| Plus-ones, Crew, Seekers attend 66 / 73 / 67% | 65.8 / 73.3 / 67.2% | Personas | ✓ |
| Confirmation curve 39 / 53 / 78% | 39.3 / 53.2 / 78.2% | Pace chart | ✓ |
| Pace 1,170 / 1,600 / 2,350 and 1,640 / 2,230 / 3,280 | Identical | Pace chart, pace flag | ✓ |
| 60 gate rejections, all via ambassadors | 60 | Funnel, bet 4 gate pass rate (86.7%) | ✓ |
| 425 never opened the form, 275 quit | 425 / 275 | Diagnose, bet 5 | ✓ |
| Form completion 91% | 91.1% (2,800 ÷ 3,075) | Bet 5 | ✓ |
| Bridge 2,050 to ~2,630 (+127, +239, +~214) | 2,050 computed, the three steps are plan values | `plan-2026.json` | ✓ |

When the app switched to the deck's show-up definition, total show-up moved from 68.8% to 79.4%. Creator Partners moved from Stop to Fix (just above the 60% floor), and Paid Social stayed Fix. No paid channel became Invest more.

### Findings worth stating

- **2025 ran no holdouts,** so no lever's effect was ever measured. Every bet above has a holdout or a before/after test built in.
- **Email nurture is unmeasurable.** Every identified person who hadn't registered got it (1,400 people), so there is no comparison group. Openers registered less (47% vs 57%) and clickers more, which is selection, not effect.
- **Paid buying was in-market.** Click rate 2.1% (Meta traffic average ~1.93%), cost per click ₹13.5 (agency range ₹8–25). Paid's problem is downstream: half of its registrants never came.

### Assumptions

| Assumption | Value | Why | If wrong |
|---|---|---|---|
| Entry is free | Free | No price, ticket or payment field in the data | If paid, "confirmed" may mean paid, and show-up fixes lean more on travel and timing |
| Team time for new work | ~10 owner-weeks | 20% of 4 owners over 12 weeks | Partner-college kit (P2) would add ~40 visitors with more time |
| Channel behaviour transfers | 2025 rates | Only evidence available | Re-fit rates on the first 2 weeks of Bengaluru data |
| Spend response | 0.5 (Paid, Creators), 0.25 (others) | Paid scales more easily than peer channels | Base falls to ~2,500 if peers absorb only 1.3× |
| Capacity | 3,000 a day | Campus-type venue | The busiest-day guardrail flags it |
| Pace shape | 2025 confirmation curve | Only edition we have | Pace lines are recomputed from the data |
| Reach and fest-going shares | 50% each | Not in public data | Range 0.9–2 lakh, still far above what any tier needs |

### Open questions

- Is entry free or paid? (Assumed free, see above.)
- How much free time do the channel owners have? (Assumed 10 owner-weeks.)
- Why did 183 people cancel and 700 identified people never register? Not in the data. A 2-minute student survey is drafted to find out.
- How were 2025 ambassadors rewarded? Not in the data.

### Sources

- CampusFest 2025 attendee dataset (provided with the brief) [DATA]
- AISHE 2021–22 district college counts: [Siasat (PTI)](https://www.siasat.com/no-of-colleges-in-each-district-in-india-know-where-hyderabad-stands-2965076), [Free Press Journal](https://www.freepressjournal.in/analysis/the-aishe-report-institutional-network-of-higher-education)
- State enrolment, AISHE 2021–22: [Ministry of Education](https://education.gov.in/sites/upload_files/mhrd/files/parliament_annexure_en/lsuq_1170.pdf)
- Metro length: [Siasat, Bengaluru 103.6 km](https://www.siasat.com/pink-lines-7-5-km-stretch-to-open-for-commuters-on-november-14-3576124/), [Asianet, Delhi NCR](https://newsable.asianetnews.com/amp/india/india-now-has-worlds-thirdlargest-metro-network-dmrc-leads-articleshow-1291638), [The Metro Rail Guy](https://themetrorailguy.com/metro-rail-projects-in-india/)
- Traffic: [Deccan Herald, TomTom 2025](https://www.deccanherald.com/india/karnataka/bengaluru/bengaluru-worlds-2nd-most-congested-city-commuters-lose-seven-days-a-year-on-roads-traffic-tom-tom-traffic-index-2025-3870635)
- Women's safety: [Outlook, NARI 2025](https://www.outlookindia.com/national/nari-2025-report-why-some-cities-feel-safer-for-women-and-why-others-dont), [The Wire, Avtar ranking](https://m.thewire.in/article/ptiprnews/bengaluru-retains-no-1-spot-as-the-top-city-for-women-in-india)
- April weather: [Weather Atlas](https://www.weather-atlas.com/en/india-weather-april)
- College fests: [Wikipedia, festivals in Indian colleges](https://en.wikipedia.org/wiki/List_of_festivals_in_Indian_colleges)
- WhatsApp sending limits: Meta's quality-rating rules for the WhatsApp Business Platform
- Ad benchmarks: Meta traffic click rate ~1.93%, cost per click ₹8–25 (agency range)
- Full reasoning: [case workbook](https://claude.ai/artifact/D9EVNy52QAj29NCo3wcJWT)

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

Part 1 sources: see [Sources](#sources). The full Part 1 hand-off is in [docs/part1-handoff.md](docs/part1-handoff.md).
