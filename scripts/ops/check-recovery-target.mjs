// Read-only recovery-target probe. Password arrives via stdin, never argv or disk.
import {existsSync,promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runTool} from './backup-core.mjs';
import {safeFailure} from './failures.mjs';

export const RECOVERY_REF='ufmcvbbfnbpbcwiypued';
export const SOURCE_REF='vglhojtrccygjgupxsrd';
const HOST='aws-0-us-east-1.pooler.supabase.com';
export function recoveryEnvironment(env,password,ref=RECOVERY_REF){
 if(ref!==RECOVERY_REF||ref===SOURCE_REF)throw Error('RECOVERY_TARGET_MISMATCH');
 if(env.VERCEL||env.NEXT_RUNTIME)throw Error('RECOVERY_OPERATOR_ONLY');
 if(!password||password.length>1024||/[\x00-\x1f\x7f]/.test(password))throw Error('RECOVERY_INPUT_INVALID');
 // Explicitly override connection/session settings inherited from source tooling.
 const pg={...env,PGHOST:HOST,PGPORT:'5432',PGUSER:'postgres.'+ref,
  PGPASSWORD:password,PGDATABASE:'postgres',
  PGSSLMODE:'verify-full',PGCONNECT_TIMEOUT:'15',PGAPPNAME:'eigsti-recovery-read-only',
  // Poolers may reject startup options; apply timeouts inside the transaction.
  PGOPTIONS:'',
  PGSSLROOTCERT:env.EIGSTI_DB_ROOT_CERT||env.PGSSLROOTCERT||''};
 // libpq treats an explicitly empty PGSERVICEFILE as a file to open, not unset.
 for(const key of ['PGSERVICE','PGSERVICEFILE','PGHOSTADDR'])delete pg[key];
 if(!pg.PGSSLROOTCERT)delete pg.PGSSLROOTCERT;
 return pg;
}
export const RECOVERY_QUERY=`begin transaction read only;
set local statement_timeout='15s';
set local lock_timeout='3s';
select jsonb_build_object(
 'server_version',current_setting('server_version'),
 'server_major',current_setting('server_version_num')::integer/10000,
 'transaction_read_only',current_setting('transaction_read_only')='on',
 'public_tables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')),
 'private_schema_present',exists(select 1 from pg_namespace where nspname='private'),
 'auth_users',(select count(*) from auth.users),
 'storage_buckets',(select count(*) from storage.buckets),
 'storage_objects',(select count(*) from storage.objects),
 'employee_role_present',exists(select 1 from pg_roles where rolname='authenticated'),
 'service_role_present',exists(select 1 from pg_roles where rolname='service_role'),
 'extensions',(select jsonb_object_agg(extname,extversion) from pg_extension)
)::text;
rollback;`;
export async function checkRecoveryTarget(env,password,run=runTool){
 const pg=recoveryEnvironment(env,password);
 const output=await run(env.EIGSTI_PSQL||'psql',['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--command',RECOVERY_QUERY],pg);
 const line=output.split(/\r?\n/).find(value=>value.trim().startsWith('{'));
 if(!line)throw Error('RECOVERY_RESULT_INVALID');
 const result=JSON.parse(line);
 if(result.transaction_read_only!==true)throw Error('RECOVERY_RESULT_INVALID');
 return {project_ref:RECOVERY_REF,read_only:true,...result,
  compatible_major:result.server_major===17,
  empty_application_target:result.public_tables===0&&!result.private_schema_present&&result.auth_users===0&&result.storage_buckets===0&&result.storage_objects===0,
  database_changed:false,database_restore_verified:false};
}
export async function inspectRecoveryTarget(env,password,{run=runTool,makeDirectory=()=>fs.mkdtemp(join(tmpdir(),'eigsti-recovery-schema-'))}={}){
 const report=await checkRecoveryTarget(env,password,run);
 if(!report.compatible_major||!report.empty_application_target)throw Error('RECOVERY_TARGET_NOT_EMPTY_OR_COMPATIBLE');
 const directory=await makeDirectory();
 const schema=join(directory,'target-managed-schema.sql');
 await run(env.EIGSTI_PG_DUMP||'pg_dump',['--schema-only','--schema=auth','--schema=storage','--no-owner','--no-privileges','--no-password','--file='+schema],recoveryEnvironment(env,password));
 return {...report,target_schema_exported:true,schema_file:schema,contains_row_data:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>16384)throw Error('RECOVERY_INPUT_INVALID');}
  const password=decodeURIComponent(encoded.replace(/\r?\n$/,''));
  if(process.argv.slice(2).some(arg=>arg!=='--inspect-schema'))throw Error('RECOVERY_INPUT_INVALID');
  const report=process.argv.includes('--inspect-schema')?await inspectRecoveryTarget(process.env,password):await checkRecoveryTarget(process.env,password);
  console.log(JSON.stringify(report,null,2));
  if(!report.compatible_major||!report.empty_application_target)process.exitCode=1;
 }catch(error){console.error(safeFailure(error)+' Recovery target check stopped; no database changes were attempted.');process.exitCode=1;}
}
