import {jsonMutationBody} from './mutation-http.ts';
export async function pricingBody(request:Request){return jsonMutationBody(request,{limit:4*1024*1024,originMessage:'Use the pricing page to save changes.',sizeMessage:'Split this price list into smaller catalogs.'});}
