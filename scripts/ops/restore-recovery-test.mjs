// One-backup recovery drill, fixed to the disposable Recovery Test project.
// Never imports into Scheduling. Provider schemas stay installed and intact.
import {existsSync,promises as fs} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {hashFile} from './archive.mjs';
import {runTool} from './backup-core.mjs';
import {safeFailure,operationError} from './failures.mjs';
import {checkRecoveryTarget,recoveryEnvironment,RECOVERY_REF,SOURCE_REF} from './check-recovery-target.mjs';

export const BACKUP_RUN='2026-11-01T21-41-25-465Z-9418a5ab-f8fc-4c56-be96-9356f7a96a84';
const DUMP_HASH='d1578587ca0d56d8bfbdb166fcc994e3959aa7728468aafea1ac5d0df1687f2d';
const POLICIES=new Set(['eigsti_file_anon_boundary','eigsti_file_insert','eigsti_file_insert_boundary','eigsti_file_no_delete','eigsti_file_no_overwrite','eigsti_file_read','eigsti_file_read_boundary','vendor_price_storage_read','vendor_price_storage_upload']);
const ALLOWED_AUTH_ROWS=new Set(['users','identities','sessions','refresh_tokens','mfa_amr_claims','audit_log_entries']);
const sha=value=>createHash('sha256').update(value).digest('hex');
const normalize=value=>value.replace(/\r\n/g,'\n');
export function copyInventory(sql){
 const result={};
 for(const match of normalize(sql).matchAll(/^COPY ([a-z_][a-z_0-9]*)\.([a-z_][a-z_0-9]*) \(([^\n]+)\) FROM stdin;\n([\s\S]*?)^\\\.\n/gm)){
  const name=match[1]+'.'+match[2],rows=match[4]?match[4].slice(0,-1).split('\n'):[];
  if(Object.hasOwn(result,name))throw Error('RECOVERY_DUPLICATE_TABLE');
  result[name]={columns:match[3],count:rows.length,hash:sha(rows.sort().join('\n'))};
 }
 if(!Object.keys(result).length)throw Error('RECOVERY_COPY_FORMAT');
 return result;
}
export function compareManagedTables(source,target){
 const parse=text=>new Map([...normalize(text).matchAll(/^CREATE TABLE ([a-z_][a-z_0-9]*\.[a-z_][a-z_0-9]*) \(\n([\s\S]*?)\n\);/gm)].map(m=>[m[1],m[2]]));
 const a=parse(source),b=parse(target);if(a.size!==35||b.size!==35)throw Error('RECOVERY_MANAGED_TABLE_COUNT');
 const strip=body=>body.replace(/^    CONSTRAINT buckets_versioning_dark_check CHECK \(\(versioning_status = 'DISABLED'::text\)\),\n/m,'');
 for(const [name,body] of a){if(!b.has(name)||(name==='storage.buckets'?strip(body)!==strip(b.get(name)):body!==b.get(name)))throw Error('RECOVERY_MANAGED_SCHEMA_MISMATCH');}
 return {tables_compared:a.size,auth_tables_match:true,storage_difference:'source-only DISABLED versioning constraint; provider schema retained'};
}
export function selectRecoveryToc(toc){
 const selected=[],policies=new Set();let privateSchema=0;
 for(const line of toc.split(/\r?\n/)){
  if(!line||line.startsWith(';'))continue;
  const m=line.match(/^(\d+); \d+ \d+ (.*?) (auth|storage|public|private|-|extensions|graphql|graphql_public|pgbouncer|realtime|vault|pg_catalog) (.*) (\S*)$/);
  if(!m)throw Error('RECOVERY_TOC_FORMAT');
  const [,id,type,schema,name]=m;let keep=false;
  if(type==='SCHEMA'&&schema==='-'&&name==='private'){privateSchema++;keep=true;}
  else if(type==='ACL'&&schema==='-'&&name==='SCHEMA private')keep=true;
  else if(['public','private'].includes(schema)&&type!=='DEFAULT ACL')keep=true;
  else if(schema==='auth'&&type==='TABLE DATA'&&name!=='schema_migrations')keep=true;
  else if(schema==='auth'&&type==='SEQUENCE SET'&&name==='refresh_tokens_id_seq')keep=true;
  else if(schema==='storage'&&type==='POLICY'){
   const [table,policy]=name.split(' ');if(table!=='objects'||!POLICIES.has(policy))throw Error('RECOVERY_UNKNOWN_STORAGE_POLICY');
   policies.add(policy);keep=true;
  }
  if(keep)selected.push(line);
 }
 if(privateSchema!==1||policies.size!==POLICIES.size||selected.length<100)throw Error('RECOVERY_TOC_INCOMPLETE');
 return selected.join('\n')+'\n';
}
function expectedTables(inventory){
 return Object.fromEntries(Object.entries(inventory).filter(([name])=>name.startsWith('public.')||name.startsWith('private.')||(name.startsWith('auth.')&&name!=='auth.schema_migrations')));
}
export function assertSameData(expected,actual){
 for(const [name,entry] of Object.entries(expected)){
  if(!actual[name]||entry.columns!==actual[name].columns||entry.count!==actual[name].count||entry.hash!==actual[name].hash)throw Error('RECOVERY_DATA_MISMATCH');
 }
 const unexpected=Object.entries(actual).filter(([name,entry])=>!Object.hasOwn(expected,name)&&entry.count>0&&name!=='auth.schema_migrations');
 if(unexpected.length)throw Error('RECOVERY_UNEXPECTED_ROWS');
 return {tables_verified:Object.keys(expected).length,rows_verified:Object.values(expected).reduce((sum,t)=>sum+t.count,0),table_data_hashes_match:true};
}
export function guardSql(tables){
 const auth=Object.keys(tables).filter(n=>n.startsWith('auth.'));
 return `SET LOCAL statement_timeout='60s';
SET LOCAL lock_timeout='10s';
SELECT pg_advisory_xact_lock(hashtextextended('eigsti:recovery:${RECOVERY_REF}',0));
DO $guard$ BEGIN
 IF current_setting('server_version_num')::integer/10000<>17
 OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='private')
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p'))
 OR EXISTS(SELECT 1 FROM storage.buckets) OR EXISTS(SELECT 1 FROM storage.objects)
 ${auth.map(n=>'OR EXISTS(SELECT 1 FROM '+n+')').join('\n ')}
 THEN RAISE EXCEPTION 'RECOVERY_TARGET_NOT_EMPTY'; END IF;
END $guard$;
-- Remove inherited API defaults before creating application objects. Explicit
-- source object ACLs in restore.sql reapply the recorded access rules.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC,anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon,authenticated,service_role;
GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
SET LOCAL session_replication_role=replica;
`;
}
export function validationSql(tables){
 const checks=Object.entries(tables).map(([name,t])=>`IF (SELECT count(*) FROM ${name})<>${t.count} THEN RAISE EXCEPTION 'RECOVERY_COUNT_MISMATCH'; END IF;`).join('\n');
 return `SET LOCAL session_replication_role=origin;
DO $verify$ BEGIN
${checks}
IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p') AND NOT c.relrowsecurity)
THEN RAISE EXCEPTION 'RECOVERY_RLS_MISSING'; END IF;
IF has_table_privilege('authenticated','public.jobs','INSERT') OR has_table_privilege('authenticated','public.jobs','UPDATE') OR has_table_privilege('authenticated','public.jobs','DELETE')
THEN RAISE EXCEPTION 'RECOVERY_DIRECT_JOB_WRITES'; END IF;
IF EXISTS(SELECT 1 FROM auth.identities i LEFT JOIN auth.users u ON u.id=i.user_id WHERE u.id IS NULL)
THEN RAISE EXCEPTION 'RECOVERY_IDENTITY_ORPHAN'; END IF;
END $verify$;
NOTIFY pgrst,'reload schema';
`;
}
export async function prepareRecovery(env,extracted,targetSchema,{run=runTool}={}){
 const folder=await fs.realpath(resolve(extracted));
 const manifest=JSON.parse(await fs.readFile(join(folder,'manifest.json'),'utf8'));
 if(manifest.project_ref!==SOURCE_REF||manifest.run_id!==BACKUP_RUN||manifest.postgres_major!==17)throw Error('RECOVERY_BACKUP_MISMATCH');
 const dump=join(folder,'database.dump');if(await hashFile(dump)!==DUMP_HASH)throw Error('RECOVERY_DUMP_HASH_MISMATCH');
 const directory=await fs.mkdtemp(join(folder,'restore-plan-'));
 const tool=env.EIGSTI_PG_RESTORE||'pg_restore';
 // Local archive extraction needs no database credentials at all.
 const localEnv={...env};for(const key of Object.keys(localEnv)){if(key.startsWith('PG')||/PASSWORD|PASSPHRASE|STORAGE_KEY|DB_URL|ADMIN_KEY/.test(key))delete localEnv[key];}
 const sourceSchema=join(directory,'source-managed-schema.sql'),sourceData=join(directory,'source-data.sql');
 await run(tool,['--schema-only','--no-owner','--no-privileges','--schema=auth','--schema=storage','--file='+sourceSchema,dump],localEnv);
 const comparison=compareManagedTables(await fs.readFile(sourceSchema,'utf8'),await fs.readFile(targetSchema,'utf8'));
 await run(tool,['--data-only','--no-owner','--no-privileges','--file='+sourceData,dump],localEnv);
 const inventory=copyInventory(await fs.readFile(sourceData,'utf8'));
 for(const [name,t] of Object.entries(inventory)){
  if(name==='vault.secrets'&&t.count||name.startsWith('auth.')&&name!=='auth.schema_migrations'&&!ALLOWED_AUTH_ROWS.has(name.slice(5))&&t.count)throw Error('RECOVERY_ENCRYPTED_OR_UNSUPPORTED_AUTH_DATA');
 }
 for(const [name,count] of Object.entries({jobs:15,work_items:23,app_users:10}))if(inventory['public.'+name]?.count!==count)throw Error('RECOVERY_SNAPSHOT_COUNT_MISMATCH');
 if(inventory['auth.users']?.count!==10||inventory['storage.buckets']?.count!==2||inventory['storage.objects']?.count!==2)throw Error('RECOVERY_SNAPSHOT_COUNT_MISMATCH');
 const tables=expectedTables(inventory),toc=await run(tool,['--list',dump],localEnv);
 const list=join(directory,'restore.list');await fs.writeFile(list,selectRecoveryToc(toc),{flag:'wx',mode:0o600});
 const sql=join(directory,'restore.sql');await run(tool,['--no-owner','--use-list='+list,'--file='+sql,dump],localEnv);
 const restoreText=await fs.readFile(sql,'utf8');
 await fs.writeFile(sql,restoreText.replace(/^SET statement_timeout = 0;$/m,"SET LOCAL statement_timeout = '60s';").replace(/^SET lock_timeout = 0;$/m,"SET LOCAL lock_timeout = '10s';"),{mode:0o600});
 const guard=join(directory,'guard.sql'),validation=join(directory,'validation.sql');
 await fs.writeFile(guard,guardSql(tables),{flag:'wx',mode:0o600});
 await fs.writeFile(validation,validationSql(tables),{flag:'wx',mode:0o600});
 const plan={format:1,target_ref:RECOVERY_REF,source_ref:SOURCE_REF,backup_run:BACKUP_RUN,dump_hash:DUMP_HASH,directory,comparison,tables,
  expected_counts:{jobs:15,work:23,profiles:10,auth_users:10},storage_objects_pending:2,
  files:[guard,sql,validation].map(path=>({path})),database_changed:false};
 for(const file of plan.files)file.sha256=await hashFile(file.path);
 await fs.writeFile(join(directory,'plan.json'),JSON.stringify(plan,null,2),{flag:'wx',mode:0o600});
 return plan;
}
export async function runRecovery(env,password,planPath,mode,{run=runTool}={}){
 if(!['apply','verify'].includes(mode))throw Error('RECOVERY_MODE_INVALID');
 const plan=JSON.parse(await fs.readFile(planPath,'utf8'));
 if(plan.target_ref!==RECOVERY_REF||plan.source_ref!==SOURCE_REF||plan.backup_run!==BACKUP_RUN||plan.dump_hash!==DUMP_HASH)throw Error('RECOVERY_PLAN_MISMATCH');
 if(resolve(plan.directory)!==resolve(dirname(planPath))||!Array.isArray(plan.files)||plan.files.length!==3||!plan.tables||!Object.keys(plan.tables).length)throw Error('RECOVERY_PLAN_MISMATCH');
 for(const [index,name] of ['guard.sql','restore.sql','validation.sql'].entries())if(resolve(plan.files[index].path)!==resolve(plan.directory,name))throw Error('RECOVERY_PLAN_MISMATCH');
 for(const [name,entry] of Object.entries(plan.tables))if(!/^(auth|public|private)\.[a-z_][a-z_0-9]*$/.test(name)||!Number.isSafeInteger(entry.count)||entry.count<0||!/^[a-f0-9]{64}$/.test(entry.hash)||typeof entry.columns!=='string')throw Error('RECOVERY_PLAN_MISMATCH');
 const pg=recoveryEnvironment(env,password);
 for(const file of plan.files)if(await hashFile(file.path)!==file.sha256)throw Error('RECOVERY_PLAN_FILE_CHANGED');
 if(mode==='apply'){
  const target=await checkRecoveryTarget(env,password,run);
  if(!target.compatible_major||!target.empty_application_target)throw Error('RECOVERY_TARGET_NOT_EMPTY_OR_COMPATIBLE');
  // Refresh provider schema immediately before writes. Table layouts must match.
  const schema=join(plan.directory,'target-before-restore.sql');
  await run(env.EIGSTI_PG_DUMP||'pg_dump',['--schema-only','--schema=auth','--schema=storage','--no-owner','--no-privileges','--no-password','--file='+schema],pg);
  compareManagedTables(await fs.readFile(join(plan.directory,'source-managed-schema.sql'),'utf8'),await fs.readFile(schema,'utf8'));
  console.log('Recovery: restoring accounts, Scheduling data and access rules into Recovery Test only...');
  await run(env.EIGSTI_PSQL||'psql',['--no-psqlrc','--no-password','--quiet','--single-transaction','--set','ON_ERROR_STOP=1',...plan.files.flatMap(file=>['--file',file.path])],pg);
 }
 // Exact per-table COPY values, independent of physical row ordering. Private
 // data stays on disk locally; only counts and hashes leave this function.
 const targetData=join(plan.directory,'target-data-'+Date.now()+'.sql');
 await run(env.EIGSTI_PG_DUMP||'pg_dump',['--data-only','--schema=public','--schema=private','--schema=auth','--no-owner','--no-privileges','--no-password','--file='+targetData],pg);
 const verification=assertSameData(plan.tables,copyInventory(await fs.readFile(targetData,'utf8')));
 const report={target_ref:RECOVERY_REF,backup_run:BACKUP_RUN,...plan.expected_counts,...verification,
  database_rows_restored:true,source_database_changed:false,storage_objects_pending:2,
  sign_in_verified:false,database_restore_verified:false,
  note:'Database row hashes match. Private file recovery and restored sign-in still pending.'};
 await fs.writeFile(join(plan.directory,'database-result.json'),JSON.stringify(report,null,2),{mode:0o600});
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let mode='';
 try{
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  const args=process.argv.slice(2);mode=args[0];
  if(mode==='--prepare'&&args.length===3){
   const plan=await prepareRecovery(process.env,args[1],args[2]);
   console.log(JSON.stringify({target_ref:plan.target_ref,backup_run:plan.backup_run,plan_file:join(plan.directory,'plan.json'),...plan.comparison,...plan.expected_counts,storage_objects_pending:2,database_changed:false},null,2));
  }else if(['--apply','--verify'].includes(mode)&&args.length===2){
   let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>16384)throw Error('RECOVERY_INPUT_INVALID');}
   console.log(JSON.stringify(await runRecovery(process.env,decodeURIComponent(encoded.replace(/\r?\n$/,'')),args[1],mode.slice(2)),null,2));
  }else throw Error('RECOVERY_ARGUMENTS_INVALID');
 }catch(error){
  console.error(safeFailure(error?.code?error:operationError(error?.message))+' Recovery drill stopped. '+(mode==='--apply'?'The transaction may have committed if the response was lost; use --verify to inspect before any retry. Do not reset either database.':'No restore was requested by this command.'));
  process.exitCode=1;
 }
}
