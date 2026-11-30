import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {previewValues,previewEnvironment,runtimeFingerprint,configurePreview,acceptedRecovery} from '../scripts/ops/recovery-preview.mjs';
import {RECOVERY_REF,SOURCE_REF} from '../scripts/ops/check-recovery-target.mjs';
const pub='sb_publishable_test_key_12345',secret='sb_secret_private_key_12345';
async function fixture(t){
 const directory=await fs.mkdtemp(join(tmpdir(),'eigsti-preview-test-'));
 t.after(async()=>{const actual=await fs.realpath(directory),root=await fs.realpath(tmpdir());if(!resolve(actual).toLowerCase().startsWith((resolve(root)+sep).toLowerCase())||!actual.includes('eigsti-preview-test-'))throw Error('Unsafe test cleanup');await fs.rm(actual,{recursive:true,force:true});});
 const folder=join(directory,'recovery'),target=join(directory,'app');await fs.mkdir(join(folder,'closet-access-races'),{recursive:true});await fs.mkdir(join(target,'src'),{recursive:true});
 await fs.writeFile(join(folder,'closet-access-races','result.json'),JSON.stringify({target_ref:RECOVERY_REF,role_assignment_races_verified:true,synthetic_employee_and_design_removed:true,existing_app_data_unchanged:true,auth_user_count_unchanged:true}));
 await fs.writeFile(join(target,'src','page.tsx'),'synthetic source');
 await fs.mkdir(join(target,'docs'));await fs.writeFile(join(target,'docs','closet-source-inventory.json'),'{}');
 for(const file of ['package.json','package-lock.json','next.config.ts','tsconfig.json'])await fs.writeFile(join(target,file),'{}');
 const fingerprint=await runtimeFingerprint(target);
 return {folder,target,checkRoots:async()=>({target,fingerprint})};
}
test('preview environment binds only Recovery Test, strips inherited source/backup secrets and keeps keys server-side',()=>{
 const values=previewValues(pub,secret),env=previewEnvironment({PATH:'tools',PGPASSWORD:'source-db',EIGSTI_BACKUP_PASSPHRASE:'archive-secret',SUPABASE_URL:'https://'+SOURCE_REF+'.supabase.co',SUPABASE_ADMIN_KEY:'source-admin',NEXT_PUBLIC_SUPABASE_URL:'source-url',VERCEL_ENV:'production',NODE_ENV:'production'},values);
 assert.equal(env.PATH,'tools');assert.equal(env.SUPABASE_URL,'https://'+RECOVERY_REF+'.supabase.co');assert.equal(env.SUPABASE_ADMIN_KEY,secret);assert.equal(env.NODE_ENV,'development');
 assert.equal(env.EIGSTI_DATA_MODE,'synthetic');assert.equal(env.EIGSTI_ENVIRONMENT,'test');
 for(const key of ['PGPASSWORD','EIGSTI_BACKUP_PASSPHRASE','NEXT_PUBLIC_SUPABASE_URL','VERCEL_ENV'])assert.equal(Object.hasOwn(env,key),false);
 assert.ok(!Object.keys(env).some(k=>k.startsWith('NEXT_PUBLIC_')&&env[k]===secret));
 assert.throws(()=>previewValues(secret,secret),/RECOVERY_PUBLIC_KEY/);
 const sourceJwt='header.'+Buffer.from(JSON.stringify({role:'service_role',ref:SOURCE_REF})).toString('base64url')+'.signature';
 assert.throws(()=>previewValues(pub,sourceJwt),/RECOVERY_STORAGE_KEY/);
});
test('source fingerprint changes when runtime or lockfile changes',async t=>{
 const f=await fixture(t),before=await runtimeFingerprint(f.target);await fs.appendFile(join(f.target,'src','page.tsx'),'changed');
 assert.notEqual((await runtimeFingerprint(f.target)).hash,before.hash);
});
test('configuration validates target keys, creates only the isolated private file and never returns key values',async t=>{
 const f=await fixture(t),urls=[];
 const result=await configurePreview('source',f.folder,{public_key:pub,secret_key:secret},{checkRoots:f.checkRoots,transport:async(url,options)=>{urls.push(url);assert.equal(new URL(url).origin,'https://'+RECOVERY_REF+'.supabase.co');assert.equal(options.redirect,'error');assert.equal(Object.hasOwn(options.headers,'Authorization'),false);return new Response('{}');}});
 assert.equal(urls.length,2);assert.equal(result.source_configuration_changed,false);assert.equal(result.database_changed,false);assert.equal(result.server_started,false);
 assert.equal(new URL(urls[1]).pathname,'/auth/v1/admin/users');
 assert.ok(!JSON.stringify(result).includes(secret));assert.ok(!JSON.stringify(result).includes(pub));
 const saved=await fs.readFile(join(f.target,'.env.local'),'utf8');assert.match(saved,/SUPABASE_ADMIN_KEY=/);assert.ok(!saved.includes('NEXT_PUBLIC_'));
 await assert.rejects(configurePreview('source',f.folder,{public_key:pub,secret_key:secret},{checkRoots:f.checkRoots,transport:async()=>{throw Error('must not be called');}}),/PREVIEW_ALREADY_CONFIGURED/);
});
test('rejected API keys or missing role acceptance cannot write preview configuration',async t=>{
 const f=await fixture(t);
 await assert.rejects(configurePreview('source',f.folder,{public_key:pub,secret_key:secret},{checkRoots:f.checkRoots,transport:async()=>new Response('{}',{status:401})}),e=>e.message==='PREVIEW_KEY_REJECTED'&&e.previewKeyKind==='publishable'&&e.httpStatus===401);
 let requests=0;
 await assert.rejects(configurePreview('source',f.folder,{public_key:pub,secret_key:secret},{checkRoots:f.checkRoots,transport:async()=>new Response('{}',{status:++requests===1?200:403})}),e=>e.message==='PREVIEW_KEY_REJECTED'&&e.previewKeyKind==='secret'&&e.httpStatus===403);
 await assert.rejects(fs.stat(join(f.target,'.env.local')),e=>e.code==='ENOENT');
 await fs.writeFile(join(f.folder,'closet-access-races','result.json'),'{}');
 await assert.rejects(configurePreview('source',f.folder,{public_key:pub,secret_key:secret},{checkRoots:f.checkRoots}),/PREVIEW_ACCEPTANCE_REQUIRED/);
});

test('missing temporary evidence uses explicitly historical operator record, without replacing original reports',async t=>{
 const f=await fixture(t);
 const record={target_ref:RECOVERY_REF,evidence_kind:'historical_operator_results_and_current_metadata',production_ready:false,historical_access_races_passed:true,current_schema_observation:{date:'2026-11-23',design_tables_rls_enabled:true}};
 await fs.writeFile(join(f.target,'docs','closet-preview-resume.json'),JSON.stringify(record));
 await fs.unlink(join(f.folder,'closet-access-races','result.json'));
 assert.equal(await acceptedRecovery(f.folder,f.target),'documented_operator_history_not_a_new_test');
 await assert.rejects(fs.stat(join(f.folder,'closet-access-races','result.json')),e=>e.code==='ENOENT');
 record.target_ref=SOURCE_REF;await fs.writeFile(join(f.target,'docs','closet-preview-resume.json'),JSON.stringify(record));
 await assert.rejects(acceptedRecovery(f.folder,f.target),/PREVIEW_ACCEPTANCE_REQUIRED/);
 await fs.writeFile(join(f.folder,'closet-access-races','result.json'),'{}');
 await assert.rejects(acceptedRecovery(f.folder,f.target),/PREVIEW_ACCEPTANCE_REQUIRED/);
});
