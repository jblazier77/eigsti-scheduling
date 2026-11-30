import {createHash} from 'node:crypto';
import {AppError} from '../domain/access.ts';
import {importDesignFile,designContentKey,type DesignDocument} from '../domain/designs.ts';
import {auditProjectRecord} from '../closet/engine/project-audit.js';
export const CLOSET_SOURCE='appgprj_6a92f86a7a308191bd1ba6b581f6e29c';
export type SourceInventory={sourceSiteId:string;current:{id:number;version:number;updated_at:string};checkpoints:{id:number;workspace_version:number;created_at:string;reason:string}[];rowInventoryComplete:boolean};
type Evidence={kind:'checkpoint'|'current'|'legacy_review'|'device';workspaceRevision:number|null;checkpointId:number|null;sourceRevisionId:string|null;sourceAt:string|null;sourceAuthor:unknown;reason:string;sourceStatus:string};
export type MigrationVersion={document:DesignDocument;source:Evidence;hash:string;request_id:string};
export type MigrationProject={source_id:string;id:string;title:string;versions:MigrationVersion[];archived:boolean;presentInCurrent:boolean;holds:string[];job_id:string|null;request_id:string;archive_request:string};
export type CloudPlan={format:'eigsti-closet-migration/v1';sourceSiteId:string;sourceHash:string;currentRevision:number;checkpointCount:number;projects:MigrationProject[];warnings:string[];ready:number;held:number};
export const sourceHash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function migrationUuid(value:string){const bytes=createHash('sha256').update(value).digest();bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=bytes.subarray(0,16).toString('hex');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');}
function fail(message:string):never{throw new AppError('invalid_input',400,message);}
function parse(text:unknown,label:string):any{if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>16*1024*1024)fail(label+': provide a complete UTF-8 JSON export under 16 MB.');try{return JSON.parse(text.replace(/^\uFEFF/,''));}catch{fail(label+': JSON is incomplete or invalid. Export the full record, not the truncated viewer display.');}}
function rows(value:any,label:string):any[]{if(value?.model_projection?.truncated)fail(label+': the viewer result is truncated.');if(Array.isArray(value))return value;if(value&&Array.isArray(value.rows))return value.rows;fail(label+': use the complete table export as a JSON array.');}
function workspace(row:any,label:string){const data=parse(row?.data,label+' data');if(data?.version!==1||!Array.isArray(data.projects)||data.projects.length>100)fail(label+': unsupported workspace version or project count.');const ids=new Set();for(const p of data.projects){if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id))fail(label+': missing or duplicate project identity.');ids.add(p.id);}return data;}
function normalized(p:any):DesignDocument{return importDesignFile(JSON.stringify({version:1,activeProjectId:p.id,projects:[p]}))[0].document;}
/** Read-only reconciliation. Old author IDs/statuses are evidence, never employee authorization. */
export function buildCloudPlan(raw:string,inventory:SourceInventory,mapping:Record<string,string|null>={}):CloudPlan{
 if(!inventory.rowInventoryComplete||inventory.sourceSiteId!==CLOSET_SOURCE)fail('A complete matching source inventory is required.');
 const bundle=parse(raw,'Source archive');if(bundle?.format!=='eigsti-closet-cloud-export/v1'||bundle.sourceSiteId!==CLOSET_SOURCE)fail('Choose a complete Closet cloud-export archive for the verified source.');
 const currentRows=rows(parse(bundle.currentRaw,'Current workspace export'),'Current workspace export'),historyRows=rows(parse(bundle.historyRaw,'Checkpoint export'),'Checkpoint export');
 if(currentRows.length!==1)fail('The source must contain exactly one current workspace row.');
 const current=currentRows[0];if(current.id!==inventory.current.id||current.version!==inventory.current.version||current.updated_at!==inventory.current.updated_at)fail('The current export does not match the source inventory. Refresh the inventory and re-export.');
 if(historyRows.length!==inventory.checkpoints.length)fail('The checkpoint export is incomplete or newer than the inventory. Reconcile the row counts before import.');
 const seen=new Set<number>();for(const row of historyRows){const expected=inventory.checkpoints.find(x=>x.id===row.id);if(!expected||seen.has(row.id)||row.workspace_version!==expected.workspace_version||row.created_at!==expected.created_at||row.reason!==expected.reason)fail('A checkpoint identity, revision or timestamp does not match the inventory.');seen.add(row.id);if(!Number.isInteger(row.workspace_version)||row.workspace_version<1||row.workspace_version>current.version)fail('Invalid source checkpoint revision.');}
 const projects=new Map<string,MigrationProject>(),warnings:string[]=[];
 const currentData=workspace(current,'Current workspace');
 const currentIds=new Set<string>(currentData.projects.map((p:any)=>p.id));
 function projectFor(p:any){let out=projects.get(p.id);if(!out){const id=migrationUuid(CLOSET_SOURCE+':project:'+p.id);out={source_id:p.id,id,title:String(p.name||p.customer?.name||'Imported design').slice(0,200),versions:[],archived:false,presentInCurrent:currentIds.has(p.id),holds:[],job_id:Object.hasOwn(mapping,p.id)?mapping[p.id]:null,request_id:migrationUuid(id+':create'),archive_request:migrationUuid(id+':archive')};projects.set(p.id,out);}return out;}
 function add(p:any,evidence:Evidence){const out=projectFor(p);try{const document=normalized(p),hash=sourceHash(JSON.stringify(document));const key=[evidence.kind,evidence.workspaceRevision,evidence.checkpointId,evidence.sourceRevisionId].join(':');const old=out.versions.find(v=>[v.source.kind,v.source.workspaceRevision,v.source.checkpointId,v.source.sourceRevisionId].join(':')===key);
   if(old){if(old.hash!==hash)out.holds.push('Conflicting data for the same original revision identity.');return;}
   out.versions.push({document,source:evidence,hash,request_id:migrationUuid(out.id+':'+key+':'+hash)});
  }catch(e){out.holds.push(e instanceof AppError?e.message:'A source snapshot could not be normalized safely.');}}
 const checkpoints=[...historyRows].sort((a,b)=>a.workspace_version-b.workspace_version||a.id-b.id);
 function reviewsFor(p:any){const out=projectFor(p),reviews=p.workflow?.revisions??[];if(!Array.isArray(reviews)||reviews.length>500){out.holds.push('Invalid or excessive embedded legacy review history.');return;}
  for(const r of [...reviews].sort((a,b)=>Number(a.number)-Number(b.number))){if(!r||typeof r.id!=='string'||!r.snapshot||!Array.isArray(r.snapshot.rooms)||r.snapshot.id&&r.snapshot.id!==p.id){out.holds.push('An embedded legacy review snapshot is incomplete or has a different project identity.');continue;}add({...r.snapshot,id:p.id,workflow:undefined},{kind:'legacy_review',workspaceRevision:null,checkpointId:null,sourceRevisionId:r.id,sourceAt:typeof r.at==='string'?r.at:null,sourceAuthor:r.actor??null,reason:String(r.summary||'Legacy review snapshot').slice(0,500),sourceStatus:r.snapshot.status??'Legacy review'});}}
 for(const row of checkpoints){for(const p of workspace(row,'Checkpoint '+row.id).projects){reviewsFor(p);add(p,{kind:'checkpoint',workspaceRevision:row.workspace_version,checkpointId:row.id,sourceRevisionId:null,sourceAt:row.created_at,sourceAuthor:row.created_by??null,reason:row.reason,sourceStatus:p.status??'Draft'});}}
 // Retain original authors/dates as source evidence, never as employee grants.
 for(const p of currentData.projects){const out=projectFor(p);reviewsFor(p);
  add(p,{kind:'current',workspaceRevision:current.version,checkpointId:null,sourceRevisionId:null,sourceAt:current.updated_at,sourceAuthor:current.updated_by??null,reason:'Current source workspace',sourceStatus:p.status??'Draft'});
  out.title=String(p.name||p.customer?.name||'Imported design').slice(0,200);out.archived=p.status==='Archived'||!!p.workflow?.deleted;
 }
 if(bundle.devices!==undefined&&!Array.isArray(bundle.devices))fail('Device exports must be a list.');if((bundle.devices?.length??0)>25)fail('Review at most 25 device exports at a time.');
 for(const device of bundle.devices??[]){const name=String(device?.name||'Device export').slice(0,100);let entries;try{entries=importDesignFile(device.raw);}catch{fail('Device export '+name+' is incomplete or unsupported.');}
  for(const entry of entries){const existing=projects.get(entry.sourceId),last=existing?.versions.at(-1);if(existing){if(!last||designContentKey(last.document)!==designContentKey(entry.document))existing.holds.push('Device export differs from cloud: '+name+'. Keep both and reconcile explicitly.');continue;}
   const p=entry.document.projects[0],out=projectFor(p);out.presentInCurrent=false;add(p,{kind:'device',workspaceRevision:null,checkpointId:null,sourceRevisionId:name,sourceAt:null,sourceAuthor:null,reason:'Browser-only project: '+name,sourceStatus:entry.legacyStatus});out.archived=entry.legacyStatus==='Archived'||!!p.workflow?.deleted;
  }
 }
 for(const out of projects.values()){
  if(!out.presentInCurrent&&out.versions.some(v=>v.source.kind==='checkpoint'))out.archived=true;
  if(!out.versions.length&&!out.holds.length)out.holds.push('No complete supported snapshot is available.');
  out.holds=[...new Set(out.holds)];
 }
 const revisions=new Set([current.version,...checkpoints.map(r=>r.workspace_version)]);const absent=current.version-revisions.size;if(absent>0)warnings.push(`${absent} intermediate workspace revision${absent===1?' has':'s have'} no retained snapshot. No missing history will be invented.`);
 warnings.push('All legacy approvals import as Draft or Archived. Employee Final requires a separate verified action.');
 const list=[...projects.values()].sort((a,b)=>a.source_id.localeCompare(b.source_id));return {format:'eigsti-closet-migration/v1',sourceSiteId:CLOSET_SOURCE,sourceHash:sourceHash(raw),currentRevision:current.version,checkpointCount:checkpoints.length,projects:list,warnings,ready:list.filter(p=>!p.holds.length).length,held:list.filter(p=>p.holds.length).length};
}
export function cloudPlanReview(plan:CloudPlan){return {sourceHash:plan.sourceHash,currentRevision:plan.currentRevision,checkpointCount:plan.checkpointCount,ready:plan.ready,held:plan.held,warnings:plan.warnings,projects:plan.projects.map(p=>({sourceId:p.source_id,title:p.title,rooms:p.versions.at(-1)?.document.projects[0].rooms.length??0,versions:p.versions.length,legacyStatus:p.versions.at(-1)?.source.sourceStatus??'Unknown',status:p.archived?'Archived':'Draft',holds:p.holds,jobId:p.job_id,finalEligible:(()=>{try{return !!p.versions.length&&auditProjectRecord(p.versions.at(-1)!.document.projects[0]).pass;}catch{return false;}})()}))};}
