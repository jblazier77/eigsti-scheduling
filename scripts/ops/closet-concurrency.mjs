// Actual overlapping PostgreSQL sessions against Recovery Test only.
// Uses an existing fictional lead; never changes employees, jobs or assignments.
import {existsSync,promises as fs} from 'node:fs';
import {spawn} from 'node:child_process';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {demoEmployees} from '../../demo/team-demo-data.mjs';
import {recoveryEnvironment,RECOVERY_REF} from './check-recovery-target.mjs';
import {runTool} from './backup-core.mjs';
import {copyInventory,assertSameData} from './restore-recovery-test.mjs';
import {operationError,safeFailure} from './failures.mjs';
const ACTOR=demoEmployees[0].id;
export const FIXTURE='cc260000-0000-4000-8000-000000000001';
const REQUESTS=[101,102,103].map(n=>'cc260000-0000-4000-8001-'+String(n).padStart(12,'0'));
const TITLE='SYNTHETIC concurrent-save acceptance';
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
const parse=out=>{const line=out.split(/\r?\n/).find(l=>l.startsWith('{'));if(!line)throw Error('CONCURRENCY_RESULT_INVALID');return JSON.parse(line);};
const args=sql=>['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--set','VERBOSITY=verbose','--command',sql];
export class SqlSession{
 constructor(binary,env){
  this.messages=new Map();this.waiters=new Map();this.buffer='';this.errors='';this.closed=false;
  this.child=spawn(binary,['--no-psqlrc','--quiet','--tuples-only','--no-align','--no-password','--set','ON_ERROR_STOP=1','--set','VERBOSITY=verbose'],{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
  this.done=new Promise(done=>{this.child.on('close',code=>{this.closed=true;clearTimeout(this.timer);const state=this.errors.match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/)?.[1]||null;this.outcome={code,state};for(const pending of this.waiters.values()){const error=operationError('CONCURRENCY_SESSION_FAILED');if(state)error.sqlstate=state;pending.reject(error);}this.waiters.clear();done(this.outcome);});});
  this.timer=setTimeout(()=>this.child.kill(),45000);
  this.child.on('error',()=>{this.errors='';this.child.kill();});
  this.child.stdin.on('error',()=>{});
  this.child.stderr.on('data',b=>{if(this.errors.length<32768)this.errors+=b.toString();});
  this.child.stdout.on('data',b=>{
   this.buffer+=b.toString();if(this.buffer.length>1024*1024){this.child.kill();return;}
   let index;while((index=this.buffer.indexOf('\n'))>=0){const line=this.buffer.slice(0,index).trim();this.buffer=this.buffer.slice(index+1);if(!line.startsWith('{'))continue;
    try{const value=JSON.parse(line);if(typeof value.kind!=='string')continue;this.messages.set(value.kind,value);const pending=this.waiters.get(value.kind);if(pending){this.waiters.delete(value.kind);pending.resolve(value);}}catch{}
   }
  });
 }
 send(sql){if(this.closed)throw operationError('CONCURRENCY_SESSION_FAILED');this.child.stdin.write(sql+'\n');}
 wait(kind){if(this.messages.has(kind))return Promise.resolve(this.messages.get(kind));if(this.closed)return Promise.reject(operationError('CONCURRENCY_SESSION_FAILED'));return new Promise((resolve,reject)=>this.waiters.set(kind,{resolve,reject}));}
 async finish(sql='rollback;'){if(!this.closed)this.child.stdin.end(sql+'\n\\q\n');return this.done;}
}
function doc(width){return {version:1,activeProjectId:'concurrency-fixture',projects:[{id:'concurrency-fixture',rooms:[{id:'fixture-room',room:{width,length:120,height:96},custom:'SYNTHETIC temporary fixture'}]}]};}
function command(action,expected,request,values){return `public.save_closet_design('${FIXTURE}','${request}',${expected},${literal(action)},${literal(JSON.stringify(values))}::jsonb)`;}
const authBegin=`begin;set local role authenticated;select set_config('request.jwt.claim.sub','${ACTOR}',true);`;
export function concurrencyCleanupSql(){return `begin;
select pg_advisory_xact_lock(hashtextextended('eigsti:scheduling',0));
do $guard$ begin
 if exists(select 1 from public.closet_designs where id='${FIXTURE}' and (owner_id<>'${ACTOR}' or title<>${literal(TITLE)} or job_id is not null)) then raise exception 'CONCURRENCY_FIXTURE_COLLISION';end if;
end $guard$;
delete from private.command_requests where actor_id='${ACTOR}' and operation='closet_design' and request_id in (${REQUESTS.map(literal).join(',')});
update public.closet_designs set current_version=null,last_final=null where id='${FIXTURE}';
delete from public.closet_design_versions where design_id='${FIXTURE}';
delete from public.closet_designs where id='${FIXTURE}';
commit;`;}
let blockingProbe=0;
export async function waitForBlocked(control,pidA,pidB,{delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 if(!Number.isInteger(pidA)||!Number.isInteger(pidB)||pidA===pidB)throw Error('CONCURRENCY_OVERLAP_NOT_PROVEN');
 const probe=++blockingProbe;
 for(let i=0;i<12;i++){
  const kind='blocked-'+probe+'-'+i;
  control.send(`select jsonb_build_object('kind','${kind}','blocked',${pidA}=any(pg_blocking_pids(${pidB})));`);
  if((await control.wait(kind)).blocked===true)return true;
  await delay(250);
 }
 throw Error('CONCURRENCY_OVERLAP_NOT_PROVEN');
}
export async function closetConcurrency(env,password,folder,mode='run',{run=runTool,newSession=(binary,pg)=>new SqlSession(binary,pg),onStage=()=>{}}={}){
 let phase='starting';const notify=onStage;onStage=value=>{phase=value;notify(value);};
 if(!['run','cleanup'].includes(mode))throw Error('CONCURRENCY_RESULT_INVALID');
 onStage('reading_rehearsal_acceptance');
 const receipt=JSON.parse(await fs.readFile(join(folder,'closet-rehearsal','result.json'),'utf8'));
 if(receipt.target_ref!==RECOVERY_REF||receipt.checks!==58||receipt.failed!==0||!receipt.batch_receipt_verified||!receipt.existing_app_data_unchanged)throw Error('CONCURRENCY_REHEARSAL_REQUIRED');
 onStage('validating_connection_input');
 const pg={...recoveryEnvironment(env,password),PGAPPNAME:'eigsti-closet-concurrency'},binary=env.EIGSTI_PSQL||'psql';
 const work=join(folder,'closet-concurrency');await fs.mkdir(work,{recursive:true,mode:0o700});
 const baselinePath=join(work,'baseline.json'),sessions=[];let controller,cleanupNeeded=false,baseline;
 const query=async sql=>parse(await run(binary,args(sql),pg));
 const inventory=async name=>{const file=join(work,name);await run(env.EIGSTI_PG_DUMP||'pg_dump',['--data-only','--schema=public','--schema=private','--no-owner','--no-privileges','--no-password','--file='+file],pg);return copyInventory(await fs.readFile(file,'utf8'));};
 const open=()=>{const s=newSession(binary,pg);sessions.push(s);return s;};
 try{
  onStage('acquiring_exclusive_test_lock');
  controller=open();controller.send("select jsonb_build_object('kind','controller','locked',pg_try_advisory_lock(hashtextextended('eigsti:closet-concurrency-drill',0)));");
  if(!(await controller.wait('controller')).locked)throw Error('CONCURRENCY_ALREADY_RUNNING');
  if(mode==='cleanup'){
   baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.target_ref!==RECOVERY_REF)throw Error('RECOVERY_PLAN_MISMATCH');
   cleanupNeeded=true;
  }else{
   onStage('checking_fixture_scope');
   const pre=await query(`begin read only;select jsonb_build_object('designs',(select count(*) from public.closet_designs),'fixture_receipts',(select count(*) from private.command_requests where actor_id='${ACTOR}' and request_id in (${REQUESTS.map(literal).join(',')})),'actor_valid',exists(select 1 from public.app_users where id='${ACTOR}' and active and roles=array['lead']::text[]));rollback;`);
   if(pre.designs!==0||pre.fixture_receipts!==0||!pre.actor_valid)throw Error('CONCURRENCY_FIXTURE_COLLISION');
   onStage('saving_existing_data_baseline');
   const before=await inventory('before.sql');
   if(existsSync(baselinePath)){baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.target_ref!==RECOVERY_REF)throw Error('RECOVERY_PLAN_MISMATCH');assertSameData(baseline.tables,before);}
   else{baseline={target_ref:RECOVERY_REF,tables:before};await fs.writeFile(baselinePath,JSON.stringify(baseline,null,2),{flag:'wx',mode:0o600});}
   cleanupNeeded=true;
   onStage('creating_synthetic_draft');
   const created=await query(authBegin+`select jsonb_build_object('revision',(${command('create',0,REQUESTS[0],{title:TITLE,document:doc(96.125)})})->'revision');commit;`);
   if(created.revision!==1)throw Error('CONCURRENCY_RESULT_INVALID');
   console.log('Concurrency: holding save A while independent save B waits on its database lock...');
   onStage('overlapping_database_saves');
   const a=open(),b=open(),valuesA={document:doc(96.5),summary:'SYNTHETIC save A'},valuesB={document:doc(97.5),summary:'SYNTHETIC save B'};
   a.send(authBegin+`select jsonb_build_object('kind','saved-a','pid',pg_backend_pid(),'result',${command('save',1,REQUESTS[1],valuesA)});`);
   const saved=await a.wait('saved-a');if(saved.result?.revision!==2)throw Error('CONCURRENCY_RESULT_INVALID');
   b.send(authBegin+`select jsonb_build_object('kind','ready-b','pid',pg_backend_pid());select ${command('save',1,REQUESTS[2],valuesB)};commit;\n\\q`);
   const ready=await b.wait('ready-b');await waitForBlocked(controller,saved.pid,ready.pid);
   if((await a.finish('commit;')).code!==0)throw Error('CONCURRENCY_SESSION_FAILED');
   const failed=await b.done;if(failed.code===0||failed.state!=='40001')throw Error('CONCURRENCY_CONFLICT_MISSING');
   onStage('verifying_exact_retry_and_history');
   const replay=await query(authBegin+`select jsonb_build_object('result',${command('save',1,REQUESTS[1],valuesA)});commit;`);
   const state=await query(`begin read only;select jsonb_build_object('revision',(select revision from public.closet_designs where id='${FIXTURE}'),'versions',(select count(*) from public.closet_design_versions where design_id='${FIXTURE}'),'winner_width',(select document#>>'{projects,0,rooms,0,room,width}' from public.closet_design_versions where design_id='${FIXTURE}' and revision=2),'loser_receipts',(select count(*) from private.command_requests where actor_id='${ACTOR}' and operation='closet_design' and request_id='${REQUESTS[2]}'));rollback;`);
   if(replay.result?.revision!==2||replay.result?.replayed!==true||state.revision!==2||state.versions!==2||state.winner_width!=='96.5'||state.loser_receipts!==0)throw Error('CONCURRENCY_REPLAY_FAILED');
  }
 }catch(error){error.test_stage=phase;throw error;}finally{
  // Release transaction locks before attempting cleanup. Controller's separate
  // session lock remains held to exclude another drill until cleanup finishes.
  for(const session of sessions.filter(s=>s!==controller))await session.finish();
  try{if(cleanupNeeded){onStage('removing_only_synthetic_design');await run(binary,args(concurrencyCleanupSql()),pg);}}
  finally{if(controller)await controller.finish();}
 }
 onStage('verifying_original_data_after_cleanup');
 const comparison=assertSameData(baseline.tables,await inventory('after-'+Date.now()+'.sql'));
 const report={target_ref:RECOVERY_REF,simultaneous_save_verified:mode==='run',distinct_database_connections:mode==='run',blocking_observed:mode==='run',winning_saves:mode==='run'?1:null,conflict_sqlstate:mode==='run'?'40001':null,
  exact_retry_verified:mode==='run',duplicate_history_created:mode==='run'?false:null,synthetic_design_removed:true,
  original_tables_verified:comparison.tables_verified,existing_app_data_unchanged:true,source_database_changed:false,
  role_assignment_races_verified:false,production_ready:false,note:'Synthetic draft and request receipts removed. Role/assignment races and app acceptance remain separate checks.'};
 await fs.writeFile(join(work,mode==='run'?'result.json':'cleanup-result.json'),JSON.stringify(report,null,2),{mode:0o600});return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let stage='loading_private_configuration';
 try{
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  const [mode,directory]=process.argv.slice(2);if(!['--run','--cleanup'].includes(mode)||!directory||process.argv.length!==4)throw Error('CONCURRENCY_RESULT_INVALID');
  let input='';for await(const chunk of process.stdin){input+=chunk.toString('ascii');if(input.length>16384)throw Error('RECOVERY_INPUT_INVALID');}
  stage='opening_recovery_folder';
  console.log(JSON.stringify(await closetConcurrency(process.env,decodeURIComponent(input.replace(/\r?\n$/,'')),await fs.realpath(resolve(directory)),mode.slice(2),{onStage:value=>{stage=value;}}),null,2));
 }catch(error){console.error(safeFailure(error?.code?error:operationError(error?.message))+' Concurrency acceptance stopped during '+(error.test_stage||stage)+'. Send this result before retrying; use only the scoped --cleanup procedure if recovery is needed.');if(/^[A-Z0-9]{5}$/.test(error.sqlstate||''))console.error(JSON.stringify({sqlstate:error.sqlstate}));process.exitCode=1;}
}
