
import {notFound} from 'next/navigation';
import {requireSession} from '../../../lib/session';
import {designSession} from '../../../lib/design-session';
import {contactUuid} from '../../../domain/contacts.ts';
import {DesignWorkspace} from '../workspace';
import {CopyDesign} from '../copy-design';
import {Shell} from '../../components/shell';
export const dynamic='force-dynamic';
export default async function DesignPage({params}:{params:Promise<{id:string}>}){
 const {actor,gateway:jobGateway}=await requireSession(),id=contactUuid((await params).id),{gateway}=await designSession(),design=await gateway.get(id);if(!design)notFound();
 const editor=actor.roles.some(r=>['admin','pm','lead'].includes(r));
 const [version,visibleJob,jobDesigns,jobs]=await Promise.all([gateway.version(id,design.current_version),design.job_id?jobGateway.getJob(design.job_id):Promise.resolve(null),design.job_id?gateway.jobDesignChoices(design.job_id):Promise.resolve([]),editor?gateway.jobs():Promise.resolve([])]);if(!version)notFound();
 const jobOpen=!design.job_id||jobs.some(j=>j.id===design.job_id);
 return <Shell title="Closet design" compactTitle showFooter={false}><div className="design-module-shell"><nav className="design-module-nav" aria-label="Design navigation"><a href="/designs">All designs</a><a href={'/designs/'+id+'/history'}>Version history</a><a href="/designs/help">Help</a></nav>
 <DesignWorkspace design={design} version={version} jobs={jobs} jobDesigns={jobDesigns} canEdit={editor&&jobOpen} office={actor.roles.some(r=>r==='admin'||r==='pm')} employee={{id:actor.id,admin:actor.roles.includes('admin')}} jobTitle={visibleJob?.title||jobs.find(j=>j.id===design.job_id)?.title} canOpenJob={!!visibleJob}/>
 {editor&&<details className="design-secondary"><summary>Copy this design</summary><CopyDesign id={id}/></details>}</div></Shell>;
}
