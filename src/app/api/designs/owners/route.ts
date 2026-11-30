import {designSession} from '../../../../lib/design-session';
import {designError,designHeaders} from '../../../../server/design-http.ts';
export async function GET(){try{const {gateway}=await designSession(true);return Response.json(await gateway.owners(),{headers:designHeaders});}catch(error){return designError(error);}}
