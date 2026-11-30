import {designSession} from '../../../lib/design-session';
import {designCommand} from '../../../domain/designs.ts';
import {contactUuid} from '../../../domain/contacts.ts';
import {jsonMutationBody} from '../../../server/mutation-http.ts';
import {designError,designHeaders} from '../../../server/design-http.ts';
import {AppError} from '../../../domain/access.ts';
export async function POST(request:Request){try{const {gateway}=await designSession(true),body=await jsonMutationBody(request,{limit:2300000}),id=contactUuid(body.id),command=designCommand(body);if(command.action!=='create')throw new AppError('invalid_input',400,'Create a new design from this page.');return Response.json(await gateway.command(id,command),{headers:designHeaders});}catch(error){return designError(error);}}
