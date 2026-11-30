-- Apply once after 0024. Removal is planning cancellation, never work completion.
begin;
alter table public.work_items drop constraint work_items_completion_check;
alter table public.work_items add constraint work_items_completion_check check(completion in ('open','completed','removed'));
alter table public.work_items add column removed_at timestamptz,add column removed_by uuid references public.app_users(id),add constraint work_items_removal_check check((completion='removed' and removed_at is not null and removed_by is not null) or (completion<>'removed' and removed_at is null and removed_by is null));

-- Existing commands already require open work. Also block legacy reopen/return paths.
create function private.removed_work_guard() returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if tg_table_name='work_items' then
  if old.completion='removed' then raise exception using errcode='22023',message='Removed work cannot be changed';end if;
 else
  if exists(select 1 from public.work_items where id=new.work_item_id and completion='removed') then raise exception using errcode='22023',message='Removed work cannot be changed';end if;
 end if;
 return new;
end;$guard$;
create trigger removed_work_guard before update on public.work_items for each row execute function private.removed_work_guard();
create trigger removed_work_visit_guard before insert or update on public.visits for each row execute function private.removed_work_guard();
create trigger removed_work_follow_up_guard before insert or update on public.work_follow_ups for each row execute function private.removed_work_guard();
revoke all on function private.removed_work_guard() from public,anon,authenticated;

create function public.remove_job_work(p_job_id uuid,p_work_id uuid,p_request_id uuid,p_expected timestamptz) returns jsonb language plpgsql security definer set search_path='' as $remove$
declare j public.jobs%rowtype;w public.work_items%rowtype;prior private.command_requests%rowtype;payload jsonb;before_data jsonb;v_id uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
 perform id from public.app_users where id=auth.uid() for share;
 if not private.has_role('pm') then raise exception using errcode='42501',message='PM account required';end if;
 if p_job_id is null or p_work_id is null or p_request_id is null or p_expected is null then raise exception using errcode='22023',message='Invalid work removal';end if;
 select * into j from public.jobs where id=p_job_id for update;
 select * into w from public.work_items where id=p_work_id and job_id=p_job_id for update;
 if w.id is null or j.id is null then raise exception using errcode='P0002',message='Work unavailable';end if;
 payload:=jsonb_build_object('job',p_job_id,'work',p_work_id,'expected',p_expected);
 select * into prior from private.command_requests where actor_id=auth.uid() and operation='remove_job_work' and request_id=p_request_id;
 if found then
  if prior.payload<>payload then raise exception using errcode='23505',message='Request payload changed';end if;
  return jsonb_build_object('id',w.id,'job_id',j.id,'removed',true);
 end if;
 if j.lifecycle<>'open' or w.completion<>'open' then raise exception using errcode='22023',message='Only active work can be removed';end if;
 if w.updated_at is distinct from p_expected then raise exception using errcode='22023',message='Work changed. Refresh before removing it.';end if;
 before_data:=private.work_progress_snapshot(w.id);
 -- Reuse scheduling cancellation so bookings, participant history, access and audits stay consistent.
 for v_id in select id from public.visits where work_item_id=w.id and state='planned' order by id loop
  perform public.save_visit(w.id,v_id,gen_random_uuid(),'{"state":"cancelled"}'::jsonb);
 end loop;
 update public.work_items set completion='removed',removed_at=clock_timestamp(),removed_by=auth.uid(),updated_at=clock_timestamp(),updated_by=auth.uid() where id=w.id;
 -- The existing work_queue_membership trigger removes this work and advances queue revision.
 insert into private.work_progress_events(work_item_id,actor_id,request_id,operation,before_state,after_state) values(w.id,auth.uid(),p_request_id,'remove_work',before_data,private.work_progress_snapshot(w.id));
 insert into public.audit_events(job_id,actor_id,request_id,operation,changed_fields) values(j.id,auth.uid(),p_request_id,'remove_job_work',array['completion','removed_at','scheduled_dates']);
 insert into private.command_requests(actor_id,operation,request_id,payload,result_id) values(auth.uid(),'remove_job_work',p_request_id,payload,w.id);
 return jsonb_build_object('id',w.id,'job_id',j.id,'removed',true);
end;$remove$;
revoke all on function public.remove_job_work(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.remove_job_work(uuid,uuid,uuid,timestamptz) to authenticated;
create or replace function public.list_job_progress(p_job_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.can_read_job(p_job_id) then raise exception using errcode='42501',message='Job access required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'job_id',w.job_id,'description',w.description,'completion',w.completion,'updated_at',w.updated_at,'removed_at',w.removed_at,
 'responsible_lead',w.responsible_lead,'lead_name',u.display_name,'remaining_note',w.remaining_note,
 'planned_count',(select count(*) from public.visits v where v.work_item_id=w.id and v.state='planned'),
 'returns',coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('owner_name',owner.display_name,
 'planned_count',(select count(*) from public.visits rv where rv.follow_up_id=f.id and rv.state='planned')) order by f.created_at,f.id)
 from public.work_follow_ups f join public.app_users owner on owner.id=f.owner_id where f.work_item_id=w.id),'[]'::jsonb)) order by w.created_at,w.id)
 from public.work_items w left join public.app_users u on u.id=w.responsible_lead where w.job_id=p_job_id),'[]'::jsonb);
end; $$;

notify pgrst,'reload schema';
commit;
