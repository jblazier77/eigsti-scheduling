-- Recovery Test first. Single transaction; fixtures roll back before DDL commit.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create temp table closet_api_baseline on commit drop as select md5(pg_get_functiondef('private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)'::regprocedure)) as definition_hash;
-- PREPARED ONLY. Translate deterministic Closet conflicts at the API boundary.
-- Do not edit/reapply 0026. private.change_closet and its CAS/locks stay intact.
do $guard$ begin
 if to_regprocedure('private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)') is null then raise exception 'Requires verified 0026';end if;
 if position('PT409' in pg_get_functiondef('public.save_closet_design(uuid,uuid,integer,text,jsonb)'::regprocedure))>0
 or position('PT409' in pg_get_functiondef('public.finalize_closet_design(uuid,uuid,uuid,integer,text)'::regprocedure))>0 then raise exception '0027 already present or partial; inspect before proceeding';end if;
end;$guard$;

create or replace function public.save_closet_design(p_id uuid,p_request uuid,p_expected integer,p_action text,p_values jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return private.change_closet(auth.uid(),p_id,p_request,p_expected,p_action,p_values,false);
exception when serialization_failure then
 if sqlerrm='Design changed. Reload before saving.' then
  raise sqlstate 'PT409' using message='Design changed. Reload before saving.';
 end if;
 raise;
end;$$;

create or replace function public.finalize_closet_design(p_actor uuid,p_id uuid,p_request uuid,p_expected integer,p_summary text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return private.change_closet(p_actor,p_id,p_request,p_expected,'final',jsonb_build_object('summary',p_summary),true);
exception when serialization_failure then
 if sqlerrm='Design changed. Reload before saving.' then
  raise sqlstate 'PT409' using message='Design changed. Reload before saving.';
 end if;
 raise;
end;$$;
-- CREATE OR REPLACE preserves owner and existing EXECUTE grants.
notify pgrst,'reload schema';

savepoint closet_checks;
-- Synthetic, transaction-rollback authorization and persistence checks. No real project data.
create temp table closet_checks(label text,passed boolean) on commit drop;
create temp table closet_fixture(k text primary key,v jsonb) on commit drop;
grant select,insert,update on closet_checks,closet_fixture to authenticated;
create function pg_temp.closet_throws(q text,s text) returns boolean language plpgsql as $test$
begin execute q;return false;exception when others then return sqlstate=s;end;$test$;
do $guard$ begin if exists(select 1 from public.app_users where id::text like 'dd260000-%') then raise exception 'Fixture identity collision; no changes made';end if;end;$guard$;
insert into auth.users(id,email) values
('dd260000-0000-4000-8000-000000000001','closet-admin@example.invalid'),
('dd260000-0000-4000-8000-000000000002','closet-pm@example.invalid'),
('dd260000-0000-4000-8000-000000000003','closet-lead@example.invalid'),
('dd260000-0000-4000-8000-000000000004','closet-other@example.invalid'),
('dd260000-0000-4000-8000-000000000005','closet-helper@example.invalid'),
('dd260000-0000-4000-8000-000000000006','closet-disabled@example.invalid');
insert into public.app_users(id,display_name,roles,active) values
('dd260000-0000-4000-8000-000000000001','SYNTHETIC design admin',array['admin'],true),
('dd260000-0000-4000-8000-000000000002','SYNTHETIC design PM',array['pm'],true),
('dd260000-0000-4000-8000-000000000003','SYNTHETIC design lead',array['lead'],true),
('dd260000-0000-4000-8000-000000000004','SYNTHETIC other lead',array['lead'],true),
('dd260000-0000-4000-8000-000000000005','SYNTHETIC design helper',array['helper'],true),
('dd260000-0000-4000-8000-000000000006','SYNTHETIC disabled',array['pm'],false);
insert into public.jobs(id,customer_name,phone,phone_action,address,title,created_by,updated_by) values
('dd260000-0000-4000-8000-000000000010','SYNTHETIC Closet','3095550126','+13095550126','Fictional Design Lane','SYNTHETIC Closet job','dd260000-0000-4000-8000-000000000002','dd260000-0000-4000-8000-000000000002'),
('dd260000-0000-4000-8000-000000000011','SYNTHETIC Other','3095550127','+13095550127','Fictional Other Lane','SYNTHETIC Other job','dd260000-0000-4000-8000-000000000002','dd260000-0000-4000-8000-000000000002');
insert into public.work_items(job_id,description,responsible_lead,created_by,updated_by) values('dd260000-0000-4000-8000-000000000010','SYNTHETIC Closet work','dd260000-0000-4000-8000-000000000003','dd260000-0000-4000-8000-000000000002','dd260000-0000-4000-8000-000000000002');
insert into private.job_access(job_id,user_id,reason,created_by) values('dd260000-0000-4000-8000-000000000010','dd260000-0000-4000-8000-000000000005','helping_assignment','dd260000-0000-4000-8000-000000000002');
insert into closet_fixture values('doc','{"version":1,"activeProjectId":"legacy-id","projects":[{"id":"legacy-id","rooms":[{"id":"legacy-room","room":{"width":96.125,"length":120,"height":96},"custom":"Preserve this unknown field"}]}]}');
create function pg_temp.closet_cmd(action text,expected integer,req integer,vals jsonb default '{}',design uuid default 'dd260000-0000-4000-8000-000000000020') returns jsonb language sql as $test$
select public.save_closet_design(design,('dd260000-0000-4000-8001-'||lpad(req::text,12,'0'))::uuid,expected,action,vals);$test$;
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000003',true);
set local role authenticated;
insert into closet_fixture values('created',pg_temp.closet_cmd('create',0,1,jsonb_build_object('title','SYNTHETIC Closet','job_id','dd260000-0000-4000-8000-000000000010','document',(select v from closet_fixture where k='doc'))));
insert into closet_checks values('Assigned lead creates a job design',(select v->>'revision'='1' from closet_fixture where k='created'));
insert into closet_checks values('Lead cannot create for another job',pg_temp.closet_throws($q$select pg_temp.closet_cmd('create',0,2,jsonb_build_object('title','Denied','job_id','dd260000-0000-4000-8000-000000000011','document',(select v from closet_fixture where k='doc')),'dd260000-0000-4000-8000-000000000021')$q$,'42501'));
insert into closet_checks values('Exact retry returns original revision',(pg_temp.closet_cmd('create',0,1,jsonb_build_object('title','SYNTHETIC Closet','job_id','dd260000-0000-4000-8000-000000000010','document',(select v from closet_fixture where k='doc')))->>'revision')='1');
insert into closet_checks values('Reused request cannot change content',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',1,1,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'23505'));
insert into closet_checks values('Stale save is a conflict',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',0,3,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'PT409'));
insert into closet_checks values('Direct Final cannot bypass server geometry',pg_temp.closet_throws($q$select pg_temp.closet_cmd('final',1,4)$q$,'42501'));
insert into closet_checks values('Direct Final function is not granted',not has_function_privilege('authenticated','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','EXECUTE'));
insert into closet_checks values('Private mutation is not granted',not has_function_privilege('authenticated','private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)','EXECUTE'));
insert into closet_checks values('Direct snapshot update is denied',pg_temp.closet_throws($q$update public.closet_design_versions set summary='forged'$q$,'42501'));
insert into closet_checks values('Direct design update is denied',pg_temp.closet_throws($q$update public.closet_designs set status='Final'$q$,'42501'));
insert into closet_checks values('Direct version delete is denied',pg_temp.closet_throws($q$delete from public.closet_design_versions$q$,'42501'));
insert into closet_checks values('Import originals cannot be read directly',pg_temp.closet_throws($q$select * from private.closet_import_batches$q$,'42501'));
insert into closet_checks values('Office-only directory denies lead',pg_temp.closet_throws($q$select public.closet_owner_choices()$q$,'42501'));
insert into closet_checks values('Only assigned jobs appear for lead',jsonb_array_length(public.closet_job_choices())=1);
insert into closet_checks values('Draft save succeeds',(pg_temp.closet_cmd('save',1,5,jsonb_build_object('document',(select jsonb_set(v,'{projects,0,rooms,0,room,width}','97.375') from closet_fixture where k='doc'),'summary','Changed room width'))->>'revision')='2');
insert into closet_checks values('Earlier fractional inches stay exact',exists(select 1 from public.closet_design_versions where revision=1 and design_id='dd260000-0000-4000-8000-000000000020' and document#>>'{projects,0,rooms,0,room,width}'='96.125'));
insert into closet_checks values('Current fractional inches stay exact',exists(select 1 from public.closet_design_versions where revision=2 and design_id='dd260000-0000-4000-8000-000000000020' and document#>>'{projects,0,rooms,0,room,width}'='97.375'));
insert into closet_checks values('Unknown saved fields survive',exists(select 1 from public.closet_design_versions where revision=2 and design_id='dd260000-0000-4000-8000-000000000020' and document#>>'{projects,0,rooms,0,custom}'='Preserve this unknown field'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000005',true);
insert into closet_checks values('Assigned helper reads design',exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Assigned helper reads history',(select count(*)=2 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Helper cannot save',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',2,6,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'42501'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000004',true);
insert into closet_checks values('Unassigned lead cannot read design',not exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Unassigned lead cannot read history',not exists(select 1 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Unassigned lead cannot replay another request',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',2,7,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'42501'));
insert into closet_fixture values('own-draft',pg_temp.closet_cmd('create',0,8,jsonb_build_object('title','SYNTHETIC own draft','document',(select v from closet_fixture where k='doc')),'dd260000-0000-4000-8000-000000000022'));
insert into closet_checks values('Own unassigned draft is readable',exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000022'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000003',true);
insert into closet_checks values('Another leads unassigned draft stays private',not exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000022'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000006',true);
insert into closet_checks values('Disabled PM reads no designs',(select count(*)=0 from public.closet_designs));
insert into closet_checks values('Disabled PM cannot save',pg_temp.closet_throws($q$select pg_temp.closet_cmd('archive',2,9)$q$,'42501'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000001',true);
insert into closet_checks values('Admin-only sees all designs',(select count(*)>=2 from public.closet_designs));
insert into closet_checks values('Admin-only can select job links',jsonb_array_length(public.closet_job_choices())>=2);
insert into closet_checks values('Admin-only can save other employee design',(pg_temp.closet_cmd('save',2,10,jsonb_build_object('document',(select v from closet_fixture where k='doc')))->>'revision')='3');
insert into closet_checks values('Archive succeeds',(pg_temp.closet_cmd('archive',3,11)->>'status')='Archived');
insert into closet_checks values('Archived design rejects editing',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',4,12,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'22023'));
insert into closet_checks values('Restore becomes a new Draft',(pg_temp.closet_cmd('restore',4,13)->>'status')='Draft');
insert into closet_checks values('Restore version adds history',(pg_temp.closet_cmd('restore_version',5,14,jsonb_build_object('version_id',(select id from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000020' and revision=2)))->>'revision')='6');
insert into closet_checks values('Restore retains today job link',exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000020' and job_id='dd260000-0000-4000-8000-000000000010'));
insert into closet_checks values('Restore retains every older version',(select count(*)=6 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Office can relink',(pg_temp.closet_cmd('link',6,15,'{"job_id":"dd260000-0000-4000-8000-000000000011"}')->>'revision')='7');
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000003',true);
insert into closet_checks values('Relink revokes former lead read',not exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000020'));
insert into closet_checks values('Relink revokes former lead history',not exists(select 1 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000020'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000005',true);
insert into closet_checks values('Relink revokes former helper read',not exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000020'));
reset role;
-- A service-only final is allowed only through the verified-server boundary; DB checks remain.
insert into closet_checks values('Server final records immutable Final',(public.finalize_closet_design('dd260000-0000-4000-8000-000000000001','dd260000-0000-4000-8000-000000000020','dd260000-0000-4000-8001-000000000016',7,'Synthetic server boundary check')->>'status')='Final');
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000001',true);
set local role authenticated;
insert into closet_checks values('Final rejects overwriting',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',8,17,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'22023'));
insert into closet_checks values('Start new draft preserves Final',(pg_temp.closet_cmd('draft',8,18)->>'status')='Draft' and exists(select 1 from public.closet_designs where last_final is not null and id='dd260000-0000-4000-8000-000000000020'));
reset role;
update public.jobs set lifecycle='archived' where id='dd260000-0000-4000-8000-000000000011';
set local role authenticated;
insert into closet_checks values('Archived job prevents design edits',pg_temp.closet_throws($q$select pg_temp.closet_cmd('archive',9,19)$q$,'22023'));
reset role;
-- Complete archive/history behavior; the raw text is retained exactly, with no new approval.
insert into closet_fixture values('cloud_raw',to_jsonb(' {"format":"eigsti-closet-cloud-export/v1","sourceSiteId":"appgprj_6a92f86a7a308191bd1ba6b581f6e29c","currentRaw":"[]","historyRaw":"[]"} '::text));
insert into closet_fixture values('cloud_entries',jsonb_build_array(jsonb_build_object('id','dd260000-0000-4000-8000-000000000030','source_id','synthetic-cloud','title','SYNTHETIC Cloud history','job_id',null,'archived',false,'holds','[]'::jsonb,'archive_request','dd260000-0000-4000-8001-000000000033','versions',jsonb_build_array(
 jsonb_build_object('request_id','dd260000-0000-4000-8001-000000000031','document',(select v from closet_fixture where k='doc'),'source',jsonb_build_object('kind','checkpoint','workspaceRevision',1,'sourceAuthor','legacy-source-author','sourceAt','2026-09-22T00:00:00Z','reason','Original checkpoint','origin','forged-origin')),
 jsonb_build_object('request_id','dd260000-0000-4000-8001-000000000032','document',(select jsonb_set(v,'{projects,0,rooms,0,room,width}','100.375') from closet_fixture where k='doc'),'source',jsonb_build_object('kind','current','workspaceRevision',5,'sourceAuthor','legacy-current-author','sourceAt','2026-10-16T00:00:00Z','reason','Original current'))))));
set local role authenticated;
insert into closet_checks values('Admin imports both retained cloud snapshots',(public.import_closet_archive((select v#>>'{}' from closet_fixture where k='cloud_raw'),(select v from closet_fixture where k='cloud_entries'))->'designs'->0->>'revision')='2');
insert into closet_checks values('Cloud original author never becomes employee author',exists(select 1 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000030' and revision=1 and actor_id='dd260000-0000-4000-8000-000000000001' and source_evidence->>'sourceAuthor'='legacy-source-author'));
insert into closet_checks values('Original source origin cannot forge an employee approval',not exists(select 1 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000030' and (status<>'Draft' or source_evidence->>'origin'<>'legacy-import')));
insert into closet_checks values('Cloud history keeps exact fractional dimensions',exists(select 1 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000030' and revision=2 and document#>>'{projects,0,rooms,0,room,width}'='100.375'));
insert into closet_checks values('Cloud archive retry is idempotent',(public.import_closet_archive((select v#>>'{}' from closet_fixture where k='cloud_raw'),(select v from closet_fixture where k='cloud_entries'))->>'replayed')='true' and (select count(*)=2 from public.closet_design_versions where design_id='dd260000-0000-4000-8000-000000000030'));
insert into closet_checks values('Changed archive job mapping cannot overwrite imported history',pg_temp.closet_throws($q$select public.import_closet_archive((select v#>>'{}' from closet_fixture where k='cloud_raw'),(select jsonb_set(v,'{0,job_id}','"dd260000-0000-4000-8000-000000000010"') from closet_fixture where k='cloud_entries'))$q$,'23505'));
insert into closet_checks values('Held cloud project cannot be imported',pg_temp.closet_throws($q$select public.import_closet_archive((select (v#>>'{}')||' ' from closet_fixture where k='cloud_raw'),(select jsonb_set(v,'{0,holds}','["Conflicting device copy"]') from closet_fixture where k='cloud_entries'))$q$,'22023'));
insert into closet_checks values('Second export cannot duplicate an existing source project',pg_temp.closet_throws($q$select public.import_closet_archive((select (v#>>'{}')||'  ' from closet_fixture where k='cloud_raw'),(select v from closet_fixture where k='cloud_entries'))$q$,'23505'));
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000005',true);
insert into closet_checks values('Helper cannot import or replay a cloud archive',pg_temp.closet_throws($q$select public.import_closet_archive((select v#>>'{}' from closet_fixture where k='cloud_raw'),(select v from closet_fixture where k='cloud_entries'))$q$,'42501'));
reset role;
insert into closet_checks values('Original cloud export text is retained byte for byte',exists(select 1 from private.closet_import_batches where source_text=(select v#>>'{}' from closet_fixture where k='cloud_raw')));
-- A failure after an earlier project insert rolls back the entire archive command.
insert into closet_fixture values('atomic_entries',(select jsonb_set(jsonb_set(jsonb_set(v,'{0,id}','"dd260000-0000-4000-8000-000000000040"'),'{0,source_id}','"atomic-first"'),'{0,versions,0,request_id}','"dd260000-0000-4000-8001-000000000041"') from closet_fixture where k='cloud_entries'));
update closet_fixture set v=jsonb_set(v,'{0,versions,1,request_id}','"dd260000-0000-4000-8001-000000000042"') where k='atomic_entries';
update closet_fixture set v=v||'[{"id":"dd260000-0000-4000-8000-000000000050","source_id":"atomic-invalid","title":"SYNTHETIC invalid second project","holds":[],"versions":[{"request_id":"dd260000-0000-4000-8001-000000000051","document":{},"source":{"kind":"current","reason":"Invalid fixture"}}]}]'::jsonb where k='atomic_entries';
select set_config('request.jwt.claim.sub','dd260000-0000-4000-8000-000000000001',true);
set local role authenticated;
insert into closet_checks values('Cloud failure rolls back preceding imported projects',pg_temp.closet_throws($q$select public.import_closet_archive((select (v#>>'{}')||'   ' from closet_fixture where k='cloud_raw'),(select v from closet_fixture where k='atomic_entries'))$q$,'22023'));
insert into closet_checks values('Failed cloud import leaves no earlier design',not exists(select 1 from public.closet_designs where id='dd260000-0000-4000-8000-000000000040'));
reset role;
insert into closet_checks values('Failed cloud import leaves no batch receipt',not exists(select 1 from private.closet_import_batches where source_text=(select (v#>>'{}')||'   ' from closet_fixture where k='cloud_raw')));

insert into closet_checks values('Final API conflict is non-retryable',pg_temp.closet_throws($q$select public.finalize_closet_design('dd260000-0000-4000-8000-000000000001','dd260000-0000-4000-8000-000000000020','dd260000-0000-4000-8001-000000000090',0,'Synthetic stale Final')$q$,'PT409'));
insert into closet_checks values('Private CAS implementation is unchanged',(select definition_hash=md5(pg_get_functiondef('private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)'::regprocedure)) from closet_api_baseline));
insert into closet_checks values('Final remains service-role-only',has_function_privilege('service_role','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute') and not has_function_privilege('authenticated','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute') and not has_function_privilege('anon','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute'));
insert into closet_checks values('Employee save grants remain narrow',has_function_privilege('authenticated','public.save_closet_design(uuid,uuid,integer,text,jsonb)','execute') and not has_function_privilege('anon','public.save_closet_design(uuid,uuid,integer,text,jsonb)','execute'));

select label,passed from closet_checks order by label;
do $finish$ begin if (select count(*) from closet_checks)<>62 or exists(select 1 from closet_checks where passed is distinct from true) then raise exception 'Closet checks failed; transaction must not commit';end if;end;$finish$;

rollback to savepoint closet_checks;
release savepoint closet_checks;
commit;
select 62::integer as checks,0::integer as failed,'0027 applied; synthetic fixtures removed'::text as result;
