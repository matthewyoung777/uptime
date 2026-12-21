-- Uptime: Supabase schema (already applied to the "uptime" project; kept here for reference or to rebuild it)
create extension if not exists pgcrypto with schema extensions;
create table public.players (id uuid primary key default gen_random_uuid(), name text not null check (char_length(btrim(name)) between 1 and 24), token_hash text not null, created_at timestamptz not null default now());
create table public.docs (collection text not null check (collection in ('notes','votes','scores')), id uuid not null references public.players(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now(), primary key (collection, id));
alter table public.docs replica identity full;
alter table public.players enable row level security;
alter table public.docs enable row level security;
revoke all on public.players from anon, authenticated;
revoke all on public.docs from anon, authenticated;
grant select (id, name, created_at) on public.players to anon, authenticated;
grant select on public.docs to anon, authenticated;
create policy "players are readable" on public.players for select to anon, authenticated using (true);
create policy "docs are readable" on public.docs for select to anon, authenticated using (true);
create or replace function public.uptime_check(p_id uuid, p_token text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players where id = p_id and token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex')); $$;
revoke all on function public.uptime_check(uuid, text) from public, anon, authenticated;
create or replace function public.register_player(p_name text) returns json language plpgsql volatile security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex'); v_id uuid;
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 24 then raise exception 'Name must be 1 to 24 characters'; end if;
  insert into public.players(name, token_hash) values (btrim(p_name), encode(extensions.digest(v_token, 'sha256'), 'hex')) returning id into v_id;
  return json_build_object('id', v_id, 'token', v_token);
end $$;
create or replace function public.rename_player(p_id uuid, p_token text, p_name text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.uptime_check(p_id, p_token) then raise exception 'Not allowed'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 24 then raise exception 'Name must be 1 to 24 characters'; end if;
  update public.players set name = btrim(p_name) where id = p_id;
end $$;
create or replace function public.save_doc(p_id uuid, p_token text, p_collection text, p_data jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.uptime_check(p_id, p_token) then raise exception 'Not allowed'; end if;
  if p_collection not in ('notes','votes','scores') then raise exception 'Unknown collection'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 256000 then raise exception 'Bad data'; end if;
  insert into public.docs(collection, id, data, updated_at) values (p_collection, p_id, p_data, now())
  on conflict (collection, id) do update set data = excluded.data, updated_at = now();
end $$;
create or replace function public.delete_doc(p_id uuid, p_token text, p_collection text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.uptime_check(p_id, p_token) then raise exception 'Not allowed'; end if;
  delete from public.docs where collection = p_collection and id = p_id;
end $$;
revoke all on function public.register_player(text) from public;
revoke all on function public.rename_player(uuid, text, text) from public;
revoke all on function public.save_doc(uuid, text, text, jsonb) from public;
revoke all on function public.delete_doc(uuid, text, text) from public;
grant execute on function public.register_player(text) to anon, authenticated;
grant execute on function public.rename_player(uuid, text, text) to anon, authenticated;
grant execute on function public.save_doc(uuid, text, text, jsonb) to anon, authenticated;
grant execute on function public.delete_doc(uuid, text, text) to anon, authenticated;
alter publication supabase_realtime add table public.docs;
alter publication supabase_realtime add table public.players;

-- ===== Accounts (Dec 16) =====
alter table public.players add column if not exists auth_id uuid unique references auth.users(id) on delete set null;
create or replace function public.uptime_check(p_id uuid, p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players where id = p_id and (
    (p_token is not null and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex'))
    or (auth.uid() is not null and auth_id = auth.uid())));
$$;
-- my_player(), link_my_account(p_id, p_token), create_my_player(p_name): see migration "uptime_accounts"
revoke execute on function public.register_player(text) from public, anon, authenticated;

-- ===== Board games (Dec 16): see migration "board_game_rooms" =====
-- bg_rooms, bg_members, bg_inbox, bg_acts; written only through bg_create_room, bg_join, bg_leave, bg_act, bg_host_push,
-- which all check the player with uptime_check (account login or device key). Private game data is encrypted in the browser.

-- ===== Latency and Packet Loss (Dec 21): migration "allow_plays_collection" =====
-- docs.collection may also be 'plays' (one entry per player for the two team games), and save_doc accepts it,
-- with a 600000-byte cap for plays (drawings) instead of 256000. Same uptime_check rule: each player writes only their own entry.
alter table public.docs drop constraint docs_collection_check;
alter table public.docs add constraint docs_collection_check check (collection = any (array['notes','votes','scores','plays']));
-- save_doc: "if p_collection not in ('notes','votes','scores','plays')" and
-- "pg_column_size(p_data) > (case when p_collection = 'plays' then 600000 else 256000 end)"
