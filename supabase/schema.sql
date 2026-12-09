-- Before the Label: shared observations table
-- Run once in Supabase → SQL Editor → New query → paste → Run.

create table if not exists public.observations (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  artwork_id  text not null check (artwork_id in (
                'hendricks','vermeer','seurat','monet','vangogh',
                'kirchner','dali','kandinsky','warhol','kusama')),
  -- 'first' = first look, 'again' = "What do you notice now?"
  phase       text not null default 'first' check (phase in ('first','again')),
  -- the chosen detail, as fractions of the image (0–1)
  x           real not null check (x between 0 and 1),
  y           real not null check (y between 0 and 1),
  w           real not null check (w between 0.02 and 1),
  h           real not null check (h between 0.02 and 1),
  -- answers (each question may be skipped)
  drew        text check (drew     is null or char_length(drew)     <= 600),
  feel        text check (feel     is null or char_length(feel)     <= 600),
  evidence    text check (evidence is null or char_length(evidence) <= 600),
  now_notice  text check (now_notice is null or char_length(now_notice) <= 600),
  name        text check (name     is null or char_length(name)     <= 40),
  -- moderation: set to true in Table Editor to hide an entry from the site
  hidden      boolean not null default false,
  -- at least one answer must be written
  constraint has_words check (coalesce(drew, feel, evidence, now_notice) is not null)
);

create index if not exists observations_artwork_created_idx
  on public.observations (artwork_id, created_at desc);

alter table public.observations enable row level security;

drop policy if exists "read visible" on public.observations;
create policy "read visible" on public.observations
  for select to anon, authenticated using (hidden = false);

drop policy if exists "add observation" on public.observations;
create policy "add observation" on public.observations
  for insert to anon, authenticated with check (hidden = false);

-- Visitors can read and add. To let them edit or delete their own entries,
-- also run supabase/edit-delete.sql. Moderate from the dashboard.
revoke all on public.observations from anon, authenticated;
grant select on public.observations to anon, authenticated;
grant insert (artwork_id, phase, x, y, w, h, drew, feel, evidence, now_notice, name)
  on public.observations to anon, authenticated;
