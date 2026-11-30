import { AppError } from '../../domain/access.ts';
import type { SupabaseSession } from '../../server/supabase.ts';
import { ContactList } from './contact-list';

export async function JobContacts({jobId,isPm,canAdd,gateway,primary}: {jobId:string;isPm:boolean;canAdd:boolean;gateway:SupabaseSession;collapsible?:boolean;primary?:{name:string;phone:string;phoneAction:string}}){
 const [contactResult,directoryResult,commitmentResult]=await Promise.allSettled([
  gateway.listContacts(jobId),canAdd?gateway.listSubcontractors():Promise.resolve([]),gateway.jobCommitments(jobId)
 ]);
 if(contactResult.status==='rejected'){const error=contactResult.reason;if(!(error instanceof AppError)||error.code!=='schema_pending')throw error;return <section className="card"><h3>Contacts</h3><p className="muted">Contacts are temporarily unavailable. Please try again later.</p></section>;}
 const contacts=contactResult.value;
 let directory:Awaited<ReturnType<SupabaseSession['listSubcontractors']>>=[];
 let directoryUnavailable=false;
 if(directoryResult.status==='fulfilled')directory=directoryResult.value;else {if(!(directoryResult.reason instanceof AppError))throw directoryResult.reason;directoryUnavailable=true;}
 let commitments={can_manage:false,items:[]} as Awaited<ReturnType<SupabaseSession['jobCommitments']>>,commitmentsUnavailable=false;
 if(commitmentResult.status==='fulfilled')commitments=commitmentResult.value;else {const error=commitmentResult.reason;if(!(error instanceof AppError)||error.code!=='schema_pending')throw error;commitmentsUnavailable=true;}
 return <ContactList jobId={jobId} isPm={isPm} canAdd={canAdd} contacts={contacts} primary={primary} directory={directory.map(({id,name,phone,email})=>({id,name,phone,email}))} directoryUnavailable={directoryUnavailable} commitments={commitments.items} canManageCommitments={commitments.can_manage} commitmentsUnavailable={commitmentsUnavailable}/>;
}
