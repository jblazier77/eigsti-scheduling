// Committed access changes racing a save, restricted to a new synthetic employee
// and draft in Recovery Test. Original employees/jobs/assignments stay untouched.
import {existsSync,promises as fs} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runTool} from './backup-core.mjs';
import {SqlSession,waitForBlocked} from './closet-concurrency.mjs';
import {recoveryEnvironment,RECOVERY_REF} from './check-recovery-target.mjs';
import {copyInventory,assertSameData} from './restore-recovery-test.mjs';
import {operationError,safeFailure} from './failures.mjs';
export const ACCESS_ACTOR='cd260000-0000-4000-8000-000000000001';
export const ACCESS_DESIGN='cd260000-0000-4000-8000-000000000002';
const EMAIL='closet-access-race@example.invalid',NAME='SYNTHETIC access-race lead',TITLE='SYNTHETIC access-race design';
const REQUESTS=[101,102,103,104,105].map(n=>'cd260000-0000-4000-8001-'+String(n).padStart(12,'0'));
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
const uuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const args=sql=>['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--set','VERBOSITY=verbose','--command',sql];
const parse=out=>{const line=out.split(/\r?\n/).find(v=>v.startsWith('{'));if(!line)throw Error('ACCESS_RACE_RESULT_INVALID');return JSON.parse(line);};
const auth=`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${ACCESS_ACTOR}',true);`;
const mutex="select pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));";
function document(width){return {version:1,activeProjectId:'access-fixture',projects:[{id:'access-fixture',rooms:[{id:'access-room',room:{width,length:120,height:96}}]}]};}
function command(action,expected,req,values){return `public.save_closet_design('${ACCESS_DESIGN}','${req}',${expected},${quote(action)},${quote(JSON.stringify(values))}::jsonb)`;}
export function accessRaceCases(job){
 if(!uuid(job))throw Error('ACCESS_RACE_RESULT_INVALID');
 return [
  {name:'deactivation',request:REQUESTS[1],visible:0,change:`update public.app_users set active=false where id='${ACCESS_ACTOR}';`,restore:`update public.app_users set active=true where id='${ACCESS_ACTOR}';`},
  {name:'helper_demotion',request:REQUESTS[2],visible:1,change:`update public.app_users set roles=array['helper']::text[] where id='${ACCESS_ACTOR}';`,restore:`update public.app_users set roles=array['lead']::text[] where id='${ACCESS_ACTOR}';`},
  {name:'assignment_removal',request:REQUESTS[3],visible:0,change:`update private.job_access set revoked_at=clock_timestamp() where user_id='${ACCESS_ACTOR}' and job_id='${job}' and reason='shared_lead';`,restore:`update private.job_access set revoked_at=null where user_id='${ACCESS_ACTOR}' and job_id='${job}' and reason='shared_lead';`}
 ];
}
export function accessCleanupSql(job){
 if(!uuid(job))throw Error('ACCESS_RACE_RESULT_INVALID');
 return `begin;${mutex}
do $guard$ begin
 if exists(select 1 from public.closet_designs where id='${ACCESS_DESIGN}' and (owner_id<>'${ACCESS_ACTOR}' or title<>${quote(TITLE)} or job_id is distinct from '${job}'::uuid))
 or exists(select 1 from public.app_users where id='${ACCESS_ACTOR}' and (display_name<>${quote(NAME)} or not(roles=array['lead']::text[] or roles=array['helper']::text[])))
 or exists(select 1 from auth.users where id='${ACCESS_ACTOR}' and email is distinct from ${quote(EMAIL)}) then raise exception 'ACCESS_RACE_FIXTURE_COLLISION';end if;
end $guard$;
delete from private.command_requests where actor_id='${ACCESS_ACTOR}' and operation='closet_design' and request_id in (${REQUESTS.map(quote).join(',')});
update public.closet_designs set current_version=null,last_final=null where id='${ACCESS_DESIGN}';
delete from public.closet_design_versions where design_id='${ACCESS_DESIGN}';
delete from public.closet_designs where id='${ACCESS_DESIGN}';
delete from private.job_access where user_id='${ACCESS_ACTOR}' and job_id='${job}' and reason='shared_lead' and created_by='${ACCESS_ACTOR}';
delete from public.app_users where id='${ACCESS_ACTOR}';
delete from auth.users where id='${ACCESS_ACTOR}' and email=${quote(EMAIL)};
commit;`;
}
export async function accessRaces(env,password,folder,mode='run',{run=runTool,newSession=(binary,pg)=>new SqlSession(binary,pg),onStage=()=>{}}={}){
 let phase='starting';const notify=onStage;onStage=value=>{phase=value;notify(value);};
 if(!['run','cleanup'].includes(mode))throw Error('ACCESS_RACE_RESULT_INVALID');
 onStage('reading_concurrency_acceptance');
 const prior=JSON.parse(await fs.readFile(join(folder,'closet-concurrency','result.json'),'utf8'));
 if(prior.target_ref!==RECOVERY_REF||!prior.simultaneous_save_verified||!prior.exact_retry_verified||!prior.synthetic_design_removed||!prior.existing_app_data_unchanged)throw Error('ACCESS_RACE_CONCURRENCY_REQUIRED');
 onStage('validating_connection_input');
 const pg={...recoveryEnvironment(env,password),PGAPPNAME:'eigsti-closet-access-races'},binary=env.EIGSTI_PSQL||'psql';
 const work=join(folder,'closet-access-races');await fs.mkdir(work,{recursive:true,mode:0o700});
 const baselinePath=join(work,'baseline.json'),sessions=[];let control,baseline,job,cleanupNeeded=false;
 const query=async sql=>parse(await run(binary,args(sql),pg));
 const inventory=async name=>{const file=join(work,name);await run(env.EIGSTI_PG_DUMP||'pg_dump',['--data-only','--schema=public','--schema=private','--no-owner','--no-privileges','--no-password','--file='+file],pg);return copyInventory(await fs.readFile(file,'utf8'));};
 const open=()=>{const s=newSession(binary,pg);sessions.push(s);return s;};
 const results=[];
 try{
  onStage('acquiring_exclusive_test_lock');
  control=open();control.send("select jsonb_build_object('kind','controller','locked',pg_try_advisory_lock(hashtextextended('eigsti:closet-concurrency-drill',0)));");
  if(!(await control.wait('controller')).locked)throw Error('CONCURRENCY_ALREADY_RUNNING');
  if(mode==='cleanup'){
   baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));job=baseline.job_id;
   if(baseline.target_ref!==RECOVERY_REF||!uuid(job))throw Error('RECOVERY_PLAN_MISMATCH');cleanupNeeded=true;
  }else{
   onStage('checking_reserved_fixture_scope');
   const pre=await query(`begin read only;select jsonb_build_object('designs',(select count(*) from public.closet_designs),'fixture_conflicts',(select count(*) from auth.users where id='${ACCESS_ACTOR}')+(select count(*) from public.app_users where id='${ACCESS_ACTOR}')+(select count(*) from private.command_requests where actor_id='${ACCESS_ACTOR}'),'job_id',(select id from public.jobs where lifecycle='open' order by id limit 1),'auth_users',(select count(*) from auth.users));rollback;`);
   if(pre.designs!==0||pre.fixture_conflicts!==0||!uuid(pre.job_id))throw Error('ACCESS_RACE_FIXTURE_COLLISION');job=pre.job_id;
   onStage('saving_original_data_baseline');const before=await inventory('before.sql');
   if(existsSync(baselinePath)){baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.target_ref!==RECOVERY_REF||baseline.job_id!==job||baseline.auth_users!==pre.auth_users)throw Error('RECOVERY_PLAN_MISMATCH');assertSameData(baseline.tables,before);}
   else{baseline={target_ref:RECOVERY_REF,job_id:job,auth_users:pre.auth_users,tables:before};await fs.writeFile(baselinePath,JSON.stringify(baseline,null,2),{flag:'wx',mode:0o600});}
   cleanupNeeded=true;onStage('creating_synthetic_employee_and_grant');
   await run(binary,args(`begin;${mutex}insert into auth.users(id,email) values('${ACCESS_ACTOR}',${quote(EMAIL)});insert into public.app_users(id,display_name,roles,active) values('${ACCESS_ACTOR}',${quote(NAME)},array['lead']::text[],true);insert into private.job_access(job_id,user_id,reason,created_by) values('${job}','${ACCESS_ACTOR}','shared_lead','${ACCESS_ACTOR}');commit;`),pg);
   const created=await query(auth+`select jsonb_build_object('revision',(${command('create',0,REQUESTS[0],{title:TITLE,job_id:job,document:document(96.125)})})->'revision');commit;`);
   if(created.revision!==1)throw Error('ACCESS_RACE_RESULT_INVALID');
   for(const scenario of accessRaceCases(job)){
    onStage('racing_'+scenario.name);console.log('Access race: '+scenario.name+' while an independent save waits...');
    const changer=open(),writer=open();
    changer.send(`begin;${mutex}${scenario.change}select jsonb_build_object('kind','changed-${scenario.name}','pid',pg_backend_pid());`);
    const changed=await changer.wait('changed-'+scenario.name);
    writer.send(auth+`select jsonb_build_object('kind','writer-${scenario.name}','pid',pg_backend_pid());select ${command('save',1,scenario.request,{document:document(97.5),summary:'SYNTHETIC denied '+scenario.name})};commit;\n\\q`);
    const waiting=await writer.wait('writer-'+scenario.name);await waitForBlocked(control,changed.pid,waiting.pid);
    if((await changer.finish('commit;')).code!==0)throw Error('CONCURRENCY_SESSION_FAILED');
    const denied=await writer.done;if(denied.code===0||denied.state!=='42501')throw Error('ACCESS_RACE_DENIAL_MISSING');
    const visible=await query(auth+`select jsonb_build_object('designs',(select count(*) from public.closet_designs where id='${ACCESS_DESIGN}'),'versions',(select count(*) from public.closet_design_versions where design_id='${ACCESS_DESIGN}'));rollback;`);
    const saved=await query(`begin read only;select jsonb_build_object('revision',(select revision from public.closet_designs where id='${ACCESS_DESIGN}'),'versions',(select count(*) from public.closet_design_versions where design_id='${ACCESS_DESIGN}'),'denied_receipts',(select count(*) from private.command_requests where actor_id='${ACCESS_ACTOR}' and operation='closet_design' and request_id='${scenario.request}'));rollback;`);
    if(visible.designs!==scenario.visible||visible.versions!==scenario.visible||saved.revision!==1||saved.versions!==1||saved.denied_receipts!==0)throw Error('ACCESS_RACE_SCOPE_FAILED');
    results.push({case:scenario.name,blocking_observed:true,denied_sqlstate:'42501',visible_designs:visible.designs,visible_versions:visible.versions,revision_unchanged:true});
    await run(binary,args(`begin;${mutex}${scenario.restore}commit;`),pg);
   }
   onStage('verifying_restored_test_access');
   const restored=await query(auth+`select jsonb_build_object('revision',(${command('save',1,REQUESTS[4],{document:document(98.5),summary:'SYNTHETIC restored access'})})->'revision');commit;`);
   if(restored.revision!==2)throw Error('ACCESS_RACE_RESTORE_FAILED');
  }
 }catch(error){error.test_stage=phase;throw error;}finally{
  for(const s of sessions.filter(s=>s!==control))await s.finish();
  try{if(cleanupNeeded){onStage('removing_only_reserved_test_resources');await run(binary,args(accessCleanupSql(job)),pg);}}
  finally{if(control)await control.finish();}
 }
 onStage('verifying_original_data_after_cleanup');
 const comparison=assertSameData(baseline.tables,await inventory('after-'+Date.now()+'.sql'));
 const remaining=await query(`begin read only;select jsonb_build_object('auth_users',(select count(*) from auth.users),'fixture_auth',(select count(*) from auth.users where id='${ACCESS_ACTOR}'),'fixture_profiles',(select count(*) from public.app_users where id='${ACCESS_ACTOR}'));rollback;`);
 if(remaining.auth_users!==baseline.auth_users||remaining.fixture_auth!==0||remaining.fixture_profiles!==0)throw Error('ACCESS_RACE_CLEANUP_FAILED');
 const report={target_ref:RECOVERY_REF,role_assignment_races_verified:mode==='run',race_checks:results,restored_test_access_verified:mode==='run',synthetic_employee_and_design_removed:true,
  original_tables_verified:comparison.tables_verified,existing_app_data_unchanged:true,auth_user_count_unchanged:true,source_database_changed:false,production_ready:false,
  note:mode==='run'?'Deactivation, helper demotion and assignment-removal races passed. Existing employees/jobs/assignments unchanged; app/browser and source-project reconciliation remain pending.':'Scoped cleanup passed; this is not a new race-test acceptance.'};
 await fs.writeFile(join(work,mode==='run'?'result.json':'cleanup-result.json'),JSON.stringify(report,null,2),{mode:0o600});return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let stage='loading_private_configuration';
 try{
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  const [mode,directory]=process.argv.slice(2);if(!['--run','--cleanup'].includes(mode)||!directory||process.argv.length!==4)throw Error('ACCESS_RACE_RESULT_INVALID');
  let input='';for await(const chunk of process.stdin){input+=chunk.toString('ascii');if(input.length>16384)throw Error('RECOVERY_INPUT_INVALID');}
  stage='opening_recovery_folder';
  console.log(JSON.stringify(await accessRaces(process.env,decodeURIComponent(input.replace(/\r?\n$/,'')),await fs.realpath(resolve(directory)),mode.slice(2),{onStage:value=>{stage=value;}}),null,2));
 }catch(error){console.error(safeFailure(error?.code?error:operationError(error?.message))+' Access-race acceptance stopped during '+(error.test_stage||stage)+'. Send this output before retrying; do not reset either project.');if(/^[A-Z0-9]{5}$/.test(error.sqlstate||''))console.error(JSON.stringify({sqlstate:error.sqlstate}));process.exitCode=1;}
}
