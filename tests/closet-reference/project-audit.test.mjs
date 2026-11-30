import test from "node:test";
import assert from "node:assert/strict";
import { auditProjectRecord, auditRoomProject } from "../../src/closet/engine/project-audit.js";

const walls=()=>[
  {id:"wall-a",name:"Wall A",side:"left",width:120,height:96,sections:[],openings:[]},
  {id:"wall-b",name:"Wall B",side:"back",width:96,height:96,sections:[],openings:[]},
  {id:"wall-c",name:"Wall C",side:"right",width:120,height:96,sections:[],openings:[]},
  {id:"wall-d",name:"Wall D",side:"entry",width:96,height:96,sections:[],openings:[]},
];
const room=(patch={})=>({id:"r1",name:"Closet",layoutMode:"walk-in",measurementStatus:"Field verified by Eigsti",room:{width:96,length:120,height:96},walls:walls(),standards:{maxUnsupported:32},designGuide:{},...patch});

test("direct room dimension failure blocks room approval",()=>{const result=auditRoomProject(room({room:{width:0,length:120,height:96}}));assert.equal(result.dimensionPass,false);assert.equal(result.pass,false)});
test("single-wall approval still requires every room dimension",()=>{const result=auditRoomProject(room({layoutMode:"single",room:{width:96,length:0,height:96}}));assert.equal(result.dimensionPass,false);assert.equal(result.pass,false)});
test("field verification remains independently required",()=>{const result=auditRoomProject(room({measurementStatus:"Measured by customer"}));assert.equal(result.geometryPass,true);assert.equal(result.fieldVerified,false);assert.equal(result.pass,false)});
test("project approval requires every room to pass",()=>{const ready=room(),blocked=room({id:"r2",name:"Pantry",room:{width:96,length:0,height:96}});const result=auditProjectRecord({rooms:[ready,blocked]});assert.equal(result.readyCount,1);assert.equal(result.pass,false)});
test("project auditing never changes authoritative geometry",()=>{const source=room();const before=structuredClone(source);auditRoomProject(source);assert.deepEqual(source,before)});
test("whole-room plan conflicts block approval",()=>{const source=room();source.walls[1].sections=[{id:"back",label:"Back",x:0,width:30,depth:20,components:[]}];source.walls[0].sections=[{id:"left",label:"Left",x:90,width:30,depth:20,components:[]}];const result=auditRoomProject(source);assert.equal(result.planConflicts.some(item=>item.type==="section-overlap"),true);assert.equal(result.geometryPass,false);assert.equal(result.pass,false)});
