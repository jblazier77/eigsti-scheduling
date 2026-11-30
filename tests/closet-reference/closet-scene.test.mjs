import test from "node:test";
import assert from "node:assert/strict";
import { closetScene, wallPoint3D } from "../../src/closet/engine/closet-scene.js";
import { normalizeRoomProject } from "../../src/closet/engine/project-migration.js";
import { auditRoomProject } from "../../src/closet/engine/project-audit.js";
import { planRectForSection } from "../../src/closet/engine/room-engine.js";

const project = () => normalizeRoomProject({ id: "r", name: "Closet", room: {width:96,length:120,height:108}, wall: {width:120,height:108,sections:[{
  id:"s",label:"Shelving",type:"drawers",x:10,width:30,depth:17.25,panelThickness:.875,drawerSideClearance:.25,rodSetback:12,
  components:[{id:"a",kind:"shelf",placement:"aff",value:3,thickness:.75},{id:"b",kind:"shelf",placement:"clear",value:7,thickness:.75},
    {id:"c",kind:"shelf",placement:"bottom",value:74,thickness:.875},{id:"r",kind:"rod",value:59},
    {id:"d",kind:"drawer",bottomAff:24,topAff:30},{id:"v",kind:"divider",x:15,bottomAff:11,topAff:24,thickness:.75}]
}],openings:[]} }, () => "unused");

test("3D wall coordinates agree with all four overhead orientations",()=>{
  const room={width:96,length:120,height:108};
  for(const side of ["left","back","right","entry"]){
    const a=wallPoint3D(room,side,10,0,0),b=wallPoint3D(room,side,40,0,17.25);
    const plan=planRectForSection(room,{side},{x:10,width:30,depth:17.25});
    assert.deepEqual({x:Math.min(a[0],b[0]),y:Math.min(a[2],b[2]),width:Math.abs(b[0]-a[0]),height:Math.abs(b[2]-a[2])},plan);
  }
});
test("3D shelves preserve top, underside, clear spacing, thickness, and depth",()=>{
  const scene=closetScene(project());
  const shelves=scene.boxes.filter(b=>b.kind==="shelf");
  assert.deepEqual(shelves.map(b=>b.center[1]+b.size[1]/2),[3,10.75,74.875]);
  assert.deepEqual(shelves.map(b=>b.size),[[17.25,.75,30],[17.25,.75,30],[17.25,.875,30]]);
});
test("rod bottom and setback stay authoritative despite visual diameter",()=>{
  const rod=closetScene(project()).rods[0];
  assert.equal(rod.start[1]-rod.radius,59);
  assert.equal(rod.start[0],12);
  assert.equal(Math.abs(rod.end[2]-rod.start[2]),30);
});
test("drawers and dividers use existing exact construction geometry",()=>{
  const boxes=closetScene(project()).boxes;
  assert.deepEqual(boxes.find(b=>b.kind==="drawer").size,[17.25,6,29.5]);
  assert.deepEqual(boxes.find(b=>b.id.endsWith("s-v")).size,[17.25,13,.75]);
});
test("shared side panels use one taller panel at the adjoining boundary",()=>{
  const p=project();p.walls[0].sections.push({...p.walls[0].sections[0],id:"next",x:40,components:[{id:"high",kind:"shelf",placement:"bottom",value:86,thickness:.75}]});
  const panels=closetScene(p).boxes.filter(b=>b.kind==="panel"&&!b.id.endsWith("s-v"));
  assert.equal(panels.length,3);
  assert.deepEqual(panels.map(b=>b.size[1]),[74,86,86]);
});
test("single-wall view excludes preserved inactive walls",()=>{
  const p=project();p.layoutMode="single";
  assert.equal(closetScene(p).boxes.length,0);
  assert.equal(closetScene(p).outlines.length,1);
});
test("rendering does not mutate saved data, migration results, or approval",()=>{
  const p=project(), before=JSON.stringify(p), audit=auditRoomProject(p);
  closetScene(p);closetScene(p);
  assert.equal(JSON.stringify(p),before);
  assert.deepEqual(auditRoomProject(p),audit);
  assert.deepEqual(closetScene(normalizeRoomProject(JSON.parse(before),()=>"unused")),closetScene(p));
});
test("invalid solid dimensions are reported rather than silently repaired",()=>{
  const p=project();p.walls[0].sections[0].depth=0;
  const scene=closetScene(p);
  assert.ok(scene.omitted>0);assert.equal(scene.boxes.length,0);
  assert.equal(p.walls[0].sections[0].depth,0);
});
