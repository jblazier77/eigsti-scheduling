export const CAPACITY_DEFAULTS = Object.freeze({
  garmentSpacing: 1.5,
  longGarmentSpacing: 2,
  shoePairWidth: 9,
  foldedStackWidth: 12,
  foldedSmallStacks: 4,
  foldedMediumStacks: 8,
  foldedLargeStacks: 12,
  shoeShelvesPerSection: 5,
  foldedShelvesPerSection: 5,
  drawersPerSection: 2,
  planningUtilization: 85,
  minimumSectionWidth: 18,
  preferredSectionWidth: 24,
  maximumSectionWidth: 32,
});

export function normalizeCapacityAssumptions(raw = {}) {
  return Object.fromEntries(Object.entries(CAPACITY_DEFAULTS).map(([key, fallback]) => [key, Number.isFinite(Number(raw[key])) ? Number(raw[key]) : fallback]));
}

export function capacityAssumptionWarnings(raw = CAPACITY_DEFAULTS) {
  const a = normalizeCapacityAssumptions(raw); const warnings = [];
  for (const [key, value] of Object.entries(a)) if (value <= 0) warnings.push(`${key} must be greater than zero.`);
  if (!(a.minimumSectionWidth <= a.preferredSectionWidth && a.preferredSectionWidth <= a.maximumSectionWidth)) warnings.push("Section widths must be ordered minimum, preferred, then maximum.");
  if (a.planningUtilization > 100) warnings.push("Planning utilization cannot exceed 100%.");
  return warnings;
}

const foldedStacks = (brief, a) => ({ none: 0, small: a.foldedSmallStacks, medium: a.foldedMediumStacks, large: a.foldedLargeStacks })[brief.foldedAmount] || 0;
const utilization = a => Math.max(.01, Math.min(1, a.planningUtilization / 100));
const positive = value => Math.max(.01, Number(value));

export function capacityRequirements(brief, rawAssumptions = CAPACITY_DEFAULTS) {
  const a = normalizeCapacityAssumptions(rawAssumptions); const use = utilization(a); const stacks = foldedStacks(brief, a);
  return [
    { type: "double", name: "Everyday hanging", requested: brief.hangingItems, unit: "garments", requiredWidth: brief.hangingItems * positive(a.garmentSpacing) / (2 * use), reason: `${brief.hangingItems} garments × ${a.garmentSpacing}\" each ÷ two rod levels ÷ ${a.planningUtilization}% planning use` },
    { type: "long", name: "Long hanging", requested: brief.longHangingItems, unit: "garments", requiredWidth: brief.longHangingItems * positive(a.longGarmentSpacing) / use, reason: `${brief.longHangingItems} garments × ${a.longGarmentSpacing}\" each ÷ ${a.planningUtilization}% planning use` },
    { type: "shoes", name: "Shoes", requested: brief.shoePairs, unit: "pairs", requiredWidth: brief.shoePairs * positive(a.shoePairWidth) / (positive(a.shoeShelvesPerSection) * use), reason: `${brief.shoePairs} pairs × ${a.shoePairWidth}\" ÷ ${a.shoeShelvesPerSection} shelves ÷ ${a.planningUtilization}% planning use` },
    { type: "shelves", name: "Folded clothing", requested: stacks, unit: "stacks", requiredWidth: stacks * positive(a.foldedStackWidth) / (positive(a.foldedShelvesPerSection) * use), reason: `${stacks} estimated stacks × ${a.foldedStackWidth}\" ÷ ${a.foldedShelvesPerSection} shelves ÷ ${a.planningUtilization}% planning use` },
    { type: "drawers", name: "Drawers", requested: brief.drawerCount, unit: "drawers", requiredWidth: Math.ceil(brief.drawerCount / positive(a.drawersPerSection)) * positive(a.preferredSectionWidth), reason: `${brief.drawerCount} requested ÷ ${a.drawersPerSection} drawers per section` },
  ].filter(item => item.requested > 0);
}

export function allocateCapacityWidths(brief, availableWidth, rawAssumptions = CAPACITY_DEFAULTS) {
  const a = normalizeCapacityAssumptions(rawAssumptions); const needs = capacityRequirements(brief, a); if (!needs.length) return [];
  const min = a.minimumSectionWidth > 0 ? a.minimumSectionWidth : CAPACITY_DEFAULTS.minimumSectionWidth; const enteredMax = a.maximumSectionWidth > 0 ? a.maximumSectionWidth : CAPACITY_DEFAULTS.maximumSectionWidth; const max = Math.max(min, enteredMax); const totalDesired = needs.reduce((sum, item) => sum + Math.max(min, item.requiredWidth), 0); const budget = Math.max(0, availableWidth);
  let allocations = [];
  if (totalDesired <= budget) allocations = needs.map(item => ({ ...item, allocatedWidth: Math.max(min, item.requiredWidth) }));
  else if (budget >= needs.length * min) {
    const extra = budget - needs.length * min; const deficits = needs.map(item => Math.max(0, item.requiredWidth - min)); const totalDeficit = deficits.reduce((sum, value) => sum + value, 0);
    allocations = needs.map((item, index) => ({ ...item, allocatedWidth: min + (totalDeficit ? extra * deficits[index] / totalDeficit : extra / needs.length) }));
  } else {
    const priorityType = { hanging: "double", shelves: "shelves", shoes: "shoes" }[brief.priority];
    allocations = [...needs].sort((aItem, bItem) => Number(bItem.type === priorityType) - Number(aItem.type === priorityType) || bItem.requiredWidth - aItem.requiredWidth).slice(0, Math.floor(budget / min)).map(item => ({ ...item, allocatedWidth: min }));
  }
  return allocations.flatMap(item => { const count = Math.max(1, Math.min(Math.floor(item.allocatedWidth / min), Math.ceil(item.allocatedWidth / max))); const width = Math.min(max, item.allocatedWidth / count); return Array.from({ length: count }, () => ({ ...item, width })); });
}

export function capacityReport(brief, sections, rawAssumptions = CAPACITY_DEFAULTS) {
  const a = normalizeCapacityAssumptions(rawAssumptions); const use = utilization(a); const requirements = capacityRequirements(brief, a);
  const widths = type => sections.filter(section => (section.type === type || (type === "shelves" && section.type === "adjustable"))).reduce((sum, section) => sum + Number(section.width), 0);
  const actual = {
    double: Math.floor(widths("double") * 2 * use / positive(a.garmentSpacing)),
    long: Math.floor(widths("long") * use / positive(a.longGarmentSpacing)),
    shoes: Math.floor(widths("shoes") * use * positive(a.shoeShelvesPerSection) / positive(a.shoePairWidth)),
    shelves: Math.floor(widths("shelves") * use * positive(a.foldedShelvesPerSection) / positive(a.foldedStackWidth)),
    drawers: sections.filter(section => section.type === "drawers").length * positive(a.drawersPerSection),
  };
  return requirements.map(item => { const provided = Number((actual[item.type] || 0).toFixed(1)); const ratio = item.requested ? provided / item.requested : 1; return { ...item, provided, status: provided <= 0 ? "not-included" : ratio < .999 ? "partial" : ratio > 1.25 ? "more-than-requested" : "satisfied" }; });
}
