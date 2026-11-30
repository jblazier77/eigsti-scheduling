import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {RECOVERY_BUCKETS,checkRecoveryStorageKey,recoveryStorageApi,recoverFiles} from '../scripts/ops/restore-recovery-files.mjs';
import {BACKUP_RUN} from '../scripts/ops/restore-recovery-test.mjs';
import {RECOVERY_REF,SOURCE_REF} from '../scripts/ops/check-recovery-target.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=data=>({ok:true,status:200,bytes:Buffer.from(JSON.stringify(data))});
function fixture(){
 const key='11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222';
 const blobs=new Map(),buckets=new Map(),local=new Map(),calls=[];
 const objects=Object.keys(RECOVERY_BUCKETS).map((bucket,i)=>{
  const bytes=Buffer.from('private file '+i),path='storage/'+(i?bucket+'/':'')+key;local.set(path,bytes);
  return {bucket,key,path,size:bytes.length,sha256:hash(bytes),mime:i?'application/pdf':'image/jpeg'};
 });
 let loseUpload=false;
 const api=async(path,options={})=>{
  calls.push({path,options});
  if(path==='/storage/v1/bucket?limit=100')return json([...buckets.values()]);
  if(path==='/storage/v1/bucket'&&options.method==='POST'){buckets.set(options.json.id,{...options.json});return json({name:options.json.id});}
  if(path.startsWith('/storage/v1/bucket/'))return json(buckets.get(path.split('/').at(-1)));
  if(path.startsWith('/storage/v1/object/list/')){
   const bucket=path.split('/').at(-1),keys=[...blobs.keys()].filter(p=>p.startsWith(bucket+'/')).map(p=>p.slice(bucket.length+1));
   if(!options.json.prefix)return json([...new Set(keys.map(k=>k.split('/')[0]))].map(name=>({name,id:null})));
   return json(keys.filter(k=>k.startsWith(options.json.prefix)).map(k=>({name:k.split('/')[1],id:'provider-object-id'})));
  }
  if(path.startsWith('/storage/v1/object/authenticated/')){
   const objectKey=path.slice('/storage/v1/object/authenticated/'.length);
   return blobs.has(objectKey)?{ok:true,status:200,bytes:blobs.get(objectKey)}:{ok:false,status:404};
  }
  if(path.startsWith('/storage/v1/object/')&&options.method==='POST'){
   const objectKey=path.slice('/storage/v1/object/'.length);assert.ok(!blobs.has(objectKey),'must not overwrite existing files');
   blobs.set(objectKey,options.bytes);if(loseUpload){loseUpload=false;throw Error('lost response');}return json({});
  }
  throw Error('Unexpected synthetic request');
 };
 return {manifest:{project_ref:SOURCE_REF,run_id:BACKUP_RUN,storage_objects:objects},api,readFile:async p=>local.get(p),local,buckets,blobs,calls,loseNextUpload:()=>{loseUpload=true;}};
}
test('file recovery uploads both private buckets with preserved settings, verifies bytes and safely replays',async()=>{
 const f=fixture();f.loseNextUpload();
 const first=await recoverFiles(f);assert.equal(first.storage_objects_verified,2);assert.equal(first.downloaded_hashes_match,true);assert.equal(first.database_restore_verified,false);
 for(const bucket of f.buckets.values()){assert.equal(bucket.public,false);assert.equal(bucket.versioning_status,'DISABLED');}
 const writes=f.calls.filter(c=>c.options.method==='POST'&&!c.path.includes('/list/')).length;
 const again=await recoverFiles(f);assert.equal(again.already_verified,2);
 assert.equal(f.calls.filter(c=>c.options.method==='POST'&&!c.path.includes('/list/')).length,writes);
});
test('corrupt local files fail before network use; conflicting target bytes are never overwritten',async()=>{
 const bad=fixture();bad.local.set(bad.manifest.storage_objects[0].path,Buffer.from('damaged'));
 await assert.rejects(recoverFiles(bad),/RECOVERY_STORAGE_HASH/);assert.equal(bad.calls.length,0);
 const f=fixture();await recoverFiles(f);f.blobs.set([...f.blobs.keys()][0],Buffer.from('changed'));
 const before=f.calls.filter(c=>c.path.startsWith('/storage/v1/object/')&&!c.path.includes('/list/')&&c.options.method==='POST').length;
 await assert.rejects(recoverFiles(f),/RECOVERY_STORAGE_HASH/);
 assert.equal(f.calls.filter(c=>c.path.startsWith('/storage/v1/object/')&&!c.path.includes('/list/')&&c.options.method==='POST').length,before);
});
test('unexpected target files, public buckets, source identities and unsafe archive paths fail closed',async()=>{
 const f=fixture();await recoverFiles(f);f.buckets.get('eigsti-job-files').public=true;
 await assert.rejects(recoverFiles(f),/RECOVERY_BUCKET_MISMATCH/);
 f.buckets.get('eigsti-job-files').public=false;
 f.blobs.set('eigsti-job-files/33333333-3333-4333-8333-333333333333/44444444-4444-4444-8444-444444444444',Buffer.from('unexpected'));
 await assert.rejects(recoverFiles(f),/RECOVERY_STORAGE_UNEXPECTED/);
 const unsafe=fixture();unsafe.manifest.storage_objects[0].path='../private';await assert.rejects(recoverFiles(unsafe),/RECOVERY_STORAGE_PATH/);assert.equal(unsafe.calls.length,0);
});
test('API credentials and transport are fixed to Recovery Test, bounded and never use upsert or redirects',async()=>{
 const jwt=ref=>'header.'+Buffer.from(JSON.stringify({role:'service_role',ref})).toString('base64url')+'.signature';
 assert.throws(()=>checkRecoveryStorageKey(jwt(SOURCE_REF)),/RECOVERY_STORAGE_KEY/);
 assert.throws(()=>checkRecoveryStorageKey('sb_publishable_wrong'),/RECOVERY_STORAGE_KEY/);
 checkRecoveryStorageKey(jwt(RECOVERY_REF));
 let calls=0;const api=recoveryStorageApi('sb_secret_test_key_12345',async(url,options)=>{
  calls++;assert.equal(new URL(url).origin,'https://'+RECOVERY_REF+'.supabase.co');assert.equal(options.redirect,'error');
  if(options.body){assert.equal(options.headers['x-upsert'],'false');assert.equal(options.headers['Content-Type'],'image/jpeg');}
  return new Response(Buffer.from('1234'));
 });
 await api('/storage/v1/object/eigsti-job-files/key',{method:'POST',bytes:Buffer.from('x'),mime:'image/jpeg'});
 await assert.rejects(api('/storage/v1/object/authenticated/key',{limit:2}),/RECOVERY_STORAGE_SIZE/);
 await assert.rejects(api('https://'+SOURCE_REF+'.supabase.co/storage/v1/bucket'),/RECOVERY_STORAGE_PATH/);assert.equal(calls,2);
});
