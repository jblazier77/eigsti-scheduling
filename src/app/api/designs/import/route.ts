import {createHash} from 'node:crypto';
import {designSession} from '../../../../lib/design-session';
import {importDesignFile} from '../../../../domain/designs.ts';
import {contactUuid} from '../../../../domain/contacts.ts';
import {AppError} from '../../../../domain/access.ts';
import {jsonMutationBody} from '../../../../server/mutation-http.ts';
import {designError,designHeaders} from '../../../../server/design-http.ts';
import inventory from '../../../../../docs/closet-source-inventory.json';
import {buildCloudPlan,cloudPlanReview} from '../../../../server/closet-migration.ts';
function deterministic(value:string){const bytes=createHash('sha256').update(value).digest();bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=bytes.subarray(0,16).toString('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');}
export async function POST(request:Request){try{const {actor,gateway}=await designSession(true);if(!actor.roles.includes('admin'))throw new AppError('not_allowed',403,'An administrator imports existing files.');const body=await jsonMutationBody(request,{limit:18*1024*1024});if(typeof body.raw!=='string'||!body.jobs||typeof body.jobs!=='object'||Array.isArray(body.jobs)||Object.keys(body.jobs).length>100||typeof body.dryRun!=='boolean')throw new AppError('invalid_input',400,'Choose a complete JSON export.');
 for(const key of Object.keys(body.jobs))if(body.jobs[key])body.jobs[key]=contactUuid(body.jobs[key]);
 let format='';try{format=JSON.parse(body.raw).format??'';}catch{/* The validators below return a complete-file error. */}
 if(format==='eigsti-closet-cloud-export/v1'){
  const plan=buildCloudPlan(body.raw,inventory,body.jobs);
  if(body.dryRun)return Response.json({...cloudPlanReview(plan),notice:'Review every retained cloud checkpoint and original revision. No missing autosave history or employee approvals will be invented.'},{headers:designHeaders});
  if(plan.held)throw new AppError('invalid_input',400,'Resolve every held project before importing this cloud archive. The original archive is unchanged.');
  return Response.json(await gateway.importArchive(body.raw,plan.projects),{headers:designHeaders});
 }
 const projects=importDesignFile(body.raw),fingerprint=createHash('sha256').update(body.raw).digest('hex');
 const entries=projects.map(p=>{const id=deterministic(fingerprint+':'+p.sourceId);return {id,source_id:p.sourceId,request_id:deterministic(id+':create'),archive_request:deterministic(id+':archive'),title:p.title,document:p.document,job_id:body.jobs[p.sourceId]?contactUuid(body.jobs[p.sourceId]):null,archived:p.legacyStatus==='Archived'||!!p.document.projects[0].workflow?.deleted};});
 if(body.dryRun)return Response.json({sourceHash:fingerprint,projects:entries.map((e,i)=>({sourceId:e.source_id,title:e.title,rooms:e.document.projects[0].rooms.length,legacyStatus:projects[i].legacyStatus,status:e.archived?'Archived':'Draft',jobId:e.job_id})),notice:'Original text and historical workflow evidence will be retained. Existing approval does not automatically issue an employee Final.'},{headers:designHeaders});
 return Response.json(await gateway.importFile(body.raw,entries),{headers:designHeaders});}catch(error){return designError(error);}}
