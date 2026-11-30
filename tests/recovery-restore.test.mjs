import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {copyInventory,assertSameData,compareManagedTables,selectRecoveryToc,guardSql,validationSql,runRecovery,BACKUP_RUN} from '../scripts/ops/restore-recovery-test.mjs';
import {RECOVERY_REF,SOURCE_REF} from '../scripts/ops/check-recovery-target.mjs';

const copy=rows=>'COPY public.jobs (id, note) FROM stdin;\n'+rows.map(x=>x+'\n').join('')+'\\.\n';
test('recovery compares exact COPY values regardless of physical row order and preserves duplicates',()=>{
 const a=copyInventory(copy(['a\tfirst','b\tsecond']));
 assert.equal(assertSameData(a,copyInventory(copy(['b\tsecond','a\tfirst']))).table_data_hashes_match,true);
 for(const rows of [['a\tchanged','b\tsecond'],['a\tfirst'],['a\tfirst','a\tfirst']])assert.throws(()=>assertSameData(a,copyInventory(copy(rows))),/RECOVERY_DATA_MISMATCH/);
 assert.throws(()=>copyInventory(copy(['a'])+copy(['b'])),/RECOVERY_DUPLICATE_TABLE/);
 assert.throws(()=>copyInventory('not a dump'),/RECOVERY_COPY_FORMAT/);
});
test('managed schemas must match all table definitions except reviewed disabled-versioning constraint',()=>{
 const body=Array.from({length:34},(_,i)=>`CREATE TABLE auth.table_${i} (\n    id uuid\n);\n`).join('');
 const target=body+"CREATE TABLE storage.buckets (\n    id text,\n    versioning_status text\n);\n";
 const source=body+"CREATE TABLE storage.buckets (\n    id text,\n    CONSTRAINT buckets_versioning_dark_check CHECK ((versioning_status = 'DISABLED'::text)),\n    versioning_status text\n);\n";
 assert.equal(compareManagedTables(source,target).auth_tables_match,true);
 assert.throws(()=>compareManagedTables(source,target.replace('id uuid','id text')),/RECOVERY_MANAGED_SCHEMA_MISMATCH/);
 assert.throws(()=>compareManagedTables(source,''),/RECOVERY_MANAGED_TABLE_COUNT/);
});
test('restore selection retains app ACLs and storage policies while excluding managed DDL and provider migration records',()=>{
 const policies=['eigsti_file_anon_boundary','eigsti_file_insert','eigsti_file_insert_boundary','eigsti_file_no_delete','eigsti_file_no_overwrite','eigsti_file_read','eigsti_file_read_boundary','vendor_price_storage_read','vendor_price_storage_upload'];
 const entries=['1; 2615 17769 SCHEMA - private postgres',...Array.from({length:100},(_,i)=>`${i+2}; 1255 ${i+100} FUNCTION public fn_${i}() postgres`),
  ...policies.map((p,i)=>`${i+102}; 3256 100 POLICY storage objects ${p} postgres`),
  '120; 0 100 TABLE DATA auth users supabase_auth_admin',
  '121; 0 101 TABLE DATA auth schema_migrations supabase_auth_admin',
  '122; 1259 102 TABLE auth users supabase_auth_admin',
  '123; 0 103 TABLE DATA storage objects supabase_storage_admin',
  '124; 826 104 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES postgres',
  '125; 0 0 ACL public TABLE jobs postgres'];
 entries.push('126; 3079 16393 EXTENSION - pgcrypto ','127; 0 0 ACL pg_catalog FUNCTION pg_reload_conf() supabase_admin');
 const result=selectRecoveryToc(entries.join('\n'));
 assert.match(result,/TABLE DATA auth users/);assert.match(result,/ACL public TABLE jobs/);
 assert.doesNotMatch(result,/schema_migrations|TABLE auth users|TABLE DATA storage|DEFAULT ACL/);
 assert.throws(()=>selectRecoveryToc(entries.filter(x=>!x.includes('SCHEMA - private')).join('\n')),/RECOVERY_TOC_INCOMPLETE/);
 assert.throws(()=>selectRecoveryToc(entries.join('\n')+'\n126; 3256 105 POLICY storage objects unknown_policy postgres'),/RECOVERY_UNKNOWN_STORAGE_POLICY/);
});
test('transaction guards refuse nonempty targets and retain atomic count and access checks without destructive resets',()=>{
 const tables={'auth.users':{count:10},'public.jobs':{count:15}};
 const guard=guardSql(tables),validation=validationSql(tables);
 assert.match(guard,/pg_advisory_xact_lock/);assert.match(guard,/RECOVERY_TARGET_NOT_EMPTY/);
 assert.match(guard,/EXISTS\(SELECT 1 FROM auth.users\)/);
 assert.match(guard,/SET LOCAL session_replication_role=replica/);
 assert.match(validation,/SET LOCAL session_replication_role=origin/);
 assert.match(validation,/FROM public.jobs\)<>15/);
 assert.match(validation,/RECOVERY_RLS_MISSING/);assert.match(validation,/RECOVERY_DIRECT_JOB_WRITES/);
 assert.doesNotMatch(guard+validation,/^\s*(drop|truncate|delete)\b/im);
 assert.doesNotMatch(guard+validation,/\bcommit\b/i);
});
test('restore driver enforces atomic execution, blocks nonempty targets, verifies lost-response outcomes without reapplying and rejects modified files',async()=>{
 const directory=await fs.mkdtemp(join(tmpdir(),'eigsti-restore-test-'));
 try{
  const sqls=['guard.sql','restore.sql','validation.sql'];
  const files=[];for(const name of sqls){const path=join(directory,name),text='-- synthetic '+name+'\n';await fs.writeFile(path,text);files.push({path,sha256:createHash('sha256').update(text).digest('hex')});}
  const schema=Array.from({length:35},(_,i)=>`CREATE TABLE auth.test_${i} (\n    id uuid\n);\n`).join('');
  await fs.writeFile(join(directory,'source-managed-schema.sql'),schema);
  const plan={directory,files,tables:copyInventory(copy(['a\tnote'])),target_ref:RECOVERY_REF,source_ref:SOURCE_REF,backup_run:BACKUP_RUN,dump_hash:'d1578587ca0d56d8bfbdb166fcc994e3959aa7728468aafea1ac5d0df1687f2d',expected_counts:{jobs:1}};
  const path=join(directory,'plan.json');await fs.writeFile(path,JSON.stringify(plan));
  let writes=0,queries=0,nonempty=false,wrongData=false;
  const run=async(binary,args,env)=>{
   assert.equal(env.PGUSER,'postgres.'+RECOVERY_REF);assert.ok(!args.join(' ').includes('secret'));
   if(args.includes('--command')){queries++;return JSON.stringify({transaction_read_only:true,server_major:17,public_tables:nonempty?1:0,private_schema_present:false,auth_users:0,storage_buckets:0,storage_objects:0});}
   if(args.includes('--single-transaction')){
    writes++;assert.ok(args.includes('ON_ERROR_STOP=1'));assert.equal(args.filter(a=>a==='--file').length,3);return '';
   }
   const destination=args.find(a=>a.startsWith('--file='))?.slice(7);assert.ok(destination);
   await fs.writeFile(destination,args.includes('--schema-only')?schema:copy([wrongData?'changed\tnote':'a\tnote']));return '';
  };
  const first=await runRecovery({},'secret',path,'apply',{run});
  assert.equal(writes,1);assert.equal(first.table_data_hashes_match,true);assert.equal(first.database_restore_verified,false);
  nonempty=true;await assert.rejects(runRecovery({},'secret',path,'apply',{run}),/RECOVERY_TARGET_NOT_EMPTY_OR_COMPATIBLE/);assert.equal(writes,1);
  const beforeQueries=queries;await runRecovery({},'secret',path,'verify',{run});assert.equal(writes,1);assert.equal(queries,beforeQueries);
  wrongData=true;await assert.rejects(runRecovery({},'secret',path,'verify',{run}),/RECOVERY_DATA_MISMATCH/);assert.equal(writes,1);
  await fs.appendFile(files[1].path,'changed');await assert.rejects(runRecovery({},'secret',path,'apply',{run}),/RECOVERY_PLAN_FILE_CHANGED/);assert.equal(writes,1);
  plan.target_ref=SOURCE_REF;await fs.writeFile(path,JSON.stringify(plan));await assert.rejects(runRecovery({},'secret',path,'verify',{run}),/RECOVERY_PLAN_MISMATCH/);
 }finally{
  const actual=await fs.realpath(directory),root=await fs.realpath(tmpdir());
  if(!resolve(actual).toLowerCase().startsWith((resolve(root)+sep).toLowerCase())||!actual.includes('eigsti-restore-test-'))throw Error('Unsafe test cleanup');
  await fs.rm(actual,{recursive:true,force:true});
 }
});
