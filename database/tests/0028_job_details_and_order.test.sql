-- Run only in isolated Recovery Test after 0028. Synthetic data rolls back.
begin;
create temporary table eigsti_job_checks(label text primary key,passed boolean not null) on commit drop;
create temporary table eigsti_job_ids(label text primary key,id uuid not null) on commit drop;
grant select,insert on pg_temp.eigsti_job_checks,pg_temp.eigsti_job_ids to authenticated,anon;
create function pg_temp.expect_job_error(command text,expected text,label text) returns void language plpgsql as $test$
declare observed text:='none';
begin
 begin execute command;exception when others then observed:=sqlstate;end;
 insert into pg_temp.eigsti_job_checks values(label,observed=expected);
end;$test$;

insert into auth.users(id,email) values
('ed280000-0000-4000-8000-000000000001','job-update-pm@example.invalid'),
('ed280000-0000-4000-8000-000000000002','job-update-lead@example.invalid'),
('ed280000-0000-4000-8000-000000000003','job-update-helper@example.invalid'),
('ed280000-0000-4000-8000-000000000004','job-update-other@example.invalid');
insert into public.app_users(id,display_name,roles,active) values
('ed280000-0000-4000-8000-000000000001','SYNTHETIC Job PM',array['pm'],true),
('ed280000-0000-4000-8000-000000000002','SYNTHETIC Job Lead',array['lead'],true),
('ed280000-0000-4000-8000-000000000003','SYNTHETIC Job Helper',array['helper'],true),
('ed280000-0000-4000-8000-000000000004','SYNTHETIC Other Lead',array['lead'],true);

select set_config('request.jwt.claim.sub','ed280000-0000-4000-8000-000000000001',true);
set local role authenticated;
insert into pg_temp.eigsti_job_ids values
('scheduled',(public.create_job_workspace('ed280000-0000-4000-8000-000000000011','SYNTHETIC Scheduled','3095550101','Fictional Job Lane','{}','{"contract_signed_on":"2028-02-29","scope":"Keep scope"}','999','[]','[]')->>'id')::uuid),
('contract',(public.create_job_workspace('ed280000-0000-4000-8000-000000000012','SYNTHETIC Contract','3095550101','Fictional Job Lane','{}','{"contract_signed_on":"2020-01-01"}','2','[]','[]')->>'id')::uuid),
('priority',(public.create_job_workspace('ed280000-0000-4000-8000-000000000013','SYNTHETIC Priority','3095550101','Fictional Job Lane','{}','{}','1','[]','[]')->>'id')::uuid),
('unranked',(public.create_job_workspace('ed280000-0000-4000-8000-000000000014','SYNTHETIC Unranked','3095550101','Fictional Job Lane','{}','{}','null','[]','[]')->>'id')::uuid);
insert into pg_temp.eigsti_job_checks values('Create stores exact leap-day contract date',(select contract_signed_on=date '2028-02-29' from public.jobs where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
insert into pg_temp.eigsti_job_checks values('Old setup without date remains blank',(select contract_signed_on is null from public.jobs where id=(select id from pg_temp.eigsti_job_ids where label='priority')));
insert into pg_temp.eigsti_job_checks values('Identical create retry returns same job',(public.create_job_workspace('ed280000-0000-4000-8000-000000000011','SYNTHETIC Scheduled','3095550101','Fictional Job Lane','{}','{"contract_signed_on":"2028-02-29","scope":"Keep scope"}','999','[]','[]')->>'id')::uuid=(select id from pg_temp.eigsti_job_ids where label='scheduled'));
select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"phone":"3095550102"}');
insert into pg_temp.eigsti_job_checks values('Unrelated edit preserves date and scope',(select contract_signed_on=date '2028-02-29' and scope='Keep scope' from public.jobs where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-11-25"}');
insert into pg_temp.eigsti_job_checks values('PM can edit date',(select contract_signed_on=date '2026-11-25' from public.jobs where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
insert into pg_temp.eigsti_job_checks values('Date edits identify field in audit',exists(select 1 from public.audit_events where job_id=(select id from pg_temp.eigsti_job_ids where label='scheduled') and actor_id=auth.uid() and operation='update_job' and changed_fields=array['contract_signed_on']));
select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":""}');
insert into pg_temp.eigsti_job_checks values('PM can clear date',(select contract_signed_on is null from public.jobs where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-02-29"}')$q$,'22023','Impossible calendar date rejected');
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-13-01"}')$q$,'22023','Impossible month rejected');
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"11/25/2026"}')$q$,'22023','Ambiguous date rejected');
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":null}')$q$,'22023','JSON null patch rejected consistently with text patch contract');
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"infinity"}')$q$,'22023','Infinity rejected');
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-11-25","responsible_pm":"ed280000-0000-4000-8000-000000000004"}')$q$,'22023','Extra privilege field rejects entire patch');
select pg_temp.expect_job_error($q$select public.create_job_workspace('ed280000-0000-4000-8000-000000000015','SYNTHETIC Invalid','3095550101','Fictional Job Lane','{}','{"contract_signed_on":"2026-02-30"}','null','[]','[]')$q$,'22023','Invalid date rolls back whole job setup');
insert into pg_temp.eigsti_job_checks values('Invalid setup leaves no job',not exists(select 1 from public.jobs where created_by=auth.uid() and customer_name='SYNTHETIC Invalid'));
insert into pg_temp.eigsti_job_ids select 'work',id from public.work_items where job_id=(select id from pg_temp.eigsti_job_ids where label='scheduled');
select public.update_job_work((select id from pg_temp.eigsti_job_ids where label='scheduled'),(select id from pg_temp.eigsti_job_ids where label='work'),'{"responsible_lead":"ed280000-0000-4000-8000-000000000002"}');
select public.save_visit((select id from pg_temp.eigsti_job_ids where label='work'),null,'ed280000-0000-4000-8000-000000000021','{"start_date":"2099-01-12","end_date":"2099-01-12","slot":"day","coordinator_id":"ed280000-0000-4000-8000-000000000002","required_helpers":0}');
select public.create_job_work((select id from pg_temp.eigsti_job_ids where label='scheduled'),'ed280000-0000-4000-8000-000000000022','{"description":"SYNTHETIC Unassigned portion","responsible_lead":null}');
insert into pg_temp.eigsti_job_checks values('Mixed lead assignment is explicit',(select assigned_work_count=1 and open_work_count=2 from public.job_list_summary where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
insert into pg_temp.eigsti_job_checks values('Lead names and color are supplied once',(select jsonb_array_length(assigned_leads)=1 and assigned_leads->0->>'name'='SYNTHETIC Job Lead' and (assigned_leads->0->>'color_hue')::numeric between 0 and 360 from public.job_list_summary where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
insert into pg_temp.eigsti_job_checks values('Unassigned work is not inferred from a date',(select assigned_work_count=0 and open_work_count=1 from public.job_list_summary where id=(select id from pg_temp.eigsti_job_ids where label='contract')));
insert into pg_temp.eigsti_job_checks values('Earliest planned active work date supplied',(select scheduled_start_on=date '2099-01-12' from public.job_list_summary where id=(select id from pg_temp.eigsti_job_ids where label='scheduled')));
insert into pg_temp.eigsti_job_checks values('Scheduled dates then contracts then priority then blank',(select array_agg(x.label order by j.sort_group,j.sort_date asc nulls last,j.priority asc nulls last,j.id)=array['scheduled','contract','priority','unranked'] from public.job_list_summary j join pg_temp.eigsti_job_ids x on x.id=j.id where x.label in ('scheduled','contract','priority','unranked')));
insert into pg_temp.eigsti_job_checks values('Pagination follows global order',(select label='contract' from public.job_list_summary j join pg_temp.eigsti_job_ids x on x.id=j.id where x.label in ('scheduled','contract','priority','unranked') order by j.sort_group,j.sort_date asc nulls last,j.priority asc nulls last,j.id limit 1 offset 1));
reset role;
insert into pg_temp.eigsti_job_checks values('Summary honors invoker and barrier', (select reloptions @> array['security_invoker=true','security_barrier=true'] from pg_class where oid='public.job_list_summary'::regclass));
insert into pg_temp.eigsti_job_checks values('Jobs RLS remains enabled',(select relrowsecurity from pg_class where oid='public.jobs'::regclass));
insert into pg_temp.eigsti_job_checks values('Authenticated cannot directly update jobs',not has_table_privilege('authenticated','public.jobs','UPDATE'));
insert into pg_temp.eigsti_job_checks values('Visits retain RPC-only reads',not has_table_privilege('authenticated','public.visits','SELECT'));
insert into pg_temp.eigsti_job_checks values('Summary has no employee write grant',not has_table_privilege('authenticated','public.job_list_summary','UPDATE'));
select set_config('request.jwt.claim.sub','ed280000-0000-4000-8000-000000000002',true);
set local role authenticated;
insert into pg_temp.eigsti_job_checks values('Assigned lead sees only its fixture job',(select count(*)=1 from public.job_list_summary where id in (select id from pg_temp.eigsti_job_ids)));
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-11-25"}')$q$,'42501','Lead cannot change contract date');
reset role;
select set_config('request.jwt.claim.sub','ed280000-0000-4000-8000-000000000003',true);
set local role authenticated;
insert into pg_temp.eigsti_job_checks values('Unassigned helper cannot discover jobs via summary',(select count(*)=0 from public.job_list_summary where id in (select id from pg_temp.eigsti_job_ids)));
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-11-25"}')$q$,'42501','Helper cannot change contract date');
reset role;
select set_config('request.jwt.claim.sub','ed280000-0000-4000-8000-000000000004',true);
set local role authenticated;
insert into pg_temp.eigsti_job_checks values('Other lead cannot discover fixture jobs',(select count(*)=0 from public.job_list_summary where id in (select id from pg_temp.eigsti_job_ids)));
insert into pg_temp.eigsti_job_checks values('Lead helper cannot leak another jobs names',private.job_summary_leads((select id from pg_temp.eigsti_job_ids where label='scheduled'))='[]'::jsonb);
insert into pg_temp.eigsti_job_checks values('Date helper cannot leak another jobs start',private.job_summary_start((select id from pg_temp.eigsti_job_ids where label='scheduled')) is null);
reset role;
update public.app_users set active=false where id='ed280000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','ed280000-0000-4000-8000-000000000001',true);
set local role authenticated;
insert into pg_temp.eigsti_job_checks values('Inactive PM sees no fixture summaries',(select count(*)=0 from public.job_list_summary where id in (select id from pg_temp.eigsti_job_ids)));
select pg_temp.expect_job_error($q$select public.update_job((select id from pg_temp.eigsti_job_ids where label='scheduled'),'{"contract_signed_on":"2026-11-25"}')$q$,'42501','Inactive PM cannot edit contract date');
reset role;
set local role anon;
select pg_temp.expect_job_error('select * from public.job_list_summary','42501','Anonymous summary access denied');
reset role;
do $validation$ begin
 if exists(select 1 from pg_temp.eigsti_job_checks where not passed) then raise exception 'Job update checks failed; transaction must roll back';end if;
end;$validation$;
select count(*) as checks,count(*) filter(where not passed) as failed from pg_temp.eigsti_job_checks;
rollback;
