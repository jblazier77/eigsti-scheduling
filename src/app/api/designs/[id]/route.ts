import {designSession} from '../../../../lib/design-session';
import {designCommand} from '../../../../domain/designs.ts';
import {contactUuid} from '../../../../domain/contacts.ts';
import {jsonMutationBody} from '../../../../server/mutation-http.ts';
import {finalizeDesign} from '../../../../server/designs.ts';
import {designError,designHeaders} from '../../../../server/design-http.ts';
import {AppError} from '../../../../domain/access.ts';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,{params}:Context){try{const {gateway}=await designSession(),id=contactUuid((await params).id),design=await gateway.get(id);if(!design)throw new AppError('job_unavailable',404,'Design unavailable.');const versionId=new URL(request.url).searchParams.get('version');const version=await gateway.version(id,versionId?contactUuid(versionId):design.current_version);if(!version)throw new AppError('job_unavailable',404,'Design version unavailable.');return Response.json({design,version},{headers:designHeaders});}catch(error){return designError(error);}}
export async function POST(request:Request,{params}:Context){try{const {gateway,actor,config}=await designSession(true),id=contactUuid((await params).id),command=designCommand(await jsonMutationBody(request,{limit:2300000}));if(command.action==='create')throw new AppError('invalid_input',400,'Use New design.');const result=command.action==='final'?await finalizeDesign(config,process.env.SUPABASE_ADMIN_KEY??'',actor,gateway,id,command):await gateway.command(id,command);return Response.json(result,{headers:designHeaders});}catch(error){return designError(error);}}
