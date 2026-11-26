"""CampusFest Bengaluru 2026 — attendee model calibrated on CampusFest 2025 source data.
Funnel per channel: spend -> identified people (cost-per-lead with diminishing returns) -> registrations -> verified visitors.
Then: squad-referral multiplier on non-referral registrations, show-up engine uplift, walk-ins, capacity cap.
Every 2025 number is computed from the dataset; every 2026 lever is an explicit, labelled assumption.
"""
import json
# 2025 FACTS from dataset: spend (₹ net ledger), identified external people (first-touch), registrations (external), verified unique visitors
FACT = {
 'College Partnerships': (31000, 500, 450, 385),
 'Campus Ambassadors':   (42000, 600, 520, 390),
 'Student Referrals':    (19000, 410, 350, 275),
 'Organic Search':       (14000, 290, 250, 195),
 'Community Groups':     (16000, 250, 200, 165),
 'Paid Social':          (93000, 960, 680, 340),
 'Creator Partners':     (59000, 490, 350, 175),
}
WALKINS_2025 = 125
# ASSUMPTION: diminishing returns. Owned/partner channels are labour-bound (more colleges, more ambassadors) -> CPL rises slowly;
# auction channels saturate faster. CPL1 = CPL0 * (S1/S0)^e when scaling up.
ELAST = {'Paid Social':0.5,'Creator Partners':0.5,'*':0.25}
DAILY_CAP = 3000          # ASSUMPTION: venue safe capacity per day
DAY_SHARE = 1430/2050     # FACT: share of unique visitors who came on the busier day (2025)
UNIQUE_CAP = round(DAILY_CAP/DAY_SHARE)

def run(label, plan, show_pp, squad_k, walkins, other_spend):
    rows=[]; spend=0; P=R=V=0
    for ch,(s0,p0,r0,v0) in FACT.items():
        s1=plan[ch]; e=ELAST.get(ch,ELAST['*'])
        cpl1=(s0/p0)*max(1,s1/s0)**e
        p1=s1/cpl1; rr=r0/p0; r1=p1*rr
        rows.append(dict(channel=ch,spend=s1,people=p1,reg_rate=rr,regs=r1,show_base=v0/r0))
        spend+=s1
    # squad referral: each non-referral registrant brings k extra registrations (2025 k = referral regs / other regs)
    other=sum(r['regs'] for r in rows if r['channel']!='Student Referrals')
    for r in rows:
        if r['channel']=='Student Referrals':
            r['regs']=max(r['regs'], other*squad_k)   # squad passes replace the flat referral campaign
            r['people']=r['regs']/r['reg_rate']
    for r in rows:
        r['show']=min(0.92, r['show_base']+show_pp.get(r['channel'],show_pp['*']))
        r['visitors']=r['regs']*r['show']; r['cpv']=(r['spend']/r['visitors']) if r['visitors'] else None
        P+=r['people'];R+=r['regs'];V+=r['visitors']
    spend+=sum(other_spend.values())
    total=V+walkins
    out=dict(label=label,spend=round(spend),people=round(P),regs=round(R),reg_visitors=round(V),walkins=walkins,
             visitors=round(min(total,UNIQUE_CAP)),uncapped=round(total),cap=UNIQUE_CAP,cpv=round(spend/min(total,UNIQUE_CAP)),
             blended_show=round(V/R,3),other_spend=other_spend,
             rows=[{k:(round(v,3) if isinstance(v,float) and v<5 else round(v) if isinstance(v,float) else v) for k,v in r.items()} for r in rows])
    return out

k2025 = 350/(2800-350)
actual = run('2025 actual (replay)', {c:v[0] for c,v in FACT.items()}, {'*':0}, k2025, WALKINS_2025, {})
base = run('Base 2026',
  {'College Partnerships':70000,'Campus Ambassadors':50000,'Student Referrals':30000,'Organic Search':15000,
   'Community Groups':25000,'Paid Social':40000,'Creator Partners':10000},
  {'*':0.05,'Paid Social':0.12,'Creator Partners':0.12}, 0.25, 300,
  {'Show-up engine (reminders, ₹99 refundable commitment pass ops)':25000,'Metro & on-ground walk-in capture':15000,'Inter-college competition prize pool':20000})
stretch = run('Stretch 2026',
  {'College Partnerships':90000,'Campus Ambassadors':55000,'Student Referrals':35000,'Organic Search':15000,
   'Community Groups':25000,'Paid Social':25000,'Creator Partners':0},
  {'*':0.09,'Paid Social':0.18,'Creator Partners':0.18}, 0.40, 500,
  {'Show-up engine (reminders, ₹99 refundable commitment pass ops)':25000,'Metro & on-ground walk-in capture':15000,'Inter-college competition prize pool':15000})
for r in [actual,base,stretch]:
    print('==',r['label'],{k:r[k] for k in ['spend','people','regs','reg_visitors','walkins','visitors','uncapped','cap','cpv','blended_show']})
    for x in r['rows']: print('   ',x['channel'],x['spend'],x['people'],x['regs'],x['show'],x['visitors'],x['cpv'])
print('k2025',round(k2025,3))
json.dump(dict(actual=actual,base=base,stretch=stretch,elasticity=ELAST,k2025=k2025,daily_cap=DAILY_CAP),open('analysis/model_out.json','w'),indent=1)
