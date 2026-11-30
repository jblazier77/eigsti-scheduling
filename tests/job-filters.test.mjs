import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'?[n,...nodes(n.props?.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(''):n&&typeof n==='object'?text(n.props?.children):String(n??'');
async function page(roles,query={}){
 const calls=[],exports={};
 const deps={
  'next/link':{__esModule:true,default:({children,...props})=>createElement('a',props,children)},
  '../../domain/jobs.ts':{listJobs:async(actor,filters)=>{calls.push({actor,filters});return [];}},
  '../../lib/session':{requireSession:async()=>({actor:{id:'employee',active:true,roles},gateway:{helpRequests:async()=>[]}})},
  '../components/shell':{Shell:({children})=>createElement('main',null,children)},
  '../components/planning-review':{JobPriority:()=>null},
  '../../domain/visits.ts':{dateLabel:v=>v},
  '../components/job-markers':{JobMarkers:()=>null},
  '../components/job-planning-facts':{JobPlanningFacts:()=>null},
 };
 const code=swc.transformSync(readFileSync('src/app/jobs/page.tsx','utf8'),{filename:'page.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 runInNewContext(code,{exports,URLSearchParams,require:name=>deps[name]??require(name)});
 const tree=await exports.default({searchParams:Promise.resolve(query)});
 return {tree,calls,all:nodes(tree),html:renderToStaticMarkup(tree)};
}

test('job filters collapse secondary choices while retaining visible selection and PM primary controls',async()=>{
 const p=await page(['pm'],{scope:'all',state:'archived',kind:'rain',offset:'50'});
 const panel=p.all.find(n=>n.type==='details');assert(panel);assert.equal(panel.props.open,undefined);
 const summary=nodes(panel).find(n=>n.type==='summary');assert.equal(text(summary),'Filter jobsArchivedRain day');
 const primary=p.all.find(n=>n.props?.['aria-label']==='Job ownership');assert(primary);assert(!nodes(panel).includes(primary));
 assert.match(p.html,/\+ New job/);
 const reset=p.all.find(n=>text(n)==='Reset filters'&&n.props?.href);assert(reset);
 const resetQuery=new URL(reset.props.href,'https://test.invalid').searchParams;
 assert.equal(resetQuery.get('scope'),'all');assert.equal(resetQuery.get('kind'),'all');assert.equal(resetQuery.get('state'),'active');assert.equal(resetQuery.get('offset'),'0');
 for(const label of ['Active','Archived','All work','Rain day','Filler']){
  const choice=nodes(panel).find(n=>n.props?.href&&text(n)===label);assert(choice,label);
  const query=new URL(choice.props.href,'https://test.invalid').searchParams;
  assert.equal(query.get('scope'),'all');assert.equal(query.get('offset'),'0');
  assert.equal(query.get('state'),['Active','Archived'].includes(label)?label.toLowerCase():'archived');
  assert.equal(query.get('kind'),['Active','Archived'].includes(label)?'rain':label==='All work'?'all':label==='Rain day'?'rain':'filler');
 }
 assert.equal(p.calls[0].filters.offset,'50');assert.equal(p.calls[0].filters.kind,'rain');
});

test('lead and helper filters retain work tags without gaining PM ownership or archived access',async()=>{
 for(const roles of [['lead'],['helper']]){
  const p=await page(roles,{scope:'all',state:'archived',kind:'filler'});
  assert(!p.all.some(n=>['Job ownership','Job status'].includes(n.props?.['aria-label'])));
  assert(!p.html.includes('+ Filler job'));assert(!p.html.includes('>Archived</a>'));
  const panel=p.all.find(n=>n.type==='details');assert.equal(text(nodes(panel).find(n=>n.type==='summary')),'Filter jobsActiveFiller');
  assert.equal(p.calls[0].filters.scope,'mine');assert.equal(p.calls[0].filters.state,'active');
  assert.equal(nodes(panel).filter(n=>n.props?.href).length,3);
 }
 const defaultView=await page(['pm']);assert(!defaultView.html.includes('Reset filters'));
 assert.match(defaultView.html,/All work/);assert.match(defaultView.html,/Scheduled starts first, then contract dates/);
});
