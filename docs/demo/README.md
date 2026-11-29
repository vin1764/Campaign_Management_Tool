# Backup demo video

`growth-center-demo.mp4` (2 min 24 s, 1440×900, 6 MB, **with voiceover**) is a recorded walkthrough of [../DEMO.md](../DEMO.md)
against the **live site**, with short on-screen captions and a spoken narration of every step, for when the free AI quota
runs out during grading. It opens with a title card and ends with the live link and this repository.
`contact-sheet.png` shows 8 key frames.

What it shows: Overview verdict → Diagnose problems → **Ask** on the top problem (About chip, suggestions, no call yet)
→ a **live** copilot answer with numbers checked → a task from the top problem with its KPI baseline → a data edit →
the KPI "now" moves → the same copilot question gives a new answer → a question the data cannot answer → Reset to original.

How it was made (honest notes):
- `app/scripts/record-demo.mjs` (Playwright video, live site, **6 live model calls — the whole budget**) recorded the
  copilot parts. In that take the model answered the "turn that into a task" request in text instead of proposing a
  task, so the task segment was re-recorded with `app/scripts/record-demo-kpi.mjs` (live site, **no model call**:
  Diagnose → Create task) and spliced in with ffmpeg; the whole video is played at 0.8× speed for readability.
- The recording browser ran in a build container that cannot reach Supabase, so the top bar shows
  "Offline (this browser only) — shared save unavailable" and nothing it did reached the shared live workspace.
- The voiceover was added afterwards with Piper text-to-speech (voice `en_US-lessac-medium`), so it is a synthetic voice.
  The footage was recorded before the app was aligned with the Part 1 deck, so a few screens show older wording (for
  example Creator Partners marked Stop, now Fix). The narration avoids quoting numbers for that reason.
