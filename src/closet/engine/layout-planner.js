import { allocateCapacityWidths, capacityReport, CAPACITY_DEFAULTS } from "./capacity-engine.js";

const TYPES = new Set(["closet", "pantry", "linen", "laundry"]);
const AMOUNTS = new Set(["none", "small", "medium", "large"]);
const LABELS = { double: "Double hang", long: "Long hang", shelves: "Folded storage", shoes: "Shoe storage", drawers: "Drawers + shelves", pantry: "Pantry", linen4: "Linen — 4 shelves", linen5: "Linen — 5 shelves" };

export const DEFAULT_PROJECT_BRIEF = Object.freeze({ spaceType: "closet", users: 2, priority: "balanced", hangingItems: 64, longHangingItems: 4, shoePairs: 12, foldedAmount: "medium", drawerCount: 2, notes: "" });

export function normalizeProjectBrief(raw = {}) {
  const number = (key, fallback) => Number.isFinite(Number(raw[key])) && Number(raw[key]) >= 0 ? Number(raw[key]) : fallback;
  const migratedHangingItems = raw.hangingItems === undefined && raw.hangingFeet !== undefined ? Number(raw.hangingFeet) * 8 : DEFAULT_PROJECT_BRIEF.hangingItems;
  const migratedFolded = raw.foldedAmount === undefined && raw.foldedStacks !== undefined ? Number(raw.foldedStacks) <= 0 ? "none" : Number(raw.foldedStacks) <= 6 ? "small" : Number(raw.foldedStacks) <= 14 ? "medium" : "large" : DEFAULT_PROJECT_BRIEF.foldedAmount;
  const migratedDrawers = raw.drawerCount === undefined && raw.wantsDrawers !== undefined ? raw.wantsDrawers ? 2 : 0 : DEFAULT_PROJECT_BRIEF.drawerCount;
  return { spaceType: TYPES.has(raw.spaceType) ? raw.spaceType : DEFAULT_PROJECT_BRIEF.spaceType, users: Math.max(1, number("users", DEFAULT_PROJECT_BRIEF.users)), priority: ["balanced", "hanging", "shelves", "shoes"].includes(raw.priority) ? raw.priority : DEFAULT_PROJECT_BRIEF.priority, hangingItems: number("hangingItems", migratedHangingItems), longHangingItems: number("longHangingItems", DEFAULT_PROJECT_BRIEF.longHangingItems), shoePairs: number("shoePairs", DEFAULT_PROJECT_BRIEF.shoePairs), foldedAmount: AMOUNTS.has(raw.foldedAmount) ? raw.foldedAmount : migratedFolded, drawerCount: number("drawerCount", migratedDrawers), notes: String(raw.notes || "") };
}

function availableRuns(wall) {
  const width = Math.max(0, Number(wall.width) || 0), left = Math.min(width, Math.max(0, Number(wall.planningLeftClearance) || 0)), right = Math.min(width - left, Math.max(0, Number(wall.planningRightClearance) || 0)), usableEnd = width - right;
  const blocked = (wall.openings || []).map(opening => ({ start: Math.max(left, Number(opening.x)), end: Math.min(usableEnd, Number(opening.x) + Number(opening.width)) })).filter(item => item.end > item.start).sort((a, b) => a.start - b.start);
  const merged = [];
  for (const item of blocked) { const last = merged[merged.length - 1]; if (last && item.start <= last.end) last.end = Math.max(last.end, item.end); else merged.push({ ...item }); }
  const runs = []; let cursor = left;
  for (const item of merged) { if (item.start - cursor >= 18) runs.push({ x: cursor, width: item.start - cursor }); cursor = Math.max(cursor, item.end); }
  if (usableEnd - cursor >= 18) runs.push({ x: cursor, width: usableEnd - cursor });
  return runs;
}

export function suggestSingleWallLayout(rawBrief, wall, assumptions = CAPACITY_DEFAULTS) {
  const brief = normalizeProjectBrief(rawBrief); const runs = availableRuns(wall); const sections = []; const safeMinimum = Math.max(.25, Number(assumptions.minimumSectionWidth) || CAPACITY_DEFAULTS.minimumSectionWidth); const safeMaximum = Math.max(safeMinimum, Number(assumptions.maximumSectionWidth) || CAPACITY_DEFAULTS.maximumSectionWidth);
  const availableWidth = runs.reduce((sum, run) => sum + run.width, 0);
  const planned = brief.spaceType === "closet" ? allocateCapacityWidths(brief, availableWidth, assumptions) : null;
  let plannedIndex = 0;
  for (const run of runs) {
    let cursor = run.x; const runEnd = run.x + run.width;
    if (planned) {
      while (plannedIndex < planned.length && runEnd - cursor >= safeMinimum) {
        const choice = planned[plannedIndex]; const width = Math.min(choice.width, runEnd - cursor);
        if (width < safeMinimum) break;
        sections.push({ type: choice.type, x: cursor, width, label: LABELS[choice.type], reason: choice.reason }); cursor += width; plannedIndex += 1;
      }
      continue;
    }
    const count = Math.max(1, Math.min(Math.floor(run.width / safeMinimum), Math.ceil(run.width / safeMaximum))); const width = Math.min(safeMaximum, run.width / count);
    const type = brief.spaceType === "pantry" ? "pantry" : brief.spaceType === "laundry" ? "shelves" : count === 1 ? "linen5" : "linen4";
    for (let index = 0; index < count; index++) sections.push({ type, x: cursor + index * width, width, label: LABELS[type], reason: `${brief.spaceType} storage selected` });
  }
  const blockedWidth = Number(wall.width) - runs.reduce((sum, run) => sum + run.width, 0);
  const exclusions = brief.spaceType !== "closet" ? [] : [brief.hangingItems <= 0 && "No everyday hanging section", brief.longHangingItems <= 0 && "No long-hang section", brief.shoePairs <= 0 && "No shoe section", brief.foldedAmount === "none" && "No folded-storage section", brief.drawerCount <= 0 && "No drawers"].filter(Boolean);
  const report = brief.spaceType === "closet" ? capacityReport(brief, sections, assumptions) : [];
  const hasNeeds = report.length > 0;
  const wallWidth = Math.max(0, Number(wall.width) || 0), leftReserved = Math.min(wallWidth, Math.max(0, Number(wall.planningLeftClearance) || 0)), cornerReserved = leftReserved + Math.min(wallWidth - leftReserved, Math.max(0, Number(wall.planningRightClearance) || 0));
  return { sections, exclusions, capacity: report, unusedWidth: Math.max(0, availableWidth - sections.reduce((sum, section) => sum + section.width, 0)), summary: sections.length ? `${sections.length} suggested section${sections.length === 1 ? "" : "s"} across ${runs.length} usable wall run${runs.length === 1 ? "" : "s"}.` : hasNeeds ? "No usable wall run is at least 18 inches wide." : "Enter at least one storage need to create a closet layout.", notes: blockedWidth > 0 ? `${blockedWidth}\" of wall width is reserved${cornerReserved > 0 ? `, including ${cornerReserved}\" at the wall corners` : ""}.` : "The full wall width is available." };
}
