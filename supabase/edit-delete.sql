-- Before the Label: let visitors edit or delete their OWN shared observations.
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
--
-- How it works: when a visitor shares, their browser makes a random secret
-- "edit key" and stores it with the observation. Nobody can read that key
-- back from the site. Only the browser that holds it can edit or delete that
-- one observation, through the two functions below.

alter table public.observations add column if not exists edit_key uuid;

-- Visitors can read every column except edit_key.
revoke select on public.observations from anon, authenticated;
grant select (id, created_at, artwork_id, phase, x, y, w, h,
              drew, feel, evidence, now_notice, name, hidden)
  on public.observations to anon, authenticated;
grant insert (artwork_id, phase, x, y, w, h, drew, feel, evidence, now_notice, name, edit_key)
  on public.observations to anon, authenticated;

create or replace function public.edit_observation(
  p_id uuid, p_key uuid,
  p_drew text, p_feel text, p_evidence text, p_now_notice text, p_name text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_key is null then return false; end if;
  update observations set
    drew       = nullif(btrim(p_drew), ''),
    feel       = nullif(btrim(p_feel), ''),
    evidence   = nullif(btrim(p_evidence), ''),
    now_notice = nullif(btrim(p_now_notice), ''),
    name       = nullif(btrim(p_name), '')
  where id = p_id and edit_key = p_key;
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function public.delete_observation(p_id uuid, p_key uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_key is null then return false; end if;
  delete from observations where id = p_id and edit_key = p_key;
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke all on function public.edit_observation(uuid, uuid, text, text, text, text, text) from public;
revoke all on function public.delete_observation(uuid, uuid) from public;
grant execute on function public.edit_observation(uuid, uuid, text, text, text, text, text) to anon, authenticated;
grant execute on function public.delete_observation(uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
