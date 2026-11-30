import {prepareWorkRemovalAction,removeWorkAction} from '../../../../../../remove-work-actions';
import {jsonMutationBody} from '../../../../../../../server/mutation-http.ts';
import {AppError} from '../../../../../../../domain/access.ts';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
type Context={params:Promise<{id:string;workId:string}>};
export async function GET(_request:Request,{params}:Context){try{const {id,workId}=await params,result=await prepareWorkRemovalAction({jobId:id,workId});return Response.json(result,{status:result.ok?200:result.status,headers});}catch{return Response.json({ok:false,message:'Could not load the current work. Try again.'},{status:503,headers});}}
export async function POST(request:Request,{params}:Context){try{const {id,workId}=await params,body=await jsonMutationBody(request);if(!body||typeof body!=='object'||Array.isArray(body))throw new AppError('invalid_input',400,'Invalid removal request.');const result=await removeWorkAction({jobId:id,workId,requestId:body.requestId,expected:body.expected});return Response.json(result,{status:result.ok?200:result.status,headers});}catch(e){return Response.json({ok:false,uncertain:!(e instanceof AppError),message:e instanceof AppError?e.message:'Removal was not confirmed. Retry the same removal.'},{status:e instanceof AppError?e.status:503,headers});}}
