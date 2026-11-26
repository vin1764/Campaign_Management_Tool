# Importing bets (Part 1 hand-off)

Manage → Bets → **Import bets** accepts a `.csv` or `.json` file. The file is checked row by row (plain messages,
with the row number), previewed, and on confirm it **replaces the placeholder draft bets** (bets your team created are kept).

## Columns (exact header — see `bets-template.csv`)

| Column | What to put | Example |
|---|---|---|
| `name` | Short name of the bet | Personal reminder from the person who brought them |
| `hypothesis` | What you believe and why | A WhatsApp reminder … raises turn-up |
| `owner` | Person responsible | Meera Iyer |
| `campaigns` | Campaign names or ids, separated by `;` (empty = all campaigns) | Campus Ambassadors;Paid Social |
| `budget_inr` | Budget in ₹ (empty = not set) | 15000 |
| `kpi` | One KPI id from the list below | show_up_rate |
| `kpi_target` | Target for that KPI. Rates as `80%`, `80` or `0.8` | 80% |
| `holdout` | How the comparison group is formed | Half get no reminder |
| `expected_lift` | Expected effect, free text (an assumption) | +8 points turn-up |
| `scale_threshold`, `change_threshold`, `stop_threshold` | KPI values that suggest scale / change / stop | 80%, 70%, 60% |
| `status` | `draft`, `running`, `scaled`, `changed` or `stopped` (empty = draft) | draft |

JSON: a list of objects with the same keys (or `{ "bets": [...] }`); `campaigns` may be a list.

## Valid KPI ids (computed by the app from the data)

| KPI id | Meaning | Unit | Better |
|---|---|---|---|
| `show_up_rate` | Turn-up rate: registrants let in ÷ registrations | rate | higher |
| `reg_rate` | Gave details → registered rate | rate | higher |
| `confirmed_rate` | Registered → confirmed rate | rate | higher |
| `cost_per_visitor` | Net spend ÷ visitors (linked campaigns, incl. unpaid ones) | ₹ | lower |
| `cost_per_registration` | Net spend ÷ registrations | ₹ | lower |
| `visitors` | Visitors (let in with a verified ticket) | count | higher |
| `registrations` | Registrations | count | higher |
| `identified` | People who gave contact details | count | higher |
| `spend` | Net spend | ₹ | lower |
