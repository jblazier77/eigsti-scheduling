import { AppError, type Actor, type AccountRole } from '../domain/access.ts';
import type { JobsGateway, JobSummary, ValidJobInput } from '../domain/jobs.ts';
import type { JobPatch } from '../domain/job-edits.ts';
import type { ContactPatch, ContactValues, JobContact } from '../domain/contacts.ts';
import type {CommitmentValues,JobCommitments,CalendarCommitment} from '../domain/commitments.ts';
import type { JobClassification, Subcontractor, SubcontractorValues } from '../domain/job-classification.ts';

import type {HelpRequest} from '../domain/planning-review.ts';
import type {Employee,EmployeeValues} from '../domain/employees.ts';
export type SupabaseConfig = { url: string; publishableKey: string; environment: 'development' | 'test' | 'production' };
export type JobDetail = JobSummary & { scope: string; access_notes: string; contract_signed_on?:string|null };
export type CalendarJob = JobClassification & {id:string;customer_name:string;address:string;phone:string;phone_action:string;title:string};
type Transport = typeof fetch;

export function validateConfig(config: SupabaseConfig) {
  const url = new URL(config.url);
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) throw new Error('Use a Supabase project origin.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && config.environment !== 'production' && url.protocol === 'http:')) throw new Error('HTTPS is required.');
  if (!config.publishableKey || config.publishableKey.startsWith('sb_secret_')) throw new Error('A public project key is required, not an administrative secret.');
  // Legacy service-role JWTs must never be used for employee data requests.
  if (config.publishableKey.split('.').length === 3) {
    try {
      const claims = JSON.parse(Buffer.from(config.publishableKey.split('.')[1], 'base64url').toString());
      if (claims.role !== 'anon') throw new Error('Use an anon project key.');
    } catch { throw new Error('Invalid public project key.'); }
  }
  return url.origin;
}

export class SupabaseSession implements JobsGateway {
  private origin: string;
  private headers: Record<string, string>;
  private transport: Transport;
  constructor(config: SupabaseConfig, token: string, transport: Transport = fetch) {
    this.transport = transport;
    this.origin = validateConfig(config);
    if (!token || /[\r\n]/.test(token)) throw new AppError('sign_in_required', 401, 'Please sign in.');
    this.headers = { apikey: config.publishableKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  }

  protected async request(path: string, options: RequestInit = {}) {
    let response: Response;
    try { response = await this.transport(this.origin + path, { ...options, headers: this.headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) }); }
    catch { throw new AppError('connection_failed', 503, 'Could not connect. Your changes have not been confirmed saved.'); }
    if (!response.ok) {
      if (response.status === 401) throw new AppError('sign_in_required', 401, 'Please sign in again.');
      if (response.status === 403) throw new AppError('not_allowed', 403, 'You do not have access to this action.');
      const detail = await response.json().catch(() => null);
      const code = detail?.code;
      if(code==='23505'&&['This file was already imported with different job mappings','A source project was already imported. Reconcile it before continuing.'].includes(detail?.message))throw new AppError('import_conflict',409,detail.message);
      if(['40001','PT409'].includes(code)&&detail?.message==='Design changed. Reload before saving.')throw new AppError('design_conflict',409,'A newer revision exists. Download your changes before reloading.');
      if(code==='22023'&&['Restore the job before changing its designs','Restore the design before editing','Start a draft before editing a Final design','Link a draft to an open job before finalizing','Start a draft before changing its job','This design is already a draft','Only archived designs can be restored','Open job required','Active design owner required','Invalid design document','Add a short design change summary'].includes(detail?.message))throw new AppError('invalid_input',400,detail.message);
      if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42703' || code === 'PGRST204') throw new AppError('schema_pending', 503, 'This feature is temporarily unavailable. Please try again later.');
      if(code==='22023'&&['You cannot deactivate yourself or remove your own Administrator role.','Employee changed. Refresh before saving again.','Reassign open lead work and future coordination before removing the Lead role.','Reassign future helping work or retain a Lead or Helper role.'].includes(detail?.message))throw new AppError('invalid_input',409,detail.message);
      if(code==='22023'&&['Only currently effective pricing may be published','A newer price list is already current','Price sheet changed. Reopen it before saving.','Vendor is no longer active','Confirm every product price and selling unit','Choose an active Vendor contact','Too many unfinished price sheets','Invalid price row','Invalid price rows','Invalid price sheet'].includes(detail?.message))throw new AppError('invalid_input',409,detail.message);
      if(code==='22023'&&['Removed work cannot be changed','Only active work can be removed','Work changed. Refresh before removing it.'].includes(detail?.message))throw new AppError('invalid_input',409,detail.message);
      if (code === '55000') throw new AppError('upload_pending', 409, 'The upload is not complete. Keep this tab open and retry.');
      if (code === '42501') throw new AppError('not_allowed', 403, 'You do not have access to this action.');
      if(code==='22023'&&['Resolve today or future crew dates before archiving this job.','Resolve today or future subcontractor commitments before archiving this job.','Job status changed. Refresh the job before trying again.'].includes(detail?.message))throw new AppError('invalid_input',409,detail.message);
      if (code === '22023' && ['Planned visits remain','Open returns remain','Return visit still planned','Return already scheduled','Planned visit required','Open return required','Completed work required','Reopen portion explicitly','Describe return work','Return limit reached','Open job required','Invalid progress command','Invalid progress field','Invalid progress relationship','Invalid remaining note','Invalid return flag','Invalid return date'].includes(detail?.message)) {
        const messages: Record<string,string>={
          'Planned visits remain':'Finish or cancel the scheduled entries for this portion before completing it.',
          'Open returns remain':'Mark the outstanding return work handled before completing this portion.',
          'Return visit still planned':'Finish or cancel the planned return appointment first.',
          'Return already scheduled':'This return already has a planned appointment. Edit that appointment on this page.',
          'Planned visit required':'This scheduled entry has already been finished or cancelled. Refresh to see its state.',
          'Reopen portion explicitly':'Reopen this portion explicitly before adding return work.',
          'Describe return work':'Briefly describe what needs a return trip.',
          'Return limit reached':'This job already has 100 open follow-ups. Resolve an existing item first.'
        };
        throw new AppError('progress_conflict',409,messages[detail.message]??'This work changed or is not available for that action. Review its current state.');
      }
      if (code === '23P01') throw new AppError('staff_conflict', 409, 'Someone is already assigned during this time. No assignments were changed. Choose another time or person.');
      if (['23514', '22007', '22008', '22P02'].includes(code)) throw new AppError('invalid_input', 400, 'Check the visit dates, weekday time block and helper count.');
      if (code === '22023' && ['Invalid visit', 'Invalid visit field', 'Invalid visit value', 'Invalid helper count', 'Invalid staffing', 'Visit dates and coordinator required', 'Active staff required', 'Open work required', 'Named help exceeds need', 'Coordinator already helping', 'Invalid visit state', 'Invalid schedule range', 'Schedule limit exceeded'].includes(detail?.message)) throw new AppError('invalid_input', 400, detail.message === 'Named help exceeds need' ? 'Remove named help before reducing the number of helper spaces.' : detail.message === 'Active staff required' ? 'Choose active leads or helpers. An assigned person may have been deactivated.' : detail.message === 'Open work required' ? 'This job, work portion or visit is no longer open for planning.' : 'Check the visit dates, time block, coordinating lead and helper spaces.');
      if (code === '22023' && detail?.message === 'File limit reached') throw new AppError('invalid_input', 400, 'This job already has 100 available or unfinished files. Remove an outdated file or unfinished upload first.');
      if (code === '22023' && detail?.message === 'Uploaded file does not match') throw new AppError('invalid_input', 400, 'The stored file does not match the selected size or type. Return to the job, remove the unfinished upload, then choose the file again.');
      if (code === '22023' && detail?.message === 'Queue membership changed') throw new AppError('queue_membership_changed', 409, 'Assigned work changed while this queue was open. Reload the queue before saving.');
      if (code === '22023' && detail?.message === 'Queue limit exceeded') throw new AppError('invalid_input', 400, 'This queue has more than 500 work portions. Ask a project manager to review the assignments.');
      if (code === '22023') throw new AppError('invalid_input', 400, 'Check the job details.');
      if (code === '23505') throw new AppError('request_conflict', 409, 'This request was already used with different details.');
      if (code === 'P0002') throw new AppError('job_unavailable', 404, 'This job is unavailable.');
      throw new AppError('save_failed', 503, 'The action was not confirmed. Retry using the same request.');
    }
    if (response.status === 204) return null;
    return response.json();
  }

  async helpRequests():Promise<HelpRequest[]>{return this.request('/rest/v1/rpc/pm_help_requests',{method:'POST',body:'{}'});}
  async savePriority(jobId:string,requestId:string,priority:number|null){return this.request('/rest/v1/rpc/save_job_priority',{method:'POST',body:JSON.stringify({p_job_id:jobId,p_request_id:requestId,p_priority:priority})});}
  async createWorkspace(input:ValidJobInput,classification:unknown,details:unknown,priority:number|null,work:unknown[],contacts:unknown[]):Promise<{id:string}>{return this.request('/rest/v1/rpc/create_job_workspace',{method:'POST',body:JSON.stringify({p_request_id:input.requestId,p_customer:input.customer,p_phone:input.phone,p_address:input.address,p_classification:classification,p_details:details,p_priority:priority,p_work:work,p_contacts:contacts})});}
  async listEmployees():Promise<Employee[]>{return this.request('/rest/v1/rpc/list_employees',{method:'POST',body:'{}'});}
  async saveEmployee(id:string,requestId:string,expected:string,values:EmployeeValues):Promise<Employee>{return this.request('/rest/v1/rpc/save_employee',{method:'POST',body:JSON.stringify({p_id:id,p_request_id:requestId,p_expected:expected,p_values:values})});}
  async getActor(): Promise<Actor> {
    // Auth service verifies the token; never trust a client-supplied role or decoded JWT alone.
    const auth = await this.request('/auth/v1/user');
    if (!auth?.id || typeof auth.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(auth.id)) throw new AppError('sign_in_required', 401, 'Please sign in again.');
    const profiles = await this.request('/rest/v1/app_users?select=id,active,roles&id=eq.' + encodeURIComponent(auth.id));
    const profile = profiles?.[0];
    if (!profile || !profile.active || profile.id !== auth.id) throw new AppError('access_disabled', 403, 'Your account is not active.');
    const roles: AccountRole[] = Array.isArray(profile.roles) ? profile.roles.filter((r: string) => ['admin', 'pm', 'lead', 'helper'].includes(r)) : [];
    return { id: auth.id, active: true, roles };
  }

  async createJob(input: ValidJobInput): Promise<JobSummary> {
    return this.request('/rest/v1/rpc/create_job', { method: 'POST', body: JSON.stringify({ p_request_id: input.requestId, p_customer: input.customer, p_phone: input.phone, p_address: input.address }) });
  }

  async listJobs(query: { responsiblePm?: string; limit: number; offset: number; rainDay?: boolean; filler?: boolean; archived?:boolean;planning?:boolean }): Promise<JobSummary[]> {
    const fields='id,customer_name,phone,phone_action,address,title,responsible_pm,lifecycle,priority,rain_day,filler,whole_house,trades';
    const params = new URLSearchParams({ select: fields+(query.planning?',contract_signed_on,scheduled_start_on,assigned_work_count,open_work_count,assigned_leads':''), order: query.planning?'sort_group.asc,sort_date.asc.nullslast,priority.asc.nullslast,id.asc':'priority.asc.nullslast,created_at.desc,id.desc', limit: String(query.limit), offset: String(query.offset), lifecycle: query.archived?'in.(archived,closed)':'eq.open' });
    if (query.rainDay) params.set('rain_day','eq.true');
    if (query.filler) params.set('filler','eq.true');
    if (query.responsiblePm) params.set('responsible_pm', 'eq.' + query.responsiblePm);
    return this.request('/rest/v1/'+(query.planning?'job_list_summary':'jobs')+'?' + params);
  }

  async getJob(id: string): Promise<JobDetail | null> {
    const params = new URLSearchParams({ select: 'id,customer_name,phone,phone_action,address,title,scope,access_notes,contract_signed_on,responsible_pm,lifecycle,priority,rain_day,filler,whole_house,trades', id: 'eq.' + id, limit: '1' });
    const rows = await this.request('/rest/v1/jobs?' + params);
    return rows[0] ?? null;
  }
  async setJobArchive(jobId:string,requestId:string,action:'archive'|'restore',expected:string):Promise<{id:string;lifecycle:string;replayed:boolean}>{
    return this.request('/rest/v1/rpc/set_job_archive',{method:'POST',body:JSON.stringify({p_job_id:jobId,p_request_id:requestId,p_action:action,p_expected:expected})});
  }

  async updateJob(id: string, patch: JobPatch): Promise<JobDetail> {
    return this.request('/rest/v1/rpc/update_job', { method: 'POST', body: JSON.stringify({ p_job_id: id, p_patch: patch }) });
  }

  async createClassifiedJob(input: ValidJobInput, classification: Partial<JobClassification>): Promise<{id:string}> {
    return this.request('/rest/v1/rpc/create_classified_job',{method:'POST',body:JSON.stringify({p_request_id:input.requestId,p_customer:input.customer,p_phone:input.phone,p_address:input.address,p_classification:classification})});
  }
  async saveClassification(id:string, requestId:string, patch:Partial<JobClassification>): Promise<{id:string}> {
    return this.request('/rest/v1/rpc/save_job_classification',{method:'POST',body:JSON.stringify({p_job_id:id,p_request_id:requestId,p_patch:patch})});
  }
  async jobMarkers(ids:string[]): Promise<Record<string,JobClassification>> {
    const unique=[...new Set(ids)];
    if (!unique.length) return {};
    if (unique.length>500 || unique.some(id=>!/^[a-f0-9-]{36}$/i.test(id))) throw new AppError('invalid_input',400,'Invalid job list.');
    const chunks=Array.from({length:Math.ceil(unique.length/100)},(_,i)=>unique.slice(i*100,i*100+100));
    const groups=await Promise.all(chunks.map(ids=>this.request('/rest/v1/jobs?'+new URLSearchParams({select:'id,rain_day,filler,whole_house,trades',id:'in.('+ids.join(',')+')',limit:'100'}))));
    return Object.fromEntries(groups.flat().map((r:JobClassification&{id:string})=>[r.id,r]));
  }
    async calendarJobs(ids:string[]):Promise<Record<string,CalendarJob>> {
      const unique=[...new Set(ids)];
      if(!unique.length)return {};
      if(unique.length>1000||unique.some(id=>!/^[a-f0-9-]{36}$/i.test(id)))throw new AppError('invalid_input',400,'Invalid job list.');
      const chunks=Array.from({length:Math.ceil(unique.length/100)},(_,i)=>unique.slice(i*100,i*100+100));
      const groups=await Promise.all(chunks.map(ids=>this.request('/rest/v1/jobs?'+new URLSearchParams({select:'id,customer_name,address,phone,phone_action,title,rain_day,filler,whole_house,trades',id:'in.('+ids.join(',')+')',limit:'100'}))));
      return Object.fromEntries(groups.flat().map((row:CalendarJob)=>[row.id,row]));
    }
  async listSubcontractors(trade?:string):Promise<Subcontractor[]> {
    const params=new URLSearchParams({select:'*',archived_at:'is.null',order:'name.asc,id.asc',limit:'500'});
    if(trade)params.set('trades','cs.{'+trade+'}');
    return this.request('/rest/v1/subcontractors?'+params);
  }
  async saveSubcontractor(id:string|null,requestId:string,patch:Partial<SubcontractorValues>&{archive?:true}):Promise<{id:string}> {
    return this.request('/rest/v1/rpc/save_subcontractor',{method:'POST',body:JSON.stringify({p_id:id,p_request_id:requestId,p_patch:patch})});
  }

  async listContacts(jobId: string): Promise<JobContact[]> {
    const params = new URLSearchParams({ select: 'id,job_id,name,relationship,phone,phone_action,email,notes', job_id: 'eq.' + jobId, archived_at: 'is.null', order: 'created_at.asc,id.asc', limit: '100' });
    return this.request('/rest/v1/job_contacts?' + params);
  }
  async jobCommitments(jobId:string):Promise<JobCommitments>{return this.request('/rest/v1/rpc/job_contact_commitments',{method:'POST',body:JSON.stringify({p_job_id:jobId})});}
  async calendarCommitments(start:string,end:string,all:boolean):Promise<CalendarCommitment[]>{return this.request('/rest/v1/rpc/list_contact_commitments',{method:'POST',body:JSON.stringify({p_start:start,p_end:end,p_all:all})});}
  async saveCommitment(jobId:string,contactId:string,id:string|null,requestId:string,values:CommitmentValues|Record<string,never>,remove:boolean):Promise<{id:string;job_id:string}>{return this.request('/rest/v1/rpc/save_contact_commitment',{method:'POST',body:JSON.stringify({p_job_id:jobId,p_contact_id:contactId,p_id:id,p_request_id:requestId,p_values:values,p_remove:remove})});}
  async createContactWithCommitment(jobId:string,requestId:string,values:ContactValues,commitment:CommitmentValues):Promise<{id:string;job_id:string}>{return this.request('/rest/v1/rpc/create_contact_with_commitment',{method:'POST',body:JSON.stringify({p_job_id:jobId,p_request_id:requestId,p_values:values,p_commitment:commitment})});}

  async getContact(jobId: string, contactId: string): Promise<JobContact | null> {
    const params = new URLSearchParams({ select: 'id,job_id,name,relationship,phone,phone_action,email,notes', job_id: 'eq.' + jobId, id: 'eq.' + contactId, archived_at: 'is.null', limit: '1' });
    const rows = await this.request('/rest/v1/job_contacts?' + params);
    return rows[0] ?? null;
  }

  async createContact(jobId: string, requestId: string, values: ContactValues): Promise<{ id: string }> {
    return this.request('/rest/v1/rpc/create_job_contact', { method: 'POST', body: JSON.stringify({ p_job_id: jobId, p_request_id: requestId, p_values: values }) });
  }

  async updateContact(jobId: string, contactId: string, patch: ContactPatch): Promise<{ id: string }> {
    return this.request('/rest/v1/rpc/update_job_contact', { method: 'POST', body: JSON.stringify({ p_job_id: jobId, p_contact_id: contactId, p_patch: patch }) });
  }

  async archiveContact(jobId: string, contactId: string): Promise<{ id: string }> {
    return this.request('/rest/v1/rpc/archive_job_contact', { method: 'POST', body: JSON.stringify({ p_job_id: jobId, p_contact_id: contactId }) });
  }
}
