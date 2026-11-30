import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRoomProject } from "../../src/closet/engine/project-migration.js";
import { createProjectRecord, createWorkspace, normalizeWorkspace } from "../../src/closet/engine/project-store.js";
import { auditRoomProject } from "../../src/closet/engine/project-audit.js";
import { resolveComponents, verticalPanelsForWall } from "../../src/closet/engine/closet-rules.js";
import { planRectForSection, resizeRectangularRoomWalls } from "../../src/closet/engine/room-engine.js";

const normalize = raw => normalizeRoomProject(raw, prefix => `${prefix}-generated`);
const json = value => JSON.parse(JSON.stringify(value));
const legacy = () => ({
  version: 7, id: "room-old", name: "Legacy closet", measurementStatus: "Field verified by Eigsti",
  wall: { width: 96.25, height: 108.5, sections: [
    { id: "s1", type: "shelves", label: "Exact stack", width: 30.125, components: [
      { id: "shelf1", kind: "shelf", placement: "aff", value: 3, thickness: .75 },
      { id: "shelf2", kind: "shelf", placement: "clear", value: 7, thickness: .75 },
      { id: "shelf3", kind: "shelf", placement: "clear", value: 7, thickness: .75 },
    ] },
    { id: "s2", type: "long", label: "Custom hang", width: 31.75, components: [
      { id: "rod", kind: "rod", value: 59.125 },
      { id: "shelf", kind: "shelf", placement: "bottom", value: 62.125, thickness: .875 },
    ] },
  ], openings: [{ label: "Window", x: 65.25, bottom: 30.5, width: 24.125, height: 40.25 }] },
});

for (const mode of ["single", "walk-in"]) for (const dimension of ["width", "length", "height"]) {
  test(`${mode}: saved zero ${dimension} survives reload and remains approval-blocking`, () => {
    const room = normalize(legacy());
    room.layoutMode = mode;
    room.room[dimension] = 0;
    room.walls = resizeRectangularRoomWalls(room.room, room.walls);
    room.wall = room.walls[mode === "single" ? 1 : 0];
    const before = json(room);
    const restored = normalize(json(room));
    assert.equal(restored.room[dimension], 0);
    assert.deepEqual(restored.walls, before.walls);
    assert.equal(auditRoomProject(restored).dimensionPass, false);
    assert.equal(auditRoomProject(restored).pass, false);
    assert.deepEqual(room, before);
  });
}

test("legacy wall dimensions, cumulative positions, and resolved AFF geometry survive migration", () => {
  const raw = legacy(), before = json(raw), migrated = normalize(raw);
  assert.deepEqual(migrated.room, { width: 96.25, length: 96.25, height: 108.5 });
  assert.deepEqual(migrated.walls[0].sections.map(s => s.x), [0, 30.125]);
  assert.deepEqual(migrated.walls[0].sections.map(s => resolveComponents(s.components)), raw.wall.sections.map(s => resolveComponents(s.components)));
  assert.deepEqual(migrated.walls[0].sections[0].components.map((_, i) => resolveComponents(migrated.walls[0].sections[0].components)[i].topAff), [3, 10.75, 18.5]);
  assert.deepEqual(migrated.walls[0].openings[0], { ...raw.wall.openings[0], id: "opening-0", kind: "window" });
  assert.ok(migrated.walls.slice(1).every(w => !w.sections.length && !w.openings.length));
  assert.deepEqual(raw, before);
});

test("missing room dimensions retain legacy fallbacks and new-room defaults", () => {
  assert.deepEqual(normalize({}).room, { width: 96, length: 120, height: 96 });
  assert.deepEqual(normalize({ room: { width: 80.5 }, wall: { width: 90.25, height: 102.125 } }).room,
    { width: 80.5, length: 90.25, height: 102.125 });
});

test("legacy zero dimensions and numeric strings remain authoritative", () => {
  assert.deepEqual(normalize({ wall: { width: 0, height: 0 } }).room, { width: 0, length: 0, height: 0 });
  assert.deepEqual(normalize({ room: { width: "0", length: "100.125", height: "-1" } }).room,
    { width: 0, length: 100.125, height: -1 });
});

test("workspace save/export/reload preserves every room's construction and planning data", () => {
  const first = normalize(legacy());
  first.walls[0].planningLeftClearance = 12.125;
  first.walls[0].planningRightClearance = 18.25;
  Object.assign(first.walls[0].sections[1], { x: 45.25, depth: 17.125, panelThickness: .875, rodSetback: 11.625, drawerSideClearance: .375 });
  const second = normalize(json(first));
  second.id = "second-room";
  second.layoutMode = "single";
  second.room.length = 0;
  second.wall = second.walls[1];
  const job = createProjectRecord("Saved job", first, "job-1", first.id);
  job.rooms.push(second);
  job.activeRoomId = second.id;
  job.customer.name = "Fixture customer";
  const workspace = createWorkspace(job), before = json(workspace);
  const loaded = normalizeWorkspace(json(workspace), normalize, first, prefix => `${prefix}-new`);
  assert.deepEqual(loaded, before);
  for (let index = 0; index < job.rooms.length; index++) {
    const original = job.rooms[index], restored = loaded.projects[0].rooms[index];
    assert.deepEqual(auditRoomProject(restored), auditRoomProject(original));
    for (let w = 0; w < original.walls.length; w++) {
      assert.deepEqual(verticalPanelsForWall(restored.walls[w]), verticalPanelsForWall(original.walls[w]));
      for (let s = 0; s < original.walls[w].sections.length; s++) {
        assert.deepEqual(planRectForSection(restored.room, restored.walls[w], restored.walls[w].sections[s]),
          planRectForSection(original.room, original.walls[w], original.walls[w].sections[s]));
      }
    }
  }
  assert.deepEqual(workspace, before);
});
