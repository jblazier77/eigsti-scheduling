'use server';
import {revalidatePath} from 'next/cache';
import {workSession} from '../lib/work-session';
import {requirePm,AppError} from '../domain/access.ts';
import {workUuid} from '../domain/work.ts';
export async function removeWorkAction(input:{jobId:string;workId:string;requestId:string;expected:string}){
 try{const {actor,gateway}=await workSession(true);requirePm(actor);const job=workUuid(input.jobId),work=workUuid(input.workId),request=workUuid(input.requestId);
 if(typeof input.expected!=='string'||input.expected.length>50||!Number.isFinite(Date.parse(input.expected)))throw new AppError('invalid_input',400,'Refresh this job before removing work.');
 const result=await gateway.removeWork(job,work,request,input.expected);
 for(const path of ['/jobs','/jobs/'+result.job_id,'/schedule','/queue'])revalidatePath(path);
 return{ok:true as const};
 }catch(e){const uncertain=!(e instanceof AppError)||['connection_failed','save_failed'].includes(e.code);return{ok:false as const,status:e instanceof AppError?e.status:503,uncertain,message:e instanceof AppError?e.code==='schema_pending'?'Work removal needs the prepared database update.':e.message:'Removal was not confirmed. Retry the same request.'};}
}

export async function prepareWorkRemovalAction(input:{jobId:string;workId:string}){
 try{const {actor,gateway}=await workSession(true);requirePm(actor);const context=await gateway.removalContext(workUuid(input.jobId),workUuid(input.workId));return{ok:true as const,context};}
 catch(e){return{ok:false as const,status:e instanceof AppError?e.status:503,message:e instanceof AppError?e.message:'Could not load the current work. Try again.'};}
}
