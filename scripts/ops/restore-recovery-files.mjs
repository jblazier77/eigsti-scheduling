// Fixed-target file-byte recovery. No source API, overwrite, deletion or SQL.
import {promises as fs} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {hashFile} from './archive.mjs';
import {RECOVERY_REF,SOURCE_REF} from './check-recovery-target.mjs';
import {BACKUP_RUN} from './restore-recovery-test.mjs';
import {operationError,safeFailure} from './failures.mjs';
const ORIGIN='https://'+RECOVERY_REF+'.supabase.co';
const MANIFEST_HASH='8ecdfcf9f9649b048eaceb7fadba150629d682ad386af3f850cc9bc827252489';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const RECOVERY_BUCKETS={
 'eigsti-job-files':{public:false,file_size_limit:10485760,allowed_mime_types:['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'],versioning_status:'DISABLED'},
 'vendor-price-sheets':{public:false,file_size_limit:20971520,allowed_mime_types:['application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv'],versioning_status:'DISABLED'}
};
export function checkRecoveryStorageKey(key){
 if(typeof key!=='string'||key.length>4096||/[\s\x00-\x1f]/.test(key))throw Error('RECOVERY_STORAGE_KEY');
 if(/^sb_secret_[A-Za-z0-9_-]{10,}$/.test(key))return;
 try{const jwt=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());if(jwt.role==='service_role'&&jwt.ref===RECOVERY_REF)return;}catch{}
 throw Error('RECOVERY_STORAGE_KEY');
}
export function assertBucket(bucket){
 const expected=RECOVERY_BUCKETS[bucket?.id];
 if(!expected||bucket.public!==false||Number(bucket.file_size_limit)!==expected.file_size_limit||
  JSON.stringify([...(bucket.allowed_mime_types||[])].sort())!==JSON.stringify([...expected.allowed_mime_types].sort())||
  bucket.versioning_status!=='DISABLED'||bucket.lifecycle_configuration!=null||bucket.type&&bucket.type!=='STANDARD')throw Error('RECOVERY_BUCKET_MISMATCH');
}
async function bytesLimited(response,limit){
 const chunks=[];let size=0;
 if(response.body)for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw Error('RECOVERY_STORAGE_SIZE');chunks.push(chunk);}
 return Buffer.concat(chunks);
}
export function recoveryStorageApi(key,transport=fetch){
 checkRecoveryStorageKey(key);
 return async(path,{method='GET',json,bytes,mime,limit=1024*1024}={})=>{
  if(!path.startsWith('/storage/v1/')||path.includes('..')||/[?#]/.test(path)&&!path.endsWith('?limit=100'))throw Error('RECOVERY_STORAGE_PATH');
  const url=new URL(path,ORIGIN);if(url.origin!==ORIGIN)throw Error('RECOVERY_STORAGE_PATH');
  const response=await transport(url.href,{method,headers:{apikey:key,Authorization:'Bearer '+key,...(json?{'Content-Type':'application/json'}:{}),...(bytes?{'Content-Type':mime,'x-upsert':'false','Cache-Control':'max-age=3600'}:{})},
   body:json?JSON.stringify(json):bytes,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});
  if(!response.ok){if([401,403].includes(response.status))throw Error('RECOVERY_STORAGE_AUTH');return {ok:false,status:response.status};}
  const data=await bytesLimited(response,limit);return {ok:true,status:response.status,bytes:data};
 };
}
async function jsonReply(reply){if(!reply.ok)throw Error('RECOVERY_STORAGE_API');try{return JSON.parse(reply.bytes.toString('utf8'));}catch{throw Error('RECOVERY_STORAGE_API');}}
async function pathsInBucket(api,bucket){
 const roots=await jsonReply(await api('/storage/v1/object/list/'+bucket,{method:'POST',json:{prefix:'',limit:100,offset:0,sortBy:{column:'name',order:'asc'}}}));
 if(!Array.isArray(roots)||roots.length>=100)throw Error('RECOVERY_STORAGE_UNEXPECTED');
 const result=[];
 for(const folder of roots){
  if(!UUID.test(folder.name)||folder.id)throw Error('RECOVERY_STORAGE_UNEXPECTED');
  const files=await jsonReply(await api('/storage/v1/object/list/'+bucket,{method:'POST',json:{prefix:folder.name+'/',limit:100,offset:0,sortBy:{column:'name',order:'asc'}}}));
  if(!Array.isArray(files)||files.length>=100)throw Error('RECOVERY_STORAGE_UNEXPECTED');
  for(const file of files){if(!UUID.test(file.name)||!file.id)throw Error('RECOVERY_STORAGE_UNEXPECTED');result.push(folder.name+'/'+file.name);}
 }
 return result;
}
export async function recoverFiles({manifest,readFile,api}){
 if(manifest.project_ref!==SOURCE_REF||manifest.run_id!==BACKUP_RUN||manifest.storage_objects?.length!==2)throw Error('RECOVERY_BACKUP_MISMATCH');
 const objects=manifest.storage_objects,expected=new Map();
 // Verify every local byte before making any target writes.
 for(const object of objects){
  const bucket=object.bucket||'eigsti-job-files';
  if(!RECOVERY_BUCKETS[bucket]||!object.key?.split('/').every(v=>UUID.test(v))||object.key.split('/').length!==2||!Number.isSafeInteger(object.size)||object.size<1||object.size>RECOVERY_BUCKETS[bucket].file_size_limit)throw Error('RECOVERY_STORAGE_PATH');
  const path='storage/'+(bucket==='vendor-price-sheets'?bucket+'/':'')+object.key;
  if(object.path!==path||expected.has(bucket+'/'+object.key))throw Error('RECOVERY_STORAGE_PATH');
  const bytes=await readFile(path);if(bytes.length!==object.size||digest(bytes)!==object.sha256)throw Error('RECOVERY_STORAGE_HASH');
  expected.set(bucket+'/'+object.key,{...object,bucket,bytes});
 }
 const buckets=await jsonReply(await api('/storage/v1/bucket?limit=100'));
 if(!Array.isArray(buckets)||buckets.length>2||buckets.some(b=>!RECOVERY_BUCKETS[b.id]))throw Error('RECOVERY_STORAGE_UNEXPECTED');
 for(const bucket of buckets){assertBucket(bucket);for(const path of await pathsInBucket(api,bucket.id))if(!expected.has(bucket.id+'/'+path))throw Error('RECOVERY_STORAGE_UNEXPECTED');}
 for(const [id,config] of Object.entries(RECOVERY_BUCKETS)){
  if(!buckets.some(b=>b.id===id)){
   const created=await api('/storage/v1/bucket',{method:'POST',json:{id,name:id,type:'STANDARD',...config}});
   if(!created.ok)throw Error('RECOVERY_STORAGE_API');
  }
  assertBucket(await jsonReply(await api('/storage/v1/bucket/'+id)));
 }
 let uploaded=0,alreadyVerified=0;
 for(const object of expected.values()){
  const path='/storage/v1/object/authenticated/'+object.bucket+'/'+object.key;
  let downloaded=await api(path,{limit:object.size});
  if(!downloaded.ok){
   if(downloaded.status!==404&&downloaded.status!==400)throw Error('RECOVERY_STORAGE_API');
   // An upload's lost response is reconciled by downloading; never overwrite.
   try{await api('/storage/v1/object/'+object.bucket+'/'+object.key,{method:'POST',bytes:object.bytes,mime:object.mime});}catch(error){if(error.message==='RECOVERY_STORAGE_AUTH')throw error;}
   uploaded++;downloaded=await api(path,{limit:object.size});
  }else alreadyVerified++;
  if(!downloaded.ok)throw Error('RECOVERY_STORAGE_API');
  if(downloaded.bytes.length!==object.size||digest(downloaded.bytes)!==object.sha256)throw Error('RECOVERY_STORAGE_HASH');
 }
 for(const bucket of Object.keys(RECOVERY_BUCKETS)){
  const actual=await pathsInBucket(api,bucket),wanted=[...expected.values()].filter(o=>o.bucket===bucket).map(o=>o.key);
  if(JSON.stringify(actual.sort())!==JSON.stringify(wanted.sort()))throw Error('RECOVERY_STORAGE_UNEXPECTED');
 }
 return {target_ref:RECOVERY_REF,backup_run:BACKUP_RUN,private_buckets_verified:2,storage_objects_verified:2,
  upload_attempts:uploaded,already_verified:alreadyVerified,downloaded_hashes_match:true,source_database_changed:false,
  sign_in_verified:false,database_restore_verified:false,note:'Private file bytes recovered and downloaded hashes match. Restored sign-in and employee access checks remain pending.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3)throw Error('RECOVERY_ARGUMENTS_INVALID');
  const folder=await fs.realpath(resolve(process.argv[2])),manifestPath=join(folder,'manifest.json');
  if(await hashFile(manifestPath)!==MANIFEST_HASH)throw Error('RECOVERY_BACKUP_MISMATCH');
  // Prior database acceptance is required, without reapplying or changing it.
  const result=JSON.parse(await fs.readFile(join(folder,'restore-plan-FVdE6R','database-result.json'),'utf8'));
  if(result.target_ref!==RECOVERY_REF||result.backup_run!==BACKUP_RUN||result.tables_verified!==52||result.rows_verified!==851||result.table_data_hashes_match!==true)throw Error('RECOVERY_PLAN_MISMATCH');
  let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>16384)throw Error('RECOVERY_STORAGE_KEY');}
  const api=recoveryStorageApi(decodeURIComponent(encoded.replace(/\r?\n$/,'')));
  const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
  const report=await recoverFiles({manifest,readFile:path=>fs.readFile(join(folder,...path.split('/'))),api});
  await fs.writeFile(join(folder,'storage-result.json'),JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify(report,null,2));
 }catch(error){console.error(safeFailure(error?.code?error:operationError(error?.message))+' File recovery stopped. Matching existing files can be verified on retry; no overwrite or deletion was requested.');process.exitCode=1;}
}
