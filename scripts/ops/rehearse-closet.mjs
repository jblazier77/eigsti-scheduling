// Guarded 0026 rehearsal against Recovery Test only, never the foundation.
import {existsSync,promises as fs} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runTool} from './backup-core.mjs';
import {recoveryEnvironment,RECOVERY_REF} from './check-recovery-target.mjs';
import {BACKUP_RUN,copyInventory,assertSameData} from './restore-recovery-test.mjs';
import {operationError,safeFailure} from './failures.mjs';
export const REHEARSAL_STATE=`begin read only;
set local statement_timeout='15s';
select jsonb_build_object(
 'server_major',current_setting('server_version_num')::integer/10000,
 'removal_0025_present',to_regprocedure('public.remove_job_work(uuid,uuid,uuid,timestamptz)') is not null,
 'design_0026_present',to_regclass('public.closet_designs') is not null,
 'fixture_auth',(select count(*) from auth.users where id::text like 'dd260000-%'),
 'fixture_profiles',(select count(*) from public.app_users where id::text like 'dd260000-%'),
 'fixture_jobs',(select count(*) from public.jobs where id::text like 'dd260000-%')
)::text;
rollback;`;
const POST_STATE=`begin read only;
select jsonb_build_object(
 'designs',(select count(*) from public.closet_designs),
 'versions',(select count(*) from public.closet_design_versions),
 'imports',(select count(*) from private.closet_import_batches),
 'designs_rls',(select relrowsecurity from pg_class where oid='public.closet_designs'::regclass),
 'versions_rls',(select relrowsecurity from pg_class where oid='public.closet_design_versions'::regclass),
 'imports_rls',(select relrowsecurity from pg_class where oid='private.closet_import_batches'::regclass)
)::text;
rollback;`;
const parseJson=output=>{const line=output.split(/\r?\n/).find(v=>v.trim().startsWith('{'));if(!line)throw Error('REHEARSAL_RESULT_INVALID');return JSON.parse(line);};
const queryArgs=query=>['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--command',query];
export function batchFailure(stderr,stdout,sql){
 const error=operationError('REHEARSAL_SQL_FAILED');
 const at=stderr.match(/:(\d+):\s+(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/);
 const state=at?.[2]||stderr.match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/)?.[1];
 if(state)error.sqlstate=state;if(at)error.sql_line=Number(at[1]);
 const allowed=new Set([...sql.matchAll(/insert into closet_checks values\('([^']+)'/g)].map(m=>m[1]));
 error.failed_checks=stdout.split(/\r?\n/).filter(line=>line.endsWith('|f')&&allowed.has(line.slice(0,-2))).map(line=>line.slice(0,-2));
 return error;
}
export function runRehearsalBatch(binary,args,env,sql){return new Promise((accept,reject)=>{
 const child=spawn(binary,args,{env,windowsHide:true,stdio:['ignore','pipe','pipe']});let out='',err='',finished=false;
 const fail=error=>{if(!finished){finished=true;reject(error);}};
 const timer=setTimeout(()=>{child.kill();fail(operationError('OPERATION_TIMEOUT'));},120000);
 child.stdout.on('data',bytes=>{out+=bytes.toString();if(out.length>1024*1024){child.kill();fail(operationError('REHEARSAL_RESULT_INVALID'));}});
 child.stderr.on('data',bytes=>{if(err.length<65536)err+=bytes.toString();});
 child.on('error',()=>{clearTimeout(timer);fail(operationError('TOOL_UNAVAILABLE'));});
 child.on('close',code=>{clearTimeout(timer);if(code===0&&!finished){finished=true;accept(out);}else fail(batchFailure(err,out,sql));});
});}
export async function rehearseCloset(env,password,folder,mode='apply',{run=runTool,runBatch=runRehearsalBatch,onStage=()=>{}}={}){
 if(!['apply','verify','check'].includes(mode))throw Error('REHEARSAL_RESULT_INVALID');
 onStage('reading_recovery_acceptance');
 const accepted=JSON.parse(await fs.readFile(join(folder,'signin-result.json'),'utf8'));
 if(accepted.target_ref!==RECOVERY_REF||accepted.backup_run!==BACKUP_RUN||accepted.database_restore_verified!==true||accepted.accounts_verified!==7)throw Error('RECOVERY_PLAN_MISMATCH');
 onStage('validating_connection_input');
 const pg={...recoveryEnvironment(env,password),PGAPPNAME:'eigsti-closet-rehearsal'};
 onStage('reading_local_sql_batch');
 const sql=await fs.readFile('database/batches/0026_closet_designs.sql','utf8'),batchHash=createHash('sha256').update(sql).digest('hex');
 if(!sql.includes('(select count(*) from closet_checks)<>58')||!sql.includes('rollback to savepoint closet_checks;')||!sql.includes('0026 already present; do not rerun'))throw Error('REHEARSAL_BATCH_INVALID');
 onStage('checking_target_read_only');
 const current=parseJson(await run(env.EIGSTI_PSQL||'psql',queryArgs(REHEARSAL_STATE),pg));
 if(current.server_major!==17||!current.removal_0025_present||current.fixture_auth||current.fixture_profiles||current.fixture_jobs)throw Error('REHEARSAL_TARGET_INVALID');
 if(mode==='check')return {target_ref:RECOVERY_REF,read_only:true,...current,recovery_acceptance_present:true,
  migration_can_start:!current.design_0026_present,database_changed:false,migration_executed:false};
 onStage('opening_rehearsal_directory');
 const work=join(folder,'closet-rehearsal');await fs.mkdir(work,{recursive:true,mode:0o700});
 const baselinePath=join(work,'baseline.json');let baseline;
 const dumpData=async name=>{
  const path=join(work,name);
  await run(env.EIGSTI_PG_DUMP||'pg_dump',['--data-only','--schema=public','--schema=private','--no-owner','--no-privileges','--no-password','--file='+path],pg);
  return copyInventory(await fs.readFile(path,'utf8'));
 };
 if(mode==='apply'){
  if(current.design_0026_present)throw Error('REHEARSAL_ALREADY_PRESENT');
  onStage('exporting_existing_data_baseline');
  const before=await dumpData('before.sql');
  onStage('saving_local_baseline');
  if(existsSync(baselinePath)){baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.target_ref!==RECOVERY_REF)throw Error('RECOVERY_PLAN_MISMATCH');assertSameData(baseline.tables,before);}
  else{baseline={target_ref:RECOVERY_REF,tables:before};await fs.writeFile(baselinePath,JSON.stringify(baseline,null,2),{flag:'wx',mode:0o600});}
  // Run the exact reviewed copy. Do not race later edits to the repository batch.
  const batchPath=join(work,'batch-'+batchHash+'.sql');
  if(!existsSync(batchPath))await fs.writeFile(batchPath,sql,{flag:'wx',mode:0o600});
  else if(createHash('sha256').update(await fs.readFile(batchPath)).digest('hex')!==batchHash)throw Error('REHEARSAL_BATCH_INVALID');
  console.log('Rehearsal: applying 0026 and running 58 rollback-fixture checks in Recovery Test only...');
  onStage('running_guarded_sql');
  const output=await runBatch(env.EIGSTI_PSQL||'psql',['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--set','VERBOSITY=verbose','--file',batchPath],pg,sql);
  if(!output.split(/\r?\n/).includes('58|0|0026 applied; synthetic fixtures removed'))throw Error('REHEARSAL_RESULT_INVALID');
  await fs.writeFile(join(work,'batch-passed.json'),JSON.stringify({target_ref:RECOVERY_REF,batch_hash:batchHash,checks:58,failed:0}),{mode:0o600});
 }else{
  if(!current.design_0026_present)throw Error('REHEARSAL_SCHEMA_ABSENT');
  baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.target_ref!==RECOVERY_REF)throw Error('RECOVERY_PLAN_MISMATCH');
 }
 onStage('verifying_schema_and_fixtures');
 const state=parseJson(await run(env.EIGSTI_PSQL||'psql',queryArgs(REHEARSAL_STATE),pg));
 const meta=parseJson(await run(env.EIGSTI_PSQL||'psql',queryArgs(POST_STATE),pg));
 if(!state.design_0026_present||state.fixture_auth||state.fixture_profiles||state.fixture_jobs||meta.designs!==0||meta.versions!==0||meta.imports!==0||!meta.designs_rls||!meta.versions_rls||!meta.imports_rls)throw Error('REHEARSAL_POSTCHECK_FAILED');
 onStage('verifying_existing_data');
 const comparison=assertSameData(baseline.tables,await dumpData('after-'+Date.now()+'.sql'));
 const receiptPath=join(work,'batch-passed.json'),receipt=existsSync(receiptPath)?JSON.parse(await fs.readFile(receiptPath,'utf8')):null;
 const confirmed=receipt?.target_ref===RECOVERY_REF&&receipt?.batch_hash===batchHash&&receipt?.checks===58&&receipt?.failed===0;
 const report={target_ref:RECOVERY_REF,checks:confirmed?58:null,failed:confirmed?0:null,design_0026_present:true,
  synthetic_fixtures_removed:true,existing_app_tables_verified:comparison.tables_verified,existing_app_data_unchanged:true,
  empty_design_tables:true,design_rls_enabled:true,batch_receipt_verified:confirmed,source_database_changed:false,
  production_0026_applied:false,production_ready:false,note:confirmed?'Recovery Test SQL rehearsal passed. Independent concurrency and app acceptance remain pending.':'Schema and data checks passed, but the batch completion receipt is missing or differs; review before proceeding.'};
 onStage('saving_rehearsal_result');
 await fs.writeFile(join(work,'result.json'),JSON.stringify(report,null,2),{mode:0o600});return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let stage='loading_private_configuration';
 try{
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  const [mode,directory]=process.argv.slice(2);if(!['--apply','--verify','--check'].includes(mode)||!directory||process.argv.length!==4)throw Error('REHEARSAL_RESULT_INVALID');
  stage='reading_private_password_input';
  let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>16384)throw Error('RECOVERY_INPUT_INVALID');}
  stage='opening_recovery_folder';
  const folder=await fs.realpath(resolve(directory));
  const report=await rehearseCloset(process.env,decodeURIComponent(encoded.replace(/\r?\n$/,'')),folder,mode.slice(2),{onStage:value=>{stage=value;}});
  console.log(JSON.stringify(report,null,2));if(mode!=='--check'&&!report.batch_receipt_verified)process.exitCode=1;
 }catch(error){
  const safeError=error?.code==='ENOENT'||error?.code==='ENOTDIR'?operationError('REHEARSAL_LOCAL_FILE_MISSING'):error?.code?error:operationError(error?.message);
  console.error(safeFailure(safeError)+' Rehearsal stopped during '+stage+'. Do not reset either database or blindly rerun the batch.');
  console.error(JSON.stringify({stage,...(/^(ENOENT|ENOTDIR|EISDIR|ERR_INVALID_ARG_TYPE|ERR_INVALID_ARG_VALUE)$/.test(error?.code||'')?{local_error_code:error.code}:{})}));
  if(error.sqlstate)console.error(JSON.stringify({sqlstate:error.sqlstate,sql_line:error.sql_line,failed_checks:error.failed_checks}));
  process.exitCode=1;
 }
}
