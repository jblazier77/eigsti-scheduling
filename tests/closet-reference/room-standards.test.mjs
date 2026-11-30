import test from "node:test";
import assert from "node:assert/strict";
import { CLOSET, normalizeDesignGuide, sectionForRoomReview, sectionGuidance, standardWarningsForSection, standardWarningsForWall } from "../../src/closet/engine/closet-rules.js";
import { normalizeRoomProject } from "../../src/closet/engine/project-migration.js";
import { auditRoomProject } from "../../src/closet/engine/project-audit.js";

const guide=normalizeDesignGuide();
const section={id:"retained",type:"pantry",label:"Pantry",x:18,width:30,depth:15.75,panelThickness:.75,components:[34,46,80.75].map((value,index)=>({id:`s${index}`,kind:"shelf",placement:"aff",value,thickness:.75}))};

test("closet review uses shelving standards for retained pantry sections",()=>{
  const warnings=standardWarningsForSection(section,96,CLOSET,0,guide,"closet");
  assert.ok(warnings.length);
  assert.ok(warnings.every(w=>!w.message.toLowerCase().includes("pantry")&&!w.id.includes("preset")));
  assert.ok(warnings.some(w=>w.message.includes('current standard is 15"')));
});
test("pantry rooms and callers without room context keep existing pantry rules",()=>{
  const pantry=standardWarningsForSection(section,96,CLOSET,0,guide,"pantry");
  assert.ok(pantry.some(w=>w.id.includes("preset-missing")));
  assert.deepEqual(standardWarningsForSection(section,96,CLOSET,0,guide),pantry);
});
test("room context keeps construction advisories and custom names",()=>{
  const warnings=standardWarningsForSection({...section,label:"My storage",width:40,depth:20},96,CLOSET,0,guide,"closet");
  assert.ok(warnings.some(w=>w.id.endsWith("unsupported-span")));
  assert.ok(warnings.some(w=>w.id.endsWith("section-depth")));
  assert.ok(warnings.every(w=>w.message.includes("My storage")));
});
test("closet guidance and wall review agree without changing shelf records",()=>{
  const before=JSON.stringify(section),review=sectionForRoomReview(section,"closet");
  assert.equal(sectionGuidance(review,96,CLOSET,guide).title,"Folded-clothing shelf guidance");
  assert.deepEqual(standardWarningsForWall({height:96,sections:[section]},CLOSET,guide,"closet"),standardWarningsForSection(section,96,CLOSET,0,guide,"closet"));
  assert.equal(JSON.stringify(section),before);
  assert.strictEqual(review.components,section.components);
});
test("reload and room-type changes preserve geometry and approval checks",()=>{
  const room=normalizeRoomProject({id:"r",measurementStatus:"Field verified by Eigsti",brief:{spaceType:"closet"},wall:{width:96,height:96,sections:[section],openings:[]}},()=>"unused");
  const before=JSON.stringify(room),closet=auditRoomProject(room);
  const pantry=auditRoomProject({...room,brief:{...room.brief,spaceType:"pantry"}});
  assert.equal(closet.pass,pantry.pass);
  assert.deepEqual(closet.walls,pantry.walls);
  assert.ok(!closet.standards.some(w=>w.id.includes("preset")));
  assert.ok(pantry.standards.some(w=>w.id.includes("preset")));
  assert.deepEqual(auditRoomProject(normalizeRoomProject(JSON.parse(before),()=>"unused")),closet);
  assert.equal(JSON.stringify(room),before);
});
