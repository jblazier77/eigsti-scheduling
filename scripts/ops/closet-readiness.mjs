// Read-only source-database check. No DDL, fixture insertion, import or account changes.
import {existsSync} from 'node:fs';
import {backupConfig,runTool} from './backup-core.mjs';
import {safeFailure} from './failures.mjs';
const EXPECTED='vglhojtrccygjgupxsrd';
const query=`begin transaction read only;
select jsonb_build_object(
 'server_version',current_setting('server_version'),
 'removal_0025_present',to_regprocedure('public.remove_job_work(uuid,uuid,uuid,timestamp with time zone)') is not null,
 'design_0026_present',to_regclass('public.closet_designs') is not null,
 'jobs_rls',coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.jobs')),false),
 'employees_rls',coalesce((select relrowsecurity from pg_class where oid=to_regclass('public.app_users')),false),
 'active_profiles',(select count(*) from public.app_users where active),
 'job_count',(select count(*) from public.jobs),
 'private_buckets',(select count(*) from storage.buckets where id in ('eigsti-job-files','vendor-price-sheets') and not public),
 'direct_employee_job_writes',has_table_privilege('authenticated','public.jobs','INSERT') or has_table_privilege('authenticated','public.jobs','UPDATE') or has_table_privilege('authenticated','public.jobs','DELETE'),
 'role_directory_valid',not exists(select 1 from public.app_users where not roles <@ array['admin','pm','lead','helper']::text[])
)::text;
rollback;`;
try{
 if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
 const config=backupConfig(process.env,process.cwd());if(config.ref!==EXPECTED)throw Error('SOURCE_PROJECT_MISMATCH');
 const output=await runTool(config.psql,['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--command',query],config.pg);
 const line=output.split(/\r?\n/).find(v=>v.trim().startsWith('{'));if(!line)throw Error('READINESS_FORMAT');const result=JSON.parse(line);
 console.log(JSON.stringify({project_ref:EXPECTED,read_only:true,...result,database_changed:false,production_ready:false},null,2));
 if(!result.removal_0025_present||!result.jobs_rls||!result.employees_rls||result.direct_employee_job_writes||!result.role_directory_valid)process.exitCode=1;
}catch(error){console.error(error?.message==='SOURCE_PROJECT_MISMATCH'?'Stopped: the private configuration points to another project. No connection attempted.':safeFailure(error)+' No database changes were attempted.');process.exitCode=1;}
