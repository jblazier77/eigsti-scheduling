// Restored-account acceptance against Recovery Test only. No credentials/tokens
// are written to disk or stdout. Sign-in/out creates Auth activity in that target.
import {existsSync,promises as fs} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {SupabaseSession} from '../../src/server/supabase.ts';
import {demoEmployees,DEMO_KEY} from '../../demo/team-demo-data.mjs';
import {RECOVERY_REF,SOURCE_REF} from './check-recovery-target.mjs';
import {BACKUP_RUN,copyInventory,assertSameData} from './restore-recovery-test.mjs';
import {hashFile} from './archive.mjs';
import {safeFailure,operationError} from './failures.mjs';
const ORIGIN='https://'+RECOVERY_REF+'.supabase.co';
const ZERO='00000000-0000-0000-0000-000000000000';
export function publicRecoveryKey(key){
 if(typeof key!=='string'||key.length>4096||/[\s\x00-\x1f]/.test(key))throw Error('RECOVERY_PUBLIC_KEY');
 if(/^sb_publishable_[a-zA-Z0-9_-]{10,}$/.test(key))return;
 try{const data=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());if(data.role==='anon'&&data.ref===RECOVERY_REF)return;}catch{}
 throw Error('RECOVERY_PUBLIC_KEY');
}
export function sourceRows(sql,table){
 if(!/^(public|private)\.[a-z_]+$/.test(table))throw Error('RECOVERY_COPY_FORMAT');
 const pattern=new RegExp('^COPY '+table.replace('.','\\.')+' \\(([^\\n]+)\\) FROM stdin;\\n([\\s\\S]*?)^\\\\\\.\\n','m');
 const m=sql.replace(/\r\n/g,'\n').match(pattern);if(!m)throw Error('RECOVERY_COPY_FORMAT');
 const names=m[1].split(', ');
 return m[2]?m[2].slice(0,-1).split('\n').map(line=>Object.fromEntries(line.split('\t').map((v,i)=>[names[i],v==='\\N'?null:v]))):[];
}
export function expectedJobs(model,actor){
 const profile=model.profiles.find(p=>p.id===actor.id);if(!profile||profile.active!=='t')throw Error('RECOVERY_PROFILE_MISMATCH');
 const roles=profile.roles.slice(1,-1).split(',');
 const ids=model.jobs.filter(job=>roles.includes('pm')||
  roles.includes('lead')&&model.work.some(w=>w.job_id===job.id&&w.responsible_lead===actor.id)||
  roles.some(r=>['lead','helper'].includes(r))&&job.lifecycle==='open'&&model.access.some(a=>a.user_id===actor.id&&a.job_id===job.id&&a.revoked_at===null)).map(j=>j.id).sort();
 return {ids,roles:roles.sort()};
}
async function boundedJson(response){
 let size=0;const chunks=[];if(response.body)for await(const chunk of response.body){size+=chunk.length;if(size>1024*1024)throw Error('RECOVERY_SIGNIN_RESPONSE');chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('RECOVERY_SIGNIN_RESPONSE');}
}
export async function checkRestoredSignins({key,office,demo,model,objects,transport=fetch}){
 publicRecoveryKey(key);
 if(!office?.email||typeof office.password!=='string'||!office.password||office.password.length>1024||!Array.isArray(demo)||demo.length!==6||model.jobs.some(j=>j.id===ZERO))throw Error('RECOVERY_SIGNIN_INPUT');
 const http=async(url,options={})=>{
  const target=new URL(url);if(target.origin!==ORIGIN)throw Error('RECOVERY_SIGNIN_ORIGIN');
  return transport(target.href,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 };
 // Public-key-only reads must not expose job rows or the known private bytes.
 const anon=await http(ORIGIN+'/rest/v1/jobs?select=id&limit=1',{headers:{apikey:key}});
 if(anon.ok){const rows=await boundedJson(anon);if(!Array.isArray(rows)||rows.length)throw Error('RECOVERY_ANON_ACCESS');}
 else if(![401,403].includes(anon.status))throw Error('RECOVERY_SIGNIN_RESPONSE');
 for(const object of objects)for(const endpoint of ['public','authenticated']){
  const response=await http(ORIGIN+'/storage/v1/object/'+endpoint+'/'+(object.bucket||'eigsti-job-files')+'/'+object.key,{headers:{apikey:key}});
  if(response.ok){await response.body?.cancel();throw Error('RECOVERY_ANON_ACCESS');}
  if(![400,401,403,404].includes(response.status))throw Error('RECOVERY_SIGNIN_RESPONSE');
  await response.body?.cancel();
 }
 const results=[];
 for(const [index,account] of [office,...demo].entries()){
  let token;
  try{
   const response=await http(ORIGIN+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:account.email,password:account.password})});
   if(!response.ok){await response.body?.cancel();throw Error('RECOVERY_SIGN_IN_FAILED');}
   const auth=await boundedJson(response);token=auth.access_token;
   if(typeof token!=='string'||!token)throw Error('RECOVERY_SIGN_IN_FAILED');
   const gateway=new SupabaseSession({url:ORIGIN,publishableKey:key,environment:'test'},token,http);
   const actor=await gateway.getActor();
   if(auth.user?.id!==actor.id||index>0&&actor.id!==account.id||index===0&&(!actor.roles.includes('admin')||!actor.roles.includes('pm')))throw Error('RECOVERY_PROFILE_MISMATCH');
   const expected=expectedJobs(model,actor);
   if(JSON.stringify([...actor.roles].sort())!==JSON.stringify(expected.roles))throw Error('RECOVERY_PROFILE_MISMATCH');
   const groups=await Promise.all([gateway.listJobs({limit:100,offset:0}),gateway.listJobs({limit:100,offset:0,archived:true})]);
   const ids=groups.flat().map(j=>j.id).sort();
   if(JSON.stringify(ids)!==JSON.stringify(expected.ids))throw Error('RECOVERY_JOB_SCOPE');
   // Deliberately target an ID absent from the verified snapshot. Direct employee
   // UPDATE is denied at the table privilege boundary, including for the office.
   const denied=await http(ORIGIN+'/rest/v1/jobs?id=eq.'+ZERO,{method:'PATCH',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({title:'Recovery permission probe'})});
   await denied.body?.cancel();if(![401,403].includes(denied.status))throw Error('RECOVERY_DIRECT_WRITE_ALLOWED');
   results.push({roles:expected.roles,visible_jobs:ids.length,job_scope_verified:true,direct_job_writes_denied:true});
  }finally{
   if(token){const out=await http(ORIGIN+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}});await out.body?.cancel();if(!out.ok)throw Error('RECOVERY_SIGN_OUT_FAILED');}
  }
 }
 return {target_ref:RECOVERY_REF,backup_run:BACKUP_RUN,sign_in_verified:true,accounts_verified:results.length,
  role_checks:results,anonymous_jobs_denied:true,anonymous_private_files_denied:true,test_sessions_closed:true,
  application_job_data_changed:false,source_database_changed:false,database_restore_verified:true,
  browser_acceptance_verified:false,note:'Database/file recovery and restored employee API sign-in/access checks passed. Browser/phone review and Closet migration rehearsal remain separate release checks.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3)throw Error('RECOVERY_SIGNIN_INPUT');
  if(existsSync('.env.ops.local'))process.loadEnvFile('.env.ops.local');
  const folder=await fs.realpath(resolve(process.argv[2])),planFolder=join(folder,'restore-plan-FVdE6R');
  const plan=JSON.parse(await fs.readFile(join(planFolder,'plan.json'),'utf8'));
  const database=JSON.parse(await fs.readFile(join(planFolder,'database-result.json'),'utf8'));
  const storage=JSON.parse(await fs.readFile(join(folder,'storage-result.json'),'utf8'));
  if(plan.target_ref!==RECOVERY_REF||plan.backup_run!==BACKUP_RUN||database.target_ref!==RECOVERY_REF||database.backup_run!==BACKUP_RUN||database.tables_verified!==52||database.rows_verified!==851||database.table_data_hashes_match!==true||storage.target_ref!==RECOVERY_REF||storage.backup_run!==BACKUP_RUN||storage.storage_objects_verified!==2||storage.downloaded_hashes_match!==true)throw Error('RECOVERY_PLAN_MISMATCH');
  if(await hashFile(join(folder,'manifest.json'))!=='8ecdfcf9f9649b048eaceb7fadba150629d682ad386af3f850cc9bc827252489')throw Error('RECOVERY_BACKUP_MISMATCH');
  const source=await fs.readFile(join(planFolder,'source-data.sql'),'utf8'),inventory=copyInventory(source);
  assertSameData(plan.tables,Object.fromEntries(Object.entries(inventory).filter(([name])=>Object.hasOwn(plan.tables,name))));
  const model={profiles:sourceRows(source,'public.app_users'),jobs:sourceRows(source,'public.jobs'),work:sourceRows(source,'public.work_items'),access:sourceRows(source,'private.job_access')};
  const accounts=JSON.parse(await fs.readFile(join(process.env.EIGSTI_BACKUP_ROOT,'Eigsti-Team-Demo-Accounts.private.json'),'utf8'));
  if(accounts.project!==SOURCE_REF||accounts.demo!==DEMO_KEY||accounts.users?.length!==6||accounts.users.some((u,i)=>u.id!==demoEmployees[i].id||u.email!==demoEmployees[i].email||typeof u.password!=='string'||u.password.length<20))throw Error('RECOVERY_DEMO_ACCOUNTS');
  let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>32768)throw Error('RECOVERY_SIGNIN_INPUT');}
  const input=JSON.parse(decodeURIComponent(encoded.replace(/\r?\n$/,'')));
  const manifest=JSON.parse(await fs.readFile(join(folder,'manifest.json'),'utf8'));
  const report=await checkRestoredSignins({key:input.key,office:{email:input.email,password:input.password},demo:accounts.users,model,objects:manifest.storage_objects});
  await fs.writeFile(join(folder,'signin-result.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));
 }catch(error){console.error(safeFailure(error?.code?error:operationError(error?.message))+' Restored sign-in acceptance stopped. No password reset or application data edit was requested.');process.exitCode=1;}
}
