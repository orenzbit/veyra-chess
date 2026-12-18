begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
set local role service_role;
insert into public.user_chess_dna_reports(user_id,report_id,report_schema_version,report_json,created_at) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',2,'{}','2026-11-01'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222',2,'{}','2026-11-02'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','33333333-3333-4333-8333-333333333333',2,'{}','2026-11-01');
do $$ begin
if (select report_id from public.puzzle_pending_report('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) <> '11111111-1111-4111-8111-111111111111' then raise exception 'wrong pending report'; end if;
end $$;
insert into public.puzzle_jobs(user_id,report_id,kind,status) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','dna','queued'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','dna','waiting');
insert into public.puzzle_jobs(user_id,report_id,kind,status) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','dna','waiting') on conflict(user_id,report_id) do nothing;
do $$ begin
if (select count(*) from public.puzzle_jobs where report_id is not null) <> 2 then raise exception 'duplicate receipt'; end if;
if exists(select 1 from public.puzzle_pending_report('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) then raise exception 'queued reports rediscovered'; end if;
begin
update public.puzzle_jobs set status='queued' where report_id='22222222-2222-4222-8222-222222222222';
raise exception 'two active jobs allowed';
exception when unique_violation then null; end;
end $$;
update public.puzzle_jobs set status='done' where report_id='11111111-1111-4111-8111-111111111111';
update public.puzzle_jobs set status='queued' where report_id='22222222-2222-4222-8222-222222222222';
reset role;
do $$ begin
if has_function_privilege('anon','public.puzzle_pending_report(uuid)','EXECUTE') or has_function_privilege('authenticated','public.puzzle_pending_report(uuid)','EXECUTE') then raise exception 'browser can query report receipts'; end if;
end $$;
rollback;
