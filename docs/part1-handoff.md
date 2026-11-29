# Part 1 → Part 2 handoff: RISA Growth APM, CampusFest Bengaluru

As of 27 Nov 2026. Part 1 is locked; the Growth Center's job is to make Slide 3 run on live data. Every number below is the deck's number: the product and README must show the same figures, or say on purpose why they differ.

- Deck: https://claude.ai/artifact/BUJysyqo3178izg5vx91vT
- Case workbook (full reasoning): https://claude.ai/artifact/D9EVNy52QAj29NCo3wcJWT
- Live product: https://campaignmanagementtool.vercel.app

## 1. Locked inputs

| Input | Value | Status |
| --- | --- | --- |
| Challenge | A: grow verified attendees | Fact (brief) |
| City | Bengaluru; campus venue on a Namma Metro line | Decision |
| Fest window | Mid-March to mid-April; dates in late March to dodge Christ-type end-sem exams | Decision |
| Dataset role | CampusFest 2025 = last year's edition; gives stage behaviour, the city gives audience size | Decision |
| Budget | ₹3.0L (2025's revised budget), 12-week campaign | Fact (data) |
| Team | 4 campaign owners + student volunteers | Fact (data) |
| Team time for new work | ~10 owner-weeks = 4 owners × 12 weeks × 20% | Assumption [HYP], open question 12 |
| Entry | Free (data has no price or payment field) | Assumption, open question 11 |
| Capacity | ~3,000 a day; ~4,300 unique over two days (2025 busiest-day share 70%) | Assumption from venue type |
| "Visitor" | Distinct external person with an admitted + verified check-in; no staff, test or internal | Decision |
| Channel behaviour | 2025 channel rates carry over to Bengaluru | Assumption |
| Spend response | Extra money buys less: elasticity 0.5 for Paid Social and Creators, 0.25 for others | Assumption |
| Owners (from data) | Meera Iyer: ambassadors, college partnerships · Arjun Verma: paid, organic · Nisha Rao: creators, community groups · Dev Malhotra: referrals | Fact (data) |

## 2. Targets and funnel

Same ₹3L: 2,050 → ~2,630 visitors (base) and ~3,840 (stretch); the venue caps us at ~4,300.

| Tier | How it's built | Visitors | vs 2025 | ₹ per visitor |
| --- | --- | --- | --- | --- |
| 2025 | Actual | 2,050 | — | ₹134 |
| Base | Fixes at low end × confidence (H 1, M 0.7, L 0.4) | ~2,630 | +28% | ₹114 |
| Expected | Fixes at midpoint × confidence | ~2,820 | +38% | ₹106 |
| Stretch | Fixes at high end; adds the squad pass (P4) | ~3,840 | +87% | ₹78 |
| Ceiling | Venue, two days | ~4,300 | — | — |

| Step | 2025 | Base | Stretch | Step rate 2025 → base |
| --- | --- | --- | --- | --- |
| Views | 10.3L | 10.7L | 14.8L | — |
| Identified | 3,500 | 3,940 | 5,430 | +13% |
| Started form | 3,075 | 3,500 | 4,770 | 88% → 89% |
| Registered | 2,800 | 3,270 | 4,540 | 91% → 93% |
| Confirmed | 2,500 | 3,010 | 4,200 | 89% → 92% |
| At gate | 1,985 | 2,560 | 3,730 | 79% → 85% (show-up) |
| Visitors (incl. ~125 walk-ins) | 2,050 | 2,630 | 3,840 | — |

- Biggest lever: show-up, 79% → 85–89%; no planned step rate beats the best 2025 channel's rate.
- Market: 6.2 lakh students in Bengaluru, ~1.4 lakh reachable fest-goers (range 0.9–2 lakh); stretch identifies ~5,400, under 4% of reachable.
- Stretch busiest day ~2,690, under the 3,000 cap.
- Risks: base falls to ~2,500 if peer channels absorb only 1.3× their 2025 money; stretch falls to ~3,590 if new ads (L1/L2) land mid-range.

## 3. Personas and channel spend

| Persona | Behaviour | Channels | 2025 visitors | 2025 attend | 2025 ₹/visitor | Spend 2025 → plan | Base visitors | Call |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Plus-ones | Come because a friend vouched; 90% show up | Campus Ambassadors, Student Referrals | 665 | 66% | ₹92 | ₹61K → ₹95K | ~1,000 | Double down |
| Crew | Plan and arrive as a group; 91% show up | College Partnerships, Community Groups | 550 | 73% | ₹85 | ₹47K → ₹72K | ~770 | Grow partners |
| Seekers | Already looking; find us on their own; 87% show up | Organic Search | 195 | 67% | ₹72 | ₹14K → ₹20K | ~290 | Cheap, small |
| Scrollers | Sign up on impulse, come alone; 59% show up | Paid Social, Creator Partners | 515 | 36% | ₹295 | ₹152K → ₹90K | ~440 | Cut and fix |

"Attend" = visitors ÷ identified; "show up" = at gate ÷ confirmed.

| Channel | Owner | 2025 spend | Base plan | Stretch plan |
| --- | --- | --- | --- | --- |
| Campus Ambassadors | Meera | ₹42K | ₹65K | ₹45K |
| Student Referrals | Dev | ₹19K | ₹30K | ₹30K |
| College Partnerships | Meera | ₹31K | ₹47.5K | ₹47.5K |
| Community Groups | Nisha | ₹16K | ₹25K | ₹22.5K |
| Organic Search | Arjun | ₹14K | ₹20K | ₹20K |
| Paid Social | Arjun | ₹93K | ₹77.5K | ₹1.075L |
| Creator Partners | Nisha | ₹59K | ₹12.5K | ₹5K |
| Fixes (below) | — | — | ₹20.5K | ₹20.5K |
| Total | | ₹2.74L | ₹2.98L | ₹2.98L |

Base split on the slide: peers ₹1.88L · scrollers ₹90K · fixes ₹20.5K.

## 4. The five bets

Framework: expected visitors = students reached × lift from evidence × confidence (H 1 / M 0.7 / L 0.4), inside two budgets (money and owner-weeks), live before the fest, overlaps counted once. Funded plan: ₹20.5K and 8.1 of ~10 owner-weeks; 1.9 kept in reserve to scale a winning test.

| # | Bet | Call | Fixes (ID) | ₹ · owner-weeks | Timing | Owner | Extra visitors, expected (base–stretch) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Move the money | Double down | Budget moved peers ₹1.22L → ₹1.88L, scrollers ₹1.52L → ₹90K; L1 fresh student-made ad creative every 2 weeks; L2 Reels-first placement | ₹8K · 1.5 | At launch; new ads every 2 weeks | Arjun + channel owners | ~335 (305–525) |
| 2 | WhatsApp to the gate | Double down | T1 number-first form; S1 WhatsApp reminders + re-confirm; S2 plan your visit (pass, route, 4–5 reminders); Q1 no waitlist while capacity allows; Q2 tap-to-confirm; Q3 offer the other day on cancel | ₹6K · 2.3 | Form week 1; messages to D−1 | APM, weekly | ~240 (150–790) |
| 3 | Grow the peer loop | Test small | P1 invite step at confirmation, perk per friend who comes; P4 squad pass from reserve if it works | ₹5K · 1 (+1 reserve) | Test weeks 2–3; scale week 4 | Dev | ~60 (25–290) |
| 4 | Reward attendance | Double down | G1 eligibility check at sign-up; G2 verification help desk at gate; P5 pay ambassadors per checked-in visitor; L4 pay creators per verified visitor | ₹0 · 1.8 | Terms pre-launch; test month 1 | Meera | ~40 (30–50) |
| 5 | Registration that doesn't leak | Deprioritise | R2 shorter form; R3 save and resume + nudge; one-tap only if time | ₹0.5K · 1 | Week 2; one-tap from reserve | APM, weekly | ~35 (15–200) |

- Also funded, outside the five: P3 event listings for Seekers (₹1K, 0.5 week). It closes the totals to ₹20.5K and 8.1 weeks.
- Foundation: T1 (phone-number-first form) unlocks seven fixes across bets 2, 3 and 5, so it ships in week 1.
- Bets overlap, so the extra-visitor numbers don't add up; each is what we lose if that bet is dropped.
- Evidence behind each bet: Peers convert 2× at a third of the cost · 515 confirmed never came and email didn't help · referrals attend at 67%, 227 asked about groups · all 60 gate rejections came via ambassadors · 425 never opened the form, 275 quit it.
- Main risk per bet: 1 peers may not absorb 1.5× money · 2 WhatsApp blocks cut send limits, so one message a day · 3 perk evidence is vendor-sourced, some friends come anyway · 4 recruiting may slow, so pay part on confirming · 5 weak evidence; the full set costs 2.5 weeks.

Not doing:
- Evening shuttle: ₹28K–1.1L for a small, uncertain lift.
- Refundable deposit: only works if entry is paid.
- Early sign-up nudges: no effect in 2025 data.
- More creator money: ₹337 per visitor, 60% show-up.

## 5. Signals: how we know what's working

North star: verified visitors. Weekly forecast = confirmed students × each channel's show-up rate + walk-ins (~125); D−3 "still coming?" replies sharpen it.

Pace lines (confirmed students needed, following 2025's curve: 39% of confirmations by 6 weeks out, 53% by 4, 78% by 2):

| Weeks out | Base | Stretch |
| --- | --- | --- |
| 6 | 1,170 | 1,640 |
| 4 | 1,600 | 2,230 |
| 2 | 2,350 | 3,280 |
| Fest | 3,010 | 4,200 |

Pace rules:
- Behind base pace → spend the reserve; move money to the cheapest channel.
- Ahead of stretch → check the busiest day against the 3,000 cap.
- Money goes out in tranches: ~20% held until 6 weeks out, then moved by these rules.

Indicators per bet (thresholds are starting rules):

| Bet | Owner | Early signal | Scale | Change | Stop |
| --- | --- | --- | --- | --- | --- |
| 1 Move the money | Arjun (paid) + channel owners | ₹ per expected visitor by channel; ad click rate | Peer under half of Paid's → next ₹10K | Half to equal → hold; ad under 2% → new ad | Above Paid's → move money back |
| 2 WhatsApp to the gate | APM, weekly | Opt-in at sign-up; D−3 replies; blocks | Opt-in 70%+, blocks under 1% → all messages | Opt-in under 50% → move the number field | Quality rating Low → pass and route only |
| 3 Grow the peer loop | Dev | Referred per 100: invite half vs holdout, weeks 2–3 | +2 per 100 → squad pass from reserve | Shares but no sign-ups → change the perk | Under +1 per 100 by week 3 → end perks |
| 4 Reward attendance | Meera | Eligibility pass rate; sign-ups per ambassador by pay | 95%+ pass, volume holds → all on new pay | Volume −15–30% → pay part on confirming | Volume −30%+ → old pay, keep the check |
| 5 Registration | APM, weekly | Form completion by step, weekly | 94%+ → add one-tap if time allows | 91–94% → fix the worst step | No gain in 2 weeks → keep short form |

Proof and guardrails:
- Holdouts: a 15% holdout (~450) on reminders can detect a ~6-point show-up gain; 10% detects only ~7.
- Guardrails: busiest day ≤ 3,000 · spend within ±10% of plan · ≤ ₹134 per visitor (2025's level).
- WhatsApp limits follow Meta's quality-rating rules.

## 6. What the Growth Center must do

From Slide 3's "How we act on it" box and the brief.

Dashboard (measure, diagnose, decide):
- Forecast of verified visitors vs base and stretch pace lines, with an as-of date that replays 2025.
- Funnel by step and by persona/channel, 2025 vs base vs stretch, step rates as above.
- A flag on every indicator in section 5: green (scale), amber (change), red (stop), with the rule text shown.
- Guardrail tiles: busiest day vs 3,000, spend vs plan ±10%, ₹ per visitor vs ₹134.
- Data edits (spend, counts, a rule threshold) must change the dashboard and the copilot's next answer.

Task manager:
- Every breach becomes a task with owner, deadline and the KPI that closes it.
- Owners are the four named people plus "APM"; bets and fix IDs are the task categories.

AI copilot:
- Grounded: answers come from tool calls that compute on live data every time; no memorised numbers.
- Example: "Why are we below base?" → names the step and channel, shows evidence vs assumption, drafts a task.
- Creates tasks only after the user confirms; says plainly when the data can't answer.

Demo workflow (locked decision #1), built on bet 1:
1. Question → grounded diagnosis (evidence vs assumption).
2. Recommendation → proposed task with owner, deadline, KPI.
3. User confirms → task appears in the task manager.
4. A data edit changes the dashboard and the next answer.
5. Follow-up question.
6. A question the data cannot answer, admitted.

## 7. README checklist and number check

README must carry:
- Research and sources: CampusFest 2025 dataset; AISHE 2021–22 and 2023–24 (student counts); Meta quality-rating rules for WhatsApp; ad benchmarks (Meta traffic CTR ~1.93%, CPC ₹8–25 agency range).
- Assumptions, each labelled: free entry; ~10 owner-weeks; channel behaviour transfers to Bengaluru; elasticities; venue capacity; 2025 confirmation curve as the pace shape.
- Calculations: the funnel model, the optimiser (fix effects, confidence weights, budget and time limits, ₹2,500 search steps), how base/expected/stretch are built.
- Framework, setup, tools, limitations.
- Findings worth stating: 2025 ran no holdouts, so no lever's effect was measured; email nurture is unmeasurable (everyone got it); paid buying was in-market, its problem is downstream show-up.
- Open questions: 11 (free vs paid entry), 12 (owner time; partner-college kit P2 would add ~40 visitors with more time), why 183 cancelled and 700 identified didn't register (not in data).
- A short bridge from 2,050 to ~2,630: +127 from the extra budget at the 2025 mix, +239 from moving money, +~214 from fixes.

Numbers that must match the deck everywhere:
- Visitors: 2,050 · ~2,630 · ~2,820 · ~3,840 · ~4,300.
- ₹ per visitor: ₹134 → ₹114 → ₹78.
- Show-up: 79% → 85% (base).
- Base spend: peers ₹1.88L, scrollers ₹90K, fixes ₹20.5K; 8.1 of ~10 owner-weeks.
- Pace: 1,170 / 1,600 / 2,350 (base) and 1,640 / 2,230 / 3,280 (stretch).
- Guardrails: 3,000 a day · ±10% · ₹134.
- Holdout: 15%, ~6-point detectable gain.
