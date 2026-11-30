// Offline packaging/dry-run only. Never reads credentials, connects to D1/Supabase or applies SQL.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildCloudPlan,cloudPlanReview,CLOSET_SOURCE} from '../../src/server/closet-migration.ts';
import {outsideRepository} from './archive.mjs';
const args=process.argv.slice(2);const paths={devices:[]};
try{
 for(let i=0;i<args.length;i++){const name=args[i];if(!['--current','--history','--device','--out'].includes(name)||!args[i+1])throw Error('Use --current current.json --history history.json [--device device.json] --out a-new-private-folder/archive.json');const value=args[++i];if(name==='--device')paths.devices.push(value);else{const key=name.slice(2);if(paths[key])throw Error('Do not repeat '+name);paths[key]=value;}}
 if(!paths.current||!paths.history||!paths.out)throw Error('Current, history and output paths are required.');
 const repo=path.resolve(fileURLToPath(new URL('../..',import.meta.url))),out=outsideRepository(path.resolve(paths.out),repo);
 const read=(filename)=>{const b=fs.readFileSync(filename);if(b.length>16*1024*1024)throw Error('A source export exceeds the current 16 MB review limit.');const s=b.toString('utf8');if(!Buffer.from(s,'utf8').equals(b))throw Error('Use a lossless UTF-8 JSON export. Original files were not changed.');return s;};
 const raw=JSON.stringify({format:'eigsti-closet-cloud-export/v1',sourceSiteId:CLOSET_SOURCE,currentRaw:read(paths.current),historyRaw:read(paths.history),devices:paths.devices.map(filename=>({name:path.basename(filename),raw:read(filename)}))},null,2)+'\n';
 const inventory=JSON.parse(fs.readFileSync(new URL('../../docs/closet-source-inventory.json',import.meta.url),'utf8'));
 const plan=buildCloudPlan(raw,inventory),review=cloudPlanReview(plan),reviewPath=out.replace(/\.json$/i,'')+'-review.json';
 if(out===reviewPath||fs.existsSync(out)||fs.existsSync(reviewPath))throw Error('Choose new output filenames; existing files will not be overwritten.');
 fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,raw,{flag:'wx',mode:0o600});fs.writeFileSync(reviewPath,JSON.stringify(review,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({source_hash:plan.sourceHash,current_revision:plan.currentRevision,checkpoints:plan.checkpointCount,ready_projects:plan.ready,held_projects:plan.held,archive:out,review:reviewPath,database_changed:false}));
}catch(error){console.error(error instanceof Error?error.message:'The offline export could not be prepared. No database changes were made.');process.exitCode=1;}
