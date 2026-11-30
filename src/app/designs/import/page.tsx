import {requireSession} from '../../../lib/session';
import {designSession} from '../../../lib/design-session';
import {AppError} from '../../../domain/access.ts';
import {Shell} from '../../components/shell';
import {DesignImport} from './review';
export const dynamic='force-dynamic';
export default async function ImportPage(){const {actor}=await requireSession();if(!actor.roles.includes('admin'))throw new AppError('not_allowed',403,'Administrator required.');return <Shell title="Import existing designs"><DesignImport jobs={await (await designSession()).gateway.jobs()}/></Shell>;}
