import {requireSession} from '../../../lib/session';
import {designSession} from '../../../lib/design-session';
import {requireDesignEditor} from '../../../domain/designs.ts';
import {Shell} from '../../components/shell';
import {NewDesign} from '../workspace';
export const dynamic='force-dynamic';
export default async function NewPage({searchParams}:{searchParams:Promise<{job?:string}>}){const {actor}=await requireSession();requireDesignEditor(actor);const {gateway}=await designSession(),q=await searchParams;return <Shell title="New closet design"><NewDesign jobs={await gateway.jobs()} initialJob={q.job??''}/></Shell>;}
