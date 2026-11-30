import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireSession} from '../../../../lib/session';
import {designSession} from '../../../../lib/design-session';
import {contactUuid} from '../../../../domain/contacts.ts';
import {DesignHistory} from './review';
import {Shell} from '../../../components/shell';
export const dynamic='force-dynamic';
export default async function HistoryPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{offset?:string}>}){const {actor}=await requireSession(),id=contactUuid((await params).id),q=await searchParams,offset=/^\d{1,5}$/.test(q.offset??'')?Math.min(10000,Number(q.offset)):0,{gateway}=await designSession(),design=await gateway.get(id);if(!design)notFound();const editor=actor.roles.some(r=>['admin','pm','lead'].includes(r)),jobs=editor?await gateway.jobs():[];return <Shell title="Version history" compactTitle showFooter={false}><div className="design-module-shell"><nav className="design-module-nav" aria-label="Design navigation"><a href="/designs">All designs</a><a href={'/designs/'+id}>Back to design</a></nav><h1>{design.title}</h1><p>Each revision saves all rooms together and identifies the employee, time and change. Restoring creates a new Draft revision and keeps the current job link and permissions.</p><DesignHistory design={design} versions={await gateway.history(id,offset)} canRestore={editor&&design.status!=='Archived'&&(!design.job_id||jobs.some(j=>j.id===design.job_id))}/><div className="design-controls">{offset>0&&<Link href={'?offset='+Math.max(0,offset-30)}>Newer revisions</Link>}<Link href={'?offset='+(offset+30)}>Older revisions</Link></div></div></Shell>;}
