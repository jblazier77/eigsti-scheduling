import {AppError,type Actor,requireActive} from './access.ts';
import {contactUuid} from './contacts.ts';
import {normalizeRoomProject} from '../closet/engine/project-migration.js';
import {auditProjectRecord} from '../closet/engine/project-audit.js';
export type DesignDocument={version:1;activeProjectId:string;projects:[Record<string,any>];[key:string]:unknown};
export type Design={id:string;job_id:string|null;owner_id:string;title:string;status:'Draft'|'Final'|'Archived';revision:number;current_version:string;last_final:string|null;updated_at:string};
export type DesignVersion={id:string;design_id:string;revision:number;document:DesignDocument;document_hash:string;action:string;summary:string;actor_id:string;actor_name:string;created_at:string;status:string;job_id:string|null;owner_id:string;restored_from:string|null;source_evidence?:{origin:string;kind:string;workspaceRevision:number|null;sourceAt:string|null;sourceAuthor:unknown;reason:string;sourceStatus:string}|null};
export const DESIGN_MAX_BYTES=2*1024*1024;
export function requireDesignEditor(actor:Actor|null){requireActive(actor);if(!actor.roles.some(r=>['admin','pm','lead'].includes(r)))throw new AppError('not_allowed',403,'A PM, administrator or lead is required.');}
function invalid(message='This design file is incomplete or unsupported.'){throw new AppError('invalid_input',400,message);}
export function validateDesignDocument(value:unknown):DesignDocument{
 let nodes=0;function walk(v:any,depth:number){if(++nodes>100000||depth>64)invalid('This design is too complex to save. Split it into smaller designs.');if(v===null)return;if(typeof v==='number'){if(!Number.isFinite(v))invalid();return;}if(typeof v==='string'){if(v.includes('\u0000'))invalid();return;}if(typeof v==='boolean')return;if(typeof v!=='object')invalid();for(const [k,item] of Object.entries(v)){if(['__proto__','prototype','constructor'].includes(k))invalid();walk(item,depth+1);}}
 walk(value,0);if(new TextEncoder().encode(JSON.stringify(value)).length>DESIGN_MAX_BYTES)invalid('This design exceeds the current 2 MB limit. Keep the original export and contact the administrator.');
 const d=value as DesignDocument,p=d?.projects?.[0];
 if(d?.version!==1||!Array.isArray(d.projects)||d.projects.length!==1||!p||typeof p.id!=='string'||!p.id||p.id!==d.activeProjectId||!Array.isArray(p.rooms)||p.rooms.length<1||p.rooms.length>50)invalid();
 const rooms=new Set<string>();for(const room of p.rooms){if(!room||typeof room.id!=='string'||!room.id||rooms.has(room.id)||room.version!==26||!Array.isArray(room.walls)||room.walls.length!==4||!room.room)invalid();rooms.add(room.id);
  const walls=new Set<string>();for(const wall of room.walls){if(!wall||!['wall-a','wall-b','wall-c','wall-d'].includes(wall.id)||walls.has(wall.id)||!Array.isArray(wall.sections)||wall.sections.length>500||!Array.isArray(wall.openings)||wall.openings.length>500)invalid();walls.add(wall.id);const ids=new Set();for(const section of wall.sections){if(!section||typeof section.id!=='string'||ids.has(section.id)||!Array.isArray(section.components)||section.components.length>500)invalid();ids.add(section.id);}}
 }return d;
}
// UI selection and derived active-wall aliases never create a revision on their own.
export function designContentKey(document:DesignDocument){return JSON.stringify(document,(key,value)=>['activeProjectId','activeRoomId','wall','updatedAt'].includes(key)?undefined:value);}
export function designChangeSummary(before:DesignDocument|null,next:DesignDocument){
 if(!before)return 'Design created';const a=before.projects[0],b=next.projects[0],changes:string[]=[];
 if(JSON.stringify(a.customer)!==JSON.stringify(b.customer))changes.push('customer details');
 if(a.rooms.length!==b.rooms.length)changes.push('room list');
 let rooms=0,sections=0;for(const room of b.rooms){const old=a.rooms.find((r:any)=>r.id===room.id);if(!old){rooms++;continue;}if(designContentKey({version:1,activeProjectId:'p',projects:[{id:'p',rooms:[old]}]})!==designContentKey({version:1,activeProjectId:'p',projects:[{id:'p',rooms:[room]}]}))rooms++;
 for(const wall of room.walls){const previous=old.walls.find((w:any)=>w.id===wall.id);for(const s of wall.sections)if(JSON.stringify(previous?.sections.find((x:any)=>x.id===s.id))!==JSON.stringify(s))sections++;}}
 if(rooms)changes.push(`${rooms} room${rooms===1?'':'s'}`);if(sections)changes.push(`${sections} section${sections===1?'':'s'}`);
 return changes.length?'Updated '+changes.join(', '):'Design details updated';
}
export function assertFinalEligible(document:DesignDocument){try{if(auditProjectRecord(document.projects[0]).pass)return;}catch{/* Keep malformed geometry out of Final without repairing it. */}throw new AppError('invalid_input',400,'Final needs Eigsti field verification and passing geometry checks for every room.');}
export type DesignCommand={requestId:string;expectedRevision:number;action:'create'|'save'|'final'|'draft'|'archive'|'restore'|'link'|'owner'|'restore_version';values:Record<string,unknown>};
export function designCommand(value:unknown):DesignCommand{
 const b=value as Record<string,any>;if(!b||typeof b!=='object'||Object.keys(b).some(k=>!['requestId','expectedRevision','action','values','id'].includes(k)))invalid();
 const actions=['create','save','final','draft','archive','restore','link','owner','restore_version'];if(!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||!actions.includes(b.action)||!b.values||typeof b.values!=='object'||Array.isArray(b.values))invalid();
 const allowed:Record<string,string[]>={create:['document','title','job_id','summary'],save:['document','title','summary'],final:['summary'],draft:['summary'],archive:['summary'],restore:['summary'],link:['job_id','summary'],owner:['owner_id','summary'],restore_version:['version_id','summary']};
 if(Object.keys(b.values).some(k=>!allowed[b.action].includes(k)))invalid();
 const v={...b.values};if(['create','save'].includes(b.action))v.document=validateDesignDocument(v.document);
 if(b.action==='create'&&(typeof v.title!=='string'||!v.title.trim()||v.title.length>200))invalid('Enter a design name (up to 200 characters).');
 if(v.title!==undefined&&(typeof v.title!=='string'||!v.title.trim()||v.title.length>200))invalid();
 if(v.summary!==undefined&&(typeof v.summary!=='string'||!v.summary.trim()||v.summary.length>500))invalid('Add a short change summary.');
 for(const key of ['job_id','owner_id','version_id'])if(v[key]!==undefined&&v[key]!==null)v[key]=contactUuid(v[key]);
 if(b.action==='owner'&&!v.owner_id||b.action==='restore_version'&&!v.version_id||b.action==='link'&&!Object.hasOwn(v,'job_id'))invalid();
 return {requestId:contactUuid(b.requestId),expectedRevision:b.expectedRevision,action:b.action,values:v};
}
export function importDesignFile(raw:string):{sourceId:string;title:string;legacyStatus:string;document:DesignDocument}[]{
 if(new TextEncoder().encode(raw).length>8*1024*1024)invalid('Import one complete file smaller than 8 MB at a time.');let input:any;try{input=JSON.parse(raw);}catch{invalid('This is not a complete JSON file. Keep the original export and try exporting again.');}
 if(!input||typeof input!=='object'||Array.isArray(input)||input.projects!==undefined&&(input.version!==1||!Array.isArray(input.projects))||input.projects===undefined&&!input.room&&!input.wall&&!input.walls)invalid('This is not a supported complete project export.');
 const projects=input?.version===1&&Array.isArray(input.projects)?input.projects:[{id:'legacy-import',name:'Imported design',rooms:[input]}];if(projects.length<1||projects.length>100)invalid();
 const ids=new Set();return projects.map((p:any,index:number)=>{if(!p||typeof p!=='object')invalid();const id=String(p.id??`import-${index}`);if(ids.has(id))invalid('This file contains duplicate project identities. Review the original file.');ids.add(id);
  if(!Array.isArray(p.rooms)||!p.rooms.length||p.rooms.length>50)invalid();
  const rooms=p.rooms.map((room:any,i:number)=>{if(!room||typeof room!=='object'||Number(room.version)>26)invalid('A room uses a newer unsupported file version.');for(const wall of room.walls??[room.wall??{}]){if(wall.sections!==undefined&&(!Array.isArray(wall.sections)||wall.sections.length>500)||wall.openings!==undefined&&(!Array.isArray(wall.openings)||wall.openings.length>500))invalid('Split this room into smaller designs before importing.');for(const s of wall.sections??[])if(s.components!==undefined&&(!Array.isArray(s.components)||s.components.length>500))invalid();}return normalizeRoomProject(room,prefix=>`${id}-${prefix}-${i}`);});
  const document={version:1 as const,activeProjectId:id,projects:[{...p,id,rooms,activeRoomId:rooms.some((r:any)=>r.id===p.activeRoomId)?p.activeRoomId:rooms[0].id}] as [Record<string,any>]};
  return {sourceId:id,title:String(p.name||p.customer?.name||'Imported design').slice(0,200),legacyStatus:p.status??'Draft',document:validateDesignDocument(document)};
 });
}
