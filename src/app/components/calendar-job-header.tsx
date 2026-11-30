import Link from 'next/link';
import type {CalendarJob} from '../../server/supabase.ts';
export function CalendarJobHeader({job,contactId,compact=false}:{job:CalendarJob;contactId?:string;compact?:boolean}){
 return <header className="calendar-job-header">
  <strong title={compact?job.customer_name:undefined}><Link href={'/jobs/'+job.id+(contactId?'#contact-'+contactId:'')}>{job.customer_name}</Link></strong>
  {!compact&&<>
   <span className="calendar-address">{job.address}</span>
   {(job.phone_action||job.address?.trim())&&<span className="calendar-quick-actions">
    {job.phone_action&&<a className="button calendar-phone" href={'tel:'+job.phone_action} aria-label={'Call '+job.customer_name+' at '+job.phone}>Call</a>}
    {job.address?.trim()&&<a className="button" href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(job.address)} target="_blank" rel="noreferrer" aria-label={'Directions to '+job.customer_name}>Directions</a>}
   </span>}
  </>}
 </header>;
}
