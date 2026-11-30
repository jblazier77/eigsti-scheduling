import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DesignSession,finalizeDesign} from '../src/server/designs.ts';
import {designError} from '../src/server/design-http.ts';
const id='dd260000-0000-4000-8000-000000000001';
const config={url:'https://example.supabase.co',publishableKey:'sb_publishable_synthetic',environment:'test'};
const command={requestId:id,expectedRevision:1,action:'save',values:{title:'Synthetic stale edit'}};
test('both conflict formats return one definite HTTP 409 while preserving the submitted command',async()=>{
 for(const code of ['PT409','40001']){
  let calls=0;const original=JSON.stringify(command);
  const gateway=new DesignSession(config,'synthetic-user-token',async()=>{calls++;return Response.json({code,message:'Design changed. Reload before saving.'},{status:409});});
  let failure;try{await gateway.command(id,command);}catch(error){failure=error;}
  assert.equal(failure.code,'design_conflict');const response=designError(failure);
  assert.equal(response.status,409);assert.equal((await response.json()).code,'design_conflict');
  assert.equal(calls,1);assert.equal(JSON.stringify(command),original);
 }
});
test('Final recognizes non-retryable conflict without approving or auditing a newer snapshot',async()=>{
 const gateway={get:async()=>({revision:2,current_version:id}),version:async()=>{throw Error('Must not audit a different revision');}};
 await assert.rejects(finalizeDesign(config,'sb_secret_synthetic',{id,active:true,roles:['lead']},gateway,id,{...command,action:'final'},async()=>Response.json({code:'PT409',message:'Design changed. Reload before saving.'},{status:409})),error=>error.code==='design_conflict'&&error.status===409);
});
test('0027 wraps only API entry points, preserves private CAS, grants and rollback fixtures',()=>{
 const ddl=readFileSync('database/migrations/0027_closet_api_conflicts.sql','utf8');
 const batch=readFileSync('database/batches/0027_closet_api_conflicts.sql','utf8');
 assert.equal((ddl.match(/create or replace function /g)||[]).length,2);
 assert.equal((ddl.match(/exception when serialization_failure then/g)||[]).length,2);
 assert.equal((ddl.match(/if sqlerrm='Design changed\. Reload before saving\.'/g)||[]).length,2);
 assert.equal((ddl.match(/raise sqlstate 'PT409'/g)||[]).length,2);
 assert(!/create(?: or replace)? function private\./i.test(ddl));
 assert(!/\b(?:grant|revoke|update public\.|delete from|alter table)\b/i.test(ddl));
 assert(ddl.includes('Requires verified 0026'));assert(ddl.includes('0027 already present or partial'));
 assert.equal((batch.match(/insert into closet_checks values\(/g)||[]).length,62);
 assert.equal((batch.match(/^commit;$/gm)||[]).length,1);
 assert(batch.indexOf('rollback to savepoint closet_checks')<batch.lastIndexOf('\ncommit;'));
 assert(batch.includes('Private CAS implementation is unchanged'));
 assert(batch.includes('Final API conflict is non-retryable'));
});
