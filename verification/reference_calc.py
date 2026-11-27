#!/usr/bin/env python3
"""Independent reference calculator for attendee-format workbooks.

Written from the dataset's own "Read me" / "Field guide" rules with pandas — NOT a port of the TypeScript engine.
It exists so the engine can be checked against a second implementation on data it has never seen.

Rules applied (quoted/paraphrased from the Field guide):
  * Exact repeated stable IDs are import copies -> count once (per sheet's stable ID).
  * A selected date means the END of that day in Asia/Kolkata. Workbook datetimes are IST wall-clock.
  * Histories are full-state versions -> latest version at or before the cutoff per registration_id.
  * Identified external people: distinct person_id with person_type == external and first_seen_at <= cutoff.
  * Registrations: distinct external people with a registration created at or before the cutoff.
  * Only admitted + verified check-ins establish attendance; targets apply to distinct EXTERNAL visitors.
  * Funnel is strictly nested from "confirmed" down: reached gate = confirmed AND any check-in record;
    admitted = confirmed AND admitted+verified. Side buckets: attended without confirming (registered, not confirmed),
    attended without registering (not a walk-in), walk-ins (first touch walk_in, no registration).
  * One campaign per person for the whole per-campaign funnel (product decision): the campaign_id on the person's
    earliest registration at or before the date if they registered, otherwise their first-touch campaign (People).
    Identified, registered, confirmed, reached gate and visitors per campaign all use this one mapping.
  * Spend: net marketing_spend_inr (negatives are vendor credits) on activity_date <= the selected date.

Usage:
  python verification/reference_calc.py WORKBOOK.xlsx [--as-of YYYY-MM-DD ...] [--out expected.json]
With no --as-of, uses four dates derived from the Event sheet: early campaign, one week pre-event, event day 2
(or day 1 for a one-day event), and history end.
Windows:  python -m pip install --user pandas openpyxl
"""
import argparse
import datetime as dt
import json
import sys

import pandas as pd

PK = {
    "Targets": "target_version", "Campaigns": "campaign_id", "Daily Marketing": "activity_id", "People": "person_id",
    "Interest and Engagement": "interaction_id", "Registrations": "registration_id",
    "Registration History": "history_id", "Check-ins": "event_id",
}


def load(path):
    raw = pd.read_excel(path, sheet_name=None, engine="openpyxl")
    tables, dups = {}, {}
    for name, pk in PK.items():
        df = raw[name].dropna(how="all")
        before = len(df)
        # sanity: repeated IDs in this generator are exact copies; flag anything else loudly
        rep = df[df.duplicated(pk, keep=False)]
        if len(rep) and len(rep.drop_duplicates()) != rep[pk].nunique():
            print(f"WARNING: {name} has repeated {pk} with different content", file=sys.stderr)
        df = df.drop_duplicates(subset=[pk], keep="first").reset_index(drop=True)
        tables[name], dups[name] = df, before - len(df)
    return raw["Event"].iloc[0], tables, dups


def ist_cutoff(day):
    return pd.Timestamp(dt.datetime.combine(day, dt.time(23, 59, 59, 999999)))


def compute(event, t, as_of):
    day = dt.date.fromisoformat(as_of)
    cut = ist_cutoff(day)
    people, regs, hist, chk, daily, targets = (t["People"], t["Registrations"], t["Registration History"],
                                               t["Check-ins"], t["Daily Marketing"], t["Targets"])
    ev_start = pd.Timestamp(event["event_starts_at"]).date()
    ev_end = pd.Timestamp(event["event_ends_at"]).date()
    event_days = [ev_start + dt.timedelta(days=i) for i in range((ev_end - ev_start).days + 1)]
    phase = "pre-event" if day < ev_start else ("event-days" if day <= ev_end else "post-event")

    external = set(people.loc[people["person_type"] == "external", "person_id"])
    touch = dict(zip(people["person_id"], people["first_touch_source"]))

    identified = people[(people["person_type"] == "external") & (pd.to_datetime(people["first_seen_at"]) <= cut)]

    r = regs[(pd.to_datetime(regs["registered_at"]) <= cut) & regs["person_id"].isin(external)].copy()
    r = r.sort_values(["registered_at", "registration_id"]).drop_duplicates("person_id", keep="first")
    registered_people = set(r["person_id"])

    h = hist[pd.to_datetime(hist["effective_at"]) <= cut].sort_values(["effective_at", "history_id"])
    latest = h.drop_duplicates("registration_id", keep="last").set_index("registration_id")["status"]
    r["status"] = r["registration_id"].map(latest).fillna("interested")
    status_counts = {s: int((r["status"] == s).sum()) for s in ["interested", "confirmed", "cancelled", "waitlisted"]}

    adm = chk[(pd.to_datetime(chk["occurred_at"]) <= cut) & (chk["result"] == "admitted") &
              (chk["verification"] == "verified") & chk["person_id"].isin(external)].copy()
    visitors = set(adm["person_id"])
    reg_visitors = visitors & registered_people
    walkins = {p for p in visitors - registered_people if touch.get(p) == "walk_in"}

    adm["day"] = pd.to_datetime(adm["occurred_at"]).dt.date
    by_day = {d.isoformat(): int(adm.loc[adm["day"] == d, "person_id"].nunique()) for d in event_days}
    days_per_person = adm[adm["day"].isin(event_days)].groupby("person_id")["day"].nunique()
    multi_day = int((days_per_person >= 2).sum())

    dd = daily[pd.to_datetime(daily["activity_date"]).dt.date <= day]
    spend = float(dd["marketing_spend_inr"].fillna(0).sum())

    tv = targets[pd.to_datetime(targets["effective_at"]) <= cut].sort_values("effective_at")
    target_version = None if tv.empty else str(tv.iloc[-1]["target_version"])

    # ONE campaign per person for every stage: registration campaign if registered by the date, else first-touch campaign
    first_touch = {pid: (None if pd.isna(c) else c) for pid, c in zip(people["person_id"], people["first_campaign_id"])}
    reg_campaign = dict(zip(r["person_id"], r["campaign_id"]))
    def campaign_of(pid):
        return reg_campaign[pid] if pid in reg_campaign else first_touch.get(pid)
    scanned = set(chk.loc[(pd.to_datetime(chk["occurred_at"]) <= cut) & chk["person_id"].isin(external), "person_id"])
    confirmed_people = set(r.loc[r["status"] == "confirmed", "person_id"])
    identified_ids = set(identified["person_id"])
    per_campaign = {}
    for cid in t["Campaigns"]["campaign_id"]:
        members = {p for p in external if campaign_of(p) == cid}
        cv = len(members & visitors)
        cs = float(dd.loc[dd["campaign_id"] == cid, "marketing_spend_inr"].fillna(0).sum())
        per_campaign[str(cid)] = {
            "identified": len(members & identified_ids),
            "registered": len(members & registered_people),
            "confirmed": len(members & confirmed_people),
            # strictly nested from "confirmed" down
            "reached_gate": len(members & confirmed_people & scanned),
            "admitted": len(members & confirmed_people & visitors),
            # verified visitors outside the nested funnel
            "attended_without_confirming": len((members & visitors & registered_people) - confirmed_people),
            "attended_without_registering": len((members & visitors) - registered_people),
            "visitors": cv,
            "registered_visitors": len(members & reg_visitors),
            "spend": cs,
            # undefined before the event, with no visitors, or with no positive spend recorded (no spend row is not zero cost)
            "cost_per_visitor": None if phase == "pre-event" or cv == 0 or cs <= 0 else cs / cv,
        }

    return {
        "phase": phase,
        "event_days": [d.isoformat() for d in event_days],
        "target_version": target_version,
        "identified_external": int(identified["person_id"].nunique()),
        "registrations": len(registered_people),
        "status_counts": status_counts,
        "visitors": len(visitors),
        "registered_visitors": len(reg_visitors),
        "walkin_visitors": len(walkins),
        # deck definitions: show-up = confirmed who reached the gate (any check-in record) / confirmed; attend = visitors / identified
        "show_up_rate": None if phase == "pre-event" or not confirmed_people else len(confirmed_people & scanned) / len(confirmed_people),
        "attend_rate": None if phase == "pre-event" or identified["person_id"].nunique() == 0 else len(visitors) / int(identified["person_id"].nunique()),
        "net_spend": spend,
        "visitors_by_event_day": by_day,
        "visitors_multi_day": multi_day,
        # goals with a deadline count only what happened before the event opened
        "by_deadline": {
            "identified_before": int((pd.to_datetime(identified["first_seen_at"]) < pd.Timestamp(event["event_starts_at"])).sum()),
            "identified_after": int((pd.to_datetime(identified["first_seen_at"]) >= pd.Timestamp(event["event_starts_at"])).sum()),
            "identified_after_walk_ins": int(((pd.to_datetime(identified["first_seen_at"]) >= pd.Timestamp(event["event_starts_at"])) & (identified["first_touch_source"] == "walk_in")).sum()),
            "registrations_before": int((pd.to_datetime(r["registered_at"]) < pd.Timestamp(event["event_starts_at"])).sum()),
        },
        # funnel "identified" = campaign-identified people only; walk-ins appear only as a side bucket
        "funnel": {
            "identified": sum(1 for p in identified_ids if campaign_of(p) is not None), "registered": len(registered_people),
            "confirmed": len(confirmed_people), "reached_gate": len(confirmed_people & scanned), "admitted": len(confirmed_people & visitors),
        },
        "side": {
            "attended_without_confirming": len((visitors & registered_people) - confirmed_people),
            "attended_without_registering": len({p for p in visitors - registered_people if touch.get(p) != "walk_in"}),
            "walk_ins": len(walkins),
        },
        "per_campaign": per_campaign,
        # leak "Confirmed but never came": confirmed people with no check-in record at all (only once the event has started)
        "confirmed_no_show": None if phase == "pre-event" else len(confirmed_people - scanned),
        "confirmed_no_show_by_campaign": None if phase == "pre-event" else
            {str(cid): n for cid in t["Campaigns"]["campaign_id"] if (n := len({p for p in confirmed_people - scanned if campaign_of(p) == cid}))},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("workbook")
    ap.add_argument("--as-of", action="append", dest="as_of")
    ap.add_argument("--out")
    a = ap.parse_args()
    event, tables, dups = load(a.workbook)
    if not a.as_of:
        hs = pd.Timestamp(event["history_start"]).date()
        es = pd.Timestamp(event["event_starts_at"]).date()
        ee = pd.Timestamp(event["event_ends_at"]).date()
        he = pd.Timestamp(event["history_end"]).date()
        a.as_of = [(hs + dt.timedelta(days=15)).isoformat(), (es - dt.timedelta(days=7)).isoformat(),
                   (es + dt.timedelta(days=1) if ee > es else es).isoformat(), he.isoformat()]
    out = {
        "generated_by": "verification/reference_calc.py (pandas, independent of the TypeScript engine)",
        "workbook": a.workbook.replace("\\", "/").split("/")[-1],
        "duplicates_removed": dups,
        "as_of": {d: compute(event, tables, d) for d in a.as_of},
    }
    text = json.dumps(out, indent=2, sort_keys=True)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        print(f"wrote {a.out}")
    else:
        print(text)


if __name__ == "__main__":
    main()
