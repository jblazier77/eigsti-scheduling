import test from "node:test";
import assert from "node:assert/strict";
import { createProjectRecord, createWorkspace, duplicateRoomRecord, normalizeWorkspace, replaceRoom, WORKSPACE_STORAGE_KEY } from "../../src/closet/engine/project-store.js";

const room={version:24,name:"Primary closet",room:{width:96,length:120,height:96},walls:[]};
const normalize=value=>structuredClone(value);
let id=0;const makeId=prefix=>`${prefix}-${++id}`;

test("project store uses a versioned local key",()=>assert.equal(WORKSPACE_STORAGE_KEY,"eigsti-storage-projects-v1"));
test("a project starts with one named active room",()=>{const project=createProjectRecord("Blazier residence",room,"p1","r1");assert.equal(project.rooms.length,1);assert.equal(project.activeRoomId,"r1");assert.equal(project.rooms[0].name,"Primary closet")});
test("new projects include editable customer and job fields",()=>{const project=createProjectRecord("Job",room,"p1","r1");assert.deepEqual(project.customer,{name:"",address:"",phone:"",email:""});assert.equal(project.status,"Draft");assert.equal(project.projectNumber,"")});
test("room duplication preserves geometry without sharing identity",()=>{const duplicate=duplicateRoomRecord(room,"r2");assert.equal(duplicate.id,"r2");assert.equal(duplicate.name,"Primary closet copy");assert.deepEqual(duplicate.room,room.room);duplicate.room.width=80;assert.equal(room.room.width,96)});
test("legacy single-room data migrates into a one-project workspace",()=>{id=0;const workspace=normalizeWorkspace(room,normalize,room,makeId);assert.equal(workspace.projects.length,1);assert.equal(workspace.projects[0].rooms.length,1);assert.equal(workspace.projects[0].rooms[0].name,"Primary closet")});
test("older multi-room projects gain safe customer defaults without losing rooms",()=>{id=0;const legacy={version:1,activeProjectId:"p1",projects:[{id:"p1",name:"Existing job",activeRoomId:"r1",rooms:[{...room,id:"r1"},{...room,id:"r2",name:"Pantry"}]}]};const workspace=normalizeWorkspace(legacy,normalize,room,makeId);const project=workspace.projects[0];assert.equal(project.rooms.length,2);assert.equal(project.rooms[1].name,"Pantry");assert.deepEqual(project.customer,{name:"",address:"",phone:"",email:""});assert.equal(project.status,"Draft")});
test("workspace normalization repairs missing active identifiers",()=>{id=0;const project=createProjectRecord("Job",room,"p1","r1");const workspace=normalizeWorkspace({...createWorkspace(project),activeProjectId:"missing"},normalize,room,makeId);assert.equal(workspace.activeProjectId,"p1");assert.equal(workspace.projects[0].activeRoomId,"r1")});
test("replacing one room preserves other rooms and projects",()=>{const project=createProjectRecord("Job",room,"p1","r1");project.rooms.push({...room,id:"r2",name:"Pantry"});const workspace=createWorkspace(project);const next=replaceRoom(workspace,"p1","r1",{...room,name:"Updated"});assert.equal(next.projects[0].rooms[0].name,"Updated");assert.equal(next.projects[0].rooms[1].name,"Pantry")});
