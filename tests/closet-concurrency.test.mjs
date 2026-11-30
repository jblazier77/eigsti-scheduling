import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {closetConcurrency,concurrencyCleanupSql,waitForBlocked,FIXTURE} from '../scripts/ops/closet-concurrency.mjs';
import {RECOVERY_REF} from '../scripts/ops/check-recovery-target.mjs';
async function fixture(t){
 const folder=await fs.mkdtemp(join(tmpdir(),'eigsti-concurrency-test-'));
 t.after(async()=>{const path=await fs.realpath(folder),root=await fs.realpath(tmpdir());if(!resolve(path).toLowerCase().startsWith((resolve(root)+sep).toLowerCase())||!path.includes('eigsti-concurrency-test-'))throw Error('Unsafe test cleanup');await fs.rm(path,{recursive:true,force:true});});
 await fs.mkdir(join(folder,'closet-rehearsal'));await fs.writeFile(join(folder,'closet-rehearsal','result.json'),JSON.stringify({target_ref:RECOVERY_REF,checks:58,failed:0,batch_receipt_verified:true,existing_app_data_unchanged:true}));
 const flags={aHeld:false,bStarted:false,aCommitted:false,cleaned:false,collision:false,state:'40001'},sessions=[],sqls=[];
 let resolveB;const doneB=new Promise(resolve=>{resolveB=resolve;});
 const newSession=(binary,env)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);const index=sessions.length;
  const session={
   send(sql){sqls.push(sql);if(index===1)flags.aHeld=true;if(index===2){flags.bStarted=true;assert.match(sql,/save_closet_design/);}},
   async wait(kind){
    if(kind==='controller')return {locked:true};
    if(index===0&&kind.startsWith('blocked-')){assert.equal(flags.aHeld,true);assert.equal(flags.bStarted,true);assert.equal(flags.aCommitted,false);return {blocked:true};}
    if(index===1&&kind==='saved-a')return {pid:101,result:{revision:2}};
    if(index===2&&kind==='ready-b')return {pid:102};
    throw Error('Unexpected marker');
   },
   done:index===2?doneB:Promise.resolve({code:0,state:null}),
   async finish(sql){if(index===1&&sql==='commit;'){assert.equal(flags.bStarted,true);flags.aCommitted=true;resolveB({code:3,state:flags.state});}return this.done;}
  };sessions.push(session);return session;
 };
 const run=async(binary,args,env)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.equal(env.PGSSLMODE,'verify-full');assert.ok(!args.join(' ').includes('secret'));
  if(args.includes('--data-only')){const file=args.find(a=>a.startsWith('--file=')).slice(7);if(file.includes('after-'))assert.equal(flags.cleaned,true);await fs.writeFile(file,'COPY public.jobs (id, title) FROM stdin;\n1\toriginal\n\\.\nCOPY public.closet_designs (id) FROM stdin;\n\\.\n');return '';}
  const sql=args.at(-1);sqls.push(sql);
  if(sql.includes("'actor_valid'"))return JSON.stringify({designs:flags.collision?1:0,fixture_receipts:0,actor_valid:true});
  if(sql.includes('delete from public.closet_design_versions')){flags.cleaned=true;return '';}
  if(sql.includes("'loser_receipts'"))return JSON.stringify({revision:2,versions:2,winner_width:'96.5',loser_receipts:0});
  if(sql.includes("'revision',("))return JSON.stringify({revision:1});
  if(sql.includes("'result',public.save_closet_design"))return JSON.stringify({result:{revision:2,replayed:true}});
  throw Error('Unexpected query');
 };
 return {folder,flags,newSession,run,sessions,sqls};
}
test('independent blocked save, CAS conflict, exact replay and cleanup are required before acceptance',async t=>{
 const f=await fixture(t),report=await closetConcurrency({},'secret',f.folder,'run',f);
 assert.equal(report.simultaneous_save_verified,true);assert.equal(report.conflict_sqlstate,'40001');assert.equal(report.exact_retry_verified,true);
 assert.equal(report.synthetic_design_removed,true);assert.equal(report.existing_app_data_unchanged,true);assert.equal(f.sessions.length,3);
 assert.equal(report.role_assignment_races_verified,false);assert.equal(report.production_ready,false);
 const cleanup=await closetConcurrency({},'secret',f.folder,'cleanup',f);assert.equal(cleanup.simultaneous_save_verified,false);assert.equal(cleanup.existing_app_data_unchanged,true);
});
test('unexpected conflict result cannot pass and still removes the controlled fixture',async t=>{
 const f=await fixture(t);f.flags.state='42501';
 await assert.rejects(closetConcurrency({},'secret',f.folder,'run',f),error=>error.message==='CONCURRENCY_CONFLICT_MISSING'&&error.test_stage==='overlapping_database_saves');
 assert.equal(f.flags.cleaned,true);
});
test('pre-existing designs prevent fixture creation and cleanup of any existing data',async t=>{
 const f=await fixture(t);f.flags.collision=true;
 await assert.rejects(closetConcurrency({},'secret',f.folder,'run',f),/CONCURRENCY_FIXTURE_COLLISION/);
 assert.equal(f.flags.cleaned,false);assert.equal(f.sessions.length,1);
 assert.ok(!f.sqls.some(sql=>sql.includes('delete from')));
});
test('blocking must be observed across distinct backend PIDs and cleanup is restricted to exact test identities',async()=>{
 let calls=0;const controller={send(sql){assert.match(sql,/pg_blocking_pids\(102\)/);},async wait(){return {blocked:++calls>1};}};
 assert.equal(await waitForBlocked(controller,101,102,{delay:async()=>{}}),true);
 await assert.rejects(waitForBlocked(controller,101,101),/CONCURRENCY_OVERLAP_NOT_PROVEN/);
 const sql=concurrencyCleanupSql();assert.ok(sql.includes(FIXTURE));assert.match(sql,/owner_id<>/);assert.match(sql,/operation='closet_design' and request_id in/);
 assert.doesNotMatch(sql,/\b(?:delete from|update)\s+(?:public\.)?(?:jobs|work_items|app_users)\b/i);
 assert.doesNotMatch(sql,/\b(?:drop|truncate)\b/i);
});
