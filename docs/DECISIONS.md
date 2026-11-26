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
