import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {normalizeRoomProject} from '../src/closet/engine/project-migration.js';
import {finalizeDesign} from '../src/server/designs.ts';
const id='dd260000-0000-4000-8000-000000000001';
function fixture(){const room=normalizeRoomProject({id:'room',name:'SYNTHETIC room',room:{width:96.125,length:120,height:96},wall:{width:96.125,height:96,sections:[],openings:[]},measurementStatus:'Field verified by Eigsti'},()=> 'room');return {version:1,activeProjectId:'p',projects:[{id:'p',name:'SYNTHETIC project',rooms:[room],activeRoomId:'room'}]};}
function harness(respond){const require=createRequire(import.meta.url),swc=require('next/dist/build/swc'),hooks=[],requests=[],components=[],effects=[],listeners=new Map(),navigations=[];let cursor=0,timer=0,reloads=0;const react={...require('react'),useState(initial){const i=cursor++;if(!(i in hooks))hooks[i]=initial;return [hooks[i],v=>hooks[i]=typeof v==='function'?v(hooks[i]):v];},useRef(initial){const i=cursor++;if(!(i in hooks))hooks[i]={current:initial};return hooks[i];},useCallback(fn){cursor++;return fn;},useEffect(fn){cursor++;effects.push(fn);}};
 const code=swc.transformSync(readFileSync(new URL('../src/app/designs/workspace.tsx',import.meta.url),'utf8'),{filename:'workspace.tsx',jsc:{parser:{syntax:'typescript',tsx:true},target:'es2022',transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}}).code,exports={};
 runInNewContext(code,{exports,require:n=>n==='react'?react:n==='next/dynamic'?()=>{const C=()=>null;components.push(C);return C;}:n==='../../domain/designs.ts'?require('../src/domain/designs.ts'):(n.endsWith('/save-feedback')?require('../src/app/components/save-feedback.ts'):require(n)),crypto:webcrypto,AbortSignal,Response,fetch:async(_url,o)=>{const body=JSON.parse(o.body);requests.push({body,raw:o.body});return respond(body,requests.length);},setTimeout:()=>++timer,clearTimeout(){},window:{addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);},location:{reload(){reloads++;},assign(url){let blocked=false;listeners.get('beforeunload')?.({preventDefault(){blocked=true;}});navigations.push({url,blocked});}}},console});
 const props={design:{id,owner_id:id,job_id:id,title:'SYNTHETIC Fixture',revision:1,status:'Draft',last_final:null},version:{document:fixture()},jobs:[{id,title:'SYNTHETIC job'}],canEdit:true,office:false,employee:{id,admin:false}};
 const nodes=n=>!n||typeof n!=='object'?[]:[n,...[n.props?.children].flat(Infinity).flatMap(nodes)],text=n=>[n?.props?.children].flat(Infinity).map(x=>typeof x==='object'?text(x):x??'').join('');
 return {requests,props,navigations,strictMount(){const first=[...effects];const cleanup=first.map(fn=>fn());for(const fn of cleanup)if(typeof fn==='function')fn();for(const fn of first)fn();},get reloads(){return reloads;},render(){cursor=0;return exports.DesignWorkspace(props);},nodes,text,editor(tree){return nodes(tree).find(n=>n.type===components[0]);},button(tree,label){return nodes(tree).find(n=>n.type==='button'&&text(n)===label);}};
}
test('Final drains late-arriving edits and freezes editing while an uncertain status change is unresolved',async()=>{let finishFirst;let finals=0;const ui=harness((body,n)=>{if(n===1)return new Promise(resolve=>{finishFirst=()=>resolve(Response.json({revision:2,status:'Draft'}));});if(body.action==='save')return Response.json({revision:3,status:'Draft'});if(body.action==='final'){finals++;return finals===1?Response.json({error:'Synthetic uncertain Final'},{status:503}):Response.json({revision:4,status:'Final',replayed:true});}throw Error('Unexpected action');});
 const tree=ui.render(),first=fixture();first.projects[0].notes='First edit';const editor=ui.editor(tree);editor.props.onDocumentChange(first);const action=ui.button(tree,'Mark Final').props.onClick();for(let i=0;i<6;i++)await Promise.resolve();assert.equal(ui.requests.length,1);assert.equal(ui.nodes(ui.render()).find(n=>n.type==='fieldset').props.disabled,true);
 const late=structuredClone(first);late.projects[0].notes='Late effect before the status change';editor.props.onDocumentChange(late);finishFirst();await action;
 assert.deepEqual(ui.requests.map(x=>x.body.action),['save','save','final']);assert.equal(ui.requests[1].body.values.document.projects[0].notes,late.projects[0].notes);assert.equal(ui.requests[2].body.expectedRevision,3);assert.equal(ui.reloads,0);const failed=ui.render();assert.equal(ui.nodes(failed).find(n=>n.type==='fieldset').props.disabled,true);await ui.button(failed,'Retry same save').props.onClick();assert.equal(ui.requests[2].raw,ui.requests[3].raw);assert.equal(ui.reloads,1);
});
test('design-name edits are shown as pending and save a revision even without geometry edits',async()=>{const ui=harness(()=>Response.json({revision:2,status:'Draft'})),tree=ui.render(),input=ui.nodes(tree).find(n=>n.type==='input'&&n.props.value==='SYNTHETIC Fixture');input.props.onChange({target:{value:'Renamed design'}});assert(ui.text(ui.render()).includes('Unsaved changes'));await input.props.onBlur();for(let i=0;i<12;i++)await Promise.resolve();assert.equal(ui.requests.length,1);assert.equal(ui.requests[0].body.values.title,'Renamed design');assert.equal(ui.requests[0].body.values.summary,'Design name updated');assert.equal(ui.text(ui.render()).includes('Changes pending'),false);});
test('an already-applied Final can replay its receipt after later edits without approving those later edits',async()=>{const config={url:'https://vglhojtrccygjgupxsrd.supabase.co',publishableKey:'sb_publishable_synthetic',environment:'test'},actor={id,active:true,roles:['lead']},command={requestId:id,expectedRevision:4,action:'final',values:{summary:'Employee Final issued'}},gateway={get:async()=>({id,revision:6,current_version:'later-snapshot'}),version:async()=>{throw Error('A stale receipt must not audit a later snapshot');}};
 const result=await finalizeDesign(config,'sb_secret_synthetic',actor,gateway,id,command,async()=>Response.json({revision:5,status:'Final',replayed:true}));assert.equal(result.replayed,true);assert.equal(result.revision,5);
 await assert.rejects(finalizeDesign(config,'sb_secret_synthetic',actor,gateway,id,{...command,requestId:'dd260000-0000-4000-8000-000000000002'},async()=>Response.json({code:'40001'},{status:400})),e=>e.status===409);
});
test('React strict effect cleanup/setup does not suppress confirmed-save feedback',async()=>{const ui=harness(()=>Response.json({revision:2,status:'Draft'})),tree=ui.render();ui.strictMount();const doc=fixture();doc.projects[0].notes='Edited after development remount';const editor=ui.editor(tree);editor.props.onDocumentChange(doc);assert.equal(await editor.props.onManualSave(doc),true);const saved=ui.render();assert(ui.text(saved).includes('Saved'));assert(ui.text(saved).includes('Revision 2'));});

test('confirmed recovery keeps the local title and releases the unsaved guard only after saving the copy',async()=>{
 const ui=harness(body=>body.action==='save'?Response.json({error:'Newer revision exists'},{status:409}):Response.json({id:'recovered-design',revision:1,status:'Draft'}));
 const tree=ui.render();ui.strictMount();const input=ui.nodes(tree).find(n=>n.type==='input'&&n.props.value==='SYNTHETIC Fixture');
 input.props.onChange({target:{value:'Local Tab B'}});await input.props.onBlur();for(let i=0;i<12;i++)await Promise.resolve();
 await ui.button(ui.render(),'Save my changes as a new draft').props.onClick();
 assert.equal(ui.requests[1].body.values.title,'Local Tab B (recovered)');assert.equal(ui.requests[1].body.values.job_id,null);
 assert.equal(ui.navigations.length,1);assert.equal(ui.navigations[0].blocked,false);assert.equal(ui.navigations[0].url,'/designs/recovered-design');
 assert.equal(ui.props.design.title,'SYNTHETIC Fixture');
});

test('uncertain recovery retries the identical create request before allowing navigation',async()=>{
 let creates=0;const ui=harness(body=>body.action==='save'?Response.json({error:'Newer revision exists'},{status:409}):++creates===1?Response.json({error:'Recovery not confirmed'},{status:503}):Response.json({id:'recovered-once',revision:1,status:'Draft',replayed:true}));
 const tree=ui.render();ui.strictMount();const doc=fixture();doc.projects[0].notes='Keep this local edit';await ui.editor(tree).props.onManualSave(doc);
 await ui.button(ui.render(),'Save my changes as a new draft').props.onClick();assert.equal(ui.navigations.length,0);
 await ui.button(ui.render(),'Save my changes as a new draft').props.onClick();assert.equal(ui.requests[1].raw,ui.requests[2].raw);
 assert.equal(ui.navigations.length,1);assert.equal(ui.navigations[0].blocked,false);
});

test('late local changes during recovery stay guarded and do not navigate away',async()=>{
 let finish;const ui=harness(body=>body.action==='save'?Response.json({error:'Newer revision exists'},{status:409}):new Promise(resolve=>{finish=()=>resolve(Response.json({id:'earlier-copy',revision:1,status:'Draft'}));}));
 const tree=ui.render();ui.strictMount();const first=fixture();first.projects[0].notes='Initial local edit';await ui.editor(tree).props.onManualSave(first);
 const recovering=ui.button(ui.render(),'Save my changes as a new draft').props.onClick();
 assert.equal(ui.nodes(ui.render()).find(n=>n.type==='fieldset').props.disabled,true);
 const late=structuredClone(first);late.projects[0].notes='Late local edit';ui.editor(tree).props.onDocumentChange(late);
 finish();await recovering;assert.equal(ui.navigations.length,0);assert(ui.text(ui.render()).includes('Newer local changes are still here'));
});

test('workspace shows one design-name control and passes the same name to employee drawings',()=>{
 const ui=harness(()=>{throw Error('Rendering must not save');}),tree=ui.render();
 assert.equal(ui.nodes(tree).filter(n=>n.type==='input'&&n.props['aria-label']==='Design name').length,1);
 assert.equal(ui.nodes(tree).filter(n=>n.type==='h1').length,1);
 assert.equal(ui.editor(tree).props.designTitle,'SYNTHETIC Fixture');assert.equal(ui.requests.length,0);
});

test('job design dropdown navigates without saving and retains the unsaved-change guard',()=>{
 const ui=harness(()=>{throw Error('Navigation must not write');});
 ui.props.jobDesigns=[{id,title:'SYNTHETIC Fixture',status:'Draft'},{id:'other-design',title:'Other room layout',status:'Final'}];
 const tree=ui.render();ui.strictMount();
 const picker=ui.nodes(tree).find(n=>n.type==='select'&&ui.text(n).includes('Other room layout'));
 assert.equal(picker.props.value,id);assert(ui.text(picker).includes('Other room layout · Final'));
 picker.props.onChange({target:{value:id}});picker.props.onChange({target:{value:'unlisted-design'}});
 assert.equal(ui.navigations.length,0);
 picker.props.onChange({target:{value:'other-design'}});
 assert.deepEqual(ui.navigations[0],{url:'/designs/other-design',blocked:false});
 const edited=fixture();edited.projects[0].notes='Still local';ui.editor(tree).props.onDocumentChange(edited);
 picker.props.onChange({target:{value:'other-design'}});
 assert.deepEqual(ui.navigations[1],{url:'/designs/other-design',blocked:true});assert.equal(ui.requests.length,0);
});

test('read-only employees can switch job designs; unassigned drafts have no job design dropdown',()=>{
 const ui=harness(()=>{throw Error('Viewing must not save');});ui.props.canEdit=false;
 ui.props.jobDesigns=[{id:'archived-design',title:'Older layout',status:'Archived'}];
 const tree=ui.render(),picker=ui.nodes(tree).find(n=>n.type==='select'&&ui.text(n).includes('Older layout'));
 assert(picker);assert.equal(picker.props.disabled,false);assert(ui.text(picker).includes('Older layout · Archived'));
 picker.props.onChange({target:{value:'archived-design'}});assert.equal(ui.navigations[0].url,'/designs/archived-design');
 assert.equal(ui.button(tree,'Save checkpoint'),undefined);
 ui.props.design={...ui.props.design,job_id:null};
 const unassigned=harness(()=>{throw Error('Viewing must not save');});unassigned.props.design=ui.props.design;
 assert(!unassigned.text(unassigned.render()).includes('Designs for this job'));
});
