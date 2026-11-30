-- Stop the local preview before running. Recovery Test first; no application fixtures survive.
-- PR01: PM-only costs and original sheets, safe relative ranks for other existing readers.
-- Add stored search text using exactly the prior normalization rules. No source prices rewritten.
begin;
set transaction isolation level repeatable read;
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

create temporary table eigsti_cost_baseline(relation_name text primary key,fingerprint text not null) on commit drop;
do $snapshot$ declare r record;digest text;begin
 for r in select c.oid,c.oid::regclass::text as name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','auth','storage') and c.relkind='r' order by c.oid loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.name) into digest;
  insert into pg_temp.eigsti_cost_baseline values(r.name,digest);
 end loop;
end;$snapshot$;

savepoint pricing_cost_checks;
-- Isolated Recovery Test only. Every synthetic row and write rolls back.
create temporary table eigsti_cost_checks(label text primary key,passed boolean not null) on commit drop;
create temporary table eigsti_cost_ids(label text primary key,id uuid not null) on commit drop;
grant select,insert on pg_temp.eigsti_cost_checks,pg_temp.eigsti_cost_ids to authenticated,anon;
create function pg_temp.expect_cost_error(command text,expected text,label text) returns void language plpgsql as $test$
declare observed text:='none';begin
 begin execute command;exception when others then observed:=sqlstate;end;
 insert into pg_temp.eigsti_cost_checks values(label,observed=expected);
end;$test$;
insert into auth.users(id,email) values
('ed290000-0000-4000-8000-000000000001','cost-pm@example.invalid'),
('ed290000-0000-4000-8000-000000000002','cost-lead@example.invalid'),
('ed290000-0000-4000-8000-000000000003','cost-admin@example.invalid'),
('ed290000-0000-4000-8000-000000000004','cost-helper@example.invalid');
insert into public.app_users(id,display_name,roles,active) values
('ed290000-0000-4000-8000-000000000001','SYNTHETIC Cost PM',array['pm'],true),
('ed290000-0000-4000-8000-000000000002','SYNTHETIC Cost Lead',array['lead'],true),
('ed290000-0000-4000-8000-000000000003','SYNTHETIC Cost Admin',array['admin'],true),
('ed290000-0000-4000-8000-000000000004','SYNTHETIC Cost Helper',array['helper'],true);
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000001',true);
insert into pg_temp.eigsti_cost_ids values
('vendor_a',(public.save_subcontractor(null,'ed290000-0000-4000-8000-000000000011','{"name":"SYNTHETIC Cost Vendor A","phone":"","email":"","trades":[],"contact_types":["vendor"]}')->>'id')::uuid),
('vendor_b',(public.save_subcontractor(null,'ed290000-0000-4000-8000-000000000012','{"name":"SYNTHETIC Cost Vendor B","phone":"","email":"","trades":[],"contact_types":["vendor"]}')->>'id')::uuid),
('vendor_c',(public.save_subcontractor(null,'ed290000-0000-4000-8000-000000000013','{"name":"SYNTHETIC Cost Vendor C","phone":"","email":"","trades":[],"contact_types":["vendor"]}')->>'id')::uuid);
create function pg_temp.cost_sheet(v uuid,r uuid) returns uuid language sql as $sheet$
 select (public.begin_vendor_price_list(r,v,'SYNTHETIC Perf',(now() at time zone 'America/Chicago')::date,null,'PRIVATE NOTE $777.77','SYNTHETIC private $888.88.pdf','application/pdf',12)->>'id')::uuid;
$sheet$;
insert into pg_temp.eigsti_cost_ids values
('list_a',pg_temp.cost_sheet((select id from pg_temp.eigsti_cost_ids where label='vendor_a'),'ed290000-0000-4000-8000-000000000021')),
('list_b',pg_temp.cost_sheet((select id from pg_temp.eigsti_cost_ids where label='vendor_b'),'ed290000-0000-4000-8000-000000000022')),
('list_c',pg_temp.cost_sheet((select id from pg_temp.eigsti_cost_ids where label='vendor_c'),'ed290000-0000-4000-8000-000000000023'));
insert into storage.objects(bucket_id,name,metadata) select 'vendor-price-sheets',l.object_path,'{"size":12,"mimetype":"application/pdf"}'::jsonb from public.vendor_price_lists l where l.id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%');
create function pg_temp.cost_row(p numeric,u text default 'each',qty numeric default 1) returns jsonb language sql as $row$
 select jsonb_build_object('description','SYNTHETIC PERF wood','sku','PERFSKU','comparison','SYNTHETIC PERF identical wood','unit',u,'quantity',qty,'price',p,'source','PRIVATE source $999.99','confirmed',true);
$row$;
set local role authenticated;
select public.finish_vendor_price_list(id) from pg_temp.eigsti_cost_ids where label like 'list_%';
select public.save_vendor_price_rows((select id from pg_temp.eigsti_cost_ids where label='list_a'),'ed290000-0000-4000-8000-000000000031',1,jsonb_build_array(pg_temp.cost_row(10),pg_temp.cost_row(5,'box')),true);
select public.save_vendor_price_rows((select id from pg_temp.eigsti_cost_ids where label='list_b'),'ed290000-0000-4000-8000-000000000032',1,jsonb_build_array(pg_temp.cost_row(10),pg_temp.cost_row(1,'each',2)),true);
select public.save_vendor_price_rows((select id from pg_temp.eigsti_cost_ids where label='list_c'),'ed290000-0000-4000-8000-000000000033',1,jsonb_build_array(pg_temp.cost_row(20)),true);
insert into pg_temp.eigsti_cost_checks values('PM search returns all fixture matches',(public.search_vendor_prices('synthetic perf')->>'total')::integer=5);
insert into pg_temp.eigsti_cost_checks values('PM gets numeric cost and minimum',not exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where not(r?'price' and r?'lowest')));
insert into pg_temp.eigsti_cost_checks values('Both tied lowest options marked',(select count(*)=2 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where r->>'unit'='each' and (r->>'quantity')::numeric=1 and (r->>'is_lowest')::boolean and (r->>'price_rank')::integer=1));
insert into pg_temp.eigsti_cost_checks values('More expensive comparable option ranks second',exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where (r->>'price')::numeric=20 and (r->>'price_rank')::integer=2 and not(r->>'is_lowest')::boolean));
insert into pg_temp.eigsti_cost_checks values('Different quantity ranks independently',exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where (r->>'quantity')::numeric=2 and (r->>'price_rank')::integer=1));
insert into pg_temp.eigsti_cost_checks values('Different selling unit ranks independently',exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where r->>'unit'='box' and (r->>'price_rank')::integer=1));
insert into pg_temp.eigsti_cost_checks values('Comparable rows are cheapest first',(select array_agg((r->>'price')::numeric order by n)=array[10,10,20]::numeric[] from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') with ordinality x(r,n) where r->>'unit'='each' and (r->>'quantity')::numeric=1));
insert into pg_temp.eigsti_cost_checks values('PM may read raw rows',(select count(*)=5 from public.vendor_price_items where list_id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%')));
insert into pg_temp.eigsti_cost_checks values('PM may read original metadata',(select count(*)=3 from storage.objects where bucket_id='vendor-price-sheets' and name in(select vendor_id::text||'/'||id::text from public.vendor_price_lists where id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%'))));
insert into pg_temp.eigsti_cost_checks values('Stored search key uses unchanged normalization',not exists(select 1 from public.vendor_price_items where list_id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%') and search_text is distinct from 'synthetic perf wood synthetic perf identical wood perfsku'));
reset role;
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000002',true);
set local role authenticated;
insert into pg_temp.eigsti_cost_checks values('Lead retains ranked search',(public.search_vendor_prices('synthetic perf')->>'total')::integer=5);
insert into pg_temp.eigsti_cost_checks values('Lead response has no monetary or raw-source fields',not exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where r ?| array['price','lowest','notes','source','catalog','description','sku','search_text']));
insert into pg_temp.eigsti_cost_checks values('Lead receives rank and lowest flag',not exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where not(r?'price_rank' and r?'is_lowest')));
insert into pg_temp.eigsti_cost_checks values('Lead raw price rows hidden',(select count(*)=0 from public.vendor_price_items where list_id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%')));
insert into pg_temp.eigsti_cost_checks values('Lead sheet metadata hidden',(select count(*)=0 from public.vendor_price_lists where id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%')));
insert into pg_temp.eigsti_cost_checks values('Lead cannot read original storage metadata',(select count(*)=0 from storage.objects where bucket_id='vendor-price-sheets'));
select pg_temp.expect_cost_error($q$select public.save_vendor_price_rows((select id from pg_temp.eigsti_cost_ids where label='list_a'),'ed290000-0000-4000-8000-000000000041',2,'[]',false)$q$,'42501','Lead cannot mutate price rows');
select pg_temp.expect_cost_error($q$select public.withdraw_vendor_price_list((select id from pg_temp.eigsti_cost_ids where label='list_a'),'ed290000-0000-4000-8000-000000000042')$q$,'42501','Lead cannot withdraw prices');
reset role;
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000003',true);
set local role authenticated;
insert into pg_temp.eigsti_cost_checks values('Admin without PM retains relative ranking',(public.search_vendor_prices('synthetic perf')->>'total')::integer=5);
insert into pg_temp.eigsti_cost_checks values('Admin without PM receives no numeric costs',not exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where r ?| array['price','lowest','notes','source']));
insert into pg_temp.eigsti_cost_checks values('Admin without PM has no raw rows',(select count(*)=0 from public.vendor_price_items where list_id in(select id from pg_temp.eigsti_cost_ids where label like 'list_%')));
insert into pg_temp.eigsti_cost_checks values('Admin without PM cannot read originals',(select count(*)=0 from storage.objects where bucket_id='vendor-price-sheets'));
select pg_temp.expect_cost_error($q$select pg_temp.cost_sheet((select id from pg_temp.eigsti_cost_ids where label='vendor_a'),'ed290000-0000-4000-8000-000000000043')$q$,'42501','Admin without PM cannot create cost-bearing sheets');
select pg_temp.expect_cost_error($q$select public.finish_vendor_price_list((select id from pg_temp.eigsti_cost_ids where label='list_a'))$q$,'42501','Admin without PM cannot finish cost-bearing sheet');
reset role;
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000004',true);
set local role authenticated;
select pg_temp.expect_cost_error($q$select public.search_vendor_prices('synthetic perf')$q$,'42501','Helper pricing search remains denied');
insert into pg_temp.eigsti_cost_checks values('Helper has no raw prices',(select count(*)=0 from public.vendor_price_items));
reset role;
update public.app_users set roles=array['admin','pm'] where id='ed290000-0000-4000-8000-000000000003';
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000003',true);
set local role authenticated;
insert into pg_temp.eigsti_cost_checks values('Admin with PM gets costs',exists(select 1 from jsonb_array_elements(public.search_vendor_prices('synthetic perf')->'items') r where r?'price'));
reset role;
update public.app_users set active=false where id='ed290000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','ed290000-0000-4000-8000-000000000001',true);
set local role authenticated;
select pg_temp.expect_cost_error($q$select public.search_vendor_prices('synthetic perf')$q$,'42501','Inactive PM cannot search');
insert into pg_temp.eigsti_cost_checks values('Inactive PM has no raw prices',(select count(*)=0 from public.vendor_price_items));
reset role;
set local role anon;
select pg_temp.expect_cost_error($q$select public.search_vendor_prices('synthetic perf')$q$,'42501','Anonymous search denied');
reset role;
insert into pg_temp.eigsti_cost_checks values('Price tables keep RLS',not exists(select 1 from pg_class where oid in('public.vendor_price_items'::regclass,'public.vendor_price_lists'::regclass) and not relrowsecurity));
insert into pg_temp.eigsti_cost_checks values('Employee direct price writes remain denied',not has_table_privilege('authenticated','public.vendor_price_items','UPDATE') and not has_table_privilege('authenticated','public.vendor_price_lists','INSERT'));
do $validation$ begin if exists(select 1 from pg_temp.eigsti_cost_checks where not passed) then raise exception 'Pricing access checks failed; transaction must roll back';end if;end;$validation$;
select count(*) as checks,count(*) filter(where not passed) as failed from pg_temp.eigsti_cost_checks;

do $count$ begin if (select count(*) from pg_temp.eigsti_cost_checks)<>32 then raise exception 'Missing pricing cost checks';end if;end;$count$;
rollback to savepoint pricing_cost_checks;
release savepoint pricing_cost_checks;

do $unchanged$ declare r record;digest text;begin
 for r in select * from pg_temp.eigsti_cost_baseline loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.relation_name) into digest;
  if digest is distinct from r.fingerprint then raise exception 'Existing rows changed; release stopped';end if;
 end loop;
end;$unchanged$;
commit;
select 32::integer as checks,0::integer as failed,true as existing_rows_unchanged,'0029 applied; synthetic fixtures removed'::text as result;
