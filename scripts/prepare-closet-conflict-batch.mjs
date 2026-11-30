import {readFileSync,writeFileSync} from 'node:fs';
const name='0027_closet_api_conflicts';
const ddl=readFileSync('database/migrations/'+name+'.sql','utf8');
let checks=readFileSync('database/tests/0026_closet_designs.test.sql','utf8');
// Reuse the original full rollback-only employee/lifecycle/import fixtures.
// Only the public RPC's deterministic conflict code changes in 0027.
checks=checks.replaceAll("'40001'","'PT409'");
const extra=`
insert into closet_checks values('Final API conflict is non-retryable',pg_temp.closet_throws($q$select public.finalize_closet_design('dd260000-0000-4000-8000-000000000001','dd260000-0000-4000-8000-000000000020','dd260000-0000-4000-8001-000000000090',0,'Synthetic stale Final')$q$,'PT409'));
insert into closet_checks values('Private CAS implementation is unchanged',(select definition_hash=md5(pg_get_functiondef('private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)'::regprocedure)) from closet_api_baseline));
insert into closet_checks values('Final remains service-role-only',has_function_privilege('service_role','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute') and not has_function_privilege('authenticated','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute') and not has_function_privilege('anon','public.finalize_closet_design(uuid,uuid,uuid,integer,text)','execute'));
insert into closet_checks values('Employee save grants remain narrow',has_function_privilege('authenticated','public.save_closet_design(uuid,uuid,integer,text,jsonb)','execute') and not has_function_privilege('anon','public.save_closet_design(uuid,uuid,integer,text,jsonb)','execute'));
`;
checks=checks.replace('select label,passed from closet_checks order by label;',extra+'\nselect label,passed from closet_checks order by label;').replace('from closet_checks)<>58','from closet_checks)<>62');
const count=(checks.match(/insert into closet_checks values\(/g)||[]).length;
if(count!==62||!checks.includes('from closet_checks)<>62'))throw Error('Incomplete API conflict checks');
const baseline="create temp table closet_api_baseline on commit drop as select md5(pg_get_functiondef('private.change_closet(uuid,uuid,uuid,integer,text,jsonb,boolean)'::regprocedure)) as definition_hash;\n";
const transaction=ddl.replace(/^begin;\r?\n/m,'').replace(/commit;\s*$/,'');
const fixture=checks.replace(/^begin;\r?\n/m,'').replace(/rollback;\s*$/,'');
writeFileSync('database/batches/'+name+'.sql','-- Recovery Test first. Single transaction; fixtures roll back before DDL commit.\nbegin;\nset local lock_timeout=\'5s\';\nset local statement_timeout=\'60s\';\n'+baseline+transaction+'\nsavepoint closet_checks;\n'+fixture+'\nrollback to savepoint closet_checks;\nrelease savepoint closet_checks;\ncommit;\nselect 62::integer as checks,0::integer as failed,\'0027 applied; synthetic fixtures removed\'::text as result;\n');
console.log('Prepared 0027: '+count+' checks. NOT applied.');
