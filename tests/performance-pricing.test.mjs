import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AppError} from '../src/domain/access.ts';
import * as pricing from '../src/domain/pricing.ts';
const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
function load(path,deps={}){
 const code=swc.transformSync(readFileSync(path,'utf8'),{filename:path,jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 const exports={};runInNewContext(code,{exports,require:n=>Object.hasOwn(deps,n)?deps[n]:require(n),URLSearchParams,Intl});return exports;
}
test('contact reads start together, preserve results, and do not query a forbidden directory',async()=>{
 const {JobContacts}=load('src/app/components/job-contacts.tsx',{'../../domain/access.ts':{AppError},'./contact-list':{ContactList:()=>null}});
 const calls=[],resolvers=[];const defer=(name,value)=>{calls.push(name);return new Promise(resolve=>resolvers.push(()=>resolve(value)));};
 const gateway={listContacts:()=>defer('contacts',[{id:'contact'}]),listSubcontractors:()=>defer('directory',[{id:'vendor',name:'Vendor',phone:'',email:''}]),jobCommitments:()=>defer('commitments',{can_manage:true,items:[{id:'commitment'}]})};
 const pending=JobContacts({jobId:'job',isPm:true,canAdd:true,gateway});
 assert.deepEqual(calls,['contacts','directory','commitments']);for(const finish of resolvers)finish();
 const result=await pending;assert.equal(result.props.contacts[0].id,'contact');assert.equal(result.props.directory[0].id,'vendor');assert.equal(result.props.commitments[0].id,'commitment');
 let directoryReads=0;await JobContacts({jobId:'job',isPm:false,canAdd:false,gateway:{listContacts:async()=>[],listSubcontractors:async()=>{directoryReads++;return[];},jobCommitments:async()=>({items:[],can_manage:false})}});
 assert.equal(directoryReads,0);
});
test('parallel contact reads keep existing unavailable messages and do not conceal unexpected failures',async()=>{
 const {JobContacts}=load('src/app/components/job-contacts.tsx',{'../../domain/access.ts':{AppError},'./contact-list':{ContactList:()=>null}});
 const gateway={listContacts:async()=>[],listSubcontractors:async()=>{throw new AppError('not_allowed',403,'Denied');},jobCommitments:async()=>{throw new AppError('schema_pending',503,'Pending');}};
 const result=await JobContacts({jobId:'job',isPm:true,canAdd:true,gateway});assert.equal(result.props.directoryUnavailable,true);assert.equal(result.props.commitmentsUnavailable,true);
 const fallback=await JobContacts({jobId:'job',isPm:true,canAdd:true,gateway:{...gateway,listContacts:async()=>{throw new AppError('schema_pending',503,'Pending');}}});assert(renderToStaticMarkup(fallback).includes('Contacts are temporarily unavailable'));
 await assert.rejects(JobContacts({jobId:'job',isPm:true,canAdd:true,gateway:{...gateway,listContacts:async()=>{throw Error('Unexpected');}}}),/Unexpected/);
});
test('read-only pricing and design helpers reuse request identity while writes independently verify the actor',async()=>{
 for(const [path,exportName,constructorKey,permissionKey,permission] of [
  ['src/lib/pricing-session.ts','pricingSession','PricingSession','requirePricing',pricing.requirePricing],
  ['src/lib/design-session.ts','designSession','DesignSession','requireDesignEditor',()=>{}]
 ]){
  let fresh=0,cached=0;const actor={id:'employee',active:true,roles:['pm']},Gateway=class{async getActor(){fresh++;return actor;}};
  const deps={'server-only':{},'./supabase-server':{authClient:async()=>({auth:{getSession:async()=>({data:{session:{access_token:'employee-token'}}})}})},'./config':{appConfig:()=>({url:'https://synthetic.supabase.co'})},'./session':{currentSession:async()=>{cached++;return {actor};}},'../domain/access.ts':{AppError}};
  deps[path.includes('pricing')?'../server/pricing.ts':'../server/designs.ts']={[constructorKey]:Gateway};
  deps[path.includes('pricing')?'../domain/pricing.ts':'../domain/designs.ts']={[permissionKey]:permission};
  const helper=load(path,deps)[exportName];assert.equal((await helper()).actor,actor);assert.equal(cached,1);assert.equal(fresh,0);
  assert.equal((await helper(true)).actor,actor);assert.equal(fresh,1);assert.equal(cached,1);
 }
});
const hit={list_id:'list',vendor_id:'vendor',vendor_name:'Vendor',comparison:'Identical lumber',unit:'each',quantity:1,effective_on:'2026-11-01',expires_on:null,stale:false,price_rank:1,is_lowest:true,price:17.55,lowest:17.55,notes:'Private discount $77.77',source:'Private sheet $88.88',description:'Private raw text',sku:'PRIVATE',catalog:'Private catalog'};
test('non-PM projection removes monetary fields, notes and raw-source metadata instead of relying on CSS',()=>{
 const result=pricing.visiblePriceResults({items:[{...hit,extra_cost:999}],total:1},false),text=JSON.stringify(result);
 for(const field of ['price','lowest','notes','source','description','sku','catalog','extra_cost'])assert(!Object.hasOwn(result.items[0],field));
 assert.equal(result.items[0].price_rank,1);assert.equal(result.items[0].is_lowest,true);assert(!text.includes('17.55'));assert(!text.includes('77.77'));assert(!text.includes('88.88'));
 assert.equal(pricing.visiblePriceResults({items:[hit],total:1},true).items[0].price,17.55);
});
test('server-rendered pricing sorts ranks and marks ties while non-PMs see no amounts or source links',()=>{
 const {PricingResults}=load('src/app/components/pricing-results.tsx',{'next/link':{__esModule:true,default:({children,...props})=>createElement('a',props,children)},'../../domain/pricing.ts':pricing});
 const rows=[{...hit,list_id:'higher',vendor_name:'Higher vendor',price_rank:2,is_lowest:false,price:19.99},{...hit,vendor_name:'Lowest vendor'},{...hit,list_id:'tied',vendor_name:'Tied vendor'}];
 const html=renderToStaticMarkup(createElement(PricingResults,{items:pricing.visiblePriceResults({items:rows,total:3},false).items,total:3,canSeeCosts:false}));
 assert(html.indexOf('Lowest vendor')<html.indexOf('Higher vendor'));assert.equal((html.match(/Lowest price in group/g)||[]).length,2);assert(!html.includes('$'));assert(!html.includes('/pricing/source/'));assert(!html.includes('Private'));
 const pm=renderToStaticMarkup(createElement(PricingResults,{items:rows,total:3,canSeeCosts:true}));assert(pm.includes('$17.55'));assert(pm.includes('/pricing/source/'));
});
test('0029 denies direct cost/source reads and keeps only the explicit rank projection for non-PMs',()=>{
 const ddl=readFileSync('database/migrations/0029_pricing_cost_access.sql','utf8');
 assert(ddl.includes('generated always as (private.pricing_normalize'));assert(ddl.includes('position(token in i.search_text)'));
 assert(ddl.includes("as $$select private.has_role('pm');$$"));
 for(const policy of ['price_items_pm_cost_boundary','price_lists_pm_cost_boundary','vendor_price_pm_read_boundary','vendor_price_anon_read_boundary'])assert(ddl.includes('create policy '+policy));
 assert.equal((ddl.match(/as restrictive for select/g)||[]).length,4);
 const projection=ddl.slice(ddl.indexOf('else jsonb_build_object('),ddl.indexOf('end order by'));
 for(const field of ['price','lowest','notes','source','description','sku','catalog','search_text'])assert(!projection.includes("'"+field+"'"));
 assert(projection.includes("'price_rank'"));assert(projection.includes("'is_lowest'"));assert(!ddl.includes('disable row level security'));
 const batch=readFileSync('database/batches/0029_pricing_cost_access.sql','utf8');
 assert.equal((batch.match(/^commit;$/gm)||[]).length,1);assert(batch.includes('Missing pricing cost checks'));
 assert(batch.indexOf('rollback to savepoint pricing_cost_checks')<batch.lastIndexOf('\ncommit;'));
 assert(batch.includes('Existing rows changed; release stopped'));
});

test('non-PM pricing pages perform search only and never load cost-bearing list metadata or review rows',async()=>{
 const link={__esModule:true,default:({children,...props})=>createElement('a',props,children)};
 const {PricingResults}=load('src/app/components/pricing-results.tsx',{'next/link':link,'../../domain/pricing.ts':pricing});
 for(const roles of [['lead'],['admin']]){
  const calls=[],gateway={search:async()=>{calls.push('search');return {items:[hit],total:1};},listSubcontractors:async()=>{throw Error('Directory must not be loaded');},lists:async()=>{throw Error('Lists must not be loaded');},list:async()=>{throw Error('Review metadata must not be loaded');},rows:async()=>{throw Error('Raw rows must not be loaded');}};
  const Page=load('src/app/pricing/page.tsx',{
   'next/link':link,'next/navigation':{redirect:()=>{throw Error('Unexpected redirect');}},
   '../../lib/session':{currentSession:async()=>({actor:{id:'reader',roles,active:true}})},'../../lib/pricing-session':{pricingSession:async()=>({gateway})},
   '../../domain/contacts.ts':{contactUuid:id=>id},'../../domain/access.ts':{AppError},'../../domain/visits.ts':{companyToday:()=> '2026-11-28'},'../../domain/pricing.ts':pricing,
   '../components/shell':{Shell:({children})=>createElement('main',null,children)},'../components/pricing-results':{PricingResults},
   '../components/pricing-workspace':{PricingUpload:()=>null,PricingReview:()=>null,DiscardPricingUpload:()=>null}
  }).default;
  const html=renderToStaticMarkup(await Page({searchParams:Promise.resolve({q:'lumber',history:'1',review:'list'})}));
  assert.deepEqual(calls,['search']);assert(html.includes('Lowest price in group'));assert(!html.includes('$17.55'));assert(!html.includes('Private'));assert(!html.includes('Price sheets'));
 }
});
