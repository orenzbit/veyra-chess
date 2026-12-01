-- Private monthly results. Models are gzip/base64 so a large position book fits the API response.
create table public.private_monthly_runs (
  owner_id uuid not null references auth.users(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[012])$'),
  status text not null check (status in ('approved','failed','insufficient','rejected')),
  detail jsonb not null,
  model_gzip text,
  digest text,
  primary key (owner_id, month),
  check ((status = 'approved') = (model_gzip is not null)),
  check ((status = 'approved') = (digest is not null)),
  check (digest is null or digest ~ '^[a-f0-9]{64}$')
);

create table public.private_monthly_progress (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  observed_at timestamptz not null,
  sample jsonb
);

alter table public.private_monthly_runs enable row level security;
alter table public.private_monthly_progress enable row level security;
revoke all on public.private_monthly_runs, public.private_monthly_progress from public, anon, authenticated;
grant select, insert, update on public.private_monthly_runs, public.private_monthly_progress to service_role;

create function public.publish_private_month(p_owner uuid, p_month text, p_status text, p_detail jsonb, p_model text, p_digest text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.private_monthly_runs as old (owner_id,month,status,detail,model_gzip,digest)
  values (p_owner,p_month,p_status,p_detail,p_model,p_digest)
  on conflict (owner_id, month) do update
    set status=excluded.status, detail=excluded.detail, model_gzip=excluded.model_gzip, digest=excluded.digest
    where old.status='failed';
  -- Lost replies may be retried. A stale failed attempt cannot undo a completed month.
  if not found and p_status <> 'failed' and not exists (
    select 1 from public.private_monthly_runs where owner_id=p_owner and month=p_month
    and status=p_status and digest is not distinct from p_digest and detail=p_detail
  ) then raise exception 'conflicting completed month'; end if;
end $$;

create function public.set_private_month_progress(p_owner uuid,p_at timestamptz,p_sample jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.private_monthly_progress as old values(p_owner,p_at,p_sample)
  on conflict(owner_id) do update set observed_at=excluded.observed_at,sample=excluded.sample
    where old.observed_at < excluded.observed_at;
$$;

create function public.read_private_month(p_owner uuid,p_month text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('gzip',m.model_gzip,'version',m.month,'digest',m.digest)
  from public.private_monthly_runs m where m.owner_id=p_owner and m.status='approved'
  and (p_month='active' or m.month=p_month) order by m.month desc limit 1;
$$;

-- A background function's disk is temporary. Keep a fenced checkpoint for the next invocation.
create table public.private_monthly_jobs (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  lease_id uuid,
  lease_until timestamptz,
  checkpoint text,
  checkpoint_sha text,
  last_error text,
  check ((checkpoint is null) = (checkpoint_sha is null))
);
alter table public.private_monthly_jobs enable row level security;
revoke all on public.private_monthly_jobs from public, anon, authenticated;
grant select, insert, update on public.private_monthly_jobs to service_role;

create function public.private_month_index(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with runs as (
    select month,status,detail from public.private_monthly_runs where owner_id=p_owner
  )
  select jsonb_build_object(
    'collectionError',(select last_error from public.private_monthly_jobs where owner_id=p_owner),
    'versions',coalesce((select jsonb_agg(month order by month desc) from runs where status='approved'),'[]'::jsonb),
    'specials',coalesce((select jsonb_agg(jsonb_build_object('month',month,'reason',detail->'special') order by month desc)
      from runs where status='approved' and jsonb_typeof(detail->'special')='object'),'[]'::jsonb),
    'latest',(select to_jsonb(r) from runs r order by month desc limit 1),
    'example',(select (detail->'example') || jsonb_build_object('month',month) from runs
      where jsonb_typeof(detail->'example')='object' order by month desc limit 1),
    'live',(select sample from public.private_monthly_progress p where owner_id=p_owner
      and observed_at > now()-interval '2 minutes' and not exists (
        select 1 from runs where month=p.sample->>'month' and status<>'failed'))
  );
$$;

revoke all on function public.publish_private_month(uuid,text,text,jsonb,text,text),
  public.set_private_month_progress(uuid,timestamptz,jsonb),public.read_private_month(uuid,text),
  public.private_month_index(uuid) from public, anon, authenticated;
grant execute on function public.publish_private_month(uuid,text,text,jsonb,text,text),
  public.set_private_month_progress(uuid,timestamptz,jsonb),public.read_private_month(uuid,text),
  public.private_month_index(uuid) to service_role;

create function public.claim_private_month_job(p_owner uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare payload jsonb;
begin
  insert into public.private_monthly_jobs as old (owner_id,lease_id,lease_until)
  values(p_owner,p_lease,now()+interval '17 minutes')
  on conflict(owner_id) do update set lease_id=p_lease,lease_until=excluded.lease_until
    where old.lease_id is null or old.lease_until<=now() or old.lease_id=p_lease
  returning jsonb_build_object('checkpoint',checkpoint,'sha',checkpoint_sha) into payload;
  return payload;
end $$;

create function public.save_private_month_job(p_owner uuid,p_lease uuid,p_checkpoint text,p_sha text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.private_monthly_jobs set checkpoint=p_checkpoint,checkpoint_sha=p_sha
    where owner_id=p_owner and lease_id=p_lease and lease_until>now();
  if not found then raise exception 'expired monthly lease'; end if;
end $$;

create function public.finish_private_month_job(p_owner uuid,p_lease uuid,p_error text)
returns void language sql security invoker set search_path='' as $$
  update public.private_monthly_jobs set lease_id=null,lease_until=null,last_error=p_error
    where owner_id=p_owner and lease_id=p_lease;
$$;
revoke all on function public.claim_private_month_job(uuid,uuid), public.save_private_month_job(uuid,uuid,text,text),
  public.finish_private_month_job(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.claim_private_month_job(uuid,uuid), public.save_private_month_job(uuid,uuid,text,text),
  public.finish_private_month_job(uuid,uuid,text) to service_role;
