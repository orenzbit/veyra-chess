-- Veyra AI Coach: private chat history, hybrid memory and provider-consent controls.
-- All reads/writes remain server-only and must be scoped by the authenticated user ID.

alter table public.ai_settings
  add column if not exists provider_consent boolean not null default false;
alter table public.ai_settings
  add column if not exists provider_consent_at timestamptz;

alter table public.ai_settings
  add column if not exists provider_consent_connection_id uuid;

do $ai_consent_fk$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_settings_provider_consent_owner_fk'
      and conrelid = 'public.ai_settings'::regclass
  ) then
    alter table public.ai_settings
      add constraint ai_settings_provider_consent_owner_fk
      foreign key (provider_consent_connection_id, user_id)
      references public.ai_connections(id, user_id)
      on delete set null (provider_consent_connection_id);
  end if;
end;
$ai_consent_fk$;

create index if not exists ai_settings_provider_consent_connection_idx
  on public.ai_settings(provider_consent_connection_id)
  where provider_consent_connection_id is not null;

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'שיחת שחמט חדשה'
    check (length(title) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_conversations_id_user_unique unique (id, user_id)
);

create index if not exists ai_conversations_user_updated_idx
  on public.ai_conversations(user_id, updated_at desc);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 8000),
  input_tokens integer check (input_tokens is null or input_tokens between 0 and 10000000),
  output_tokens integer check (output_tokens is null or output_tokens between 0 and 10000000),
  created_at timestamptz not null default now(),
  constraint ai_messages_conversation_owner_fk
    foreign key (conversation_id, user_id)
    references public.ai_conversations(id, user_id)
    on delete cascade
);

create index if not exists ai_messages_conversation_created_idx
  on public.ai_messages(user_id, conversation_id, created_at desc);

create table if not exists public.ai_memory_notes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notes text not null default '' check (length(notes) <= 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  request_count integer not null default 0 check (request_count between 0 and 500),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

create table if not exists public.ai_request_leases (
  request_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists ai_request_leases_user_expiry_idx
  on public.ai_request_leases(user_id, expires_at);

create or replace function public.reserve_ai_request(
  p_user_id uuid,
  p_request_id uuid,
  p_daily_limit integer,
  p_max_parallel integer
)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $ai_reserve$
declare
  active_count integer;
  used_count integer;
  request_day date := (now() at time zone 'utc')::date;
begin
  if p_user_id is null or p_request_id is null or
     p_daily_limit is null or p_daily_limit < 1 or p_daily_limit > 500 or
     p_max_parallel is null or p_max_parallel < 1 or p_max_parallel > 2 then
    return 'invalid_limits';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if exists (select 1 from public.ai_request_leases where request_id = p_request_id) then
    return 'duplicate_request';
  end if;

  delete from public.ai_request_leases
  where user_id = p_user_id and expires_at <= now();

  select count(*) into active_count
  from public.ai_request_leases
  where user_id = p_user_id and expires_at > now();

  if active_count >= p_max_parallel then
    return 'parallel_limit';
  end if;

  insert into public.ai_usage_daily(user_id, usage_date, request_count)
  values (p_user_id, request_day, 0)
  on conflict (user_id, usage_date) do nothing;

  select request_count into used_count
  from public.ai_usage_daily
  where user_id = p_user_id and usage_date = request_day
  for update;

  if used_count >= p_daily_limit then
    return 'daily_limit';
  end if;

  insert into public.ai_request_leases(request_id, user_id, usage_date, expires_at)
  values (p_request_id, p_user_id, request_day, now() + interval '2 minutes');

  update public.ai_usage_daily
  set request_count = request_count + 1, updated_at = now()
  where user_id = p_user_id and usage_date = request_day;

  return 'reserved';
end;
$ai_reserve$;

create or replace function public.complete_ai_request(
  p_user_id uuid,
  p_request_id uuid,
  p_input_tokens integer,
  p_output_tokens integer
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $ai_complete$
declare
  request_day date;
begin
  if p_user_id is null or p_request_id is null then
    return false;
  end if;

  select usage_date into request_day
  from public.ai_request_leases
  where request_id = p_request_id and user_id = p_user_id
  for update;

  if not found then
    return false;
  end if;

  update public.ai_usage_daily
  set input_tokens = input_tokens + least(greatest(coalesce(p_input_tokens, 0), 0), 10000000),
      output_tokens = output_tokens + least(greatest(coalesce(p_output_tokens, 0), 0), 10000000),
      updated_at = now()
  where user_id = p_user_id and usage_date = request_day;

  delete from public.ai_request_leases
  where request_id = p_request_id and user_id = p_user_id;

  return true;
end;
$ai_complete$;

create or replace function public.release_ai_request(p_user_id uuid, p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $ai_release$
declare
  removed integer;
begin
  if p_user_id is null or p_request_id is null then
    return false;
  end if;
  delete from public.ai_request_leases
  where request_id = p_request_id and user_id = p_user_id;
  get diagnostics removed = row_count;
  return removed = 1;
end;
$ai_release$;

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_memory_notes enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.ai_request_leases enable row level security;

revoke all on table public.ai_conversations, public.ai_messages, public.ai_memory_notes,
  public.ai_usage_daily, public.ai_request_leases from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_conversations, public.ai_messages,
  public.ai_memory_notes, public.ai_usage_daily, public.ai_request_leases to service_role;

revoke all on function public.reserve_ai_request(uuid, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.complete_ai_request(uuid, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.release_ai_request(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_ai_request(uuid, uuid, integer, integer) to service_role;
grant execute on function public.complete_ai_request(uuid, uuid, integer, integer) to service_role;
grant execute on function public.release_ai_request(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
