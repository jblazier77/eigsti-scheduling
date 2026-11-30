import test from 'node:test';
import assert from 'node:assert/strict';
import {DesignSession} from '../src/server/designs.ts';
const config={url:'https://example.supabase.co',publishableKey:'sb_publishable_synthetic',environment:'test'};

test('job design choices request only names/statuses for the linked job using employee access',async()=>{
 const calls=[],gateway=new DesignSession(config,'synthetic-employee-token',async(url,options)=>{
  calls.push({url:new URL(url),options});return Response.json([{id:'visible-design',title:'Visible layout',status:'Draft'}]);
 });
 const result=await gateway.jobDesignChoices('synthetic-job');
 assert.equal(result[0].id,'visible-design');assert.equal(calls.length,1);
 assert.equal(calls[0].url.searchParams.get('job_id'),'eq.synthetic-job');
 assert.equal(calls[0].url.searchParams.get('select'),'id,title,status');
 assert.equal(calls[0].options.headers.Authorization,'Bearer synthetic-employee-token');
 assert.equal(calls[0].options.cache,'no-store');
});

test('job design choices include later pages rather than silently hiding designs beyond one page',async()=>{
 const pages=[],gateway=new DesignSession(config,'synthetic-employee-token',async(url)=>{
  const params=new URL(url).searchParams,offset=Number(params.get('offset'));pages.push(offset);
  assert.equal(params.get('order'),'title.asc,id.asc');
  return Response.json(offset===0?Array.from({length:500},(_,n)=>({id:'design-'+n,title:'Layout '+n,status:'Draft'})):[{id:'last',title:'Last archived layout',status:'Archived'}]);
 });
 const result=await gateway.jobDesignChoices('synthetic-job');
 assert.deepEqual(pages,[0,500]);assert.equal(result.length,501);assert.equal(result.at(-1).status,'Archived');
});
