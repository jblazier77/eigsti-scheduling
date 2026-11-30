import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {navigationFor,navigationMatches} from '../src/domain/navigation.ts';
const actor=roles=>({id:'employee',active:true,roles}),require=createRequire(import.meta.url);
function navigationModule(pathname,react=require('react'),browser={}){
 const code=require('next/dist/build/swc').transformSync(readFileSync('src/app/components/app-navigation.tsx','utf8'),{filename:'app-navigation.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 const exports={};runInNewContext(code,{exports,require:n=>n==='react'?react:n==='next/navigation'?{usePathname:()=>pathname}:n==='../../domain/navigation.ts'?{navigationMatches}:require(n),...browser});return exports.AppNavigation;
}
test('each role gets its approved primary navigation and only its existing More destinations',()=>{
 for(const [roles,labels] of [[['helper'],['Jobs','Schedule']],[['lead'],['Jobs','Schedule','My work']],[['pm'],['Jobs','Schedule','Leads']],[['admin'],['Jobs','Employees']]]){
  const model=navigationFor(actor(roles));assert.deepEqual(model.primary.map(item=>item.label),labels);
  assert(model.more.some(item=>item.href==='/designs'));assert(model.more.some(item=>item.href==='/account'));
  const all=[...model.primary,...model.more];assert.equal(new Set(all.map(item=>item.href)).size,all.length);
  if(roles[0]==='helper')for(const href of ['/queue','/pricing','/subcontractors','/employees'])assert(!all.some(item=>item.href===href));
  if(roles[0]!=='admin')assert(!all.some(item=>item.href==='/employees'));
 }
 const combined=navigationFor(actor(['admin','pm','lead']));assert.deepEqual(combined.primary.map(item=>item.label),['Jobs','Schedule','Leads']);assert(combined.more.some(item=>item.href==='/employees'));
 assert.equal(navigationFor(null),null);assert.equal(navigationFor({...actor(['pm']),active:false}),null);
});
test('navigation highlights the current section and uses native links to retain dirty-page guards',()=>{
 const AppNavigation=navigationModule('/jobs/example'),html=renderToStaticMarkup(createElement(AppNavigation,navigationFor(actor(['lead']))));
 assert.match(html,/<a[^>]*href="\/jobs"[^>]*aria-current="page"/);assert(html.includes('My work'));assert(html.includes('Main navigation'));assert(html.includes('<summary>'));assert(html.includes('More'));
 const code=readFileSync('src/app/components/app-navigation.tsx','utf8');assert(!code.includes("from 'next/link'"));
 const PricingNavigation=navigationModule('/pricing');const pricing=renderToStaticMarkup(createElement(PricingNavigation,navigationFor(actor(['lead']))));assert(pricing.includes('app-nav-more current-section'));
 assert(navigationMatches('/designs/example/history','/designs'));assert(!navigationMatches('/jobs-other','/jobs'));
});
test('navigation measures the actual phone bar height, offsets controls and cleans up browser listeners',()=>{
 const effects=[],refs=[],events=new Map(),values=new Map();let measurements=0,disconnected=false;
 const react={...require('react'),useRef:initial=>{const ref={current:initial};refs.push(ref);return ref;},useEffect:fn=>effects.push(fn)};
 const AppNavigation=navigationModule('/jobs',react,{window:{matchMedia:()=>({matches:true}),addEventListener:(key,fn)=>events.set(key,fn),removeEventListener:key=>events.delete(key)},ResizeObserver:class{constructor(callback){this.callback=callback;}observe(){this.callback();}disconnect(){disconnected=true;}},document:{addEventListener:(key,fn)=>events.set(key,fn),removeEventListener:key=>events.delete(key)}});
 AppNavigation(navigationFor(actor(['helper'])));
 const shell={style:{setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};
 refs[1].current={closest:()=>shell,getBoundingClientRect:()=>{measurements++;return {height:96};}};
 refs[0].current={open:true,contains:()=>false,querySelector:()=>({focus(){}})};
 const cleanups=effects.map(effect=>effect());assert.equal(values.get('--app-nav-height'),'96px');assert(measurements>0);
 refs[0].current.open=true;events.get('keydown')({key:'Escape'});assert.equal(refs[0].current.open,false);
 refs[0].current.open=true;events.get('pointerdown')({target:{}});assert.equal(refs[0].current.open,false);
 for(const cleanup of cleanups)cleanup?.();assert.equal(events.size,0);assert(disconnected);assert(!values.has('--app-nav-height'));
});
