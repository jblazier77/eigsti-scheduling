-- Stop the local preview before running. Recovery Test first; no application fixtures survive.
-- Job detail cards, contract signed date and job-list planning order.
-- Apply once after Scheduling 0025. Closet 0026/0027 may be released separately.
-- Existing jobs receive NULL; no inferred dates, row backfill or permission changes.
begin;
set transaction isolation level repeatable read;
do $preflight$ begin
 if to_regprocedure('public.remove_job_work(uuid,uuid,uuid,timestamptz)') is null then raise exception 'Requires Scheduling 0025';end if;
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='jobs' and column_name='contract_signed_on') or to_regclass('public.job_list_summary') is not null then raise exception '0028 already present or partial; inspect before continuing';end if;
 if not coalesce((select relrowsecurity from pg_class where oid='public.jobs'::regclass),false) then raise exception 'Jobs RLS must remain enabled';end if;
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.update_job(uuid,jsonb)'::regprocedure) is distinct from '2605ad5d89e67ef851a233e8ea931cd0' or
    (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.create_job_workspace(uuid,text,text,text,jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure) is distinct from 'bcd942c9fc407f3a1ff6dfe6dc347014' then raise exception 'Job commands differ from audited sources; reconcile first';end if;
end;$preflight$;
alter table public.jobs add column contract_signed_on date check(contract_signed_on between date '0001-01-01' and date '9999-12-31');
comment on column public.jobs.contract_signed_on is 'Optional contract signature date entered by a PM; NULL means not recorded.';
create or replace function public.update_job(p_job_id uuid,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs%rowtype; v_key text; v_value text; v_fields text[]; v_date date;
begin
  if not private.has_role('pm') then raise exception using errcode='42501',message='PM account required'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception using errcode='22023',message='Invalid patch';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('customer_name','phone','address','title','scope','access_notes','contract_signed_on') or jsonb_typeof(p_patch->v_key) <> 'string' then
      raise exception using errcode='22023',message='Invalid patch field';
    end if;
    v_value := p_patch->>v_key;
    if v_key='contract_signed_on' and v_value<>'' then
      if v_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception using errcode='22023',message='Invalid contract signed date'; end if;
      begin v_date:=v_value::date;
      exception when datetime_field_overflow or invalid_datetime_format then raise exception using errcode='22023',message='Invalid contract signed date'; end;
      if v_date<date '0001-01-01' or v_date>date '9999-12-31' then raise exception using errcode='22023',message='Invalid contract signed date'; end if;
    end if;
    if v_key in ('customer_name','phone','address','title') and length(btrim(v_value)) = 0 then
      raise exception using errcode='22023',message='Required field';
    end if;
    if length(v_value) > (case v_key when 'customer_name' then 100 when 'phone' then 40 when 'address' then 300 when 'title' then 405 when 'scope' then 5000 when 'contract_signed_on' then 10 else 2000 end)
      or (v_value ~ '[[:cntrl:]]' and v_key in ('customer_name','phone','address','title')) then
      raise exception using errcode='22023',message='Invalid patch length';
    end if;
  end loop;
  -- UPDATE locks only this job. Current values for omitted fields survive concurrent saves.
  update public.jobs set
    customer_name=case when p_patch ? 'customer_name' then btrim(p_patch->>'customer_name') else customer_name end,
    phone=case when p_patch ? 'phone' then btrim(p_patch->>'phone') else phone end,
    phone_action=case when p_patch ? 'phone' then private.phone_action(p_patch->>'phone') else phone_action end,
    address=case when p_patch ? 'address' then btrim(p_patch->>'address') else address end,
    title=case when p_patch ? 'title' then btrim(p_patch->>'title') else title end,
    scope=case when p_patch ? 'scope' then p_patch->>'scope' else scope end,
    access_notes=case when p_patch ? 'access_notes' then p_patch->>'access_notes' else access_notes end,
    contract_signed_on=case when p_patch ? 'contract_signed_on' then nullif(p_patch->>'contract_signed_on','')::date else contract_signed_on end,
    updated_at=clock_timestamp(),updated_by=auth.uid()
    where id=p_job_id returning * into v_job;
  if not found then raise exception using errcode='P0002',message='Job not found'; end if;
  select array_agg(key order by key) into v_fields from jsonb_object_keys(p_patch) key;
  insert into public.audit_events(job_id,actor_id,operation,changed_fields) values(v_job.id,auth.uid(),'update_job',v_fields);
  return to_jsonb(v_job);
end;
$$;
create or replace function public.create_job_workspace(p_request_id uuid,p_customer text,p_phone text,p_address text,p_classification jsonb,p_details jsonb,p_priority jsonb,p_work jsonb,p_contacts jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb; prior private.command_requests%rowtype; result jsonb; v_job uuid; item jsonb; item_request uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
 perform id from public.app_users where id=auth.uid() for share;
 if not private.has_role('pm') then raise exception using errcode='42501',message='PM account required'; end if;
 if p_request_id is null or jsonb_typeof(p_work) is distinct from 'array' or jsonb_typeof(p_contacts) is distinct from 'array' or jsonb_array_length(p_work)>20 or jsonb_array_length(p_contacts)>20 then raise exception using errcode='22023',message='Invalid job setup'; end if;
 payload:=jsonb_build_object('customer',p_customer,'phone',p_phone,'address',p_address,'classification',p_classification,'details',p_details,'priority',p_priority,'work',p_work,'contacts',p_contacts);
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':create_job_workspace:'||p_request_id::text,0));
 select * into prior from private.command_requests where actor_id=auth.uid() and operation='create_job_workspace' and request_id=p_request_id;
 if found then
  if prior.payload<>payload then raise exception using errcode='23505',message='Request payload changed'; end if;
  return jsonb_build_object('id',prior.result_id);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':create_classified_job:'||p_request_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':create_job:'||p_request_id::text,0));
 if exists(select 1 from private.command_requests where actor_id=auth.uid() and request_id=p_request_id and operation in ('create_job','create_classified_job')) then raise exception using errcode='23505',message='Request payload changed'; end if;
 result:=public.create_classified_job(p_request_id,p_customer,p_phone,p_address,p_classification);v_job:=(result->>'id')::uuid;
 if p_details is null or jsonb_typeof(p_details)<>'object' or exists(select 1 from jsonb_object_keys(p_details) k where k not in ('title','scope','access_notes','contract_signed_on')) then raise exception using errcode='22023',message='Invalid job setup'; end if;
 if p_details<>'{}'::jsonb then perform public.update_job(v_job,p_details); end if;
 perform public.save_job_priority(v_job,p_request_id,p_priority);
 -- create_job supplies one Whole job item; remove only this newly-created placeholder
 -- when explicit task drafts were supplied, before any dates or ownership exist.
 if jsonb_array_length(p_work)>0 then delete from public.work_items where job_id=v_job; end if;
 for item in select value from jsonb_array_elements(p_work) loop
  item_request:=gen_random_uuid();
  perform public.create_staffed_work(v_job,item_request,item->'values',item->'plan',(item->>'helpers')::integer,item->'materials',item->'days',coalesce(item->'named_helpers','[]'::jsonb));
 end loop;
 for item in select value from jsonb_array_elements(p_contacts) loop perform public.create_job_contact(v_job,gen_random_uuid(),item); end loop;
 insert into private.command_requests(actor_id,operation,request_id,payload,result_id) values(auth.uid(),'create_job_workspace',p_request_id,payload,v_job);
 return result;
end; $$;

-- Invoker view preserves employee RLS on jobs and work. Dates remain RPC-only.
-- Honor the same job and individual-visit rules as list_job_visits; never grant
-- direct SELECT on visits just to support a planning summary.
create function private.job_summary_start(p_job_id uuid) returns date language plpgsql stable security definer set search_path='' as $start$
begin
 if not coalesce(private.can_read_job(p_job_id),false) then return null;end if;
 return (select min(v.start_date) from public.visits v join public.work_items w on w.id=v.work_item_id
  where w.job_id=p_job_id and w.completion='open' and v.state='planned' and private.can_read_visit(v.id));
end;$start$;
revoke all on function private.job_summary_start(uuid) from public,anon,authenticated;
grant execute on function private.job_summary_start(uuid) to authenticated;

-- This narrow helper exposes only names for a job the employee can already read,
-- matching list_job_work; app_users itself keeps its existing own-profile RLS.
-- Directory order gives each lead a distinct hue shared across all job cards.
create function private.job_summary_leads(p_job_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $leads$
begin
 if not coalesce(private.can_read_job(p_job_id),false) then return '[]'::jsonb;end if;
 return (with directory as (
  select u.id,u.display_name,u.active,row_number() over(order by u.created_at,u.id)-1 as ordinal
  from public.app_users u where 'lead'=any(u.roles)
 ) select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.display_name||case when u.active then '' else ' (inactive)' end,'color_hue',mod(u.ordinal*137.508,360)) order by u.display_name,u.id),'[]'::jsonb)
 from directory u where exists(select 1 from public.work_items w where w.job_id=p_job_id and w.completion='open' and w.responsible_lead=u.id));
end;$leads$;
revoke all on function private.job_summary_leads(uuid) from public,anon,authenticated;
grant execute on function private.job_summary_leads(uuid) to authenticated;

create view public.job_list_summary with (security_invoker=true,security_barrier=true) as
 select j.id,j.customer_name,j.phone,j.phone_action,j.address,j.title,j.responsible_pm,j.lifecycle,j.priority,
 j.rain_day,j.filler,j.whole_house,j.trades,j.contract_signed_on,
 crew.assigned_work_count,crew.open_work_count,dates.scheduled_start_on,private.job_summary_leads(j.id) as assigned_leads,
 case when dates.scheduled_start_on is not null then 0 when j.contract_signed_on is not null then 1 else 2 end as sort_group,
 coalesce(dates.scheduled_start_on,j.contract_signed_on) as sort_date
 from public.jobs j
 left join lateral (select count(*)::integer as open_work_count,count(*) filter(where w.responsible_lead is not null)::integer as assigned_work_count from public.work_items w where w.job_id=j.id and w.completion='open') crew on true
 left join lateral (select private.job_summary_start(j.id) as scheduled_start_on) dates on true;
revoke all on public.job_list_summary from public,anon,authenticated;
grant select on public.job_list_summary to authenticated;
comment on view public.job_list_summary is 'Employee RLS read-only planning summary; earliest planned date on open work, then contract date, then priority before pagination. Existing work_job and visits_work_dates indexes support the aggregates.';
notify pgrst,'reload schema';

create temporary table eigsti_job_baseline(relation_name text primary key,fingerprint text not null) on commit drop;
do $snapshot$ declare r record;digest text;begin
 for r in select c.oid,c.oid::regclass::text as name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','auth','storage') and c.relkind='r' order by c.oid loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.name) into digest;
  insert into pg_temp.eigsti_job_baseline values(r.name,digest);
 end loop;
end;$snapshot$;

savepoint job_detail_checks;
-- Run only in isolated Recovery Test after 0028. Synthetic data rolls back.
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

do $count$ begin if (select count(*) from pg_temp.eigsti_job_checks)<>36 then raise exception 'Missing job update checks';end if;end;$count$;
rollback to savepoint job_detail_checks;
release savepoint job_detail_checks;

do $unchanged$ declare r record;digest text;begin
 for r in select * from pg_temp.eigsti_job_baseline loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.relation_name) into digest;
  if digest is distinct from r.fingerprint then raise exception 'Existing rows changed; release stopped';end if;
 end loop;
end;$unchanged$;
commit;
select 36::integer as checks,0::integer as failed,true as existing_rows_unchanged,'0028 applied; synthetic fixtures removed'::text as result;
