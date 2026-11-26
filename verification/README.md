# Verification: is the engine really data-agnostic?

Two Python scripts, independent of the TypeScript engine:

| Script | What it does |
|---|---|
| `generate_dataset.py` | Seeded generator for a **different** attendee-format workbook. It renames campaigns (new IDs), adds a new channel (`radio`), drops `creators`, uses 2026 dates and a 3-day event that spans a month boundary, and includes a zero-spend campaign, vendor credits, 3 target versions and planted duplicate rows. It also plants traps: internal people registered under a campaign, staff and test scans, denied, pending and unverified scans, registrations re-attributed to a different campaign, and identified people who never registered but are admitted at the gate. |
| `reference_calc.py` | Computes the key numbers from the Field-guide rules with pandas. It is written from the rules and does **not** port the TS engine. It applies the same product rules as the engine: one campaign per person (the registration campaign if registered, otherwise first touch), and cost is null when spend ≤ 0. |

The TS test `app/src/engine/__tests__/generated.test.ts` imports the generated workbook through the engine's own `.xlsx` importer. It asserts that every number matches `generated-2026.expected.json`, the output of `reference_calc.py`. The test is offline: both fixtures are committed, so it does not need Python.

## Regenerate (Windows: use `python`, install with `python -m pip install --user pandas openpyxl`)

```bash
python verification/generate_dataset.py --out app/src/engine/__tests__/fixtures/generated-2026.xlsx
```

```bash
python verification/reference_calc.py app/src/engine/__tests__/fixtures/generated-2026.xlsx --out app/src/engine/__tests__/fixtures/generated-2026.expected.json
```

Same seed gives the same cell content. The file bytes differ between runs only because of zip timestamps.

Sanity check: running the reference on the original `data/attendee.xlsx` reproduces the verified 2025 numbers:

```bash
python verification/reference_calc.py data/attendee.xlsx --as-of 2025-04-20
```
