# UI redesign: clarity first (presentation only)

Each screen now opens with **one computed verdict** (≤ 25 words, with the as-of date and phase), at most **four tiles**, **finding-titled** cards, and secondary content in collapsed **Details** (remembered per browser). No engine or metric code changed: every pinned 2025 number, the Python-reference comparison and every earlier test pass unchanged (**331 tests**, browser check **143 / 143** on the original, the uploaded 2026 file and the odd fuzz file). **No number changed.**

Rules applied: no "D" badges (hover any number for its source); "A" only on assumption-based values, with a one-line legend in the nav; colour = meaning only (red loss/behind/STOP, amber FIX/medium, green met/SCALE, grey/blue neutral) with one highlight per chart; copilot closed by default behind "Ask Copilot"; Upload / Download / Reset under one "Data" menu.

| Screen | Before | After |
|---|---|---|
| Overview (2025, latest) | ![](screenshots/before/01-overview-2025.png) | ![](screenshots/01-overview-2025.png) |
| Overview (pre-event) | ![](screenshots/before/03-overview-2025-pre-event.png) | ![](screenshots/03-overview-2025-pre-event.png) |
| Overview (2026 upload) | ![](screenshots/before/06-overview-2026.png) | ![](screenshots/06-overview-2026.png) |
| Channels | ![](screenshots/before/02-channels-2025.png) | ![](screenshots/02-channels-2025.png) |
| Diagnose | ![](screenshots/before/02b-diagnose-2025.png) | ![](screenshots/02b-diagnose-2025.png) |
| Diagnose (2026) | ![](screenshots/before/06b-diagnose-2026.png) | ![](screenshots/06b-diagnose-2026.png) |
| Manage → Tasks | ![](screenshots/before/08-manage-tasks.png) | ![](screenshots/08-manage-tasks.png) |
| Settings | ![](screenshots/before/09-settings.png) | ![](screenshots/09-settings.png) |

Verdicts are pure functions in `app/src/ui/verdicts.ts`, pinned on 2025 and checked on 2026 and on every fuzz variant (no NaN / undefined, ≤ 25 words). Decisions 69–75 in [DECISIONS.md](DECISIONS.md).
