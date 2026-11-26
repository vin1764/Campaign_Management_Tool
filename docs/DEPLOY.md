# Deploy guide (about 10 minutes, no coding)

You need: a GitHub account with access to the `Campaign_Management_Tool` repository, and a Google account for the Gemini key.
Supabase is optional: without it, each browser saves its own workspace.

## 1. Get a Gemini API key (free)
1. Go to **https://aistudio.google.com** and sign in with Google.
2. Click **Get API key** (left menu), then **Create API key**. Pick or create a project.
3. Copy the key. Keep it secret: don't paste it into chat, a document or the code. It goes only into Vercel (step 2).

## 2. Deploy on Vercel
1. Go to **https://vercel.com** and **Sign up / Log in with GitHub**.
2. Click **Add New…**, then **Project**.
3. Under **Import Git Repository**, find **Campaign_Management_Tool** and click **Import**.
   *Repo not listed (it's private)?* Click **Adjust GitHub App Permissions**, give Vercel access to that repository, then come back.
4. On **Configure Project**:
   - **Root Directory:** click **Edit**, choose **`app`**, click **Continue**. *This is the important step:* the app, `vercel.json` and the `api/` function live in `app/`.
   - **Framework Preset:** should show **Vite** (pick it if not).
   - **Build Command** `npm run build`, **Output Directory** `dist`. Leave the defaults.
5. Open **Environment Variables** and add:

   | Name | Value | Needed? |
   |---|---|---|
   | `GEMINI_API_KEY` | the key from step 1 | yes, for the copilot |
   | `GEMINI_MODEL` | `gemini-3.5-flash-lite` | optional; this is the default (on the free tier the Flash models allow only 20 requests a day; on a paid key `gemini-3.8-flash` is a good choice) |
   | `GEMINI_FALLBACK_MODELS` | `gemini-3.8-flash,gemini-3.6-flash` | optional; this is the default. Used when the main model is busy; `none` turns fallback off |
   | `VITE_SUPABASE_URL` | from step 3 | optional |
   | `VITE_SUPABASE_ANON_KEY` | from step 3 | optional |

6. Click **Deploy**. When it finishes, click the preview image to open your live URL.

Every push to the repository now builds automatically. The branch `claude/cool-mayer-0txnwb` is currently the repository's only (and so default) branch, so its pushes go to the production URL; pushes to other branches get preview URLs.

**Changing a variable later:** go to **Project, Settings, Environment Variables**, edit the value, then **Deployments**, **⋯** on the latest one, **Redeploy**. `VITE_*` values are baked in at build time, so a redeploy is required.

## 3. (Optional) Shared saving with Supabase
Without Supabase, everything saves in each browser (the status pill says "Offline (this browser only)"). With it, the whole team shares one workspace.

1. Go to **https://supabase.com**, then **New project** (Free plan). Pick a name, a database password and a region near you (e.g. Mumbai). Wait until it's ready.
2. Open **SQL Editor**, then **New query**. Paste the whole content of [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**. You should see "Success".
3. Open **Project Settings, API** (or **Data API / API Keys**). Copy the **Project URL** and the **anon public** key.
4. In Vercel, add them as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (step 2.5), then **Redeploy**.
   The URL should look like `https://<ref>.supabase.co`. The newer dashboard shows it as `https://<ref>.supabase.co/rest/v1/`. You can paste either form: the app trims spaces and strips a trailing `/` and a trailing `/rest/v1` before use. Without that, saving hit `…/rest/v1/rest/v1/growth_workspace` and failed with a 404.
5. Open the app: the status pill should read **Saved** after a change.

Note: the demo policy lets anyone with the anon key read and write the workspace (there is no login). That's fine for a demo; add Supabase Auth before real use. **Supabase saving has not been tested end to end yet**, so check step 5.

## 4. Two-minute smoke test
1. Open the live URL. **Overview** loads with KPI cards and the funnel. The top bar says **Original dataset**.
2. Click **Pre-event** next to the date. The phase badge changes, visitors drop to 0, and the projection shows "projected". Click **Latest** to go back.
3. **Channels:** click a row to see its SCALE/KEEP/FIX/STOP reasons, then try the simulator.
4. **Diagnose:** click **Create task** on a leak and save it. Open **Manage → Tasks** and the task is there.
5. **Manage → Data edits:** change a registration's status. The edit log shows it, and Overview changes. Click **Reset all edits**.
6. **Copilot** (top right): click a starter question. You should get an answer with **grounded ✓**. If it says "Copilot not configured", `GEMINI_API_KEY` is missing or the deployment wasn't redone after adding it.
7. Reload the page. Your task and settings are still there.
8. Optional: **Upload .xlsx** with the generated test workbook (`app/src/engine/__tests__/fixtures/generated-2026.xlsx` from the repo). Every screen recomputes; **Reset to original** switches back.

## 5. Run the copilot evaluation (on your computer)
After installing Node.js 22 or later:

```bash
cd app && npm ci
```

On macOS/Linux:

```bash
GEMINI_API_KEY=your-key npm run eval
```

On Windows PowerShell:

```bash
$env:GEMINI_API_KEY="your-key"; npm run eval
```

It asks the 30 questions in `docs/copilot-evals.json` through the same server code and writes `docs/eval-report.md`. It waits 4 s between questions for the free tier; change that with `EVAL_DELAY_MS`.

## Troubleshooting
- **404 on reload of a page:** check that Root Directory is `app`, so `vercel.json` is used.
- **Copilot says "The AI model is busy right now":** Google returned "high demand" (503) or a rate limit (429). The server has already retried 3 times with backoff on each model and tried the fallback models; the panel retried once more. Wait a minute and click **Retry**. The raw error is under "show working".
- **Copilot says "could not get an answer from the AI model":** a non-retryable error such as an invalid key or an unknown model name. Open "show working" for the raw error, and check `GEMINI_API_KEY` and `GEMINI_MODEL`.
- **Status pill says "Save failed — kept in this browser":** check the Supabase URL and key, and that `schema.sql` ran.
