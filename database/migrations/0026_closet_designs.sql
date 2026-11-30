-- PREPARED ONLY. Apply after verified 0025, using the guarded batch and checks.
begin;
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
commit;
