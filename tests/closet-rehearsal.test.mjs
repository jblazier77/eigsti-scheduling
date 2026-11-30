import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {batchFailure,rehearseCloset,REHEARSAL_STATE} from '../scripts/ops/rehearse-closet.mjs';
import {RECOVERY_REF} from '../scripts/ops/check-recovery-target.mjs';
import {BACKUP_RUN} from '../scripts/ops/restore-recovery-test.mjs';
const data=value=>'COPY public.jobs (id, title) FROM stdin;\n1\t'+value+'\n\\.\n';
async function fixture(t){
 const folder=await fs.mkdtemp(join(tmpdir(),'eigsti-rehearsal-test-'));
 t.after(async()=>{const actual=await fs.realpath(folder),root=await fs.realpath(tmpdir());if(!resolve(actual).toLowerCase().startsWith((resolve(root)+sep).toLowerCase())||!actual.includes('eigsti-rehearsal-test-'))throw Error('Unsafe test cleanup');await fs.rm(actual,{recursive:true,force:true});});
 await fs.writeFile(join(folder,'signin-result.json'),JSON.stringify({target_ref:RECOVERY_REF,backup_run:BACKUP_RUN,database_restore_verified:true,accounts_verified:7}));
 let present=false,batches=0,changed=false;
 const run=async(binary,args,env)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.equal(env.PGSSLMODE,'verify-full');assert.ok(!args.join(' ').includes('secret'));
  if(args.includes('--command')){
   const sql=args.at(-1);
   return sql===REHEARSAL_STATE?JSON.stringify({server_major:17,removal_0025_present:true,design_0026_present:present,fixture_auth:0,fixture_profiles:0,fixture_jobs:0}):JSON.stringify({designs:0,versions:0,imports:0,designs_rls:true,versions_rls:true,imports_rls:true});
  }
  assert.ok(args.includes('--data-only'));const file=args.find(a=>a.startsWith('--file=')).slice(7);
  await fs.writeFile(file,data(present&&changed?'changed':'original')+(present?'COPY public.closet_designs (id) FROM stdin;\n\\.\n':''));return '';
 };
 const runBatch=async(binary,args,env,sql)=>{
  assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.ok(args.includes('ON_ERROR_STOP=1'));assert.ok(args.includes('VERBOSITY=verbose'));
  assert.equal(await fs.readFile(args.at(-1),'utf8'),sql);
  present=true;batches++;return '58|0|0026 applied; synthetic fixtures removed\n';
 };
 return {folder,run,runBatch,batches:()=>batches,setPresent:()=>{present=true;},changeData:()=>{changed=true;}};
}
test('rehearsal uses fixed test target, reviewed batch, and verifies unchanged original rows',async t=>{
 const f=await fixture(t),report=await rehearseCloset({},'secret',f.folder,'apply',f);
 assert.equal(f.batches(),1);assert.equal(report.checks,58);assert.equal(report.failed,0);
 assert.equal(report.synthetic_fixtures_removed,true);assert.equal(report.existing_app_data_unchanged,true);
 assert.equal(report.production_0026_applied,false);assert.equal(report.production_ready,false);
 const verify=await rehearseCloset({},'secret',f.folder,'verify',f);assert.equal(verify.batch_receipt_verified,true);assert.equal(f.batches(),1);
 await assert.rejects(rehearseCloset({},'secret',f.folder,'apply',f),/REHEARSAL_ALREADY_PRESENT/);assert.equal(f.batches(),1);
});
test('changed restored data prevents a successful rehearsal report',async t=>{
 const f=await fixture(t);f.changeData();await assert.rejects(rehearseCloset({},'secret',f.folder,'apply',f),/RECOVERY_DATA_MISMATCH/);
 assert.equal(f.batches(),1);
});
test('verification after a missing completion receipt never invents 58 passing checks',async t=>{
 const f=await fixture(t);await rehearseCloset({},'secret',f.folder,'apply',f);
 await fs.unlink(join(f.folder,'closet-rehearsal','batch-passed.json'));
 const result=await rehearseCloset({},'secret',f.folder,'verify',f);
 assert.equal(result.batch_receipt_verified,false);assert.equal(result.checks,null);assert.equal(f.batches(),1);
});
test('native SQL errors disclose only SQLSTATE, line and known check labels',()=>{
 const e=batchFailure('psql:C:/private/batch.sql:123: ERROR: 42501: SECRET private payload','Known check|f\nSECRET other|f\n',"insert into closet_checks values('Known check',false);");
 assert.equal(e.sqlstate,'42501');assert.equal(e.sql_line,123);assert.deepEqual(e.failed_checks,['Known check']);
 assert.ok(!e.message.includes('SECRET'));assert.ok(!JSON.stringify(e).includes('SECRET'));
});
test('check mode reads current schema state without exporting, creating rehearsal files or executing migration',async t=>{
 const f=await fixture(t),stages=[];
 const result=await rehearseCloset({},'secret',f.folder,'check',{...f,onStage:stage=>stages.push(stage)});
 assert.equal(result.read_only,true);assert.equal(result.migration_executed,false);assert.equal(result.database_changed,false);
 assert.equal(result.migration_can_start,true);assert.equal(f.batches(),0);
 await assert.rejects(fs.stat(join(f.folder,'closet-rehearsal')),error=>error.code==='ENOENT');
 assert.deepEqual(stages,['reading_recovery_acceptance','validating_connection_input','reading_local_sql_batch','checking_target_read_only']);
 f.setPresent();const installed=await rehearseCloset({},'secret',f.folder,'check',f);
 assert.equal(installed.design_0026_present,true);assert.equal(installed.migration_can_start,false);assert.equal(f.batches(),0);
});
test('atomic rollback fixture has valid literal JSON and remains deliberately invalid as a design document',async()=>{
 const source=await fs.readFile('database/tests/0026_closet_designs.test.sql','utf8');
 const statement=source.split(/\r?\n/).find(line=>line.startsWith("update closet_fixture set v=v||'"));
 assert.ok(statement);
 const match=statement.match(/^update closet_fixture set v=v\|\|'([^']+)'::jsonb where k='atomic_entries';$/);
 assert.ok(match,'append fixture must be a complete JSON-literal SQL statement');
 const entries=JSON.parse(match[1]);assert.equal(entries.length,1);
 assert.equal(entries[0].id,'dd260000-0000-4000-8000-000000000050');
 assert.equal(entries[0].source_id,'atomic-invalid');assert.deepEqual(entries[0].holds,[]);
 assert.equal(entries[0].versions.length,1);assert.deepEqual(entries[0].versions[0].document,{});
 assert.equal(entries[0].versions[0].source.kind,'current');
 const batch=await fs.readFile('database/batches/0026_closet_designs.sql','utf8');
 assert.ok(batch.includes(statement));assert.equal((batch.match(/insert into closet_checks values\(/g)||[]).length,58);
 assert.ok(batch.indexOf('Closet checks failed; transaction must not commit')<batch.lastIndexOf('\ncommit;'));
});
