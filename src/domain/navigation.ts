import type {Actor} from './access.ts';
export type NavigationItem={href:string;label:string;icon:'jobs'|'schedule'|'work'|'people'|'designs'|'pricing'|'contacts'|'account'};
export function navigationFor(actor:Actor|null):{primary:NavigationItem[];more:NavigationItem[]}|null{
 if(!actor?.active)return null;
 const has=(role:string)=>actor.roles.includes(role as Actor['roles'][number]);
 const primary:NavigationItem[]=[{href:'/jobs',label:'Jobs',icon:'jobs'}];
 if(has('pm')||has('lead')||has('helper'))primary.push({href:'/schedule',label:'Schedule',icon:'schedule'});
 if(has('pm')||has('lead'))primary.push({href:'/queue',label:has('pm')?'Leads':'My work',icon:has('pm')?'people':'work'});
 else if(has('admin'))primary.push({href:'/employees',label:'Employees',icon:'people'});
 const more:NavigationItem[]=[{href:'/designs',label:'Designs',icon:'designs'}];
 if(has('pm')||has('admin')||has('lead'))more.push({href:'/pricing',label:'Pricing',icon:'pricing'},{href:'/subcontractors',label:'Contacts',icon:'contacts'});
 if(has('admin')&&!primary.some(item=>item.href==='/employees'))more.push({href:'/employees',label:'Employees',icon:'people'});
 more.push({href:'/account',label:'My account',icon:'account'});
 return {primary,more};
}
export function navigationMatches(pathname:string,href:string){return pathname===href||pathname.startsWith(href+'/');}
