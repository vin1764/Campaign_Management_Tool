-- Growth Center workspace storage: ONE row per workspace, holding ONE JSON document
-- (tasks, campaign metadata, data edits, assumptions, activity, settings — per dataset).
-- Datasets themselves are not stored here: the original ships with the app, uploads stay in the browser (IndexedDB).
-- Run in the Supabase SQL editor, then set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.

create table if not exists public.growth_workspace (
  id          text primary key,              -- VITE_WORKSPACE_ID, default 'default'
  doc         jsonb not null,                -- the whole workspace document
  updated_at  timestamptz not null default now()
);

alter table public.growth_workspace enable row level security;

-- DEMO POLICY: anyone holding the anon key can read and write workspace rows (single shared team workspace,
-- no login). For real use, add Supabase Auth and restrict these policies to authenticated team members.
drop policy if exists "workspace read"   on public.growth_workspace;
drop policy if exists "workspace insert" on public.growth_workspace;
drop policy if exists "workspace update" on public.growth_workspace;
create policy "workspace read"   on public.growth_workspace for select using (true);
create policy "workspace insert" on public.growth_workspace for insert with check (true);
create policy "workspace update" on public.growth_workspace for update using (true) with check (true);
-- no delete policy: rows can't be deleted with the anon key.
