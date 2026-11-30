// Reproducible, local-only port. Never changes the reference checkout or any database.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const manifest=JSON.parse(fs.readFileSync('docs/closet-integration-source-manifest.json','utf8'));
const source=manifest.closet.sourceRoot,dest='src/closet';
for(const file of manifest.closet.files){const value=fs.readFileSync(path.join(source,file.path),'utf8').replaceAll('\r\n','\n');if(crypto.createHash('sha256').update(value).digest('hex')!==file.sha256)throw Error('Reference changed: '+file.path);}
fs.mkdirSync(dest+'/engine',{recursive:true});fs.mkdirSync(dest+'/ui',{recursive:true});
for(const file of fs.readdirSync(source+'/lib').filter(v=>v.endsWith('.js')&&!['access-control.js','review-workflow.js','view-preferences.js'].includes(v)))fs.copyFileSync(source+'/lib/'+file,dest+'/engine/'+file);
for(const name of ['button','tabs','select','alert-dialog']){let ui=fs.readFileSync(source+'/components/ui/'+name+'.tsx','utf8').replaceAll('@/lib/utils','../utils').replaceAll('@/components/ui/button','./button');ui=ui.replace('<SelectPrimitive.Portal>','<SelectPrimitive.Portal container={typeof document === "undefined" ? undefined : document.querySelector(".closet-module")}>').replace('<AlertDialogPortal>','<AlertDialogPortal container={typeof document === "undefined" ? undefined : document.querySelector(".closet-module")}>');fs.writeFileSync(dest+'/ui/'+name+'.tsx','// @ts-nocheck -- preserved reference UI; integration contracts are typed at the boundary.\n'+ui);}
fs.copyFileSync(source+'/lib/utils.ts',dest+'/utils.ts');
fs.copyFileSync(source+'/app/number-input-selection.tsx',dest+'/number-input-selection.tsx');
fs.writeFileSync(dest+'/closet-3d.tsx','// @ts-nocheck\n'+fs.readFileSync(source+'/app/closet-3d.tsx','utf8').replaceAll('@/components/ui/','./ui/').replaceAll('@/lib/','./engine/'));
let editor=fs.readFileSync(source+'/app/closet-designer.tsx','utf8').replaceAll('\r\n','\n');
function replace(before,after){if(!editor.includes(before))throw Error('Port anchor missing: '+before.slice(0,100));editor=editor.replace(before,after);}
replace('import { readDesignMode, saveDesignMode } from "@/lib/view-preferences.js";','');
replace('import ReviewWorkflow from "./review-workflow";','');replace('import AccountAdmin from "./account-admin";','');
replace('import { workflow, staff, canAccess, reconcileEdit, constructionLabel } from "@/lib/review-workflow.js";',`const staff = () => true;
const constructionLabel = (project: any) => project.status === 'Final' ? 'Employee Final / Build Version' : 'Draft / Not Final';`);
editor=editor.replaceAll('@/components/ui/','./ui/').replaceAll('@/lib/','./engine/');
const start='export default function ClosetDesigner({ authenticatedUser }: { authenticatedUser: { id: string; email: string; displayName: string } }) {';
const end='  const [interfaceMode, setInterfaceMode]';
const a=editor.indexOf(start),b=editor.indexOf(end,a);if(a<0||b<0)throw Error('Editor boundary missing');
editor=editor.slice(0,a)+`export const newDesignDocument = () => JSON.parse(JSON.stringify(initialWorkspace));
export function ReadOnlyDesign({document,status}:any) { const project={...document.projects[0],status,name:projectDisplayName(document.projects[0])};return <div className="closet-module"><ProjectPackage project={project} approvalLabel={constructionLabel(project)}/>{project.rooms.map((room:any)=><Closet3D key={room.id} project={room}/>)}</div>; }
export default function ClosetDesigner({initialDocument,authenticatedUser,onDocumentChange,onManualSave,saveStatus,designStatus}:any) {
  const [workspace, rawSetWorkspace] = useState<LocalWorkspace>(initialDocument);
  const actor = {role:authenticatedUser.admin ? 'Admin' : 'Carpenter / PM',id:authenticatedUser.id};
  const setWorkspace = rawSetWorkspace;
  const hydrated = true;
`+editor.slice(b);
// Keep one design in this editor; creation/archive/import belong to the Scheduling module.
const oldNew=editor.indexOf('  const newLocalProject ='),oldPersist=editor.indexOf('  const persistWorkspace =');
if(oldNew<0||oldPersist<oldNew)throw Error('Project action anchors missing');
editor=editor.slice(0,oldNew)+`  const newLocalProject = () => { window.location.assign('/designs/new'); };
  const deleteLocalProject = () => {};
  const importProject = () => {};
`+editor.slice(oldPersist);
const persist=editor.indexOf('  const persistWorkspace ='),returnStart=editor.indexOf('  return (\n    <main className={`app-shell mode-',persist);
if(persist<0||returnStart<0)throw Error('Persistence boundary missing');
editor=editor.slice(0,persist)+`  const save = async () => { const ok=await onManualSave(workspace);if(ok){setSaved(true);setTimeout(()=>setSaved(false),1400);} };
  const reload = () => { window.location.reload(); };
  const exportJson = () => { const url=URL.createObjectURL(new Blob([JSON.stringify(workspace,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='eigsti-design.json';a.click();URL.revokeObjectURL(url); };
  const firstChange=useRef(true);
  useEffect(()=>{if(firstChange.current){firstChange.current=false;return;}onDocumentChange(workspace);},[workspace,onDocumentChange]);
  const roleBar = null;
  const reviewPanel = null;
`+editor.slice(returnStart);
replace('const activeProject = {...storedProject,name:projectDisplayName(storedProject)};','const activeProject = {...storedProject,status:designStatus,name:projectDisplayName(storedProject)};');
editor=editor.replaceAll('import.meta.env.DEV',"process.env.NODE_ENV !== 'production'");
replace('<main className={`app-shell mode-${interfaceMode}`}>','<div className={`closet-module app-shell mode-${interfaceMode}`}>');
const lastMain=editor.lastIndexOf('</main>');if(lastMain<0)throw Error('Main end missing');editor=editor.slice(0,lastMain)+'</div>'+editor.slice(lastMain+7);
replace('<AccountAdmin />','');replace('<TabsTrigger value="approvals">Review &amp; approvals</TabsTrigger>','');
replace('<strong>Customer Design</strong>','<strong>Guided planning</strong>');
replace('setActiveTab("approvals");','setActiveTab("review");');
replace('This saves the project as ready for Eigsti review. It does not approve the design for construction.','Review all rooms and field measurements before issuing an employee Final.');
editor=editor.replaceAll('Mark ready for Eigsti review','Review all rooms').replaceAll('Reload shared project','Reload saved design (discards local edits)');
// Prevent a second project deletion/import UI. Room deletion is recoverable through design history.
replace('          <Button size="sm" variant="ghost" disabled={workspace.projects.length === 1} onClick={onDeleteProject}>','          <Button hidden size="sm" variant="ghost" disabled onClick={onDeleteProject}>');
editor=editor.replace(/<input\s+ref=\{importRef\}[\s\S]*?\/>/,'');
editor=editor.replace(/<Button[^>]*onClick=\{\(\) => importRef\.current\?\.click\(\)\}[^>]*>[\s\S]*?<\/Button>/g,'');
editor=editor.replaceAll('Customer Review','Draft').replaceAll('Review &amp; submit','Review draft').replaceAll('shared workspace','design').replaceAll('Deleting a room or project requires confirmation and is not reversible.','Room changes can be recovered from design history.');
// Only view preferences, never the company workspace, may remain in origin-local storage.
editor=editor.replace('      localStorage.setItem("eigsti-show-spacing", String(next));','');
// Escape the raw title and keep module scoping in standalone vector print documents.
replace('<title>${title}</title>','<title>${title.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}</title>');
replace('<body>${element.outerHTML}</body>','<body><div class="closet-module">${element.outerHTML}</div></body>');
if(/\/api\/workspace|signout-with-chatgpt|AccountAdmin|ReviewWorkflow|readDesignMode|saveDesignMode|reconcileEdit\(/.test(editor))throw Error('Legacy runtime boundary remains');
fs.writeFileSync(dest+'/editor.tsx','// @ts-nocheck -- geometry/rendering preserved from audited v48; typed save/access boundary lives in domain/designs.ts.\n'+editor);

// Pin the actual imported dependency closure using original registry URLs and integrity hashes.
// Offline test modules come from the verified local install, not a new runtime/backend.
const pkg=JSON.parse(fs.readFileSync('package.json')),lock=JSON.parse(fs.readFileSync('package-lock.json'));
const oldLock=JSON.parse(fs.readFileSync(source+'/package-lock.json'));
const roots=['class-variance-authority','clsx','lucide-react','radix-ui','tailwind-merge','three'];
const added=new Set();
function resolveDependency(name,parent=''){let at=parent;for(;;){const key=(at?at+'/':'')+'node_modules/'+name;if(oldLock.packages[key])return key;if(!at)throw Error('Missing locked reference dependency: '+name);const i=at.lastIndexOf('/node_modules/');at=i<0?'':at.slice(0,i);}}
function add(name,parent=''){const key=resolveDependency(name,parent);if(lock.packages[key])return;const entry=oldLock.packages[key];lock.packages[key]=entry;added.add(key);for(const dep of Object.keys({...entry.dependencies,...entry.optionalDependencies}))add(dep,key);}
for(const name of roots){add(name);pkg.dependencies[name]=oldLock.packages['node_modules/'+name].version;}
lock.packages[''].dependencies=pkg.dependencies;
fs.writeFileSync('package.json',JSON.stringify(pkg,null,2)+'\n');fs.writeFileSync('package-lock.json',JSON.stringify(lock,null,2)+'\n');
for(const key of added){const from=path.join(source,key);if(fs.existsSync(from))fs.cpSync(from,key,{recursive:true,errorOnExist:false});}

// Compile the original utilities once, then scope every rule (including portals/print)
// to this module. Regenerate from the same audited reference when deliberately updating it.
const require=createRequire(source+'/package.json'),postcss=require('postcss'),tailwind=require('@tailwindcss/postcss');
const css=fs.readFileSync(source+'/app/globals.css','utf8');
const compiled=await postcss([tailwind({base:source})]).process(css,{from:source+'/app/globals.css'});
const ast=postcss.parse(compiled.css);ast.walkRules(rule=>{if(rule.parent?.type==='atrule'&&/keyframes$/.test(rule.parent.name))return;
 rule.selectors=rule.selectors.map(selector=>selector.trim()===':root'?'.closet-module':selector.trim()==='body'?'.closet-module':selector.includes(':root')?selector.replaceAll(':root','.closet-module'):'.closet-module '+selector.replace(/(^|[\s>+~])body(?=$|[\s>+~.#:\[])/g,'$1.closet-module'));
});
fs.writeFileSync(dest+'/closet.css','/* Generated from verified Closet v48; module-scoped. See prepare-closet-reference.mjs. */\n'+ast.toString());
console.log(JSON.stringify({engines:'copied unchanged',dependencyPackagesAdded:added.size,scopedCssBytes:fs.statSync(dest+'/closet.css').size}));
