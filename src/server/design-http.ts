import {AppError} from '../domain/access.ts';
export const designHeaders={'Cache-Control':'private, no-store','Vary':'Cookie'};
export function designError(error:unknown){return error instanceof AppError?Response.json({error:error.message,code:error.code},{status:error.status,headers:designHeaders}):Response.json({error:'The design action was not confirmed. Retry the same request.'},{status:503,headers:designHeaders});}
