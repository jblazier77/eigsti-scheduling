import test from "node:test";
import assert from "node:assert/strict";
import { normalizeProjectBrief, suggestSingleWallLayout } from "../../src/closet/engine/layout-planner.js";

test("older projects receive a complete guided-design brief", () => {
  const brief = normalizeProjectBrief({ spaceType: "pantry", notes: "bulk storage" });
  assert.equal(brief.spaceType, "pantry");
  assert.equal(brief.users, 2);
  assert.equal(brief.notes, "bulk storage");
});

test("older closet quantities migrate to customer-friendly fields", () => {
  const brief = normalizeProjectBrief({ hangingFeet: 8, foldedStacks: 0, wantsDrawers: false });
  assert.equal(brief.hangingItems, 64);
  assert.equal(brief.foldedAmount, "none");
  assert.equal(brief.drawerCount, 0);
});

test("pantry suggestions fill usable wall with pantry sections", () => {
  const result = suggestSingleWallLayout({ spaceType: "pantry" }, { width: 72, openings: [] });
  assert.equal(result.sections.length, 3);
  assert.ok(result.sections.every(section => section.type === "pantry"));
  assert.deepEqual(result.sections.map(section => section.width), [24, 24, 24]);
});

test("suggestions reserve entered openings and never cross them", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet" }, { width: 120, openings: [{ x: 45, width: 30 }] });
  assert.ok(result.sections.length > 0);
  assert.ok(result.sections.every(section => section.x + section.width <= 45 || section.x >= 75));
  assert.match(result.notes, /30\" of wall width is reserved/);
});

test("customer corner clearances reserve both ends without moving accepted geometry", () => {
  const wall = { width: 120, planningLeftClearance: 18, planningRightClearance: 24, sections: [{ id: "accepted", x: 0, width: 30 }], openings: [] };
  const before = structuredClone(wall);
  const result = suggestSingleWallLayout({ spaceType: "pantry" }, wall);
  assert.ok(result.sections.every(section => section.x >= 18 && section.x + section.width <= 96));
  assert.match(result.notes, /including 42" at the wall corners/);
  assert.deepEqual(wall, before);
});

test("suggested sections stay within the standard unsupported span", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet" }, { width: 120, openings: [] });
  assert.ok(result.sections.every(section => section.width <= 32));
});

test("narrow opening-side runs do not create undersized sections", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet", hangingItems: 96, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 }, { width: 96, openings: [{ x: 33, width: 30 }] });
  assert.ok(result.sections.every(section => section.width >= 18 && section.width <= 32));
  assert.ok(result.sections.every(section => section.x + section.width <= 33 || section.x >= 63));
});

test("shoe-heavy closet receives a shoe section", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet", priority: "shoes", shoePairs: 20 }, { width: 72, openings: [] });
  assert.ok(result.sections.some(section => section.type === "shoes"));
});

test("hanging-only needs produce hanging-only sections", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet", priority: "hanging", hangingItems: 96, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 }, { width: 96, openings: [] });
  assert.deepEqual(new Set(result.sections.map(section => section.type)), new Set(["double"]));
  assert.deepEqual(result.exclusions, ["No long-hang section", "No shoe section", "No folded-storage section", "No drawers"]);
});

test("zero quantity excludes every unrequested storage type", () => {
  const result = suggestSingleWallLayout({ spaceType: "closet", hangingItems: 0, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 }, { width: 96, openings: [] });
  assert.equal(result.sections.length, 0);
  assert.match(result.summary, /Enter at least one storage need/);
});

test("laundry suggestions use editable utility shelving", () => {
  const result = suggestSingleWallLayout({ spaceType: "laundry", notes: "washer and dryer entered as openings" }, { width: 96, openings: [] });
  assert.ok(result.sections.length > 0);
  assert.ok(result.sections.every(section => section.type === "shelves"));
});
