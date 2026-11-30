import test from "node:test";
import assert from "node:assert/strict";
import { auditRoomDimensions, planDoorSwing, planLineForOpening, planRectForDrawerClearance, planRectForFixedItem, planRectForSection, resizeRectangularRoomWalls, roomCornerConflicts, roomPlanConflicts, wallLengthForRoom } from "../../src/closet/engine/room-engine.js";

test("rectangular room maps length to side walls and width to end walls", () => {
  const room = { width: 96, length: 120, height: 108 };
  assert.equal(wallLengthForRoom(room, "left"), 120);
  assert.equal(wallLengthForRoom(room, "right"), 120);
  assert.equal(wallLengthForRoom(room, "back"), 96);
  assert.equal(wallLengthForRoom(room, "entry"), 96);
});

test("resizing a room preserves wall contents and changes only dimensions", () => {
  const section = { id: "section-1", x: 90, width: 30 };
  const walls = [{ id: "wall-a", side: "left", width: 100, height: 96, sections: [section], openings: [] }];
  const [wall] = resizeRectangularRoomWalls({ width: 96, length: 110, height: 102 }, walls);
  assert.equal(wall.width, 110);
  assert.equal(wall.height, 102);
  assert.deepEqual(wall.sections, [section]);
});

test("room dimension audit is advisory and exact", () => {
  const checks = auditRoomDimensions({ width: 0, length: 120, height: 96 });
  assert.equal(checks.find(check => check.id === "room-width").pass, false);
  assert.equal(checks.filter(check => check.pass).length, 2);
});

test("plan rectangles orient all four walls into the room", () => {
  const room = { width: 96, length: 120, height: 96 };
  const section = { x: 10, width: 30, depth: 15.75 };
  assert.deepEqual(planRectForSection(room, { side: "left" }, section), { x: 0, y: 80, width: 15.75, height: 30 });
  assert.deepEqual(planRectForSection(room, { side: "back" }, section), { x: 10, y: 0, width: 30, height: 15.75 });
  assert.deepEqual(planRectForSection(room, { side: "right" }, section), { x: 80.25, y: 10, width: 15.75, height: 30 });
  assert.deepEqual(planRectForSection(room, { side: "entry" }, section), { x: 56, y: 104.25, width: 30, height: 15.75 });
});

test("door and window plan lines preserve exact wall position and width", () => {
  const room = { width: 96, length: 120, height: 96 };
  const opening = { x: 12, width: 30 };
  assert.deepEqual(planLineForOpening(room, { side: "back" }, opening), { x1: 12, y1: 0, x2: 42, y2: 0 });
  assert.deepEqual(planLineForOpening(room, { side: "left" }, opening), { x1: 0, y1: 108, x2: 0, y2: 78 });
});

test("fixed items use their authoritative plan depth", () => {
  const room = { width: 96, length: 120, height: 96 };
  const item = { x: 8, width: 27, depth: 30 };
  assert.deepEqual(planRectForFixedItem(room, { side: "back" }, item), { x: 8, y: 0, width: 27, height: 30 });
});

test("adjacent sections conflict only when both enter the shared corner", () => {
  const section = (id, x, width, depth = 15.75) => ({ id, label: id, x, width, depth });
  const walls = [
    { id: "wall-a", name: "Wall A", side: "left", width: 120, sections: [section("a", 90, 30)] },
    { id: "wall-b", name: "Wall B", side: "back", width: 96, sections: [section("b", 0, 30)] },
    { id: "wall-c", name: "Wall C", side: "right", width: 120, sections: [] },
    { id: "wall-d", name: "Wall D", side: "entry", width: 96, sections: [] },
  ];
  assert.equal(roomCornerConflicts(walls).length, 1);
  walls[1].sections[0].x = 15.75;
  assert.equal(roomCornerConflicts(walls).length, 0);
});

test("door swing uses exact opening width and editable hinge direction", () => {
  const room = { width: 96, length: 120, height: 96 };
  const swing = planDoorSwing(room, { side: "back" }, { x: 12, width: 30, hinge: "right", swing: "in" });
  assert.deepEqual(swing.hinge, { x: 42, y: 0 });
  assert.deepEqual(swing.open, { x: 42, y: 30 });
  assert.equal(swing.radius, 30);
  assert.equal(planDoorSwing(room, { side: "back" }, { x: 12, width: 30, swing: "out" }).clearance, null);
});

test("drawer operating zone projects one section depth beyond its face", () => {
  const room = { width: 96, length: 40, height: 96 };
  assert.deepEqual(planRectForDrawerClearance(room, { side: "back" }, { x: 10, width: 30, depth: 15.75 }), { x: 10, y: 15.75, width: 30, height: 15.75 });
});

test("whole-room conflicts include opposing walls, door swings, and drawer use", () => {
  const room = { width: 60, length: 40, height: 96 };
  const drawer = { id:"drawers", label:"Drawers", x:0, width:30, depth:15.75, components:[{kind:"drawer"}] };
  const opposite = { id:"opposite", label:"Opposite", x:10, width:30, depth:15.75, components:[] };
  const walls = [
    { id:"wall-a", name:"Wall A", side:"left", width:40, sections:[], openings:[] },
    { id:"wall-b", name:"Wall B", side:"back", width:60, sections:[drawer], openings:[{id:"door",kind:"door",label:"Door",x:30,width:30,hinge:"right",swing:"in"}] },
    { id:"wall-c", name:"Wall C", side:"right", width:40, sections:[], openings:[] },
    { id:"wall-d", name:"Wall D", side:"entry", width:60, sections:[opposite], openings:[] },
  ];
  const types = new Set(roomPlanConflicts(room,walls).map(item=>item.type));
  assert.equal(types.has("drawer-clearance"), true);
  assert.equal(types.has("door-swing"), true);
});
