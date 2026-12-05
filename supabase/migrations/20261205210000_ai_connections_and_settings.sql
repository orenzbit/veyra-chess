-- Veyra AI Coach: server-only BYOK connections and owner-bound coach settings.
-- No browser role receives direct table access. Netlify functions must scope every query by liveSession.user_id.

create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  adapter_id text not null check (adapter_id ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  base_url text not null check (length(base_url) between 8 and 2048),
  model_id text not null check (length(btrim(model_id)) between 1 and 200),
  api_key_ciphertext text not null check (length(api_key_ciphertext) between 1 and 11000),
  api_key_iv text not null check (length(api_key_iv) = 16),
  api_key_tag text not null check (length(api_key_tag) = 22),
  encryption_version smallint not null default 1 check (encryption_version = 1),
  status text not null default 'untested' check (status in ('untested', 'connected', 'error')),
  last_tested_at timestamptz,
  last_error_code text check (last_error_code is null or length(last_error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_connections_id_user_unique unique (id, user_id)
);

create index if not exists ai_connections_user_created_idx
  on public.ai_connections(user_id, created_at desc);

-- Enforce the per-user connection cap atomically, including concurrent requests.
create or replace function public.enforce_ai_connection_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $ai_limit$
declare
  existing_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select count(*) into existing_count
  from public.ai_connections
  where user_id = new.user_id
    and id <> new.id;
  if existing_count >= 10 then
    raise exception using
      errcode = '23514',
      message = 'AI_CONNECTION_LIMIT_REACHED';
  end if;
  return new;
end;
$ai_limit$;

revoke all on function public.enforce_ai_connection_limit() from public, anon, authenticated;
grant execute on function public.enforce_ai_connection_limit() to service_role;
drop trigger if exists ai_connections_limit_before_write on public.ai_connections;
create trigger ai_connections_limit_before_write
before insert or update of user_id on public.ai_connections
for each row execute function public.enforce_ai_connection_limit();

create table if not exists public.ai_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  selected_connection_id uuid,
  coach_behavior text not null default 'both'
    check (coach_behavior in ('both', 'chat_only', 'proactive_only')),
  memory_mode text not null default 'hybrid'
    check (memory_mode in ('hybrid', 'persistent', 'private_only')),
  provider_selection text not null default 'manual'
    check (provider_selection = 'manual'),
  share_chess_context boolean not null default false,
  proactive_enabled boolean not null default false,
  default_output_tokens integer not null default 600
    check (default_output_tokens between 64 and 8192),
  daily_request_limit integer not null default 50
    check (daily_request_limit between 1 and 500),
  max_parallel_requests integer not null default 2
    check (max_parallel_requests between 1 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_settings_selected_connection_owner_fk
    foreign key (selected_connection_id, user_id)
    references public.ai_connections(id, user_id)
    on delete set null (selected_connection_id)
);

create index if not exists ai_settings_selected_connection_idx
  on public.ai_settings(selected_connection_id)
  where selected_connection_id is not null;

alter table public.ai_connections enable row level security;
alter table public.ai_settings enable row level security;

revoke all on table public.ai_connections, public.ai_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_connections, public.ai_settings to service_role;

notify pgrst, 'reload schema';
