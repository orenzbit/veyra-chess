-- Additive rollout for report-specific durable puzzle jobs. Apply before the new functions.
alter table public.puzzle_jobs add column if not exists report_id uuid;
alter table public.puzzle_jobs drop constraint if exists puzzle_jobs_status_chk;
alter table public.puzzle_jobs add constraint puzzle_jobs_status_chk check (status in ('waiting','queued','running','done','failed','cancelled'));
create unique index if not exists puzzle_jobs_report_receipt_idx on public.puzzle_jobs(user_id,report_id);
-- Service role only, no privileged definer: reports and jobs already have RLS.
create or replace function public.puzzle_pending_report(p_owner uuid)
returns table(report_id uuid) language sql stable security invoker set search_path = '' as $$
  select r.report_id from public.user_chess_dna_reports r
  where r.user_id=p_owner and not exists (
    select 1 from public.puzzle_jobs j where j.user_id=r.user_id and j.report_id=r.report_id)
  order by r.created_at,r.report_id limit 1
$$;
revoke all on function public.puzzle_pending_report(uuid) from public,anon,authenticated;
grant execute on function public.puzzle_pending_report(uuid) to service_role;
