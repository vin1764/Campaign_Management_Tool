#!/usr/bin/env python3
"""Deterministic generator for a DIFFERENT attendee-format workbook (adaptability proof).

Same sheet names / columns / types as the attendee Field guide, but deliberately different content:
  * renamed campaigns with new ID scheme (K-1xx), new owners
  * one channel removed (creators) and one new channel (radio)
  * 2026 dates, a THREE-day event spanning a month boundary
  * different volumes, a campaign with zero spend, vendor credits (negative spend)
  * three target versions
  * planted exact duplicate rows (import-retry copies) in six sheets
  * traps: internal people with registrations + admissions under a campaign, staff/test admissions,
    identified-but-unregistered people admitted at the gate (attributed via first touch),
    denied / pending / admitted-but-unverified scans, re-entry scans, cancelled people who still come,
    registrations re-attributed to a different campaign than first touch.

Usage:  python verification/generate_dataset.py --out app/src/engine/__tests__/fixtures/generated-2026.xlsx
Only the Python standard library + openpyxl. Same seed -> same content.
"""
import argparse
import datetime as dt
import random
from pathlib import Path

from openpyxl import Workbook, load_workbook

D, T = dt.date, dt.datetime

EVENT_START = T(2026, 2, 27, 10, 0)
EVENT_END = T(2026, 3, 1, 21, 0)
HIST_START = T(2026, 1, 5, 0, 0)
HIST_END = T(2026, 3, 10, 0, 0)
EVENT_DAYS = [D(2026, 2, 27), D(2026, 2, 28), D(2026, 3, 1)]

OWNERS = [("O-11", "Ritika Sen"), ("O-12", "Kabir Shah"), ("O-13", "Tanvi Joshi"), ("O-14", "Rohan Pillai")]

# id, name, channel, owner, start, identified people, P(register), P(show | confirmed), P(spend day), spend range
CAMPAIGNS = [
    ("K-101", "Hostel Captains", "ambassadors", 0, D(2026, 1, 8), 520, 0.82, 0.80, 0.25, (900, 2600)),
    ("K-102", "Reels Ads", "paid_social", 1, D(2026, 1, 10), 620, 0.62, 0.48, 0.90, (1200, 3200)),
    ("K-103", "Inter-college Tie-ups", "college_partners", 0, D(2026, 1, 15), 380, 0.85, 0.86, 0.15, (1500, 5000)),
    ("K-104", "Buddy Pass", "referrals", 2, D(2026, 1, 20), 300, 0.88, 0.83, 0.30, (300, 900)),
    ("K-105", "SEO Pages", "organic", 1, D(2026, 1, 6), 260, 0.55, 0.65, 0.05, (500, 1500)),
    ("K-106", "Discord Communities", "community", 3, D(2026, 1, 12), 180, 0.70, 0.70, 0.0, (0, 0)),       # zero spend
    ("K-107", "City Radio Spots", "radio", 3, D(2026, 1, 25), 210, 0.50, 0.45, 0.35, (2500, 6000)),     # new channel
]

TARGETS = [
    (T(2026, 1, 5, 9, 0), 2200, 1700, 1300, 260000, "Launch v1"),
    (T(2026, 1, 25, 9, 0), 2500, 1900, 1450, 320000, "Mid-course v2"),
    (T(2026, 2, 12, 9, 0), 2400, 1800, 1350, 340000, "Final push v3"),
]

COLS = {
    "Event": ["event_name", "history_start", "history_end", "event_starts_at", "event_ends_at", "timezone", "currency", "fictional"],
    "Targets": ["effective_at", "identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr", "target_version"],
    "Campaigns": ["campaign_name", "channel", "target_audience", "objective", "owner_name", "created_at", "planned_start_at", "planned_end_at", "campaign_id", "owner_id"],
    "Daily Marketing": ["campaign_name", "owner_name", "activity_date", "impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr", "platform", "activity_id", "campaign_id", "owner_id"],
    "People": ["person_name", "person_type", "first_seen_at", "first_touch_source", "first_campaign_name", "owner_name", "person_id", "first_campaign_id", "owner_id"],
    "Interest and Engagement": ["person_name", "campaign_name", "owner_name", "occurred_at", "event_type", "detail", "interaction_id", "person_id", "campaign_id", "owner_id"],
    "Registrations": ["person_name", "campaign_name", "owner_name", "registered_at", "registration_id", "person_id", "campaign_id", "owner_id"],
    "Registration History": ["person_name", "campaign_name", "owner_name", "effective_at", "status", "history_id", "registration_id", "person_id", "campaign_id", "owner_id"],
    "Check-ins": ["person_name", "campaign_name", "owner_name", "occurred_at", "result", "verification", "source", "event_id", "person_id", "registration_id", "campaign_id", "owner_id"],
}

FIRST = ["Aarav", "Diya", "Ishaan", "Kavya", "Vihaan", "Anaya", "Reyansh", "Myra", "Advait", "Sara", "Arnav", "Zoya", "Kian", "Navya",
         "Dhruv", "Ira", "Yash", "Tara", "Parth", "Mira", "Rehan", "Siya", "Ayaan", "Esha", "Laksh", "Pihu", "Neel", "Riya"]
LAST = ["Bose", "Menon", "Gill", "Desai", "Kulkarni", "Reddy", "Chopra", "Nair", "Saxena", "Bhat", "Ghosh", "Sethi", "Rao", "Iyer", "Das"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--out", required=True)
    ap.add_argument("--field-guide-from", default=str(Path(__file__).resolve().parent.parent / "data" / "attendee.xlsx"),
                    help="workbook whose 'Field guide' sheet (the format contract) is copied")
    a = ap.parse_args()
    rng = random.Random(a.seed)

    def name():
        return f"{rng.choice(FIRST)} {rng.choice(LAST)}"

    def rand_between(t0, t1):
        span = int((t1 - t0).total_seconds())
        return t0 + dt.timedelta(seconds=rng.randint(0, max(0, span)) // 60 * 60)  # whole minutes

    camp = {c[0]: c for c in CAMPAIGNS}
    owner_of = {c[0]: OWNERS[c[3]] for c in CAMPAIGNS}

    # ---------- daily marketing ----------
    daily = []
    for cid, cname, ch, oi, start, *_rest in CAMPAIGNS:
        p_spend, (lo, hi) = _rest[-2], _rest[-1]
        oid, oname = OWNERS[oi]
        d = start
        while d <= EVENT_DAYS[-1]:
            imp = rng.randint(200, 4000) if ch != "radio" else rng.randint(5000, 20000)
            clicks = int(imp * rng.uniform(0.005, 0.05))
            spend = rng.randrange(lo, hi + 1, 100) if p_spend and rng.random() < p_spend else 0
            daily.append([cname, oname, T(d.year, d.month, d.day), imp, clicks, int(imp * rng.uniform(0.4, 0.8)), int(clicks * rng.uniform(0.5, 0.9)),
                          int(clicks * rng.uniform(0.1, 0.4)), spend, "paid platform" if ch in ("paid_social", "radio") else "campaign link analytics",
                          f"DM-{cid}-{d:%Y%m%d}", cid, oid])
            d += dt.timedelta(days=1)
    for cid, day, credit in [("K-102", D(2026, 2, 3), -2400), ("K-107", D(2026, 2, 10), -3500), ("K-102", D(2026, 2, 20), -800)]:
        cname, oid, oname = camp[cid][1], *owner_of[cid]
        daily.append([cname, oname, T(day.year, day.month, day.day), 0, 0, 0, 0, 0, credit, "marketing ledger adjustment", f"DM-{cid}-{day:%Y%m%d}-ADJ", cid, oid])

    people, inter, regs, hist, chk = [], [], [], [], []
    pid_n = iid_n = rid_n = hid_n = eid_n = 0

    def new_pid():
        nonlocal pid_n; pid_n += 1; return f"P-{pid_n:05d}"

    def add_inter(p, cid, when, et, detail):
        nonlocal iid_n; iid_n += 1
        cn, (oid, on) = camp[cid][1], owner_of[cid]
        inter.append([p["name"], cn, on, when, et, detail, f"EV-{iid_n:06d}", p["id"], cid, oid])

    def add_scan(p, cid, rid, when, result, verification):
        nonlocal eid_n; eid_n += 1
        cn = camp[cid][1] if cid else None
        oid, on = owner_of[cid] if cid else (None, None)
        chk.append([p["name"], cn, on, when, result, verification, "scanner" if rng.random() < 0.85 else "manual",
                    f"GT-{eid_n:06d}", p["id"], rid, cid, oid])

    def day_time(day, first=False):
        end_h = 20 if day != EVENT_DAYS[-1] else 20
        return T(day.year, day.month, day.day, 10, 0) + dt.timedelta(seconds=rng.randint(0, (end_h - 10) * 3600))

    # ---------- campaign-acquired external people ----------
    for cid, cname, ch, oi, start, n, p_reg, p_show, *_ in CAMPAIGNS:
        oid, oname = OWNERS[oi]
        for _ in range(n):
            p = {"id": new_pid(), "name": name()}
            t0 = max(T(start.year, start.month, start.day, 8, 0), HIST_START)
            seen = rand_between(t0, EVENT_START - dt.timedelta(days=1))
            people.append([p["name"], "external", seen, "campaign", cname, oname, p["id"], cid, oid])
            add_inter(p, cid, seen, "page_visit", "Viewed the festival page after identifying themselves.")
            brochure = rng.random() < 0.5
            if rng.random() < 0.5:
                sent = rand_between(seen, EVENT_START - dt.timedelta(hours=2))
                add_inter(p, cid, sent, "nurture_email_sent", "Nurture email sent.")
                if rng.random() < 0.45:
                    op = sent + dt.timedelta(minutes=rng.randint(5, 600))
                    add_inter(p, cid, op, "nurture_email_opened", "Opened nurture email.")
                    if rng.random() < 0.35:
                        add_inter(p, cid, op + dt.timedelta(minutes=rng.randint(1, 30)), "nurture_email_clicked", "Clicked nurture email.")
                if rng.random() < 0.05:
                    add_inter(p, cid, sent + dt.timedelta(hours=rng.randint(1, 48)), "opted_out", "Opted out of emails.")
            if rng.random() >= p_reg:
                if rng.random() < 0.35:
                    add_inter(p, cid, seen + dt.timedelta(minutes=rng.randint(2, 600)), "registration_start", "Started the registration form.")
                if brochure:
                    add_inter(p, cid, rand_between(seen, EVENT_START - dt.timedelta(hours=1)), "brochure_download", "Downloaded the brochure.")
                # trap: identified but never registered, turns up at the gate (check-in carries no campaign / registration)
                u = rng.random()
                if u < 0.03:
                    add_scan(p, None, None, day_time(rng.choice(EVENT_DAYS)), "admitted", "verified")
                elif u < 0.04:
                    add_scan(p, None, None, day_time(rng.choice(EVENT_DAYS)), "denied", "verified")
                continue
            # registration (3% re-attributed to the referral campaign)
            reg_cid = "K-104" if cid != "K-104" and rng.random() < 0.03 else cid
            rat = seen + dt.timedelta(hours=rng.randint(1, 240), minutes=rng.randint(0, 59))
            if rat >= EVENT_START - dt.timedelta(hours=2):
                rat = seen + dt.timedelta(minutes=rng.randint(30, 600))
            rid_n += 1; rid = f"RG-{rid_n:05d}"
            rcn, (roid, ron) = camp[reg_cid][1], owner_of[reg_cid]
            regs.append([p["name"], rcn, ron, rat, rid, p["id"], reg_cid, roid])
            add_inter(p, cid, rat - dt.timedelta(minutes=rng.randint(2, 30)), "registration_start", "Started the registration form.")
            if brochure:
                add_inter(p, cid, rand_between(rat, EVENT_START - dt.timedelta(hours=1)), "brochure_download", "Downloaded the brochure.")
            if rng.random() < 0.08:
                add_inter(p, cid, rand_between(rat, EVENT_START - dt.timedelta(hours=1)), "event_question_submitted", "Asked a question about the event.")
            # status path (strictly increasing, all before the event)
            path = [("interested", rat)]
            r = rng.random()
            def step(status, lo_h, hi_h):
                t_ = path[-1][1] + dt.timedelta(hours=rng.randint(lo_h, hi_h), minutes=rng.randint(0, 59))
                if t_ < EVENT_START - dt.timedelta(hours=1):
                    path.append((status, t_)); return True
                return False
            if r < 0.78:
                if step("confirmed", 1, 72) and rng.random() < 0.07 and step("cancelled", 24, 240) and rng.random() < 0.2:
                    step("confirmed", 12, 120)
            elif r < 0.88:
                if step("waitlisted", 1, 48) and rng.random() < 0.4:
                    step("confirmed", 24, 168)
            elif r < 0.95:
                pass
            else:
                step("cancelled", 2, 96)
            for status, when in path:
                hid_n += 1
                hist.append([p["name"], rcn, ron, when, status, f"SH-{hid_n:06d}", rid, p["id"], reg_cid, roid])
            final = path[-1][0]
            show = {"confirmed": min(0.97, p_show * (1.15 if brochure else 0.85)), "interested": 0.12, "waitlisted": 0.04, "cancelled": 0.03}[final]
            if rng.random() < show:
                k = rng.choices([1, 2, 3], weights=[60, 30, 10])[0]
                for day in sorted(rng.sample(EVENT_DAYS, k)):
                    when = day_time(day)
                    if rng.random() < 0.05:
                        add_scan(p, reg_cid, rid, when - dt.timedelta(minutes=rng.randint(1, 9)), "pending", "unverified")
                    add_scan(p, reg_cid, rid, when, "admitted", "verified")
                    if rng.random() < 0.10:
                        add_scan(p, reg_cid, rid, when + dt.timedelta(minutes=rng.randint(30, 200)), "admitted", "verified")
            else:
                u = rng.random()
                if u < 0.03:
                    add_scan(p, reg_cid, rid, day_time(rng.choice(EVENT_DAYS)), "denied", "verified")
                elif u < 0.05:
                    add_scan(p, reg_cid, rid, day_time(rng.choice(EVENT_DAYS)), "pending", "unverified")
                elif u < 0.06:
                    add_scan(p, reg_cid, rid, day_time(rng.choice(EVENT_DAYS)), "admitted", "unverified")

    # ---------- walk-ins (external, no campaign, no registration) ----------
    for _ in range(95):
        p = {"id": new_pid(), "name": name()}
        days = sorted(rng.sample(EVENT_DAYS, rng.choices([1, 2], weights=[85, 15])[0]))
        first = day_time(days[0])
        people.append([p["name"], "external", first, "walk_in", None, None, p["id"], None, None])
        add_scan(p, None, None, first, "admitted", "verified")
        for day in days[1:]:
            add_scan(p, None, None, day_time(day), "admitted", "verified")

    # ---------- internal (registered under a campaign + admitted: must NOT count), staff, test ----------
    for _ in range(25):
        p = {"id": new_pid(), "name": name()}
        seen = rand_between(HIST_START + dt.timedelta(days=1), T(2026, 1, 20))
        people.append([p["name"], "internal", seen, "internal_registration", None, None, p["id"], None, None])
        rid_n += 1; rid = f"RG-{rid_n:05d}"
        regs.append([p["name"], camp["K-101"][1], owner_of["K-101"][1], seen, rid, p["id"], "K-101", owner_of["K-101"][0]])
        hid_n += 1
        hist.append([p["name"], camp["K-101"][1], owner_of["K-101"][1], seen, "confirmed", f"SH-{hid_n:06d}", rid, p["id"], "K-101", owner_of["K-101"][0]])
        if rng.random() < 0.8:
            add_scan(p, "K-101", rid, day_time(rng.choice(EVENT_DAYS)), "admitted", "verified")
    for ptype, n in (("staff", 8), ("test", 6)):
        for _ in range(n):
            p = {"id": new_pid(), "name": name()}
            first = day_time(EVENT_DAYS[0])
            people.append([p["name"], ptype, first, "event_access", None, None, p["id"], None, None])
            for day in EVENT_DAYS:
                add_scan(p, None, None, day_time(day) if day != EVENT_DAYS[0] else first, "admitted", "verified")

    # ---------- planted import-retry duplicates (exact copies, same stable ID) ----------
    def plant(rows, k):
        for src in [rows[rng.randrange(len(rows))] for _ in range(k)]:
            rows.insert(rng.randrange(len(rows) + 1), list(src))
    plant(daily, 3); plant(people, 2); plant(inter, 4); plant(regs, 2); plant(hist, 5); plant(chk, 12)

    # ---------- workbook ----------
    wb = Workbook()
    wb.remove(wb.active)
    fixed = T(2026, 1, 1)
    wb.properties.created = fixed
    wb.properties.modified = fixed

    def sheet(title, header, rows):
        ws = wb.create_sheet(title)
        ws.append(header)
        for r in rows:
            ws.append(r)

    sheet("Read me", ["topic", "description"], [
        ["Context", "ATTENDEE ACQUISITION DATA (generated)"],
        ["Source guidance", "Utsav Tech Carnival 2026 is a fictional three-day event. All records are synthetic, produced by verification/generate_dataset.py."],
        ["Snapshot rule", "Each selected date means the end of that day in Asia/Kolkata. Use the latest eligible full-state history version for each entity."],
        ["Duplicates", "Some exact records repeat with the same stable ID after an import retry. Deduplicate identical source IDs."],
    ])
    fg_src = load_workbook(a.field_guide_from, read_only=True)["Field guide"]
    fg_rows = list(fg_src.iter_rows(values_only=True))
    sheet("Field guide", list(fg_rows[0]), [list(r) for r in fg_rows[1:]])
    sheet("Event", COLS["Event"], [["Utsav Tech Carnival 2026", HIST_START, HIST_END, EVENT_START, EVENT_END, "Asia/Kolkata", "INR", True]])
    sheet("Targets", COLS["Targets"], [list(t) for t in TARGETS])
    sheet("Campaigns", COLS["Campaigns"], [[c[1], c[2], f"Audience for {c[1]}", f"Objective for {c[1]}", OWNERS[c[3]][1], T(2026, 1, 5, 9, 0),
                                            T(c[4].year, c[4].month, c[4].day, 9, 0), EVENT_END, c[0], OWNERS[c[3]][0]] for c in CAMPAIGNS])
    sheet("Daily Marketing", COLS["Daily Marketing"], daily)
    sheet("People", COLS["People"], people)
    sheet("Interest and Engagement", COLS["Interest and Engagement"], inter)
    sheet("Registrations", COLS["Registrations"], regs)
    sheet("Registration History", COLS["Registration History"], hist)
    sheet("Check-ins", COLS["Check-ins"], chk)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    wb.save(a.out)
    print(f"wrote {a.out}: " + ", ".join(f"{ws.title}={ws.max_row - 1}" for ws in wb.worksheets))


if __name__ == "__main__":
    main()
