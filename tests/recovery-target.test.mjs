import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveryEnvironment,checkRecoveryTarget,inspectRecoveryTarget,RECOVERY_QUERY,RECOVERY_REF,SOURCE_REF} from '../scripts/ops/check-recovery-target.mjs';

test('recovery probe overrides source connection settings and refuses any other project',()=>{
 const pg=recoveryEnvironment({PGHOST:'db.'+SOURCE_REF+'.supabase.co',PGUSER:'postgres',PGDATABASE:'other',PGSERVICE:'source',PGSERVICEFILE:'source.conf',PGHOSTADDR:'127.0.0.1',PGOPTIONS:'-c default_transaction_read_only=off',EIGSTI_DB_ROOT_CERT:'root.crt'},'p@ssword');
 assert.equal(pg.PGHOST,'aws-0-us-east-1.pooler.supabase.com');
 assert.equal(pg.PGUSER,'postgres.'+RECOVERY_REF);assert.equal(pg.PGPORT,'5432');
 assert.equal(pg.PGSSLMODE,'verify-full');assert.equal(pg.PGSSLROOTCERT,'root.crt');
 for(const key of ['PGSERVICE','PGSERVICEFILE','PGHOSTADDR'])assert.equal(Object.hasOwn(pg,key),false);
 assert.equal(pg.PGOPTIONS,'');
 assert.match(RECOVERY_QUERY,/set local statement_timeout='15s'/);
 assert.match(RECOVERY_QUERY,/set local lock_timeout='3s'/);
 assert.throws(()=>recoveryEnvironment({},'secret',SOURCE_REF));
 assert.throws(()=>recoveryEnvironment({VERCEL:'1'},'secret'));
 assert.throws(()=>recoveryEnvironment({},''));
});
test('recovery probe sends no password in arguments and executes only read-only SQL',async()=>{
 const result=await checkRecoveryTarget({},'secret',async(binary,args,env)=>{
  assert.equal(env.PGPASSWORD,'secret');assert.ok(!args.join(' ').includes('secret'));
  assert.match(RECOVERY_QUERY,/^begin transaction read only;/);
  assert.match(RECOVERY_QUERY,/rollback;$/);
  assert.doesNotMatch(RECOVERY_QUERY,/\b(create|alter|drop|insert|update|delete|truncate|grant|revoke)\b/i);
  return JSON.stringify({transaction_read_only:true,server_major:17,public_tables:0,private_schema_present:false,auth_users:0,storage_buckets:0,storage_objects:0});
 });
 assert.equal(result.empty_application_target,true);assert.equal(result.database_changed,false);
 assert.equal(result.database_restore_verified,false);
});
test('nonempty or incompatible targets are reported without claiming restore readiness',async()=>{
 const result=await checkRecoveryTarget({},'secret',async()=>JSON.stringify({transaction_read_only:true,server_major:18,public_tables:1,auth_users:2,storage_buckets:0,storage_objects:0}));
 assert.equal(result.compatible_major,false);assert.equal(result.empty_application_target,false);
});
test('probe fails closed on missing or writable-session output',async()=>{
 await assert.rejects(checkRecoveryTarget({},'secret',async()=>'unexpected output'));
 await assert.rejects(checkRecoveryTarget({},'secret',async()=>''+JSON.stringify({transaction_read_only:false})));
});
test('managed schema inspection exports definitions only after an empty matching target check',async()=>{
 let calls=0;
 const report=await inspectRecoveryTarget({},'secret',{makeDirectory:async()=>'C:/private/schema-inspection',run:async(binary,args,env)=>{
  calls++;
  if(calls===1)return JSON.stringify({transaction_read_only:true,server_major:17,public_tables:0,private_schema_present:false,auth_users:0,storage_buckets:0,storage_objects:0});
  assert.ok(args.includes('--schema-only'));assert.ok(args.includes('--schema=auth'));assert.ok(args.includes('--schema=storage'));
  assert.ok(!args.includes('--data-only'));assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.ok(!args.join(' ').includes('secret'));
  return '';
 }});
 assert.equal(calls,2);assert.equal(report.target_schema_exported,true);assert.equal(report.contains_row_data,false);
 await assert.rejects(inspectRecoveryTarget({},'secret',{run:async()=>JSON.stringify({transaction_read_only:true,server_major:18}),makeDirectory:async()=>{throw Error('must not create directory');}}),/RECOVERY_TARGET_NOT_EMPTY_OR_COMPATIBLE/);
});
