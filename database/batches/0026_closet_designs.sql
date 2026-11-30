begin;
do $preflight$ begin
 if to_regprocedure('public.remove_job_work(uuid,uuid,uuid,timestamptz)') is null then raise exception 'Requires verified 0025';end if;
 if to_regclass('public.closet_designs') is not null then raise exception '0026 already present; do not rerun';end if;
end;$preflight$;
-- PREPARED ONLY. Apply after verified 0025, using the guarded batch and checks.
create table public.closet_designs(
 id uuid primary key default gen_random_uuid(),job_id uuid references public.jobs(id),
 owner_id uuid not null references public.app_users(id),title text not null check(length(btrim(title)) between 1 and 200),
 status text not null default 'Draft' check(status in ('Draft','Final','Archived')),
 revision integer not null default 0 check(revision>=0),current_version uuid,last_final uuid,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 created_by uuid not null references public.app_users(id),updated_by uuid not null references public.app_users(id),
 check(job_id is not null or status<>'Final')
);
create table public.closet_design_versions(
 id uuid primary key default gen_random_uuid(),design_id uuid not null references public.closet_designs(id),
 revision integer not null check(revision>0),document jsonb not null,document_hash text not null,
 action text not null,summary text not null check(length(btrim(summary)) between 1 and 500),
 actor_id uuid not null references public.app_users(id),actor_name text not null,created_at timestamptz not null default clock_timestamp(),
 job_id uuid references public.jobs(id),owner_id uuid not null references public.app_users(id),status text not null,
 restored_from uuid references public.closet_design_versions(id),source_evidence jsonb,unique(design_id,revision),unique(design_id,id)
);
alter table public.closet_designs add foreign key(id,current_version) references public.closet_design_versions(design_id,id) deferrable initially deferred;
alter table public.closet_designs add foreign key(id,last_final) references public.closet_design_versions(design_id,id) deferrable initially deferred;
create table private.closet_import_batches(
 id uuid primary key default gen_random_uuid(),source_hash text not null unique,source_text text not null,
 manifest jsonb not null,actor_id uuid not null references public.app_users(id),created_at timestamptz not null default clock_timestamp()
);
create index closet_job_updated on public.closet_designs(job_id,updated_at desc,id);
create index closet_owner_updated on public.closet_designs(owner_id,status,updated_at desc,id);
create index closet_status_updated on public.closet_designs(status,updated_at desc,id);

-- Derived from the existing job assignment truth; no design ACL or new role directory.
create function private.closet_job_assigned(p_job uuid,p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.app_users u where u.id=p_actor and u.active and (
  ('lead'=any(u.roles) and exists(select 1 from public.work_items w where w.job_id=p_job and w.responsible_lead=u.id))
  or (u.roles&&array['lead','helper']::text[] and exists(select 1 from public.jobs j where j.id=p_job and j.lifecycle='open')
   and exists(select 1 from private.job_access a where a.job_id=p_job and a.user_id=u.id and a.revoked_at is null))));
$$;
create function private.closet_office(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.app_users where id=p_actor and active and roles&&array['admin','pm']::text[]);
$$;
create function private.can_read_closet(p_id uuid,p_actor uuid default auth.uid()) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.closet_designs d join public.app_users u on u.id=p_actor and u.active where d.id=p_id and (
 private.closet_office(u.id) or (d.job_id is null and d.owner_id=u.id and 'lead'=any(u.roles))
 or (d.job_id is not null and private.closet_job_assigned(d.job_id,u.id))));
$$;
create function private.can_write_closet(p_id uuid,p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.can_read_closet(p_id,p_actor) and exists(select 1 from public.app_users where id=p_actor and active and roles&&array['admin','pm','lead']::text[]);
$$;
create function private.valid_closet_document(p_doc jsonb) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p_doc)='object' and p_doc->'version'='1'::jsonb and jsonb_typeof(p_doc->'projects')='array'
 and octet_length(p_doc::text)<=2097152 then case when jsonb_array_length(p_doc->'projects')=1
 then jsonb_typeof(p_doc->'activeProjectId')='string' and p_doc->>'activeProjectId'=p_doc->'projects'->0->>'id'
 and jsonb_typeof(p_doc->'projects'->0->'rooms')='array' and jsonb_array_length(p_doc->'projects'->0->'rooms') between 1 and 50
 else false end else false end;
$$;
create function private.closet_metadata(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(d)||jsonb_build_object('job_title',j.title,'job_lifecycle',j.lifecycle,'owner_name',u.display_name)
 from public.closet_designs d left join public.jobs j on j.id=d.job_id join public.app_users u on u.id=d.owner_id where d.id=p_id;
$$;

-- All mutations share existing assignment/account lock order, then parent and design locks.
create function private.change_closet(p_actor uuid,p_id uuid,p_request uuid,p_expected integer,p_action text,p_values jsonb,p_final boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.closet_designs%rowtype;v public.closet_design_versions%rowtype;r private.command_requests%rowtype;
 actor public.app_users%rowtype;payload jsonb;doc jsonb;target uuid;owner uuid;restored uuid;vid uuid:=gen_random_uuid();summary text;new_status text;new_title text;
begin
 perform pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
 select * into actor from public.app_users where id=p_actor for update;
 if actor.id is null or not actor.active or not actor.roles&&array['admin','pm','lead']::text[] then raise exception using errcode='42501',message='Design editor access required';end if;
 if p_id is null or p_request is null or p_expected is null or p_expected<0 or p_action not in ('create','save','final','draft','archive','restore','link','owner','restore_version') or jsonb_typeof(p_values)<>'object' then raise exception using errcode='22023',message='Invalid design command';end if;
 if p_action='final' and not p_final then raise exception using errcode='42501',message='Server geometry verification required';end if;
 if p_values - array['document','title','job_id','owner_id','version_id','summary']::text[] <> '{}'::jsonb then raise exception using errcode='22023',message='Invalid design fields';end if;
 -- Lock the current parent before the design; the scheduling mutex stabilizes link changes.
 select job_id into target from public.closet_designs where id=p_id;
 perform id from public.jobs where id=target for update;
 select * into d from public.closet_designs where id=p_id for update;
 if d.id is not null and not private.can_write_closet(d.id,p_actor) then raise exception using errcode='42501',message='Design access required';end if;
 payload:=jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'values',p_values);
 select * into r from private.command_requests where actor_id=p_actor and operation='closet_design' and request_id=p_request;
 if found then
  if r.payload<>payload then raise exception using errcode='23505',message='Design request changed';end if;
  if d.id is null or not private.can_read_closet(d.id,p_actor) then raise exception using errcode='42501',message='Design access required';end if;
  select * into v from public.closet_design_versions where id=r.result_id;
  return jsonb_build_object('id',d.id,'revision',v.revision,'version_id',v.id,'status',v.status,'replayed',true);
 end if;
 if p_action='create' then
  if d.id is not null or p_expected<>0 then raise exception using errcode='40001',message='Design changed. Reload before saving.';end if;
  target:=nullif(p_values->>'job_id','')::uuid;owner:=p_actor;
  if target is not null then
   perform id from public.jobs where id=target and lifecycle='open' for update;
   if not found or not(private.closet_office(p_actor) or private.closet_job_assigned(target,p_actor)) then raise exception using errcode='42501',message='Open assigned job required';end if;
  end if;
  new_title:=btrim(p_values->>'title');doc:=p_values->'document';new_status:='Draft';
  insert into public.closet_designs(id,job_id,owner_id,title,created_by,updated_by) values(p_id,target,owner,new_title,p_actor,p_actor) returning * into d;
 else
  if d.id is null then raise exception using errcode='P0002',message='Design unavailable';end if;
  if d.revision<>p_expected then raise exception using errcode='40001',message='Design changed. Reload before saving.';end if;
  if d.job_id is not null and not exists(select 1 from public.jobs where id=d.job_id and lifecycle='open') then raise exception using errcode='22023',message='Restore the job before changing its designs';end if;
  select document into doc from public.closet_design_versions where id=d.current_version;
  new_title:=d.title;new_status:=d.status;target:=d.job_id;owner:=d.owner_id;
  if d.status='Archived' and p_action<>'restore' then raise exception using errcode='22023',message='Restore the design before editing';end if;
  if p_action='save' then
   if d.status<>'Draft' then raise exception using errcode='22023',message='Start a draft before editing a Final design';end if;
   doc:=p_values->'document';new_title:=coalesce(nullif(btrim(p_values->>'title'),''),d.title);
  elsif p_action='final' then
   if d.status<>'Draft' or d.job_id is null then raise exception using errcode='22023',message='Link a draft to an open job before finalizing';end if;
   new_status:='Final';
  elsif p_action='draft' then
   if d.status<>'Final' then raise exception using errcode='22023',message='This design is already a draft';end if;new_status:='Draft';
  elsif p_action='archive' then new_status:='Archived';
  elsif p_action='restore' then
   if d.status<>'Archived' then raise exception using errcode='22023',message='Only archived designs can be restored';end if;new_status:='Draft';
  elsif p_action='restore_version' then
   restored:=nullif(p_values->>'version_id','')::uuid;
   select document into doc from public.closet_design_versions where id=restored and design_id=d.id;
   if not found then raise exception using errcode='P0002',message='Design version unavailable';end if;new_status:='Draft';
  elsif p_action='link' then
   if d.status<>'Draft' then raise exception using errcode='22023',message='Start a draft before changing its job';end if;
   target:=nullif(p_values->>'job_id','')::uuid;
   if not private.closet_office(p_actor) and not(d.job_id is null and d.owner_id=p_actor and target is not null and private.closet_job_assigned(target,p_actor)) then raise exception using errcode='42501',message='PM or administrator required to relink';end if;
   if target is not null then perform id from public.jobs where id=target and lifecycle='open' for update;if not found then raise exception using errcode='22023',message='Open job required';end if;end if;
  elsif p_action='owner' then
   owner:=nullif(p_values->>'owner_id','')::uuid;
   if not private.closet_office(p_actor) or d.job_id is not null then raise exception using errcode='42501',message='Office access to an unassigned draft required';end if;
   if not exists(select 1 from public.app_users where id=owner and active and roles&&array['admin','pm','lead']::text[]) then raise exception using errcode='22023',message='Active design owner required';end if;
  end if;
 end if;
 if not coalesce(private.valid_closet_document(doc),false) or new_title is null or length(new_title) not between 1 and 200 then raise exception using errcode='22023',message='Invalid design document';end if;
 summary:=btrim(coalesce(p_values->>'summary',case p_action when 'save' then 'Design updated' when 'create' then 'Design created' when 'final' then 'Employee Final issued' when 'restore_version' then 'Earlier design restored as a new draft' else 'Design '||p_action end));
 if length(summary) not between 1 and 500 then raise exception using errcode='22023',message='Add a short design change summary';end if;
 insert into public.closet_design_versions(id,design_id,revision,document,document_hash,action,summary,actor_id,actor_name,job_id,owner_id,status,restored_from)
 values(vid,d.id,d.revision+1,doc,encode(sha256(convert_to(doc::text,'UTF8')),'hex'),p_action,summary,p_actor,actor.display_name,target,owner,new_status,restored);
 update public.closet_designs set revision=d.revision+1,current_version=vid,last_final=case when p_action='final' then vid else last_final end,
 job_id=target,owner_id=owner,title=new_title,status=new_status,updated_at=clock_timestamp(),updated_by=p_actor where id=d.id;
 insert into private.command_requests(actor_id,request_id,operation,payload,result_id) values(p_actor,p_request,'closet_design',payload,vid);
 return jsonb_build_object('id',d.id,'revision',d.revision+1,'version_id',vid,'status',new_status,'replayed',false);
end;$$;
-- Complete, inventoried cloud history imports. Original identities never become employee grants.
create function public.import_closet_archive(p_raw text,p_entries jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare fingerprint text;prior private.closet_import_batches%rowtype;item jsonb;snapshot jsonb;result jsonb;manifest jsonb:='[]';actor uuid:=auth.uid();n integer;command_values jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
 perform id from public.app_users where id=actor for update;
 if not private.has_role('admin') then raise exception using errcode='42501',message='Administrator account required';end if;
 if p_raw is null or octet_length(p_raw)>16777216 or p_entries is null or jsonb_typeof(p_entries)<>'array' or octet_length(p_entries::text)>16777216 then raise exception using errcode='22023',message='Invalid complete cloud archive';end if;
 if jsonb_array_length(p_entries) not between 1 and 100 or coalesce(p_raw::jsonb->>'format','')<>'eigsti-closet-cloud-export/v1' or coalesce(p_raw::jsonb->>'sourceSiteId','')<>'appgprj_6a92f86a7a308191bd1ba6b581f6e29c' then raise exception using errcode='22023',message='Invalid complete cloud archive';end if;
 fingerprint:=encode(sha256(convert_to(p_raw,'UTF8')),'hex');
 select * into prior from private.closet_import_batches where source_hash=fingerprint;
 if found then
  if prior.manifest->>'kind'<>'cloud-archive' or prior.manifest->'entries'<>p_entries then raise exception using errcode='23505',message='This file was already imported with different job mappings';end if;
  return jsonb_build_object('replayed',true,'designs',prior.manifest->'results','source_hash',fingerprint);
 end if;
 for item in select value from jsonb_array_elements(p_entries) loop
  if coalesce(item->'holds','null'::jsonb)<>'[]'::jsonb or coalesce(jsonb_typeof(item->'versions'),'')<>'array' then raise exception using errcode='22023',message='Resolve every held project before cloud import';end if;
  if jsonb_array_length(item->'versions') not between 1 and 1000 then raise exception using errcode='22023',message='Invalid source history';end if;
  -- A second export may not silently duplicate a project imported by another path.
  if exists(select 1 from private.closet_import_batches b cross join lateral jsonb_array_elements(b.manifest->'results') r where r->>'source_id'=item->>'source_id') then raise exception using errcode='23505',message='A source project was already imported. Reconcile it before continuing.';end if;
  n:=0;
  for snapshot in select value from jsonb_array_elements(item->'versions') loop
   if coalesce(jsonb_typeof(snapshot->'source'),'')<>'object' or octet_length((snapshot->'source')::text)>16384 then raise exception using errcode='22023',message='Invalid source evidence';end if;
   command_values:=jsonb_build_object('document',snapshot->'document','summary',left('Imported '||coalesce(snapshot->'source'->>'kind','snapshot')||': '||coalesce(snapshot->'source'->>'reason','Original saved revision'),500));
   if n=0 then command_values:=command_values||jsonb_build_object('title',item->>'title','job_id',item->'job_id');end if;
   result:=private.change_closet(actor,(item->>'id')::uuid,(snapshot->>'request_id')::uuid,n,case when n=0 then 'create' else 'save' end,command_values,false);
   -- Only the version just created in this import transaction receives legacy evidence.
   update public.closet_design_versions set source_evidence=(snapshot->'source')||jsonb_build_object('origin','legacy-import','source_project_id',item->>'source_id') where id=(result->>'version_id')::uuid;
   n:=n+1;
  end loop;
  if item->>'archived'='true' then result:=private.change_closet(actor,(item->>'id')::uuid,(item->>'archive_request')::uuid,n,'archive',jsonb_build_object('summary','Imported archived or history-only source project'),false);end if;
  manifest:=manifest||jsonb_build_array(jsonb_build_object('source_id',item->>'source_id','id',result->>'id','revision',result->'revision','source_versions',n));
 end loop;
 insert into private.closet_import_batches(source_hash,source_text,manifest,actor_id) values(fingerprint,p_raw,jsonb_build_object('kind','cloud-archive','entries',p_entries,'results',manifest),actor);
 return jsonb_build_object('replayed',false,'designs',manifest,'source_hash',fingerprint);
end;$$;
create function public.save_closet_design(p_id uuid,p_request uuid,p_expected integer,p_action text,p_values jsonb) returns jsonb language sql security definer set search_path='' as $$
 select private.change_closet(auth.uid(),p_id,p_request,p_expected,p_action,p_values,false);
$$;
-- The server verifies Auth, membership and the exact stored snapshot using the preserved JS audit.
-- Only this narrow final command uses the existing server-only admin credential.
create function public.finalize_closet_design(p_actor uuid,p_id uuid,p_request uuid,p_expected integer,p_summary text) returns jsonb language sql security definer set search_path='' as $$
 select private.change_closet(p_actor,p_id,p_request,p_expected,'final',jsonb_build_object('summary',p_summary),true);
$$;
create function public.closet_job_choices() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.app_users where id=auth.uid() and active and roles&&array['admin','pm','lead']::text[]) then raise exception using errcode='42501',message='Design editor access required';end if;
 return coalesce((select jsonb_agg(to_jsonb(j)) from(select id,title,customer_name,address,phone from public.jobs where lifecycle='open' and(private.closet_office(auth.uid()) or private.closet_job_assigned(id,auth.uid())) order by title,id limit 500) j),'[]'::jsonb);
end;$$;
create function public.closet_owner_choices() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.closet_office(auth.uid()) then raise exception using errcode='42501',message='Office account required';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name) order by display_name,id) from public.app_users where active and roles&&array['admin','pm','lead']::text[]),'[]'::jsonb);
end;$$;
create function public.import_closet_file(p_raw text,p_entries jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare fingerprint text;prior private.closet_import_batches%rowtype;item jsonb;result jsonb;manifest jsonb:='[]';actor uuid:=auth.uid();
begin
 perform pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
 perform id from public.app_users where id=actor for update;
 if not private.has_role('admin') then raise exception using errcode='42501',message='Administrator account required';end if;
 if p_raw is null or octet_length(p_raw)>8388608 or jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries) not between 1 and 100 then raise exception using errcode='22023',message='Invalid complete design import';end if;
 perform p_raw::jsonb;
 fingerprint:=encode(sha256(convert_to(p_raw,'UTF8')),'hex');
 select * into prior from private.closet_import_batches where source_hash=fingerprint;
 if found then
  if prior.manifest->'entries'<>p_entries then raise exception using errcode='23505',message='This file was already imported with different job mappings';end if;
  return jsonb_build_object('replayed',true,'designs',prior.manifest->'results','source_hash',fingerprint);
 end if;
 for item in select value from jsonb_array_elements(p_entries) loop
  if exists(select 1 from private.closet_import_batches b cross join lateral jsonb_array_elements(b.manifest->'results') r where r->>'source_id'=item->>'source_id') then raise exception using errcode='23505',message='A source project was already imported. Reconcile it before continuing.';end if;
  result:=private.change_closet(actor,(item->>'id')::uuid,(item->>'request_id')::uuid,0,'create',jsonb_build_object('title',item->>'title','job_id',item->'job_id','document',item->'document','summary','Imported complete source file; original text retained'),false);
  if item->>'archived'='true' then result:=private.change_closet(actor,(item->>'id')::uuid,(item->>'archive_request')::uuid,1,'archive',jsonb_build_object('summary','Imported archived source project'),false);end if;
  manifest:=manifest||jsonb_build_array(jsonb_build_object('source_id',item->>'source_id','id',result->>'id','revision',result->'revision'));
 end loop;
 insert into private.closet_import_batches(source_hash,source_text,manifest,actor_id) values(fingerprint,p_raw,jsonb_build_object('entries',p_entries,'results',manifest),actor);
 return jsonb_build_object('replayed',false,'designs',manifest,'source_hash',fingerprint);
end;$$;
alter table public.closet_designs enable row level security;
alter table public.closet_design_versions enable row level security;
alter table private.closet_import_batches enable row level security;
revoke all on public.closet_designs,public.closet_design_versions,private.closet_import_batches from public,anon,authenticated;
grant select on public.closet_designs,public.closet_design_versions to authenticated;
create policy closet_read on public.closet_designs for select to authenticated using(private.can_read_closet(id));
create policy closet_version_read on public.closet_design_versions for select to authenticated using(private.can_read_closet(design_id));
revoke all on function private.closet_job_assigned(uuid,uuid),private.closet_office(uuid),private.can_read_closet(uuid,uuid),private.can_write_closet(uuid,uuid),private.valid_closet_document(jsonb),private.closet_metadata(uuid),private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function private.can_read_closet(uuid,uuid) to authenticated;
revoke all on function public.save_closet_design(uuid,uuid,integer,text,jsonb),public.closet_job_choices(),public.finalize_closet_design(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.save_closet_design(uuid,uuid,integer,text,jsonb),public.closet_job_choices() to authenticated;
grant execute on function public.finalize_closet_design(uuid,uuid,uuid,integer,text) to service_role;
revoke all on function public.closet_owner_choices(),public.import_closet_file(text,jsonb) from public,anon,authenticated;
grant execute on function public.closet_owner_choices(),public.import_closet_file(text,jsonb) to authenticated;
revoke all on function public.import_closet_archive(text,jsonb) from public,anon,authenticated;
grant execute on function public.import_closet_archive(text,jsonb) to authenticated;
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
insert into closet_checks values('Stale save is a conflict',pg_temp.closet_throws($q$select pg_temp.closet_cmd('save',0,3,jsonb_build_object('document',(select v from closet_fixture where k='doc')))$q$,'40001'));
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
select label,passed from closet_checks order by label;
do $finish$ begin if (select count(*) from closet_checks)<>58 or exists(select 1 from closet_checks where passed is distinct from true) then raise exception 'Closet checks failed; transaction must not commit';end if;end;$finish$;

rollback to savepoint closet_checks;
release savepoint closet_checks;
commit;
select 58::integer as checks,0::integer as failed,'0026 applied; synthetic fixtures removed'::text as result;
