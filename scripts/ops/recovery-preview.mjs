// Isolated same-application browser review outside OneDrive. No deployment or
// source environment changes. Only the temporary copy receives test credentials.
import {promises as fs} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {parseEnv} from 'node:util';
import {join,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {RECOVERY_REF} from './check-recovery-target.mjs';
import {publicRecoveryKey} from './check-recovery-signin.mjs';
import {checkRecoveryStorageKey} from './restore-recovery-files.mjs';
import {operationError,safeFailure} from './failures.mjs';
export const PREVIEW_ROOT='C:/Users/jrbla/AppData/Local/Temp/eigsti-closet-review-20261123';
const ORIGIN='https://'+RECOVERY_REF+'.supabase.co';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const same=(a,b)=>resolve(a).toLowerCase()===resolve(b).toLowerCase();
export async function runtimeFingerprint(root){
 const entries=[];
 async function tree(relative){for(const entry of await fs.readdir(join(root,relative),{withFileTypes:true})){
  if(entry.isSymbolicLink())throw Error('PREVIEW_PATH_INVALID');
  const path=join(relative,entry.name);if(entry.isDirectory())await tree(path);else if(entry.isFile())entries.push([path.replaceAll('\\','/'),hash(await fs.readFile(join(root,path)))]);
 }}
 await tree('src');
 for(const path of ['package.json','package-lock.json','next.config.ts','tsconfig.json','docs/closet-source-inventory.json'])entries.push([path,hash(await fs.readFile(join(root,path)))]);
 entries.sort(([a],[b])=>a.localeCompare(b));return {files:entries.length,hash:hash(JSON.stringify(entries))};
}
export function previewValues(publicKey,secretKey){
 publicRecoveryKey(publicKey);checkRecoveryStorageKey(secretKey);
 if(!/^[A-Za-z0-9_.-]+$/.test(publicKey)||!/^[A-Za-z0-9_.-]+$/.test(secretKey))throw Error('PREVIEW_KEYS_INVALID');
 return {EIGSTI_ENVIRONMENT:'test',EIGSTI_DATA_MODE:'synthetic',EIGSTI_EXPECTED_PROJECT_REF:RECOVERY_REF,
  SUPABASE_URL:ORIGIN,SUPABASE_PUBLISHABLE_KEY:publicKey,SUPABASE_ADMIN_KEY:secretKey};
}
export function previewEnvironment(inherited,values){
 const clean={...inherited};
 for(const key of Object.keys(clean))if(/^(SUPABASE_|NEXT_PUBLIC_SUPABASE|EIGSTI_BACKUP_|EIGSTI_PG|EIGSTI_PSQL|EIGSTI_DB_|PG[A-Z_]|DATABASE_URL$|EIGSTI_BUILD_DIRECTORY$|VERCEL|NEXT_RUNTIME$)/.test(key))delete clean[key];
 return {...clean,...previewValues(values.SUPABASE_PUBLISHABLE_KEY,values.SUPABASE_ADMIN_KEY),NODE_ENV:'development'};
}
async function roots(source){
 const original=await fs.realpath(source),target=await fs.realpath(PREVIEW_ROOT);
 if(!same(target,PREVIEW_ROOT)||same(original,target)||target.toLowerCase().includes('onedrive'))throw Error('PREVIEW_PATH_INVALID');
 if(!same(await fs.realpath(join(target,'src')),join(target,'src'))||!same(await fs.realpath(join(target,'node_modules')),join(target,'node_modules')))throw Error('PREVIEW_PATH_INVALID');
 const next=await fs.realpath(join(target,'node_modules','next','dist','bin','next'));
 if(!next.toLowerCase().startsWith((resolve(target,'node_modules')+sep).toLowerCase()))throw Error('PREVIEW_PATH_INVALID');
 const a=await runtimeFingerprint(original),b=await runtimeFingerprint(target);
 if(a.hash!==b.hash||a.files!==b.files)throw Error('PREVIEW_SOURCE_CHANGED');
 return {original,target,next,fingerprint:a};
}
export async function acceptedRecovery(folder,source=process.cwd()){
 let raw;
 try{raw=await fs.readFile(join(folder,'closet-access-races','result.json'),'utf8');}
 catch(error){
  if(error.code!=='ENOENT')throw error;
  // A missing temporary report is not a reason to replay destructive drills.
  // This separate record explicitly preserves historical operator evidence;
  // it is never presented as a newly executed test or a production approval.
  const record=JSON.parse(await fs.readFile(join(source,'docs','closet-preview-resume.json'),'utf8'));
  if(record.target_ref!==RECOVERY_REF||record.evidence_kind!=='historical_operator_results_and_current_metadata'||record.production_ready!==false||record.historical_access_races_passed!==true||record.current_schema_observation?.date!=='2026-11-23'||record.current_schema_observation?.design_tables_rls_enabled!==true)throw Error('PREVIEW_ACCEPTANCE_REQUIRED');
  return 'documented_operator_history_not_a_new_test';
 }
 const result=JSON.parse(raw);
 if(result.target_ref!==RECOVERY_REF||!result.role_assignment_races_verified||!result.synthetic_employee_and_design_removed||!result.existing_app_data_unchanged||!result.auth_user_count_unchanged)throw Error('PREVIEW_ACCEPTANCE_REQUIRED');
 return 'original_access_race_report';
}
export async function inspectPreview(source,folder){
 const evidence=await acceptedRecovery(folder,source);const {target,fingerprint}=await roots(source);
 return {target_ref:RECOVERY_REF,preview_directory:target,runtime_files_verified:fingerprint.files,runtime_matches:true,
  acceptance_evidence:evidence,source_configuration_changed:false,database_changed:false,server_started:false};
}
export async function configurePreview(source,folder,input,{transport=fetch,checkRoots=roots}={}){
 await acceptedRecovery(folder,source);
 const {target,fingerprint}=await checkRoots(source),values=previewValues(input.public_key,input.secret_key);
 // Do not replace an existing private configuration, even in the temporary copy.
 try{await fs.stat(join(target,'.env.local'));throw Error('PREVIEW_ALREADY_CONFIGURED');}catch(error){if(error.code!=='ENOENT')throw error;}
 // Verify admin-key authority through Auth, not a table whose SQL privileges
 // deliberately differ from employee access. Never broaden grants for setup.
 for(const [key,path] of [[input.public_key,'/auth/v1/settings'],[input.secret_key,'/auth/v1/admin/users?page=1&per_page=1']]){
  const response=await transport(ORIGIN+path,{headers:{apikey:key,...(key===input.secret_key&&!key.startsWith('sb_secret_')?{Authorization:'Bearer '+key}:{})},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  await response.body?.cancel();if(!response.ok){
   const error=Error('PREVIEW_KEY_REJECTED');
   error.previewKeyKind=path==='/auth/v1/settings'?'publishable':'secret';
   error.httpStatus=response.status;
   throw error;
  }
 }
 const content=Object.entries(values).map(([key,value])=>key+'='+JSON.stringify(value)).join('\n')+'\n';
 await fs.writeFile(join(target,'.env.local'),content,{flag:'wx',mode:0o600});
 await fs.writeFile(join(target,'recovery-preview.json'),JSON.stringify({target_ref:RECOVERY_REF,runtime:fingerprint,port:4311},null,2),{mode:0o600});
 return {target_ref:RECOVERY_REF,preview_directory:target,runtime_files_verified:fingerprint.files,private_configuration_saved:true,
  source_configuration_changed:false,database_changed:false,preview_url:'http://127.0.0.1:4311/designs',server_started:false};
}
async function portAvailable(){await new Promise((accept,reject)=>{const server=createServer();server.once('error',()=>reject(operationError('PREVIEW_PORT_IN_USE')));server.listen(4311,'127.0.0.1',()=>server.close(error=>error?reject(error):accept()));});}
export async function startPreview(source,folder){
 await acceptedRecovery(folder,source);
 const {target,next,fingerprint}=await roots(source),marker=JSON.parse(await fs.readFile(join(target,'recovery-preview.json'),'utf8'));
 const values=parseEnv(await fs.readFile(join(target,'.env.local'),'utf8'));
 if(marker.target_ref!==RECOVERY_REF||marker.port!==4311||marker.runtime.hash!==fingerprint.hash||values.SUPABASE_URL!==ORIGIN||values.EIGSTI_EXPECTED_PROJECT_REF!==RECOVERY_REF||values.EIGSTI_ENVIRONMENT!=='test'||values.EIGSTI_DATA_MODE!=='synthetic')throw Error('PREVIEW_CONFIG_MISMATCH');
 // Other automatically loaded dotenv files must not introduce source credentials.
 const conflicting=(await fs.readdir(target)).filter(name=>/^\.env(?:\.(?:development|production|test)(?:\.local)?)?$/.test(name));
 if(conflicting.length)throw Error('PREVIEW_CONFIG_MISMATCH');
 await portAvailable();
 console.log('Starting the isolated Recovery Test app at http://127.0.0.1:4311/designs');
 console.log('Keep this window open. Stop with Ctrl+C. Scheduling foundation settings remain unchanged.');
 const child=spawn(process.execPath,[next,'dev','--hostname','127.0.0.1','--port','4311'],{cwd:target,env:previewEnvironment(process.env,values),windowsHide:true,stdio:'inherit'});
 // Console Ctrl+C is delivered to Next as well. Give its normal shutdown time
 // before a fallback; avoid terminating it before its worker cleanup runs.
 const interrupt=()=>{setTimeout(()=>{if(child.exitCode===null)child.kill();},5000).unref();};
 process.on('SIGINT',interrupt);
 try{await new Promise((accept,reject)=>{child.once('error',()=>reject(operationError('TOOL_UNAVAILABLE')));child.once('exit',code=>code===0||code===130||code===null?accept():reject(operationError('PREVIEW_SERVER_FAILED')));});}
 finally{process.removeListener('SIGINT',interrupt);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let stage='checking_arguments';
 try{
  const [mode,directory]=process.argv.slice(2);if(!['--check','--configure','--start'].includes(mode)||!directory||process.argv.length!==4)throw Error('PREVIEW_CONFIG_MISMATCH');
  const folder=await fs.realpath(resolve(directory));
  if(mode==='--check'){stage='checking_isolated_copy';console.log(JSON.stringify(await inspectPreview(process.cwd(),folder),null,2));}
  else if(mode==='--configure'){
   stage='reading_private_api_keys';let encoded='';for await(const chunk of process.stdin){encoded+=chunk.toString('ascii');if(encoded.length>32768)throw Error('PREVIEW_KEYS_INVALID');}
   const input=JSON.parse(decodeURIComponent(encoded.replace(/\r?\n$/,'')));stage='validating_isolated_copy_and_keys';
   console.log(JSON.stringify(await configurePreview(process.cwd(),folder,input),null,2));
  }else{stage='starting_isolated_preview';await startPreview(process.cwd(),folder);}
 }catch(error){console.error(safeFailure(error?.code==='ENOENT'?operationError('PREVIEW_LOCAL_FILE_MISSING'):error?.code?error:operationError(error?.message))+' Preview setup stopped during '+stage+'. Keep credentials private; no deployment was made.');
  if(error?.message==='PREVIEW_KEY_REJECTED'&&['publishable','secret'].includes(error.previewKeyKind)&&Number.isInteger(error.httpStatus)&&error.httpStatus>=100&&error.httpStatus<=599)console.error(JSON.stringify({rejected_key:error.previewKeyKind,http_status:error.httpStatus}));
  process.exitCode=1;}
}
