import type {JobSummary} from '../../domain/jobs.ts';
const formatDate=(value:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(new Date(value+'T12:00:00Z'));
export function JobPlanningFacts({job}:{job:JobSummary}){
 const assigned=job.assigned_work_count??0,total=job.open_work_count??0,leads=job.assigned_leads??[];
 return <div className="job-planning-facts">
  {(!leads.length||assigned<total)&&<span className={'badge '+(assigned?'':'waiting-badge')}>{!total?'No active work':!assigned?'No lead assigned':assigned<total?'Partly assigned':'Lead assigned'}</span>}
  {leads.length>0&&<span className="job-assigned-leads" aria-label="Assigned leads">{leads.map(lead=><span key={lead.id} className="lead-name-badge" style={{backgroundColor:`hsl(${lead.color_hue} 65% 94%)`,borderColor:`hsl(${lead.color_hue} 40% 40%)`,color:`hsl(${lead.color_hue} 45% 22%)`}}>{lead.name}</span>)}</span>}
  {assigned>0&&assigned<total&&<span className="muted">{assigned} of {total} work items have a lead</span>}
  {job.scheduled_start_on?<p>Start: <time dateTime={job.scheduled_start_on}>{formatDate(job.scheduled_start_on)}</time></p>:job.contract_signed_on?<p>Contract signed: <time dateTime={job.contract_signed_on}>{formatDate(job.contract_signed_on)}</time></p>:<p className="muted">No start or contract date</p>}
 </div>;
}
