import {SupabaseSession,type SupabaseConfig} from './supabase.ts';
import {AppError,type Actor} from '../domain/access.ts';
import {type Design,type DesignVersion,type DesignCommand,assertFinalEligible,requireDesignEditor} from '../domain/designs.ts';
export class DesignSession extends SupabaseSession{
 async jobDesignChoices(job:string):Promise<Pick<Design,'id'|'title'|'status'>[]>{
  const choices:Pick<Design,'id'|'title'|'status'>[]=[];
  for(let offset=0;;offset+=500){
   const page=await this.request('/rest/v1/closet_designs?'+new URLSearchParams({select:'id,title,status',job_id:'eq.'+job,order:'title.asc,id.asc',limit:'500',offset:String(offset)}));
   choices.push(...page);if(page.length<500)return choices;
  }
 }
 list(archived=false,job?:string,offset=0):Promise<Design[]>{const p=new URLSearchParams({select:'*',status:archived?'eq.Archived':'in.(Draft,Final)',order:'updated_at.desc,id.asc',limit:'50',offset:String(offset)});if(job)p.set('job_id','eq.'+job);return this.request('/rest/v1/closet_designs?'+p);}
 async get(id:string):Promise<Design|null>{return (await this.request('/rest/v1/closet_designs?'+new URLSearchParams({select:'*',id:'eq.'+id,limit:'1'})))[0]??null;}
 async version(design:string,id:string):Promise<DesignVersion|null>{return (await this.request('/rest/v1/closet_design_versions?'+new URLSearchParams({select:'*',id:'eq.'+id,design_id:'eq.'+design,limit:'1'})))[0]??null;}
 history(design:string,offset=0):Promise<Omit<DesignVersion,'document'>[]>{return this.request('/rest/v1/closet_design_versions?'+new URLSearchParams({select:'id,design_id,revision,document_hash,action,summary,actor_id,actor_name,created_at,status,job_id,owner_id,restored_from,source_evidence',design_id:'eq.'+design,order:'revision.desc',limit:'30',offset:String(offset)}));}
 jobs():Promise<{id:string;title:string;customer_name:string;address:string;phone:string}[]>{return this.request('/rest/v1/rpc/closet_job_choices',{method:'POST',body:'{}'});}
 owners():Promise<{id:string;display_name:string}[]>{return this.request('/rest/v1/rpc/closet_owner_choices',{method:'POST',body:'{}'});}
 importFile(raw:string,entries:unknown[]){return this.request('/rest/v1/rpc/import_closet_file',{method:'POST',body:JSON.stringify({p_raw:raw,p_entries:entries})});}
 importArchive(raw:string,entries:unknown[]){return this.request('/rest/v1/rpc/import_closet_archive',{method:'POST',body:JSON.stringify({p_raw:raw,p_entries:entries})});}
 async command(id:string,command:DesignCommand){try{return await this.request('/rest/v1/rpc/save_closet_design',{method:'POST',body:JSON.stringify({p_id:id,p_request:command.requestId,p_expected:command.expectedRevision,p_action:command.action,p_values:command.values})});}catch(error){throw designFailure(error);}}
}
export function designFailure(error:unknown){return error instanceof Error&&/Design changed\. Reload/.test(error.message)?new AppError('design_conflict',409,'A newer revision exists. Your changes are still here. Download them before reloading.'):error;}
export async function finalizeDesign(config:SupabaseConfig,key:string,actor:Actor,gateway:DesignSession,id:string,command:DesignCommand,transport:typeof fetch=fetch){
 requireDesignEditor(actor);
 if(!key||!key.startsWith('sb_secret_')&&key.split('.').length!==3)throw new AppError('setup_required',503,'Final verification is not configured. Contact the administrator.');
 const d=await gateway.get(id);if(!d)throw new AppError('job_unavailable',404,'Design unavailable.');
 // A stale expected revision cannot create a Final. Let the locked DB command replay
 // an existing receipt or reject it, even when later edits no longer pass the audit.
 if(d.revision===command.expectedRevision){const v=await gateway.version(id,d.current_version);if(!v)throw new AppError('job_unavailable',404,'Design version unavailable.');assertFinalEligible(v.document);}
 let response:Response;try{response=await transport(config.url+'/rest/v1/rpc/finalize_closet_design',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),body:JSON.stringify({p_actor:actor.id,p_id:id,p_request:command.requestId,p_expected:command.expectedRevision,p_summary:command.values.summary??'Employee Final issued'})});}catch{throw new AppError('connection_failed',503,'Final was not confirmed. Retry the same request.');}
 if(!response.ok){const b=await response.json().catch(()=>null);if(b?.code==='40001'||b?.code==='PT409'&&b?.message==='Design changed. Reload before saving.')throw new AppError('design_conflict',409,'A newer revision exists. Reload before finalizing.');throw new AppError('save_failed',response.status===403?403:503,'Final was not confirmed. Retry or contact the administrator.');}return response.json();
}
