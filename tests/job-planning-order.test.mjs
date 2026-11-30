import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SupabaseSession} from '../src/server/supabase.ts';
const require=createRequire(import.meta.url);
function planningFacts(){
 const code=require('next/dist/build/swc').transformSync(readFileSync('src/app/components/job-planning-facts.tsx','utf8'),{filename:'job-planning-facts.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 const exports={};runInNewContext(code,{exports,require});return exports.JobPlanningFacts;
}
test('job cards distinguish full, partial and missing lead assignment independently of scheduled dates',()=>{
 const Component=planningFacts();
 for(const [assigned,total,label] of [[0,1,'No lead assigned'],[1,2,'Partly assigned'],[2,2,'Lead assigned'],[0,0,'No active work']]){
  const html=renderToStaticMarkup(createElement(Component,{job:{assigned_work_count:assigned,open_work_count:total,scheduled_start_on:'2026-12-01'}}));
  assert(html.includes(label));assert(html.includes('Dec 1, 2026'));
  if(assigned===1&&total===2)assert(html.includes('1 of 2 work items have a lead'));
 }
});
test('job cards display the start date or fallback contract date without timezone shifts',()=>{
 const Component=planningFacts(),render=job=>renderToStaticMarkup(createElement(Component,{job}));
 const scheduled=render({assigned_work_count:1,open_work_count:1,scheduled_start_on:'2026-12-01',contract_signed_on:'2026-11-25'});
 assert(scheduled.includes('2026-12-01'));assert(!scheduled.includes('2026-11-25'));
 const signed=render({assigned_work_count:0,open_work_count:1,contract_signed_on:'2026-11-25'});
 assert(signed.includes('Contract signed:'));assert(signed.includes('Nov 25, 2026'));
 assert(render({}).includes('No start or contract date'));
});

test('lead names keep their directory colors across job cards and include text independently of color',()=>{
 const Component=planningFacts(),leads=[{id:'a',name:'Lead Alex',color_hue:0},{id:'b',name:'Lead Chris',color_hue:137.508}];
 const render=assigned_leads=>renderToStaticMarkup(createElement(Component,{job:{assigned_work_count:2,open_work_count:2,assigned_leads}}));
 const html=render(leads),reversed=render([...leads].reverse());
 assert(html.includes('aria-label="Assigned leads"'));assert(html.includes('Lead Alex'));assert(html.includes('Lead Chris'));
 assert(html.includes('hsl(0 65% 94%)'));assert(html.includes('hsl(137.508 65% 94%)'));
 assert(reversed.includes('hsl(0 65% 94%)'));assert(reversed.includes('hsl(137.508 65% 94%)'));
 assert(!html.includes('>Lead assigned<'));
});
test('planning summary filters and global ordering are sent before paging with ordinary employee credentials',async()=>{
 let call;const gateway=new SupabaseSession({url:'https://example.supabase.co',publishableKey:'sb_publishable_synthetic',environment:'test'},'employee-token',async(url,options)=>{call={url:new URL(url),options};return Response.json([]);});
 await gateway.listJobs({limit:50,offset:50,planning:true,responsiblePm:'pm-id',rainDay:true,filler:true});
 assert.equal(call.url.pathname,'/rest/v1/job_list_summary');
 for(const [key,value] of Object.entries({order:'sort_group.asc,sort_date.asc.nullslast,priority.asc.nullslast,id.asc',limit:'50',offset:'50',responsible_pm:'eq.pm-id',lifecycle:'eq.open',rain_day:'eq.true',filler:'eq.true'}))assert.equal(call.url.searchParams.get(key),value);
 assert.equal(call.options.headers.Authorization,'Bearer employee-token');assert.equal(call.options.cache,'no-store');
});
test('0028 preserves employee RLS, limits view grants, and commits only after checked fixtures roll back',()=>{
 const ddl=readFileSync('database/migrations/0028_job_details_and_order.sql','utf8'),checks=readFileSync('database/tests/0028_job_details_and_order.test.sql','utf8'),batch=readFileSync('database/batches/0028_job_details_and_order.sql','utf8');
 assert(ddl.includes('security_invoker=true,security_barrier=true'));
 assert(ddl.includes('grant select on public.job_list_summary to authenticated'));
 assert(ddl.includes("w.completion='open' and v.state='planned'"));
 const view=ddl.slice(ddl.indexOf('create view public.job_list_summary'));
 assert(!view.includes('from public.visits'));assert(view.includes('private.job_summary_start(j.id)'));
 assert(ddl.includes("and private.can_read_visit(v.id)"));
 assert(!/grant select on (?:table )?public\.visits/i.test(ddl));
 assert(checks.includes('Visits retain RPC-only reads'));assert(checks.includes('Date helper cannot leak another jobs start'));
 assert(!/disable row level security|grant (?:all|update|insert|delete) /i.test(ddl));
 assert(ddl.includes("if v_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then"));
 assert.equal((ddl.match(/create or replace function public\.update_job\(/g)||[]).length,1);
 assert.equal((ddl.match(/create or replace function public\.create_job_workspace\(/g)||[]).length,1);
 assert(ddl.includes("'title','scope','access_notes','contract_signed_on'"));
 assert.equal((batch.match(/^commit;$/gm)||[]).length,1);
 assert(batch.indexOf('rollback to savepoint job_detail_checks')<batch.lastIndexOf('\ncommit;'));
 assert(batch.includes('Existing rows changed; release stopped'));assert(batch.includes("Missing job update checks"));
 assert(checks.includes('Assigned lead sees only its fixture job'));assert(checks.includes('Inactive PM sees no fixture summaries'));
 assert(checks.includes('Invalid date rolls back whole job setup'));
});
