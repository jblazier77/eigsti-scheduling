-- Isolated test project only. Synthetic fixtures and every change roll back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
create temporary table eigsti_remove_results(ordinal integer generated always as identity,result text not null) on commit drop;
create temporary table eigsti_remove_ids(label text primary key,id uuid not null) on commit drop;
create temporary table eigsti_remove_version(stamp timestamptz not null) on commit drop;
grant insert,select on pg_temp.eigsti_remove_results,pg_temp.eigsti_remove_ids,pg_temp.eigsti_remove_version to authenticated,anon;
grant usage on sequence pg_temp.eigsti_remove_results_ordinal_seq to authenticated,anon;
insert into auth.users(id,email) values
('11111111-1111-4111-8111-111111111111','quick-pm@example.invalid'),
('22222222-2222-4222-8222-222222222222','review-pm2@example.invalid'),
('33333333-3333-4333-8333-333333333333','quick-lead@example.invalid'),
('44444444-4444-4444-8444-444444444444','quick-other@example.invalid'),
('55555555-5555-4555-8555-555555555555','quick-helper@example.invalid'),
('77777777-7777-4777-8777-777777777777','quick-admin@example.invalid');
insert into public.app_users(id,display_name,roles,active) values
('11111111-1111-4111-8111-111111111111','SYNTHETIC PM',array['pm'],true),
('22222222-2222-4222-8222-222222222222','SYNTHETIC PM2',array['pm'],true),
('33333333-3333-4333-8333-333333333333','SYNTHETIC Lead',array['lead'],true),
('44444444-4444-4444-8444-444444444444','SYNTHETIC Other lead',array['lead'],true),
('55555555-5555-4555-8555-555555555555','SYNTHETIC Helper',array['helper'],true),
('77777777-7777-4777-8777-777777777777','SYNTHETIC Admin',array['admin'],true);

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
insert into pg_temp.eigsti_remove_ids values('job',(public.create_job_workspace('abcdefab-cdef-4abc-8abc-000000000101','SYNTHETIC Remove work','3095550101','Fictional Removal Lane','{}','{}','null','[]','[]')->>'id')::uuid),('other_job',(public.create_job_workspace('abcdefab-cdef-4abc-8abc-000000000102','SYNTHETIC Other job','3095550101','Fictional Other Lane','{}','{}','null','[]','[]')->>'id')::uuid);
insert into pg_temp.eigsti_remove_ids values('work',(public.create_staffed_work((select id from pg_temp.eigsti_remove_ids where label='job'),'abcdefab-cdef-4abc-8abc-000000000103','{"description":"SYNTHETIC Remove window install","responsible_lead":"33333333-3333-4333-8333-333333333333"}','{"start_date":"2099-01-10","end_date":"2099-01-10","slot":"morning","coordinator_id":"33333333-3333-4333-8333-333333333333","required_helpers":1,"certainty":"confirmed"}',1,null,'1'::jsonb,'["55555555-5555-4555-8555-555555555555"]')->>'id')::uuid);
insert into pg_temp.eigsti_remove_ids values('other_work',(public.create_job_work((select id from pg_temp.eigsti_remove_ids where label='job'),'abcdefab-cdef-4abc-8abc-000000000104','{"description":"SYNTHETIC Keep this work","responsible_lead":"33333333-3333-4333-8333-333333333333"}')->>'id')::uuid);
insert into pg_temp.eigsti_remove_ids values('second_visit',(public.save_visit((select id from pg_temp.eigsti_remove_ids where label='work'),null,'abcdefab-cdef-4abc-8abc-000000000105','{"start_date":"2099-01-12","end_date":"2099-01-12","slot":"morning","coordinator_id":"33333333-3333-4333-8333-333333333333","required_helpers":1,"certainty":"confirmed"}')->>'id')::uuid);
select public.staff_visit((select id from pg_temp.eigsti_remove_ids where label='second_visit'),'abcdefab-cdef-4abc-8abc-000000000106',array['55555555-5555-4555-8555-555555555555']::uuid[]);
select public.work_progress_command((select id from pg_temp.eigsti_remove_ids where label='work'),null,null,'abcdefab-cdef-4abc-8abc-000000000107','record_return','{"note":"SYNTHETIC retained planning note","due_date":null,"reopen":false}');
reset role;
insert into pg_temp.eigsti_remove_version select updated_at from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='work');
insert into pg_temp.eigsti_remove_ids select 'last_visit',id from public.visits where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work') order by id desc limit 1;
create function pg_temp.remove_test(r uuid default 'abcdefab-cdef-4abc-8abc-000000000108',expected timestamptz default null,j uuid default null) returns jsonb language sql as $helper$select public.remove_job_work(coalesce(j,(select id from pg_temp.eigsti_remove_ids where label='job')),(select id from pg_temp.eigsti_remove_ids where label='work'),r,coalesce(expected,(select stamp from pg_temp.eigsti_remove_version)));$helper$;
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.visit_bookings b join public.visits v on v.id=b.visit_id where v.work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work')),4::bigint,'Both timed dates reserve lead and helper'));
insert into pg_temp.eigsti_remove_results(result) values(ok(exists(select 1 from jsonb_array_elements(public.get_lead_queue('33333333-3333-4333-8333-333333333333')->'items') x where x->>'id'=(select id from pg_temp.eigsti_remove_ids where label='work')::text),'Work begins in lead queue'));
-- Force the last cancellation to fail; an earlier cancellation must roll back too.
create function pg_temp.block_remove() returns trigger language plpgsql as $block$begin if new.id=(select id from pg_temp.eigsti_remove_ids where label='last_visit') and new.state='cancelled' then raise exception using errcode='22023',message='Synthetic cancellation failure';end if;return new;end;$block$;
create trigger synthetic_block_remove before update on public.visits for each row execute function pg_temp.block_remove();
set local role authenticated;
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test()$q$,'22023','Synthetic cancellation failure','One failed date cancellation rejects the entire removal'));
reset role;
drop trigger synthetic_block_remove on public.visits;
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from public.visits where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work') and state='planned'),2::bigint,'Failed removal leaves both dates planned'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.visit_bookings b join public.visits v on v.id=b.visit_id where v.work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work')),4::bigint,'Failed removal keeps all original reservations'));
insert into pg_temp.eigsti_remove_results(result) values(is((select completion from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='work')),'open','Failed removal keeps work active'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.command_requests where operation='remove_job_work' and request_id='abcdefab-cdef-4abc-8abc-000000000108'),0::bigint,'Failed removal leaves no receipt'));
set local role authenticated;
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test('abcdefab-cdef-4abc-8abc-000000000109','2000-01-01')$q$,'22023','Work changed. Refresh before removing it.','Stale work version cannot be removed'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test('abcdefab-cdef-4abc-8abc-000000000110',null,(select id from pg_temp.eigsti_remove_ids where label='other_job'))$q$,'P0002','Work unavailable','Wrong job/work relationship is rejected'));
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test()$q$,'42501','PM account required','Responsible lead cannot remove work'));
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test()$q$,'42501','PM account required','Assigned helper cannot remove work'));
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test()$q$,'42501','PM account required','Admin-only account cannot remove work'));
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into pg_temp.eigsti_remove_results(result) values(lives_ok($q$select pg_temp.remove_test()$q$,'PM removes active work in one command'));
reset role;
insert into pg_temp.eigsti_remove_results(result) values(ok((select completion='removed' and removed_at is not null and removed_by='11111111-1111-4111-8111-111111111111' from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='work')),'Work is removed without being marked completed'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from public.visits where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work') and state='cancelled'),2::bigint,'Scheduled dates are retained as cancelled history'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.visit_bookings b join public.visits v on v.id=b.visit_id where v.work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work')),0::bigint,'All timed crew reservations are released'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from public.visit_participants p join public.visits v on v.id=p.visit_id where v.work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work')),4::bigint,'Historical crew names are retained'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from public.work_follow_ups where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work')),1::bigint,'Planning notes are retained'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.work_progress_events where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work') and operation='remove_work'),1::bigint,'One before/after removal event is retained'));
set local role authenticated;
insert into pg_temp.eigsti_remove_results(result) values(ok(not exists(select 1 from jsonb_array_elements(public.get_lead_queue('33333333-3333-4333-8333-333333333333')->'items') x where x->>'id'=(select id from pg_temp.eigsti_remove_ids where label='work')::text),'Removed work disappears from the lead queue'));
insert into pg_temp.eigsti_remove_results(result) values(ok(not exists(select 1 from jsonb_array_elements(public.list_schedule('2099-01-10','2099-01-12',false)) x where x->>'work_item_id'=(select id from pg_temp.eigsti_remove_ids where label='work')::text),'Removed dates disappear from calendar'));
insert into pg_temp.eigsti_remove_results(result) values(ok(exists(select 1 from jsonb_array_elements(public.list_job_progress((select id from pg_temp.eigsti_remove_ids where label='job'))) x where x->>'id'=(select id from pg_temp.eigsti_remove_ids where label='work')::text and x->>'completion'='removed'),'Removed item remains readable in job history'));
insert into pg_temp.eigsti_remove_results(result) values(lives_ok($q$select pg_temp.remove_test()$q$,'Lost-response retry confirms the original removal'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test('abcdefab-cdef-4abc-8abc-000000000108','2000-01-01')$q$,'23505','Request payload changed','Changed retry cannot reuse the removal receipt'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select public.work_progress_command((select id from pg_temp.eigsti_remove_ids where label='work'),null,null,'abcdefab-cdef-4abc-8abc-000000000111','record_return','{"note":"Must not reopen removed work","reopen":true}')$q$,'22023','Removed work cannot be changed','Legacy return command cannot reopen removed work'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select public.save_work_details((select id from pg_temp.eigsti_remove_ids where label='work'),'abcdefab-cdef-4abc-8abc-000000000112','{"description":"Stale edit"}')$q$,null,null,'Stale editor cannot update removed work'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select public.save_visit((select id from pg_temp.eigsti_remove_ids where label='work'),null,'abcdefab-cdef-4abc-8abc-000000000113','{"start_date":"2099-01-10","end_date":"2099-01-10","slot":"morning","coordinator_id":"33333333-3333-4333-8333-333333333333","required_helpers":0,"certainty":"confirmed"}')$q$,null,null,'Removed work cannot receive another scheduled date'));
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
insert into pg_temp.eigsti_remove_results(result) values(is(jsonb_array_length(public.list_schedule('2099-01-10','2099-01-12',false)),0,'Helper calendar has no cancelled assignments'));
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select public.list_job_progress((select id from pg_temp.eigsti_remove_ids where label='job'))$q$,'42501','Job access required','Cancelled assignments revoke helper access when no others remain'));
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into pg_temp.eigsti_remove_results(result) values(lives_ok($q$select public.save_visit((select id from pg_temp.eigsti_remove_ids where label='other_work'),null,'abcdefab-cdef-4abc-8abc-000000000114','{"start_date":"2099-01-10","end_date":"2099-01-10","slot":"morning","coordinator_id":"33333333-3333-4333-8333-333333333333","required_helpers":1,"certainty":"confirmed"}')$q$,'Released lead can be booked on another work item'));
reset role;
insert into pg_temp.eigsti_remove_results(result) values(is((select completion from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='other_work')),'open','Other work stays active'));
insert into pg_temp.eigsti_remove_results(result) values(is((select count(*) from private.work_progress_events where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='work') and operation='remove_work'),1::bigint,'Retry does not duplicate removal audit'));
insert into pg_temp.eigsti_remove_results(result) values(ok(not has_function_privilege('anon','public.remove_job_work(uuid,uuid,uuid,timestamptz)','execute'),'Anonymous removal forbidden'));
insert into pg_temp.eigsti_remove_results(result) values(ok(not has_table_privilege('authenticated','public.work_items','DELETE'),'No direct work deletion granted'));

insert into pg_temp.eigsti_remove_ids select 'replacement_visit',id from public.visits where work_item_id=(select id from pg_temp.eigsti_remove_ids where label='other_work');
set local role authenticated;
insert into pg_temp.eigsti_remove_results(result) values(lives_ok($q$select public.staff_visit((select id from pg_temp.eigsti_remove_ids where label='replacement_visit'),'abcdefab-cdef-4abc-8abc-000000000115',array['55555555-5555-4555-8555-555555555555']::uuid[])$q$,'Released helper can also be booked on the replacement work'));
insert into pg_temp.eigsti_remove_ids values('undated',(public.create_job_work((select id from pg_temp.eigsti_remove_ids where label='job'),'abcdefab-cdef-4abc-8abc-000000000116','{"description":"SYNTHETIC Undated unassigned work","responsible_lead":null}')->>'id')::uuid);
insert into pg_temp.eigsti_remove_results(result) values(lives_ok($q$select public.remove_job_work((select id from pg_temp.eigsti_remove_ids where label='job'),(select id from pg_temp.eigsti_remove_ids where label='undated'),'abcdefab-cdef-4abc-8abc-000000000117',(select updated_at from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='undated')))$q$,'Undated work without a lead can be removed'));
reset role;
insert into pg_temp.eigsti_remove_results(result) values(ok((select completion='removed' and responsible_lead is null from public.work_items where id=(select id from pg_temp.eigsti_remove_ids where label='undated')),'Undated removal keeps unassigned ownership and a historical row'));
update public.app_users set active=false where id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
insert into pg_temp.eigsti_remove_results(result) values(throws_ok($q$select pg_temp.remove_test()$q$,'42501','PM account required','Inactive PM cannot replay removal'));
reset role;
do $validation$ begin if exists(select 1 from pg_temp.eigsti_remove_results where result not like 'ok %') then raise exception 'Work removal checks failed';end if;end;$validation$;
select result from pg_temp.eigsti_remove_results order by ordinal;
select * from finish();
rollback;
