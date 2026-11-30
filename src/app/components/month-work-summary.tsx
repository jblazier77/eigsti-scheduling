import type {CalendarJob} from '../../server/supabase.ts';
import {slotLabel,type Visit} from '../../domain/visits.ts';
import {CalendarJobHeader} from './calendar-job-header';
import {StaffingWarning} from './staffing-warning';
export function MonthWorkSummary({job,visit,showStaffingWarning}:{job:CalendarJob;visit:Visit;showStaffingWarning:boolean}){
 const crew=visit.participants.map(p=>p.name+(p.duty==='leading'?' (lead)':'')).join(', ');
 return <div className="month-work-summary"><CalendarJobHeader job={job} compact/><h4 title={visit.description}>{visit.description}</h4>{visit.slot!=='day'&&<span className="month-work-time">{slotLabel(visit)}</span>}{crew&&<p className="month-work-crew" title={crew}>{crew}</p>}<div className="month-work-warnings">{visit.state==='planned'&&!visit.coordinator_id&&<span className="staffing-warning" role="status">Lead needed</span>}{showStaffingWarning&&<StaffingWarning visit={visit}/>}</div></div>;
}
