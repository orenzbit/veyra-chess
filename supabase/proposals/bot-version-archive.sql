-- PROPOSAL ONLY. Deliberately outside supabase/migrations so no tool applies it. Never run on a live database
-- without review. Server (service_role) access only; browser roles get nothing.
begin;

create table if not exists public.bot_versions (
  user_id uuid not null references auth.users(id) on delete cascade,
  version_id text not null check (length(version_id) between 1 and 128),
  created_at text not null,
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  artifact_json text not null check (length(artifact_json) <= 262144),
  status text not null default 'candidate' check (status in ('candidate','approved','blocked')),
  primary key (user_id, version_id)
);
create table if not exists public.bot_archive_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  first_version_id text,
  active_version_id text,
  foreign key (user_id, first_version_id) references public.bot_versions(user_id, version_id) deferrable initially deferred,
  foreign key (user_id, active_version_id) references public.bot_versions(user_id, version_id) deferrable initially deferred
);
create table if not exists public.bot_archive_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  seq integer not null,
  type text not null check (type in ('saved','approved','blocked','activated','rolled-back')),
  version_id text not null,
  from_version_id text,
  at text not null,
  primary key (user_id, seq)
);
create table if not exists public.bot_game_pins (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null check (length(game_id) between 1 and 256),
  version_id text not null,
  checksum text not null,
  seed bigint,
  pinned_at text not null,
  primary key (user_id, game_id),
  foreign key (user_id, version_id) references public.bot_versions(user_id, version_id) deferrable initially deferred
);

-- Only "status" of a stored version may ever change, including for privileged roles.
create or replace function public.bot_versions_immutable() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.user_id, new.version_id, new.created_at, new.checksum, new.artifact_json)
     is distinct from (old.user_id, old.version_id, old.created_at, old.checksum, old.artifact_json) then
    raise exception 'bot versions are immutable';
  end if;
  return new;
end $$;
drop trigger if exists bot_versions_immutable on public.bot_versions;
create trigger bot_versions_immutable before update on public.bot_versions
  for each row execute function public.bot_versions_immutable();

-- All writes go through these functions; each one locks the owner's state row first.
create or replace function public.bot_archive_insert(p_user uuid, p_id text, p_created text, p_checksum text, p_json text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_existing text; v_seq integer;
begin
  insert into public.bot_archive_state(user_id) values (p_user) on conflict (user_id) do nothing;
  perform 1 from public.bot_archive_state where user_id = p_user for update;
  select artifact_json into v_existing from public.bot_versions where user_id = p_user and version_id = p_id;
  if found then return case when v_existing = p_json then 'identical' else 'conflict' end; end if;
  insert into public.bot_versions(user_id, version_id, created_at, checksum, artifact_json) values (p_user, p_id, p_created, p_checksum, p_json);
  update public.bot_archive_state set revision = revision + 1, first_version_id = coalesce(first_version_id, p_id) where user_id = p_user;
  select coalesce(max(seq), 0) + 1 into v_seq from public.bot_archive_events where user_id = p_user;
  insert into public.bot_archive_events values (p_user, v_seq, 'saved', p_id, null, p_created);
  return 'inserted';
end $$;

create or replace function public.bot_archive_transition(p_user uuid, p_revision integer, p_type text, p_id text, p_at text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_state public.bot_archive_state; v_status text; v_seq integer; v_moves boolean;
begin
  select * into v_state from public.bot_archive_state where user_id = p_user for update;
  if not found or v_state.revision <> p_revision then return false; end if;
  select status into v_status from public.bot_versions where user_id = p_user and version_id = p_id;
  if not found then return false; end if;
  v_moves := p_type in ('activated','rolled-back');
  -- Lifecycle rules are repeated here so a faulty caller cannot bypass them.
  if v_moves and v_status <> 'approved' then return false; end if;
  if p_type = 'approved' and v_status <> 'candidate' then return false; end if;
  if p_type = 'blocked' and (v_status = 'blocked' or v_state.active_version_id is not distinct from p_id) then return false; end if;
  if v_moves then
    update public.bot_archive_state set active_version_id = p_id, revision = revision + 1 where user_id = p_user;
  else
    update public.bot_versions set status = p_type where user_id = p_user and version_id = p_id;
    update public.bot_archive_state set revision = revision + 1 where user_id = p_user;
  end if;
  select coalesce(max(seq), 0) + 1 into v_seq from public.bot_archive_events where user_id = p_user;
  insert into public.bot_archive_events values (p_user, v_seq, p_type, p_id,
    case when v_moves then v_state.active_version_id end, p_at);
  return true;
end $$;

create or replace function public.bot_archive_pin(p_user uuid, p_revision integer, p_game text, p_version text, p_checksum text, p_seed bigint, p_at text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_revision integer; v_active text;
begin
  select revision, active_version_id into v_revision, v_active from public.bot_archive_state where user_id = p_user for update;
  if exists (select 1 from public.bot_game_pins where user_id = p_user and game_id = p_game) then return 'exists'; end if;
  if v_revision is distinct from p_revision then return 'stale'; end if;
  if v_active is distinct from p_version or not exists (select 1 from public.bot_versions
     where user_id = p_user and version_id = p_version and checksum = p_checksum) then return 'stale'; end if;
  insert into public.bot_game_pins values (p_user, p_game, p_version, p_checksum, p_seed, p_at);
  return 'inserted';
end $$;

alter table public.bot_versions enable row level security;
alter table public.bot_archive_state enable row level security;
alter table public.bot_archive_events enable row level security;
alter table public.bot_game_pins enable row level security;
revoke all on table public.bot_versions, public.bot_archive_state, public.bot_archive_events, public.bot_game_pins
  from public, anon, authenticated, service_role;
grant select on table public.bot_versions, public.bot_archive_state, public.bot_archive_events, public.bot_game_pins to service_role;
revoke all on function public.bot_archive_insert(uuid,text,text,text,text), public.bot_archive_transition(uuid,integer,text,text,text),
  public.bot_archive_pin(uuid,integer,text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.bot_archive_insert(uuid,text,text,text,text), public.bot_archive_transition(uuid,integer,text,text,text),
  public.bot_archive_pin(uuid,integer,text,text,text,bigint,text) to service_role;

commit;
