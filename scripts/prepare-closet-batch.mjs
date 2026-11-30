import {readFileSync,writeFileSync} from 'node:fs';
const name='0026_closet_designs',ddl=readFileSync('database/migrations/'+name+'.sql','utf8'),checks=readFileSync('database/tests/'+name+'.test.sql','utf8'),count=(checks.match(/insert into closet_checks values\(/g)||[]).length;
if(count<40||!checks.includes('where passed is distinct from true'))throw Error('Incomplete closet checks');
const guard=`begin;
do $preflight$ begin
 if to_regprocedure('public.remove_job_work(uuid,uuid,uuid,timestamptz)') is null then raise exception 'Requires verified 0025';end if;
 if to_regclass('public.closet_designs') is not null then raise exception '0026 already present; do not rerun';end if;
end;$preflight$;
`;
writeFileSync('database/batches/'+name+'.sql',guard+ddl.replace(/^begin;\r?\n/m,'').replace(/commit;\s*$/,'')+'\nsavepoint closet_checks;\n'+checks.replace(/^begin;\r?\n/m,'').replace(/rollback;\s*$/,'')+'\nrollback to savepoint closet_checks;\nrelease savepoint closet_checks;\ncommit;\nselect '+count+"::integer as checks,0::integer as failed,'0026 applied; synthetic fixtures removed'::text as result;\n");
console.log('Prepared 0026: '+count+' synthetic checks. NOT applied.');
