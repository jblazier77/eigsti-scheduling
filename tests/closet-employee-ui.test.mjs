import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
function editorModule(){
 const source=readFileSync('src/closet/editor.tsx','utf8'),swc=require('next/dist/build/swc');
 const code=swc.transformSync(source,{filename:'editor.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 const exports={};
 function imported(name){
  if(name.startsWith('./engine/'))return require('../src/closet/engine/'+name.split('/').at(-1));
  if(name==='./closet-3d')return ()=>null;
  if(name==='./ui/tabs')return {Tabs:({children})=>createElement('section',{},children),TabsList:({children,...props})=>createElement('nav',props,children),TabsTrigger:({children})=>createElement('button',{},children),TabsContent:({value,children})=>value==='guided'?createElement('div',{'data-view':value},children):null};
  if(name==='./ui/button')return {Button:({children,size,variant,...props})=>createElement('button',props,children)};
  if(name.startsWith('./ui/'))return new Proxy({},{get:(_target,key)=>key==='AlertDialog'?({open,children})=>open?children:null:({children})=>createElement('div',{},children)});
  return require(name);
 }
 runInNewContext(code,{exports,require:imported,process,crypto:webcrypto,console,setTimeout});return exports;
}

test('employee setup has one room chooser and one workflow, without changing the saved document on render',()=>{
 const mod=editorModule(),document=mod.newDesignDocument(),before=JSON.stringify(document);let changes=0;
 const html=renderToStaticMarkup(createElement(mod.default,{initialDocument:document,authenticatedUser:{id:'synthetic',admin:false},designStatus:'Draft',designTitle:'One saved design',onDocumentChange:()=>changes++}));
 for(const step of ['1. Setup','2. Design','3. Review','4. Documents'])assert(html.includes(step));
 for(const old of ['Guided planning','Eigsti Design Tools','Customer review','New project','Project name','Storage Designer','Save now'])assert(!html.includes(old),old);
 assert.equal((html.match(/aria-label="Rooms in this design"/g)||[]).length,1);
 assert.equal((html.match(/>Document details</g)||[]).length,1);
 assert.equal((html.match(/Add room<\/button>/g)||[]).length,1);
 assert(!html.includes('Room options'));assert(html.includes('<summary>Rename room</summary>'));
 const roomCard=html.slice(html.indexOf('aria-label="Rooms in this design"'),html.indexOf('aria-label="Design steps"'));
 assert(roomCard.indexOf('</details>')<roomCard.indexOf('Delete room'));
 assert.match(roomCard,/<button[^>]*disabled=""[^>]*>[\s\S]*?Delete room<\/button>/);
 assert.equal(changes,0);assert.equal(JSON.stringify(document),before);
});

test('read-only documents use the employee design title and distinguish Archived from Draft',()=>{
 const mod=editorModule(),document=mod.newDesignDocument(),before=JSON.stringify(document);
 const html=renderToStaticMarkup(createElement(mod.ReadOnlyDesign,{document,status:'Archived',title:'Archived design example'}));
 assert(html.includes('Archived design example'));assert(html.includes('Archived - not current'));assert(!html.includes('Draft - not Final'));
 assert.equal(JSON.stringify(document),before);
});
