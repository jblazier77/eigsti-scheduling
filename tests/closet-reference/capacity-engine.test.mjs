import test from "node:test";
import assert from "node:assert/strict";
import { CAPACITY_DEFAULTS, capacityAssumptionWarnings, capacityReport, capacityRequirements, normalizeCapacityAssumptions } from "../../src/closet/engine/capacity-engine.js";
import { normalizeProjectBrief, suggestSingleWallLayout } from "../../src/closet/engine/layout-planner.js";

test("capacity defaults are complete and editable", () => {
  const edited = normalizeCapacityAssumptions({ garmentSpacing: 2 });
  assert.equal(edited.garmentSpacing, 2);
  assert.equal(edited.shoePairWidth, CAPACITY_DEFAULTS.shoePairWidth);
  assert.equal(Object.keys(edited).length, 14);
});

test("everyday hanging converts garment count through two rod levels", () => {
  const brief = normalizeProjectBrief({ hangingItems: 100, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 });
  const [need] = capacityRequirements(brief, CAPACITY_DEFAULTS);
  assert.equal(need.type, "double");
  assert.equal(Number(need.requiredWidth.toFixed(2)), 88.24);
});

test("shoe and folded capacities use all assumed shelves", () => {
  const brief = normalizeProjectBrief({ hangingItems: 0, longHangingItems: 0, shoePairs: 12, foldedAmount: "medium", drawerCount: 0 });
  const report = capacityReport(brief, [{ type: "shoes", width: 27 }, { type: "shelves", width: 24 }], CAPACITY_DEFAULTS);
  assert.equal(report.find(item => item.type === "shoes").provided, 12);
  assert.equal(report.find(item => item.type === "shelves").provided, 8);
});

test("small hanging need leaves unused wall instead of filling it", () => {
  const brief = normalizeProjectBrief({ hangingItems: 8, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 });
  const result = suggestSingleWallLayout(brief, { width: 96, openings: [] }, CAPACITY_DEFAULTS);
  assert.equal(result.sections.length, 1);
  assert.equal(result.sections[0].width, 18);
  assert.equal(result.unusedWidth, 78);
});

test("insufficient wall space reports partial or omitted capacity", () => {
  const brief = normalizeProjectBrief({ hangingItems: 100, longHangingItems: 20, shoePairs: 30, foldedAmount: "large", drawerCount: 4 });
  const result = suggestSingleWallLayout(brief, { width: 48, openings: [] }, CAPACITY_DEFAULTS);
  assert.ok(result.capacity.some(item => ["partial", "not-included"].includes(item.status)));
});

test("invalid capacity assumptions warn without changing values", () => {
  const edited = normalizeCapacityAssumptions({ planningUtilization: 110, minimumSectionWidth: 30, preferredSectionWidth: 24 });
  const warnings = capacityAssumptionWarnings(edited);
  assert.ok(warnings.some(item => item.includes("Section widths")));
  assert.ok(warnings.some(item => item.includes("100%")));
  assert.equal(edited.planningUtilization, 110);
});

test("zero assumptions warn but cannot stall the layout planner", () => {
  const brief = normalizeProjectBrief({ hangingItems: 10, longHangingItems: 0, shoePairs: 0, foldedAmount: "none", drawerCount: 0 });
  const assumptions = normalizeCapacityAssumptions({ garmentSpacing: 0, planningUtilization: 0, minimumSectionWidth: 0, maximumSectionWidth: 0 });
  const result = suggestSingleWallLayout(brief, { width: 96, openings: [] }, assumptions);
  assert.ok(capacityAssumptionWarnings(assumptions).length >= 4);
  assert.ok(Array.isArray(result.sections));
  assert.ok(result.sections.length > 0);
});
