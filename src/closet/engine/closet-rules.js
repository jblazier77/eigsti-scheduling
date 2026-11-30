import { EPSILON, horizontalSegmentIntersectsRect, matchNearestTargets, placeSections, rectanglesOverlap, stackFromClearOpenings } from "./geometry-engine.js";
export const CLOSET = Object.freeze({ shelfThickness: .75, sideThickness: .75, sectionDepth: 15.75, rodCenterlineSetback: 12, drawerSideClearance: .25, maxUnsupported: 32, rodToShelfBottom: 3, longShelfBottom: 62, doubleLowShelfBottom: 40, doubleHighShelfBottom: 80, walkInHighShelfBottom: 86, shoeFirstTop: 10, shoeClear: 8, foldedFirstTop: 18, foldedClear: 15 });
export const DESIGN_GUIDE = Object.freeze({
    foldedClear: Object.freeze({ min: 14, preferred: 15, max: 16 }),
    shoeClear: Object.freeze({ min: 8, preferred: 8, max: 10, notRecommended: 6 }),
    linenFourAff: Object.freeze([24, 40, 56, 72]),
    linenFiveAff: Object.freeze([18, 32, 46, 60, 74]),
    pantryAff: Object.freeze([18, 34, 46, 58, 74]),
    pantryTallAff: Object.freeze([18, 34, 46, 58, 74, 90]),
    pantryClear: Object.freeze({ small: 12, tall: 16 }),
    workstation: Object.freeze({ workSurfaceAff: 36, upperShelfStartAff: 54 }),
});
export function normalizeDesignGuide(raw = {}) {
    const objectValues = (key) => Object.fromEntries(Object.entries(DESIGN_GUIDE[key]).map(([name, fallback]) => [name, Number.isFinite(Number(raw?.[key]?.[name])) ? Number(raw[key][name]) : fallback]));
    const arrayValues = (key) => DESIGN_GUIDE[key].map((fallback, index) => Number.isFinite(Number(raw?.[key]?.[index])) ? Number(raw[key][index]) : fallback);
    return {
        foldedClear: objectValues("foldedClear"), shoeClear: objectValues("shoeClear"),
        linenFourAff: arrayValues("linenFourAff"), linenFiveAff: arrayValues("linenFiveAff"),
        pantryAff: arrayValues("pantryAff"), pantryTallAff: arrayValues("pantryTallAff"),
        pantryClear: objectValues("pantryClear"), workstation: objectValues("workstation"),
    };
}
export function designGuideWarnings(guide = DESIGN_GUIDE) {
    const warnings = [];
    const rangeCheck = (name, range) => {
        if (!(range.min <= range.preferred && range.preferred <= range.max)) warnings.push(`${name}: minimum, preferred, and maximum must be in ascending order.`);
    };
    const sequenceCheck = (name, values) => {
        if (values.some((value) => value <= 0) || values.some((value, index) => index > 0 && value <= values[index - 1])) warnings.push(`${name}: shelf-top heights must be positive and strictly increasing.`);
    };
    rangeCheck("Folded clothing", guide.foldedClear);
    rangeCheck("Shoes", guide.shoeClear);
    if (guide.shoeClear.notRecommended > guide.shoeClear.min) warnings.push("Shoes: the not-recommended threshold should not exceed the typical minimum.");
    sequenceCheck("Linen — 4 shelves", guide.linenFourAff);
    sequenceCheck("Linen — 5 shelves", guide.linenFiveAff);
    sequenceCheck("Pantry — standard wall", guide.pantryAff);
    sequenceCheck("Pantry — 108-inch+ wall", guide.pantryTallAff);
    if (guide.pantryClear.small <= 0 || guide.pantryClear.tall <= 0) warnings.push("Pantry opening references must be positive.");
    if (guide.workstation.workSurfaceAff <= 0 || guide.workstation.upperShelfStartAff <= guide.workstation.workSurfaceAff) warnings.push("Workstation upper shelves must begin above a positive work-surface height.");
    return warnings;
}
export function normalizeClosetStandards(raw = {}) {
    const standards = { ...CLOSET };
    for (const key of Object.keys(CLOSET)) if (Number.isFinite(Number(raw[key]))) standards[key] = Number(raw[key]);
    if (raw.doubleLowShelfBottom === undefined && Number.isFinite(Number(raw.doubleLow))) standards.doubleLowShelfBottom = Number(raw.doubleLow);
    if (raw.doubleHighShelfBottom === undefined && Number.isFinite(Number(raw.doubleHigh))) standards.doubleHighShelfBottom = Number(raw.doubleHigh);
    if (raw.walkInHighShelfBottom === undefined && Number.isFinite(Number(raw.walkInHigh))) standards.walkInHighShelfBottom = Number(raw.walkInHigh);
    if (raw.longShelfBottom === undefined && Number.isFinite(Number(raw.longRod))) standards.longShelfBottom = Number(raw.longRod);
    return standards;
}
const hangingPair = (shelfBottom, standards) => [{ kind: "rod", bottom: shelfBottom - standards.rodToShelfBottom }, { kind: "shelf", bottom: shelfBottom, thickness: standards.shelfThickness }];
export function sectionComponents(type, wallHeight, standards = CLOSET, guide = DESIGN_GUIDE) { if(type === "adjustable") type = "shelves"; if (type === "double")
    return [...hangingPair(standards.doubleLowShelfBottom, standards), ...hangingPair(wallHeight >= 108 ? standards.walkInHighShelfBottom : standards.doubleHighShelfBottom, standards)]; if (type === "long")
    return hangingPair(standards.longShelfBottom, standards); if (type === "shoes")
    return stackFromClearOpenings(standards.shoeFirstTop, standards.shelfThickness, Array(5).fill(standards.shoeClear)).map((s) => ({ kind: "shelf", top: s.top, thickness: s.thickness })); if (type === "shelves")
    return stackFromClearOpenings(standards.foldedFirstTop, standards.shelfThickness, Array(4).fill(standards.foldedClear)).filter((s) => s.top <= wallHeight - 12).map((s) => ({ kind: "shelf", top: s.top, thickness: s.thickness })); if (type === "pantry")
    return (wallHeight >= 108 ? guide.pantryTallAff : guide.pantryAff).map((top) => ({ kind: "shelf", top, thickness: standards.shelfThickness })); if (type === "linen4")
    return guide.linenFourAff.map((top) => ({ kind: "shelf", top, thickness: standards.shelfThickness })); if (type === "linen5")
    return guide.linenFiveAff.map((top) => ({ kind: "shelf", top, thickness: standards.shelfThickness })); if (type === "drawers")
    return [{ kind: "shelf", top: 3, thickness: standards.shelfThickness }, { kind: "shelf", top: 10.75, thickness: standards.shelfThickness }, { kind: "shelf", top: 18.5, thickness: standards.shelfThickness }, { kind: "drawer", bottom: 25.5, top: 31.5 }, { kind: "drawer", bottom: 31.5, top: 37.5 }, { kind: "shelf", top: 54.25, thickness: standards.shelfThickness }, { kind: "shelf", top: 74, thickness: standards.shelfThickness }]; return []; }

export function editableComponents(type, wallHeight, standards = CLOSET, guide = DESIGN_GUIDE) {
    return sectionComponents(type, wallHeight, standards, guide).map((component, index) => ({
        id: `${type}-${index}`,
        kind: component.kind,
        placement: component.kind === "shelf" && component.bottom !== undefined ? "bottom" : "aff",
        value: component.kind === "rod" ? component.bottom : component.bottom ?? component.top,
        topAff: component.top,
        bottomAff: component.bottom,
        thickness: component.thickness ?? standards.shelfThickness,
        x: 0,
    }));
}

export function resolveComponents(components) {
    let previousShelf = null;
    return components.map((component) => {
        const resolved = { ...component };
        if (component.kind === "shelf") {
            resolved.topAff = component.placement === "clear" && previousShelf
                ? previousShelf.topAff + previousShelf.thickness + Number(component.value)
                : component.placement === "bottom" ? Number(component.value) + Number(component.thickness ?? CLOSET.shelfThickness) : Number(component.value);
            resolved.thickness = Number(component.thickness ?? CLOSET.shelfThickness);
            resolved.bottomAff = resolved.topAff - resolved.thickness;
            previousShelf = resolved;
        }
        if (component.kind === "rod") resolved.bottomAff = Number(component.value);
        if (component.kind === "drawer") {
            resolved.bottomAff = Number(component.bottomAff);
            resolved.topAff = Number(component.topAff);
        }
        if (component.kind === "divider") {
            resolved.x = Number(component.x);
            resolved.bottomAff = Number(component.bottomAff ?? 0);
            resolved.topAff = Number(component.topAff);
            resolved.thickness = Number(component.thickness ?? CLOSET.sideThickness);
        }
        return resolved;
    });
}

const rounded = (value) => Number(Number(value).toFixed(4));

function presetShelfTops(type, wallHeight, guide = DESIGN_GUIDE) {
    if (type === "pantry") return wallHeight >= 108 ? guide.pantryTallAff : guide.pantryAff;
    if (type === "linen4") return guide.linenFourAff;
    if (type === "linen5") return guide.linenFiveAff;
    return null;
}

// Advisory only: these ranges reuse the project's existing guide values.
export function adjustableShelfRange(section, standards = CLOSET, guide = DESIGN_GUIDE) {
    const use = ["clothing", "pantry", "linen"].includes(section.adjustableUse) ? section.adjustableUse : "clothing";
    if (use === "pantry") return { use, label: "Pantry", min: Math.min(guide.pantryClear.small, guide.pantryClear.tall), max: Math.max(guide.pantryClear.small, guide.pantryClear.tall) };
    if (use === "linen") {
        const gaps = [guide.linenFourAff, guide.linenFiveAff].flatMap(tops => tops.slice(1).map((top, i) => rounded(top - tops[i] - standards.shelfThickness)));
        return { use, label: "Linen", min: Math.min(...gaps), max: Math.max(...gaps) };
    }
    return { use, label: "Clothing", min: guide.foldedClear.min, max: guide.foldedClear.max };
}

export function shelfSpacingDetails(section, wallHeight = 96, standards = CLOSET, guide = DESIGN_GUIDE) {
    const resolved = resolveComponents(section.components || []);
    const shelves = resolved.filter((component) => component.kind === "shelf").sort((a, b) => a.topAff - b.topAff);
    const drawers = resolved.filter((component) => component.kind === "drawer");
    const presetAff = presetShelfTops(section.type, wallHeight, guide);
    const presetMatches = presetAff ? matchNearestTargets(shelves.map((shelf) => shelf.topAff), presetAff) : [];
    return shelves.map((shelf, index) => {
        const lower = shelves[index - 1];
        const clearBelow = lower ? rounded(shelf.bottomAff - lower.topAff) : null;
        const obstructions = lower ? drawers.filter((drawer) => drawer.bottomAff < shelf.bottomAff - EPSILON && drawer.topAff > lower.topAff + EPSILON).map((drawer) => drawer.id) : [];
        let status = obstructions.length ? "occupied" : "calculated";
        let standard = null;
        let presetTopAff = null;
        if (clearBelow !== null && !obstructions.length && section.type === "shelves") {
            standard = `${guide.foldedClear.min}–${guide.foldedClear.max}\" typical`;
            status = clearBelow >= guide.foldedClear.min && clearBelow <= guide.foldedClear.max ? "within" : "outside";
        }
        if (clearBelow !== null && !obstructions.length && section.type === "adjustable") {
            const range = adjustableShelfRange(section, standards, guide);
            standard = `${range.label}: ${range.min}–${range.max}" clear guidance`;
            status = clearBelow >= range.min - EPSILON && clearBelow <= range.max + EPSILON ? "within" : "outside";
        }
        if (clearBelow !== null && !obstructions.length && section.type === "shoes") {
            standard = `${guide.shoeClear.min}–${guide.shoeClear.max}\" typical`;
            status = clearBelow <= guide.shoeClear.notRecommended ? "not-recommended" : clearBelow >= guide.shoeClear.min && clearBelow <= guide.shoeClear.max ? "within" : "outside";
        }
        if (presetAff) {
            const match = presetMatches[index];
            presetTopAff = match?.target ?? null;
            standard = match ? `${match.target}\" top AFF preset` : "additional shelf; no preset target";
            if (!obstructions.length) status = match ? (match.exact ? "within" : "outside") : "additional";
        }
        return { id: shelf.id, index, topAff: rounded(shelf.topAff), bottomAff: rounded(shelf.bottomAff), lowerTopAff: lower ? rounded(lower.topAff) : null, clearBelow, obstructions, usableClear: clearBelow !== null && !obstructions.length ? clearBelow : null, status, standard, presetTopAff };
    });
}

export function sectionVerticalDimensions(section, wallHeight, standards = CLOSET, guide = DESIGN_GUIDE) {
    const resolved = resolveComponents(section.components || []);
    if (["double", "long"].includes(section.type)) {
        const shelves = resolved.filter((component) => component.kind === "shelf");
        return resolved.filter((component) => component.kind === "rod").map((rod, index) => {
            const shelf = shelves.filter((candidate) => candidate.bottomAff >= rod.bottomAff - EPSILON).sort((a, b) => a.bottomAff - b.bottomAff)[0];
            if (!shelf) return null;
            const value = rounded(shelf.bottomAff - rod.bottomAff);
            return { id: `rod-offset-${rod.id}`, startAff: rod.bottomAff, endAff: shelf.bottomAff, value, label: `${value}\" rod-to-shelf`, status: Math.abs(value - standards.rodToShelfBottom) <= EPSILON ? "within" : "outside", index };
        }).filter(Boolean);
    }
    return shelfSpacingDetails(section, wallHeight, standards, guide).filter((detail) => detail.clearBelow !== null).map((detail, index) => ({
        id: `shelf-spacing-${detail.id}`, startAff: detail.lowerTopAff, endAff: detail.bottomAff, value: detail.clearBelow,
        label: detail.obstructions.length ? `${detail.clearBelow}\" shelf-to-shelf span` : `${detail.clearBelow}\" clear`, status: detail.obstructions.length ? "occupied" : presetShelfTops(section.type, wallHeight, guide) ? "calculated" : detail.status, obstructionCount: detail.obstructions.length, index,
    }));
}

export function sectionGuidance(section, wallHeight, standards = CLOSET, guide = DESIGN_GUIDE) {
    const shelves = shelfSpacingDetails(section, wallHeight, standards, guide);
    const dimensions = sectionVerticalDimensions(section, wallHeight, standards, guide);
    const presetAff = presetShelfTops(section.type, wallHeight, guide);
    const matchedPresetAff = new Set(shelves.map((shelf) => shelf.presetTopAff).filter(Number.isFinite));
    const missingPresetAff = presetAff ? presetAff.filter((target) => !matchedPresetAff.has(target)) : [];
    const upperDoubleShelf = wallHeight >= 108 ? standards.walkInHighShelfBottom : standards.doubleHighShelfBottom;
    const copy = {
        double: { title: "Double-hang starting standard", summary: `Shelf undersides ${standards.doubleLowShelfBottom}\" and ${upperDoubleShelf}\" AFF; rod bottoms ${standards.doubleLowShelfBottom - standards.rodToShelfBottom}\" and ${upperDoubleShelf - standards.rodToShelfBottom}\" AFF.` },
        long: { title: "Long-hang starting standard", summary: `Shelf underside ${standards.longShelfBottom}\" AFF; rod bottom ${standards.longShelfBottom - standards.rodToShelfBottom}\" AFF.` },
        shelves: { title: "Folded-clothing shelf guidance", summary: `${guide.foldedClear.min}–${guide.foldedClear.max}\" clear is typical; ${guide.foldedClear.preferred}\" is preferred and ${standards.foldedClear}\" is the current preset default.` },
        shoes: { title: "Shoe-shelf guidance", summary: `${guide.shoeClear.min}–${guide.shoeClear.max}\" clear is typical; ${guide.shoeClear.preferred}\" is preferred and ${guide.shoeClear.notRecommended}\" is not recommended.` },
        pantry: { title: "Pantry preset guidance", summary: `Shelf tops use the exact ${(wallHeight >= 108 ? guide.pantryTallAff : guide.pantryAff).join(", ")} inch AFF pattern. Clear openings below include shelf thickness.` },
        linen4: { title: "Four-shelf linen guidance", summary: `Shelf tops use the exact ${guide.linenFourAff.join(", ")} inch AFF pattern. Clear openings below include shelf thickness.` },
        linen5: { title: "Five-shelf linen guidance", summary: `Shelf tops use the exact ${guide.linenFiveAff.join(", ")} inch AFF pattern. Clear openings below include shelf thickness.` },
        drawers: { title: "Drawer-section guidance", summary: `Drawers use ${standards.drawerSideClearance}\" clearance per side. Shelf-to-shelf spans containing drawers are marked occupied, not reported as usable clear openings.` },
    };
    return { ...(section.type === "adjustable" ? {title:"Adjustable shelving",summary:`${adjustableShelfRange(section, standards, guide).label}: ${adjustableShelfRange(section, standards, guide).min}–${adjustableShelfRange(section, standards, guide).max}" clear between shelves. No fixed first-shelf height. Verify rail hardware, anchors and slot spacing before fabrication.`} : copy[section.type]), shelves, dimensions, metricLabel: ["double", "long"].includes(section.type) ? "Rod-to-shelf offsets" : "Calculated vertical spaces", missingPresetAff };
}

export function sectionTopShelfUnderside(section) {
    const shelves = resolveComponents(section.components || []).filter((component) => component.kind === "shelf");
    return shelves.length ? Math.max(...shelves.map((shelf) => shelf.bottomAff)) : 0;
}

export function verticalPanelsForWall(wall) {
    const panels = [];
    for (const section of placeSections(wall.sections || [])) {
        if(section.type === "adjustable") continue;
        const height = sectionTopShelfUnderside(section);
        const thickness = Number(section.panelThickness ?? CLOSET.sideThickness);
        const depth = Number(section.depth ?? CLOSET.sectionDepth);
        for (const boundary of [section.x, section.end]) {
            if(usesWallCleat(section,wall,boundary===section.x?"left":"right")) continue;
            const existing = panels.find((panel) => Math.abs(panel.boundary - boundary) <= EPSILON);
            if (existing) {
                existing.height = Math.max(existing.height, height);
                existing.thickness = Math.max(existing.thickness, thickness);
                existing.depth = Math.max(existing.depth, depth);
                existing.sectionIds.push(section.id);
            }
            else panels.push({ boundary, height, thickness, depth, sectionIds: [section.id] });
        }
    }
    return panels.map((panel, index) => ({
        ...panel,
        id: `panel-${index + 1}`,
        x: Math.min(Math.max(0, panel.boundary - panel.thickness / 2), Math.max(0, Number(wall.width) - panel.thickness)),
    }));
}

export function drawerGeometry(section) {
    const clearance = Number(section.drawerSideClearance ?? CLOSET.drawerSideClearance);
    return { clearance, x: Number(section.x ?? 0) + clearance, width: Math.max(0, Number(section.width) - clearance * 2) };
}

export function convertShelfPlacement(components, index, placement) {
    const resolved = resolveComponents(components);
    const current = resolved[index];
    if (!current || current.kind !== "shelf") return components;
    if (placement === "aff") return components.map((component, i) => i === index ? { ...component, placement, value: current.topAff } : component);
    if (placement === "bottom") return components.map((component, i) => i === index ? { ...component, placement, value: current.bottomAff } : component);
    const prior = [...resolved.slice(0, index)].reverse().find((component) => component.kind === "shelf");
    if (!prior) return components;
    const clear = Number((current.topAff - prior.topAff - prior.thickness).toFixed(4));
    return components.map((component, i) => i === index ? { ...component, placement, value: clear } : component);
}

export function sortShelvesLowToHigh(components) {
    const resolved = resolveComponents(components);
    const shelves = resolved
        .filter((component) => component.kind === "shelf")
        .sort((a, b) => a.topAff - b.topAff)
        .map((component) => component.placement === "bottom" ? { ...component, value: component.bottomAff } : { ...component, placement: "aff", value: component.topAff });
    let shelfIndex = 0;
    return components.map((component) => component.kind === "shelf" ? shelves[shelfIndex++] : component);
}

export function auditSectionComponents(section, wallHeight) {
    const checks = [];
    if(section.type === 'adjustable' && (section.components||[]).some(c=>c.kind!=='shelf')) checks.push({id:section.id+'-adjustable-members',pass:false,message:'Adjustable shelving supports shelves only; remove other members or choose a fixed section type.'});
    const resolved = resolveComponents(section.components || []);
    const depth = Number(section.depth ?? CLOSET.sectionDepth);
    const rodSetback = Number(section.rodSetback ?? CLOSET.rodCenterlineSetback);
    const drawer = drawerGeometry(section);
    checks.push({ id: `${section.id}-depth`, pass: depth > 0, message: `Section ${section.label}: depth is ${depth}\"` });
    checks.push({ id: `${section.id}-panel-thickness`, pass: Number(section.panelThickness ?? CLOSET.sideThickness) > 0, message: `Section ${section.label}: vertical panel thickness is ${section.panelThickness ?? CLOSET.sideThickness}\"` });
    if (resolved.some((component) => component.kind === "rod")) checks.push({ id: `${section.id}-rod-setback`, pass: rodSetback >= 0 && rodSetback <= depth, message: `Section ${section.label}: rod centerline is ${rodSetback}\" from the back wall within a ${depth}\" depth` });
    if (resolved.some((component) => component.kind === "drawer")) checks.push({ id: `${section.id}-drawer-width`, pass: drawer.clearance >= 0 && drawer.width > 0, message: `Section ${section.label}: drawer width is ${drawer.width}\" with ${drawer.clearance}\" clearance per side` });
    resolved.forEach((component, index) => {
        const name = `Section ${section.label}: ${component.kind} ${index + 1}`;
        if (component.kind === "shelf") {
            checks.push({ id: `${section.id}-shelf-${index}`, pass: component.topAff >= component.thickness && component.topAff <= wallHeight, message: `${name} top is ${component.topAff}\" AFF` });
            if (component.placement === "clear") checks.push({ id: `${section.id}-clear-${index}`, pass: Number(component.value) >= 0, message: `${name} clear opening is ${component.value}\"` });
        }
        if (component.kind === "rod") checks.push({ id: `${section.id}-rod-${index}`, pass: component.bottomAff >= 0 && component.bottomAff <= wallHeight, message: `${name} bottom is ${component.bottomAff}\" AFF` });
        if (component.kind === "drawer") checks.push({ id: `${section.id}-drawer-${index}`, pass: component.bottomAff >= 0 && component.topAff > component.bottomAff && component.topAff <= wallHeight, message: `${name} spans ${component.bottomAff}\"–${component.topAff}\" AFF` });
        if (component.kind === "divider") checks.push({ id: `${section.id}-divider-${index}`, pass: component.x >= 0 && component.x + component.thickness <= section.width && component.bottomAff >= 0 && component.topAff <= wallHeight && component.topAff > component.bottomAff, message: `${name} is at ${component.x}\" from section left` });
    });
    const solids = resolved.flatMap((component, index) => {
        if (component.kind === "shelf") return [{ index, bottom: component.topAff - component.thickness, top: component.topAff }];
        if (component.kind === "drawer") return [{ index, bottom: component.bottomAff, top: component.topAff }];
        return [];
    });
    for (let a = 0; a < solids.length; a++) for (let b = a + 1; b < solids.length; b++) {
        const overlap = solids[a].bottom < solids[b].top - 1e-6 && solids[b].bottom < solids[a].top - 1e-6;
        if (overlap) checks.push({ id: `${section.id}-collision-${a}-${b}`, pass: false, message: `Section ${section.label}: components ${solids[a].index + 1} and ${solids[b].index + 1} overlap` });
    }
    return { pass: checks.every((check) => check.pass), checks, resolved };
}

export function auditOpeningConflicts(wall, standards = CLOSET) {
    const checks = [];
    for(const h of supportHardwareForWall(wall,standards)){if(h.bottom < -EPSILON || h.bottom+h.height > Number(wall.height)+EPSILON) checks.push({id:`support-fit-${h.id}`,pass:false,message:`${h.kind} for ${h.sectionLabel} extends outside wall height`});}
    const placed = placeSections(wall.sections);
    for (const [openingIndex, opening] of wall.openings.entries()) {
        const openingName = opening.label || `${opening.kind === "door" ? "Door" : "Window"} ${openingIndex + 1}`;
        let conflictCount = 0;
        if (opening.width <= 0 || opening.height <= 0) continue;
        for (const [sectionIndex, section] of placed.entries()) {
            const resolved = resolveComponents(section.components || []);
            for (const [componentIndex, component] of resolved.entries()) {
                let overlaps = false;
                if (component.kind === "shelf") overlaps = rectanglesOverlap(opening, { x: section.x, bottom: component.topAff - component.thickness, width: section.width, height: component.thickness });
                if (component.kind === "drawer") { const drawer = drawerGeometry(section); overlaps = rectanglesOverlap(opening, { x: drawer.x, bottom: component.bottomAff, width: drawer.width, height: component.topAff - component.bottomAff }); }
                if (component.kind === "divider") overlaps = rectanglesOverlap(opening, { x: section.x + component.x, bottom: component.bottomAff, width: component.thickness, height: component.topAff - component.bottomAff });
                if (component.kind === "rod") overlaps = horizontalSegmentIntersectsRect(section.x, section.end, component.bottomAff, opening);
                if (overlaps) {
                    conflictCount++;
                    checks.push({ id: `opening-conflict-${opening.id}-${section.id}-${component.id}`, pass: false, message: `${openingName} conflicts with Section ${sectionIndex + 1} ${section.label}: ${component.kind} ${componentIndex + 1}` });
                }
            }
        }
        for (const panel of verticalPanelsForWall(wall)) {
            if (panel.height > 0 && rectanglesOverlap(opening, { x: panel.x, bottom: 0, width: panel.thickness, height: panel.height })) {
                conflictCount++;
                checks.push({ id: `opening-conflict-${opening.id}-${panel.id}`, pass: false, message: `${openingName} conflicts with vertical side panel at ${panel.boundary}\" from wall left` });
            }
        }
        for(const hardware of supportHardwareForWall(wall,standards)) {
            if(rectanglesOverlap(opening,{x:hardware.kind === "cleat" ? hardware.x : hardware.x-hardware.width/2,bottom:hardware.bottom,width:hardware.width,height:hardware.height})) {
                conflictCount++;
                checks.push({id:`opening-support-${opening.id}-${hardware.id}`,pass:false,message:`${openingName} conflicts with ${hardware.kind} at ${hardware.x} inches from wall left`});
            }
        }
        if (!conflictCount) checks.push({ id: `opening-clear-${opening.id}`, pass: true, message: `${openingName} is clear of all components` });
    }
    return { pass: checks.every((check) => check.pass), checks };
}

// Room-type changes never rewrite accepted construction. Adapt only the review
// context for pantry shelving retained in a room now designated as a closet.
export function sectionForRoomReview(section, spaceType) {
    if (section.type === "adjustable") {
        const use = ["clothing", "pantry", "linen"].includes(section.adjustableUse) ? section.adjustableUse : spaceType === "pantry" ? "pantry" : spaceType === "linen" ? "linen" : "clothing";
        return { ...section, adjustableUse: use };
    }
    if (spaceType === "closet" && section.type === "pantry") {
        return { ...section, type: "shelves", label: section.label === "Pantry" ? "Shelves" : section.label };
    }
    return section;
}

export function standardWarningsForSection(section, wallHeight, standards = CLOSET, sectionIndex = 0, guide = DESIGN_GUIDE, spaceType) {
    section = sectionForRoomReview(section, spaceType);
    const warnings = [];
    const resolved = resolveComponents(section.components || []);
    const label = `Section ${sectionIndex + 1} ${section.label}`;
    const warnValue = (id, name, actual, standard) => {
        if (Math.abs(Number(actual) - Number(standard)) > 1e-6) warnings.push({ id: `${section.id}-${id}`, message: `${label}: ${name} is ${actual}\"; current standard is ${standard}\".` });
    };
    warnValue("section-depth", "section and shelf depth", section.depth ?? CLOSET.sectionDepth, standards.sectionDepth);
    warnValue("panel-thickness", "vertical panel thickness", section.panelThickness ?? CLOSET.sideThickness, standards.sideThickness);
    if (resolved.some((component) => component.kind === "rod")) warnValue("rod-setback", "rod centerline setback from back wall", section.rodSetback ?? CLOSET.rodCenterlineSetback, standards.rodCenterlineSetback);
    if (resolved.some((component) => component.kind === "drawer")) warnValue("drawer-clearance", "drawer clearance per side", section.drawerSideClearance ?? CLOSET.drawerSideClearance, standards.drawerSideClearance);
    if (["shelves", "shoes", "drawers", "long", "pantry", "linen4", "linen5"].includes(section.type) && section.width > standards.maxUnsupported)
        warnings.push({ id: `${section.id}-unsupported-span`, message: `${label}: shelf span is ${section.width}\"; standard maximum unsupported span is ${standards.maxUnsupported}\".` });
    resolved.filter((component) => component.kind === "shelf").forEach((shelf, index) => warnValue(`shelf-thickness-${index}`, `shelf ${index + 1} thickness`, shelf.thickness, standards.shelfThickness));
    if (section.type === "double") {
        const rods = resolved.filter((component) => component.kind === "rod");
        const shelves = resolved.filter((component) => component.kind === "shelf");
        const shelfBottoms = [standards.doubleLowShelfBottom, wallHeight >= 108 ? standards.walkInHighShelfBottom : standards.doubleHighShelfBottom];
        const rodBottoms = shelfBottoms.map((bottom) => bottom - standards.rodToShelfBottom);
        if (rods.length !== 2) warnings.push({ id: `${section.id}-rod-count`, message: `${label}: section has ${rods.length} rods; current double-hang standard uses 2.` });
        if (shelves.length !== 2) warnings.push({ id: `${section.id}-hanging-shelf-count`, message: `${label}: section has ${shelves.length} shelves; current double-hang standard uses one shelf above each rod.` });
        rods.slice(0, 2).forEach((rod, index) => warnValue(`rod-${index}`, `${index ? "upper" : "lower"} rod bottom`, rod.bottomAff, rodBottoms[index]));
        shelves.slice(0, 2).forEach((shelf, index) => warnValue(`hanging-shelf-${index}`, `${index ? "upper" : "lower"} shelf bottom`, shelf.bottomAff, shelfBottoms[index]));
    }
    if (section.type === "long") {
        const rod = resolved.find((component) => component.kind === "rod");
        const shelf = resolved.find((component) => component.kind === "shelf");
        if (!rod) warnings.push({ id: `${section.id}-long-rod-count`, message: `${label}: section has no rod; current long-hang standard uses one rod.` });
        if (!shelf) warnings.push({ id: `${section.id}-long-shelf-count`, message: `${label}: section has no shelf; current long-hang standard uses one shelf above the rod.` });
        if (rod) warnValue("long-rod", "long-hang rod bottom", rod.bottomAff, standards.longShelfBottom - standards.rodToShelfBottom);
        if (shelf) warnValue("long-shelf", "long-hang shelf bottom", shelf.bottomAff, standards.longShelfBottom);
    }
    if (["shelves", "shoes"].includes(section.type)) {
        const shelves = resolved.filter((component) => component.kind === "shelf");
        const firstTop = section.type === "shoes" ? standards.shoeFirstTop : standards.foldedFirstTop;
        const clearStandard = section.type === "shoes" ? standards.shoeClear : standards.foldedClear;
        if (shelves[0]) warnValue("first-shelf", "first shelf top", shelves[0].topAff, firstTop);
        shelves.slice(1).forEach((shelf, index) => warnValue(`clear-${index}`, `clear opening below shelf ${index + 2}`, Number((shelf.topAff - shelves[index].topAff - shelves[index].thickness).toFixed(4)), clearStandard));
    }
    if (section.type === "adjustable") {
        for (const detail of shelfSpacingDetails(section, wallHeight, standards, guide)) {
            if (detail.status === "outside") warnings.push({ id: `${section.id}-adjustable-clear-${detail.id}`, message: `${label}: clear opening below shelf ${detail.index + 1} is ${detail.clearBelow}"; ${detail.standard}.` });
        }
    }
    const exactAffPresets = presetShelfTops(section.type, wallHeight, guide);
    if (exactAffPresets) {
        const shelves = resolved.filter((component) => component.kind === "shelf").sort((a, b) => a.topAff - b.topAff);
        const matches = matchNearestTargets(shelves.map((shelf) => shelf.topAff), exactAffPresets);
        if (shelves.length !== exactAffPresets.length) warnings.push({ id: `${section.id}-preset-count`, message: `${label}: section has ${shelves.length} shelves; the current ${section.type === "pantry" ? "pantry" : "linen"} preset uses ${exactAffPresets.length}.` });
        shelves.forEach((shelf, index) => {
            const match = matches[index];
            if (match) warnValue(`preset-shelf-${index}`, `shelf ${index + 1} top`, shelf.topAff, match.target);
            else warnings.push({ id: `${section.id}-preset-extra-${index}`, message: `${label}: shelf ${index + 1} at ${shelf.topAff}\" top AFF is additional and has no preset target.` });
        });
        const assignedTargets = new Set(matches.filter(Boolean).map((match) => match.targetIndex));
        exactAffPresets.forEach((target, index) => { if (!assignedTargets.has(index)) warnings.push({ id: `${section.id}-preset-missing-${index}`, message: `${label}: preset shelf top ${target}\" AFF is missing.` }); });
    }
    return warnings;
}

export function standardWarningsForWall(wall, standards = CLOSET, guide = DESIGN_GUIDE, spaceType) {
    return wall.sections.flatMap((section, index) => standardWarningsForSection(section, wall.height, standards, index, guide, spaceType));
}
// Support takeoff is derived; stored shelf/rod coordinates are never moved.
export function usesWallCleat(section, wall, side) {
    if(section.supportStyle !== 'wall-cleats' || section.type === 'adjustable' || (section.components||[]).some(c=>c.kind==='drawer')) return false;
    const boundary=side==='left'?section.x:section.end;
    return Math.abs(boundary-(side==='left'?0:Number(wall.width)))<=EPSILON;
}
export function supportHardwareForWall(wall, standards=CLOSET) {
    const result=[];
    // 32 inches is the construction ceiling even when a larger advisory value is entered.
    const limit=Number(standards.maxUnsupported)>0?Math.min(32,Number(standards.maxUnsupported)):32;
    for(const s of placeSections(wall.sections||[])){
        if(!(s.width>0)||!Number.isFinite(s.width))continue;
        const components=resolveComponents(s.components||[]),shelves=components.filter(c=>c.kind==='shelf'),rods=components.filter(c=>c.kind==='rod');
        const depth=Number(s.depth??CLOSET.sectionDepth),paired=new Set();
        const add=(kind,x,bottom,height,componentId,extra={})=>result.push({id:`${s.id}-${kind}-${componentId}-${result.length}`,sectionId:s.id,sectionLabel:s.label,kind,x,bottom,height,depth,width:kind==='cleat'?.75:kind==='rail'?1:.5,componentId,...extra});
        const points=c=>{
            const inside=components.filter(d=>d.kind==='divider'&&d.bottomAff<=c.bottomAff+EPSILON&&d.topAff>=c.bottomAff-EPSILON&&d.x>0&&d.x<s.width).map(d=>s.x+d.x+d.thickness/2);
            const anchors=[s.x,...inside,s.end].sort((a,b)=>a-b),positions=[];
            for(let i=1;i<anchors.length;i++){const n=Math.max(0,Math.ceil((anchors[i]-anchors[i-1]-EPSILON)/limit)-1);for(let j=1;j<=n;j++)positions.push(anchors[i-1]+j*(anchors[i]-anchors[i-1])/(n+1));}
            return positions;
        };
        if(s.type==='adjustable'&&shelves.length){
            const count=Math.max(2,Math.ceil((s.width-EPSILON)/limit)+1),inset=Math.min(.75,s.width/4);
            const top=Math.max(...shelves.map(c=>c.bottomAff));
            for(let i=0;i<count;i++){
                const x=s.x+inset+(s.width-2*inset)*i/(count-1);
                add('rail',x,0,top,'rail',{depth:.25,schematic:true});
                for(const shelf of shelves)add('adjustable bracket',x,shelf.bottomAff-1,1,shelf.id,{schematic:true});
            }
        }else for(const shelf of shelves){
            for(const side of ['left','right'])if(usesWallCleat(s,wall,side))add('cleat',side==='left'?s.x:s.end-.75,shelf.bottomAff-1.75,1.75,shelf.id);
            const rod=rods.find(r=>!paired.has(r.id)&&Math.abs(shelf.bottomAff-r.bottomAff-Number(standards.rodToShelfBottom))<=EPSILON);
            const shelfPoints=points(shelf),rodPoints=rod?points(rod):[];
            // A combination bracket is valid only when both members need support at the same location.
            for(const x of shelfPoints){const combo=rod&&rodPoints.some(p=>Math.abs(p-x)<=EPSILON);add(combo?'shelf / rod bracket':'shelf bracket',x,shelf.bottomAff-(combo?standards.rodToShelfBottom:1),combo?standards.rodToShelfBottom:1,shelf.id,{schematic:true,rodId:combo?rod.id:null});}
            if(rod){paired.add(rod.id);for(const x of rodPoints)if(!shelfPoints.some(p=>Math.abs(p-x)<=EPSILON))add('rod bracket',x,rod.bottomAff-1,1,rod.id,{schematic:true,depth:Number(s.rodSetback??CLOSET.rodCenterlineSetback)});}
        }
        for(const rod of rods.filter(r=>!paired.has(r.id)))for(const x of points(rod))add('rod bracket',x,rod.bottomAff-1,1,rod.id,{schematic:true,depth:Number(s.rodSetback??CLOSET.rodCenterlineSetback)});
    }
    return result;
}
