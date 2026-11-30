-- PR01: PM-only costs and original sheets, safe relative ranks for other existing readers.
-- Add stored search text using exactly the prior normalization rules. No source prices rewritten.
begin;
do $preflight$ begin
 if to_regclass('public.job_list_summary') is null or to_regprocedure('public.search_vendor_prices(text)') is null then raise exception 'Requires Scheduling 0028 and pricing 0024';end if;
 if exists(select 1 from pg_policy where polname='price_items_pm_cost_boundary' and polrelid='public.vendor_price_items'::regclass) or exists(select 1 from information_schema.columns where table_schema='public' and table_name='vendor_price_items' and column_name='search_text') then raise exception '0029 already present or partial; inspect before continuing';end if;
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='public.search_vendor_prices(text)'::regprocedure) is distinct from '540dd1c1fbb0ebff4da21b6c609c1177' or
    (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='private.pricing_writer()'::regprocedure) is distinct from '10218a738a3c61aac47be395fb5d6f62' then raise exception 'Pricing functions differ from audited sources';end if;
 if exists(select 1 from pg_class where oid in ('public.vendor_price_items'::regclass,'public.vendor_price_lists'::regclass) and not relrowsecurity) then raise exception 'Pricing RLS must remain enabled';end if;
 if not exists(select 1 from storage.buckets where id='vendor-price-sheets' and not public) then raise exception 'Private pricing bucket required';end if;
end;$preflight$;
alter table public.vendor_price_items add column search_text text generated always as (private.pricing_normalize(description||' '||comparison||' '||sku)) stored;
create or replace function private.pricing_writer() returns boolean language sql stable security definer set search_path='' as $$select private.has_role('pm');$$;
-- Restrictive policies prevent another permissive SELECT policy from exposing costs.
create policy price_items_pm_cost_boundary on public.vendor_price_items as restrictive for select to authenticated using(private.pricing_writer());
create policy price_lists_pm_cost_boundary on public.vendor_price_lists as restrictive for select to authenticated using(private.pricing_writer());
create policy vendor_price_pm_read_boundary on storage.objects as restrictive for select to authenticated using(bucket_id<>'vendor-price-sheets' or private.pricing_writer());
create policy vendor_price_anon_read_boundary on storage.objects as restrictive for select to anon using(bucket_id<>'vendor-price-sheets');
create or replace function public.search_vendor_prices(p_query text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text;tokens text[];result jsonb;total integer;can_see_costs boolean:=private.has_role('pm');
begin
 if not private.pricing_reader() then raise exception using errcode='42501',message='PM or lead required';end if;
 if p_query is null or length(p_query)>200 then raise exception using errcode='22023',message='Search is too long';end if;q:=private.pricing_normalize(p_query);tokens:=regexp_split_to_array(q,'[[:space:]]+');
 with matches as(select i.*,l.vendor_id,l.catalog,l.effective_on,l.expires_on,l.notes,v.name vendor_name,private.pricing_normalize(i.comparison) match_key,l.effective_on<((now() at time zone 'America/Chicago')::date-90) stale from public.vendor_price_items i join public.vendor_price_lists l on l.id=i.list_id join public.subcontractors v on v.id=l.vendor_id where l.status='published' and l.effective_on<=(now() at time zone 'America/Chicago')::date and (l.expires_on is null or l.expires_on>=(now() at time zone 'America/Chicago')::date) and v.archived_at is null and 'vendor'=any(v.contact_types) and not exists(select 1 from unnest(tokens) token where token<>'' and position(token in i.search_text)=0)),ranked as(select m.*,min(price) over(partition by match_key,unit,quantity) lowest,dense_rank() over(partition by match_key,unit,quantity order by price) price_rank,price=min(price) over(partition by match_key,unit,quantity) is_lowest from matches m),limited as(select * from ranked order by match_key,unit,quantity,price,vendor_name,list_id,line_no limit 100)
 select jsonb_build_object('items',coalesce((select jsonb_agg(case when can_see_costs then jsonb_build_object(
 'list_id',x.list_id,'vendor_id',x.vendor_id,'vendor_name',x.vendor_name,'description',x.description,'sku',x.sku,'comparison',x.comparison,'unit',x.unit,'quantity',x.quantity,'price',x.price,'lowest',x.lowest,'source',x.source,'catalog',x.catalog,'notes',x.notes,'effective_on',x.effective_on,'expires_on',x.expires_on,'stale',x.stale,'price_rank',x.price_rank,'is_lowest',x.is_lowest)
 else jsonb_build_object('list_id',x.list_id,'vendor_id',x.vendor_id,'vendor_name',x.vendor_name,'comparison',x.comparison,'unit',x.unit,'quantity',x.quantity,'effective_on',x.effective_on,'expires_on',x.expires_on,'stale',x.stale,'price_rank',x.price_rank,'is_lowest',x.is_lowest) end order by x.match_key,x.unit,x.quantity,x.price,x.vendor_name,x.list_id,x.line_no) from limited x),'[]'::jsonb),'total',(select count(*) from matches)) into result;return result;
end;$$;
notify pgrst,'reload schema';
commit;
