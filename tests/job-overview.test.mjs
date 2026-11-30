import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {canPreviewPhoto} from '../src/domain/files.ts';
const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
function component(name,deps){
 const source=swc.transformSync(readFileSync(new URL('../src/app/components/'+name+'.tsx',import.meta.url),'utf8'),{filename:name+'.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code;
 const exports={};runInNewContext(source,{exports,require:name=>deps[name]??(name.endsWith('/save-feedback')?require('../src/app/components/save-feedback.ts'):require(name))});return exports;
}
const icons={DetailIcon:()=>createElement('span',{'aria-hidden':true},'icon')};
test('scope is visible without an accordion; only PM receives the labelled edit control',()=>{
 const {JobScopeDetails}=component('job-scope-details',{'./detail-icons':icons,'./edit-job-form':{InlineJobDetails:()=>null}});
 for(const canEdit of [true,false]){const html=renderToStaticMarkup(createElement(JobScopeDetails,{jobId:'job',original:{scope:'Install kitchen cabinets'},canEdit}));assert.ok(html.includes('Install kitchen cabinets'));assert.ok(!html.includes('<details'));assert.equal(html.includes('Edit job details and scope'),canEdit);assert.equal(html.includes('<span>Edit details</span>'),canEdit);}
});

test('scope card shows an optional contract date once using its stored calendar day',()=>{
 const {JobScopeDetails}=component('job-scope-details',{'./detail-icons':icons,'./edit-job-form':{InlineJobDetails:()=>null}});
 const html=renderToStaticMarkup(createElement(JobScopeDetails,{jobId:'job',original:{scope:'Kitchen',contract_signed_on:'2026-11-25'},canEdit:false}));
 assert(html.includes('top-job-scope card'));assert.equal((html.match(/Contract signed:/g)||[]).length,1);assert(html.includes('Nov 25, 2026'));assert.match(html,/datetime="2026-11-25"/i);
 const blank=renderToStaticMarkup(createElement(JobScopeDetails,{jobId:'job',original:{scope:''},canEdit:false}));assert(blank.includes('Not entered'));
});

test('Edit contact is visible only for existing editable contacts and does not replace call/text actions',()=>{
 const {ContactList}=component('contact-list',{'./detail-icons':icons,'./contact-form':{ContactForm:()=>null},'./contact-commitments':{ContactCommitments:()=>null},'../../domain/contacts.ts':{alphabeticalContacts:rows=>rows},'../../domain/commitments.ts':{isSubcontractor:()=>false}});
 const contact={id:'contact',job_id:'job',name:'Test Contact',relationship:'Vendor',phone:'3095550101',phone_action:'+13095550101',email:'',notes:''};
 for(const isPm of [true,false]){
  const html=renderToStaticMarkup(createElement(ContactList,{jobId:'job',isPm,canAdd:false,contacts:[contact],directory:[],directoryUnavailable:false,primary:{name:'Customer',phone:'3095550102',phoneAction:'+13095550102'}}));
  assert.equal((html.match(/<span>Edit contact<\/span>/g)||[]).length,isPm?1:0);
  assert.equal(html.includes('aria-label="Edit contact: Test Contact"'),isPm);
  assert(!html.includes('aria-label="Edit contact: Customer"'));assert(html.includes('tel:+13095550101'));assert(html.includes('sms:+13095550101'));
 }
});
test('gallery photos use lazy same-origin previews; PDF/HEIC remain usable labeled original-file tiles',()=>{
 const {FileThumbnail}=component('file-thumbnail',{'./detail-icons':icons,'../../domain/files.ts':{canPreviewPhoto}});
 const base={id:'file',job_id:'job',filename:'Site photo.jpg',status:'ready',mime_type:'image/jpeg'};
 const photo=renderToStaticMarkup(createElement(FileThumbnail,{file:base}));assert.ok(photo.includes('src="/jobs/job/files/file/preview"'));assert.ok(photo.includes('loading="lazy"'));assert.ok(!photo.includes('supabase'));assert.ok(!photo.includes('token='));
 for(const [mime,label]of [['application/pdf','PDF'],['image/heic','Original photo']]){const html=renderToStaticMarkup(createElement(FileThumbnail,{file:{...base,mime_type:mime}}));assert.ok(html.includes(label));assert.ok(!html.includes('<img'));assert.ok(html.includes('/download'));}
 const pending=renderToStaticMarkup(createElement(FileThumbnail,{file:{...base,status:'pending'}}));assert.ok(pending.includes('Upload incomplete'));assert.ok(pending.includes('aria-disabled="true"'));assert.ok(!pending.includes('<img'));
});
