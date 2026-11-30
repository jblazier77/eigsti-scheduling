-- PREPARED ONLY. Translate deterministic Closet conflicts at the API boundary.
-- Do not edit/reapply 0026. private.change_closet and its CAS/locks stay intact.
begin;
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
commit;
