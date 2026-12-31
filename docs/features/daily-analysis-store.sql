-- Reference DDL for review only. Never run during build or application startup.
-- Requires auth.users and Supabase roles. Use a dedicated schema outside PostgREST.
begin;
create schema if not exists daily_private;
revoke all on schema daily_private from public, anon, authenticated;
create table daily_private.schedules (
  owner uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  zone text not null check (length(zone) between 1 and 80),
  at_time text not null check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  first_day date not null,
  cursor_day date not null check (cursor_day >= first_day),
  poll_after timestamptz not null default '-infinity',
  replay_after timestamptz, lease uuid, expires timestamptz, active_day date, active_job text
);
create table daily_private.results (
  owner uuid references daily_private.schedules(owner) on delete cascade,
  job text check (job ~ '^[a-f0-9]{64}$'),
  slot text check (slot = 'report' or slot ~ '^[a-f0-9]{64}$'),
  payload jsonb not null,
  primary key(owner,job,slot)
);
alter table daily_private.schedules enable row level security;
alter table daily_private.results enable row level security;
revoke all on daily_private.schedules, daily_private.results from public, anon, authenticated;
-- A settings update must revoke any worker already holding a lease.
create function daily_private.revoke_worker() returns trigger language plpgsql as $$
begin
  new.lease := null;
  new.expires := null;
  new.replay_after := null;
  new.poll_after := '-infinity';
  return new;
end $$;
create trigger invalidate_worker before update of enabled, zone, at_time, first_day
  on daily_private.schedules for each row execute function daily_private.revoke_worker();

create function public.daily_analysis_store(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, daily_private as $$
declare
  s daily_private.schedules%rowtype;
  val jsonb;
  target date;
begin
  if op='poll' then
    -- Rotate a bounded batch to avoid starving later accounts.
    with pending as (
      select owner from daily_private.schedules
      where enabled and poll_after <= now() and (expires is null or expires <= now())
      order by poll_after,owner limit 25 for update skip locked
    ), picked as (
      update daily_private.schedules a set poll_after=now()+interval '4 minutes'
      from pending p where a.owner=p.owner returning a.*
    )
    select coalesce(jsonb_agg(jsonb_build_object('owner',owner,'enabled',enabled,'zone',zone,
      'at',at_time,'first',first_day,'cursor',cursor_day,'replayHeld',coalesce(replay_after>now(),false))), '[]'::jsonb) into val from picked;
    return val;
  end if;
  select * into s from daily_private.schedules where owner=(args->>'owner')::uuid for update;
  if not found or not s.enabled then return null; end if;
  if op='claim' then
    target := (args->>'day')::date;
    if target is null or target < s.first_day or target not in (s.cursor_day,s.cursor_day-1)
       or (target<s.cursor_day and s.replay_after>now())
       or (s.expires is not null and s.expires>now())
       or s.zone is distinct from args->>'zone' or s.at_time is distinct from args->>'at'
       or s.cursor_day is distinct from (args->>'cursor')::date then return null; end if;
    update daily_private.schedules set lease=gen_random_uuid(), active_day=target, active_job=args->>'job', expires=now()+interval '12 minutes'
      where owner=s.owner returning lease into s.lease;
    return to_jsonb(s.lease);
  end if;
  if s.active_job is distinct from args->>'job' or s.lease is null or s.lease is distinct from (args->>'lease')::uuid or s.expires<=now() then
    raise exception 'Lease expired';
  end if;
  if op='release' then
    update daily_private.schedules set lease=null,expires=null where owner=s.owner;
  elsif op='read' then
    select payload into val from daily_private.results
      where owner=s.owner and job=args->>'job' and slot=args->>'key';
    return val;
  elsif op='save' then
    insert into daily_private.results(owner,job,slot,payload)
      values(s.owner,args->>'job',args->>'key',args->'value')
      on conflict(owner,job,slot) do nothing;
  elsif op='publish' then
    target := (args->'report'->>'day')::date;
    if target is distinct from s.active_day or target is null or target < s.first_day or target not in (s.cursor_day,s.cursor_day-1)
      or s.zone is distinct from args->'report'->>'zone' then raise exception 'Stale report'; end if;
    insert into daily_private.results(owner,job,slot,payload)
      values(s.owner,args->>'job','report',jsonb_build_object('digest',args->>'key','report',args->'report'))
      on conflict(owner,job,slot) do update set payload=excluded.payload
        where daily_private.results.payload is distinct from excluded.payload;
    -- Report publication and cursor movement form one transaction. A replay cannot rewind.
    update daily_private.schedules set cursor_day=greatest(cursor_day,target+1),
      replay_after=now()+interval '1 hour'
      where owner=s.owner;
  else raise exception 'Unsupported operation';
  end if;
  return 'true'::jsonb;
end $$;
revoke all on function public.daily_analysis_store(text,jsonb) from public, anon, authenticated;
grant execute on function public.daily_analysis_store(text,jsonb) to service_role;

-- Authenticated settings/report access. Ownership is always derived from auth.uid().
-- The service role remains the only caller of daily_analysis_store.
create function public.daily_analysis_user(p_action text,p_zone text default null,p_at text default null,p_first_day date default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,daily_private,auth as $$
declare uid uuid; s daily_private.schedules%rowtype; latest jsonb;
begin
  uid:=auth.uid();
  if uid is null then raise exception 'Unauthenticated'; end if;
  if p_action='settings' then
    if p_zone is null or length(p_zone)<1 or length(p_zone)>80 or p_at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_first_day is null then raise exception 'Invalid settings'; end if;
    -- The authenticated RPC may be called outside the UI. Never backdate consent.
    if not exists(select from pg_timezone_names where name=p_zone) then raise exception 'Invalid time zone'; end if;
    p_first_day := (now() at time zone p_zone)::date;
    insert into daily_private.schedules as prior(owner,enabled,zone,at_time,first_day,cursor_day)
      values(uid,true,p_zone,p_at,p_first_day,p_first_day)
    on conflict(owner) do update set enabled=true,zone=excluded.zone,at_time=excluded.at_time,
      first_day=case when prior.enabled then prior.first_day else excluded.first_day end,
      cursor_day=case when prior.enabled then prior.cursor_day else excluded.first_day end,
      poll_after='-infinity',replay_after=null;
  elsif p_action='cancel' then
    update daily_private.schedules set enabled=false,lease=null,expires=null,replay_after=null,poll_after='-infinity' where owner=uid;
  elsif p_action<>'state' then raise exception 'Unsupported action'; end if;
  select * into s from daily_private.schedules where owner=uid;
  select payload->'report' into latest from daily_private.results where owner=uid and slot='report' order by (payload->'report'->>'day') desc limit 1;
  if not found then latest:=null; end if;
  if s.owner is null then return jsonb_build_object('enabled',false,'timezoneId',null,'atTime',null,'firstDay',null,'cursorDay',null,'latestReport',null); end if;
  return jsonb_build_object('enabled',s.enabled,'timezoneId',s.zone,'atTime',s.at_time,'firstDay',s.first_day,'cursorDay',s.cursor_day,'latestReport',latest);
end $$;
revoke all on function public.daily_analysis_user(text,text,text,date) from public,anon;
grant execute on function public.daily_analysis_user(text,text,text,date) to authenticated;
commit;
