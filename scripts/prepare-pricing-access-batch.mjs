import {readFileSync,writeFileSync} from 'node:fs';
const name='0029_pricing_cost_access';
const ddl=readFileSync('database/migrations/'+name+'.sql','utf8');
const checks=readFileSync('database/tests/'+name+'.test.sql','utf8');
const count=(checks.match(/insert into pg_temp\.eigsti_cost_checks values\(/g)||[]).length-1+(checks.match(/select pg_temp\.expect_cost_error\(/g)||[]).length;
if(count<30||!ddl.startsWith('-- PR01'))throw Error('Unexpected pricing cost sources');
const snapshot=`
create temporary table eigsti_cost_baseline(relation_name text primary key,fingerprint text not null) on commit drop;
do $snapshot$ declare r record;digest text;begin
 for r in select c.oid,c.oid::regclass::text as name from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private','auth','storage') and c.relkind='r' order by c.oid loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.name) into digest;
  insert into pg_temp.eigsti_cost_baseline values(r.name,digest);
 end loop;
end;$snapshot$;
`;
const verify=`
do $unchanged$ declare r record;digest text;begin
 for r in select * from pg_temp.eigsti_cost_baseline loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,''[]'')) from %s x',r.relation_name) into digest;
  if digest is distinct from r.fingerprint then raise exception 'Existing rows changed; release stopped';end if;
 end loop;
end;$unchanged$;
`;
const fixture=checks.replace(/^begin;\r?\n/m,'').replace(/rollback;\s*$/,'');
writeFileSync('database/batches/'+name+'.sql',
 '-- Stop the local preview before running. Recovery Test first; no application fixtures survive.\n'+
 ddl.replace(/^begin;\r?\n/m,'begin;\nset transaction isolation level repeatable read;\n').replace(/commit;\s*$/,'')+
 snapshot+'\nsavepoint pricing_cost_checks;\n'+fixture+
 `\ndo $count$ begin if (select count(*) from pg_temp.eigsti_cost_checks)<>${count} then raise exception 'Missing pricing cost checks';end if;end;$count$;\n`+
 'rollback to savepoint pricing_cost_checks;\nrelease savepoint pricing_cost_checks;\n'+verify+
 `commit;\nselect ${count}::integer as checks,0::integer as failed,true as existing_rows_unchanged,'0029 applied; synthetic fixtures removed'::text as result;\n`);
console.log('Prepared 0029 guarded batch with '+count+' checks. No database connection attempted.');
