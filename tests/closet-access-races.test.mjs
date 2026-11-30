import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {accessRaces,accessRaceCases,accessCleanupSql,ACCESS_ACTOR,ACCESS_DESIGN} from '../scripts/ops/closet-access-races.mjs';
import {waitForBlocked} from '../scripts/ops/closet-concurrency.mjs';
import {RECOVERY_REF} from '../scripts/ops/check-recovery-target.mjs';
const job='dddddddd-dddd-4ddd-addd-dddddddddddd';
async function fixture(t){
 const folder=await fs.mkdtemp(join(tmpdir(),'eigsti-access-race-test-'));
 t.after(async()=>{const path=await fs.realpath(folder),root=await fs.realpath(tmpdir());if(!resolve(path).toLowerCase().startsWith((resolve(root)+sep).toLowerCase())||!path.includes('eigsti-access-race-test-'))throw Error('Unsafe test cleanup');await fs.rm(path,{recursive:true,force:true});});
 await fs.mkdir(join(folder,'closet-concurrency'));await fs.writeFile(join(folder,'closet-concurrency','result.json'),JSON.stringify({target_ref:RECOVERY_REF,simultaneous_save_verified:true,exact_retry_verified:true,synthetic_design_removed:true,existing_app_data_unchanged:true}));
 const flags={cleaned:false,collision:false,phase:null,pending:null,writerStarted:false,lockHeld:false,helperRead:1,state:'42501'},sessions=[],queries=[];
 const newSession=(binary,env)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);const index=sessions.length,isWriter=index>0&&index%2===0;
  let resolveDone;const done=isWriter?new Promise(resolve=>{resolveDone=resolve;}):Promise.resolve({code:0,state:null});
  const session={done,resolveDone,
   send(sql){queries.push(sql);const match=sql.match(/'changed-([^']+)'/);if(match){flags.pending=match[1];flags.writerStarted=false;flags.lockHeld=true;}if(isWriter){flags.writerStarted=true;assert.ok(sql.includes('save_closet_design'));}},
   async wait(kind){
    if(kind==='controller')return {locked:true};
    if(kind.startsWith('blocked-')){assert.equal(flags.lockHeld,true);assert.equal(flags.writerStarted,true);return {blocked:true};}
    if(kind.startsWith('changed-'))return {pid:100+index};
    if(kind.startsWith('writer-'))return {pid:200+index};
    throw Error('Unexpected marker');
   },
   async finish(sql){if(index>0&&!isWriter){if(sql==='commit;'){assert.equal(flags.writerStarted,true);flags.phase=flags.pending;}flags.lockHeld=false;sessions[index+1]?.resolveDone?.({code:3,state:flags.state});}return done;}
  };sessions.push(session);return session;
 };
 const run=async(binary,args,env)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.equal(env.PGSSLMODE,'verify-full');assert.ok(!args.join(' ').includes('secret'));
  if(args.includes('--data-only')){
   const file=args.find(a=>a.startsWith('--file=')).slice(7);if(file.includes('after-'))assert.equal(flags.cleaned,true);
   await fs.writeFile(file,'COPY public.jobs (id, title) FROM stdin;\noriginal\toriginal\n\\.\nCOPY public.app_users (id, active) FROM stdin;\noriginal\tt\n\\.\n');return '';
  }
  const sql=args.at(-1);queries.push(sql);
  if(sql.includes("'fixture_conflicts'"))return JSON.stringify({designs:flags.collision?1:0,fixture_conflicts:0,job_id:job,auth_users:10});
  if(sql.includes('delete from auth.users')){flags.cleaned=true;return '';}
  if(sql.includes("'denied_receipts'"))return JSON.stringify({revision:1,versions:1,denied_receipts:0});
  if(sql.includes("'fixture_auth'"))return JSON.stringify({auth_users:10,fixture_auth:0,fixture_profiles:0});
  if(sql.includes("'revision',("))return JSON.stringify({revision:sql.includes('98.5')?2:1});
  if(sql.includes("'versions',")){const count=flags.phase==='helper_demotion'?flags.helperRead:0;return JSON.stringify({designs:count,versions:count});}
  if(sql.includes('insert into auth.users')||sql.includes('update public.app_users')||sql.includes('update private.job_access'))return '';
  throw Error('Unexpected query');
 };
 return {folder,flags,newSession,run,sessions,queries};
}
test('three independent permission races preserve helper reads, deny writes and clean only synthetic resources',async t=>{
 const f=await fixture(t),report=await accessRaces({},'secret',f.folder,'run',f);
 assert.equal(report.role_assignment_races_verified,true);assert.deepEqual(report.race_checks.map(c=>c.visible_designs),[0,1,0]);
 assert.ok(report.race_checks.every(c=>c.denied_sqlstate==='42501'&&c.blocking_observed));
 assert.equal(report.restored_test_access_verified,true);assert.equal(report.synthetic_employee_and_design_removed,true);assert.equal(report.existing_app_data_unchanged,true);assert.equal(report.auth_user_count_unchanged,true);
 assert.equal(f.sessions.length,7);assert.equal(report.production_ready,false);
 const cleanup=await accessRaces({},'secret',f.folder,'cleanup',f);assert.equal(cleanup.role_assignment_races_verified,false);
});
test('a lost helper read permission fails acceptance but still cleans the test employee and draft',async t=>{
 const f=await fixture(t);f.flags.helperRead=0;
 await assert.rejects(accessRaces({},'secret',f.folder,'run',f),e=>e.message==='ACCESS_RACE_SCOPE_FAILED'&&e.test_stage==='racing_helper_demotion');assert.equal(f.flags.cleaned,true);
});
test('pre-existing scope conflicts block setup and never trigger cleanup of existing resources',async t=>{
 const f=await fixture(t);f.flags.collision=true;
 await assert.rejects(accessRaces({},'secret',f.folder,'run',f),/ACCESS_RACE_FIXTURE_COLLISION/);
 assert.equal(f.flags.cleaned,false);assert.ok(!f.queries.some(sql=>sql.includes('insert into auth.users')||sql.includes('delete from')));
});
test('race mutations and cleanup use exact reserved actor/design and job identities',()=>{
 const cases=accessRaceCases(job);assert.equal(cases.length,3);assert.equal(cases[1].visible,1);
 for(const c of cases){assert.ok(c.change.includes(ACCESS_ACTOR));assert.ok(c.restore.includes(ACCESS_ACTOR));assert.ok(c.change.includes('where '));}
 const sql=accessCleanupSql(job);assert.ok(sql.includes(ACCESS_DESIGN));assert.ok(sql.includes(ACCESS_ACTOR));assert.ok(sql.includes(job));
 assert.match(sql,/email is distinct from/);assert.match(sql,/owner_id<>/);assert.match(sql,/request_id in/);
 assert.doesNotMatch(sql,/\b(delete from|update) public\.(jobs|work_items)\b/i);assert.doesNotMatch(sql,/\b(drop|truncate)\b/i);
 assert.throws(()=>accessCleanupSql("injected'"),/ACCESS_RACE_RESULT_INVALID/);
});
test('each blocking observation has a fresh marker rather than replaying an earlier race result',async()=>{
 const kinds=[];let latest;
 const control={send(sql){latest=sql.match(/'kind','([^']+)'/)[1];kinds.push(latest);},async wait(kind){assert.equal(kind,latest);return {blocked:true};}};
 await waitForBlocked(control,101,102);await waitForBlocked(control,201,202);assert.equal(new Set(kinds).size,2);
});
