import test from 'node:test';
import assert from 'node:assert/strict';
import {publicRecoveryKey,sourceRows,expectedJobs,checkRestoredSignins} from '../scripts/ops/check-recovery-signin.mjs';
import {demoEmployees} from '../demo/team-demo-data.mjs';
import {RECOVERY_REF,SOURCE_REF} from '../scripts/ops/check-recovery-target.mjs';
const key='sb_publishable_test_key_12345';
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const reply=(value,status=200)=>new Response(status===204?null:JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function fixture(){
 const office={id:'cccccccc-cccc-4ccc-accc-cccccccccccc',email:'office@example.invalid',password:'private-office-password',roles:['admin','pm']};
 const demo=demoEmployees.map(e=>({...e,password:'private-demo-password'}));
 const accounts=[office,...demo];
 const model={profiles:accounts.map(u=>({id:u.id,active:'t',roles:'{'+u.roles.join(',')+'}'})),jobs:[{id:a,lifecycle:'open'},{id:b,lifecycle:'archived'}],
  work:[{job_id:a,responsible_lead:demo[0].id},{job_id:b,responsible_lead:demo[0].id}],
  access:demo.slice(1).map(u=>({user_id:u.id,job_id:a,revoked_at:null}))};
 const sessions=new Map(),calls=[];let leak=false,directAllowed=false;
 const transport=async(url,options={})=>{
  calls.push({url,options});assert.equal(new URL(url).origin,'https://'+RECOVERY_REF+'.supabase.co');assert.equal(options.redirect,'error');
  const path=new URL(url).pathname,params=new URL(url).searchParams;
  const token=options.headers?.Authorization?.replace('Bearer ',''),account=sessions.get(token);
  if(path==='/auth/v1/token'){
   const input=JSON.parse(options.body),user=accounts.find(u=>u.email===input.email&&u.password===input.password);
   if(!user)return reply({},400);const t='token-'+user.id;sessions.set(t,user);return reply({access_token:t,user:{id:user.id}});
  }
  if(path==='/auth/v1/user')return account?reply({id:account.id}):reply({},401);
  if(path==='/auth/v1/logout'){assert.equal(params.get('scope'),'local');sessions.delete(token);return reply(null,204);}
  if(path==='/rest/v1/app_users')return reply([{id:account.id,active:true,roles:account.roles}]);
  if(path==='/rest/v1/jobs'){
   if(!account)return reply({},403);
   if(options.method==='PATCH')return reply({},directAllowed?204:403);
   const ids=expectedJobs(model,account).ids;
   const jobs=model.jobs.filter(j=>ids.includes(j.id)&&(params.get('lifecycle')==='eq.open'?j.lifecycle==='open':j.lifecycle!=='open'));
   if(leak&&account.roles.includes('helper')&&params.get('lifecycle')!=='eq.open')jobs.push({id:b,lifecycle:'archived'});
   return reply(jobs);
  }
  if(path.startsWith('/storage/v1/object/'))return reply({},403);
  throw Error('Unexpected synthetic endpoint');
 };
 return {key,office,demo,model,objects:[{bucket:'eigsti-job-files',key:a+'/'+b},{bucket:'vendor-price-sheets',key:b+'/'+a}],transport,sessions,calls,leak:()=>{leak=true;},allowDirect:()=>{directAllowed=true;}};
}
test('recovery sign-in rejects secret/source keys before requests and reads COPY nulls correctly',()=>{
 assert.throws(()=>publicRecoveryKey('sb_secret_not_for_employee_requests'),/RECOVERY_PUBLIC_KEY/);
 const jwt='header.'+Buffer.from(JSON.stringify({role:'anon',ref:SOURCE_REF})).toString('base64url')+'.signature';
 assert.throws(()=>publicRecoveryKey(jwt),/RECOVERY_PUBLIC_KEY/);
 const rows=sourceRows('COPY private.job_access (job_id, revoked_at) FROM stdin;\n'+a+'\t\\N\n\\.\n','private.job_access');
 assert.equal(rows[0].revoked_at,null);assert.equal(rows[0].job_id,a);
});
test('expected visibility preserves existing PM, lead history and helper open-assignment rules',()=>{
 const f=fixture();assert.deepEqual(expectedJobs(f.model,f.office).ids,[a,b]);
 assert.deepEqual(expectedJobs(f.model,f.demo[0]).ids,[a,b]);
 assert.deepEqual(expectedJobs(f.model,f.demo[2]).ids,[a]);
 f.model.access.find(r=>r.user_id===f.demo[2].id).revoked_at='2026-11-01';
 assert.deepEqual(expectedJobs(f.model,f.demo[2]).ids,[]);
 f.model.profiles.find(p=>p.id===f.demo[0].id).active='f';
 assert.throws(()=>expectedJobs(f.model,f.demo[0]),/RECOVERY_PROFILE_MISMATCH/);
});
test('actual Scheduling gateway verifies all seven restored identities, scopes and no-write boundaries without persisting tokens',async()=>{
 const f=fixture(),report=await checkRestoredSignins(f);
 assert.equal(report.accounts_verified,7);assert.equal(report.sign_in_verified,true);assert.equal(report.database_restore_verified,true);
 assert.equal(report.role_checks.filter(r=>r.roles.includes('helper')).length,4);
 assert.equal(f.sessions.size,0);assert.equal(report.browser_acceptance_verified,false);
 assert.ok(!JSON.stringify(report).includes('password'));assert.ok(!JSON.stringify(report).includes('token-'));
 assert.ok(f.calls.filter(c=>c.options.method==='PATCH').every(c=>c.url.includes('00000000-0000-0000-0000-000000000000')));
});
test('scope leakage or unexpected direct-write acceptance stops completion and closes the temporary session',async()=>{
 const f=fixture();f.leak();await assert.rejects(checkRestoredSignins(f),/RECOVERY_JOB_SCOPE/);assert.equal(f.sessions.size,0);
 const other=fixture();other.allowDirect();await assert.rejects(checkRestoredSignins(other),/RECOVERY_DIRECT_WRITE_ALLOWED/);assert.equal(other.sessions.size,0);
});
test('invalid office credentials cannot produce a recovery acceptance result',async()=>{
 const f=fixture();await assert.rejects(checkRestoredSignins({...f,office:{...f.office,password:'incorrect'}}),/RECOVERY_SIGN_IN_FAILED/);
 assert.equal(f.sessions.size,0);
});
