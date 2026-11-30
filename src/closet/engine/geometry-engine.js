export const EPSILON = 1e-6;
export function finite(value, name = "value") { const n = Number(value); if (!Number.isFinite(n))
    throw new TypeError(`${name} must be finite`); return n; }
export function nearlyEqual(a, b, tolerance = EPSILON) { return Math.abs(Number(a) - Number(b)) <= tolerance; }
export function affToY(aff, wallHeight) { return finite(wallHeight, "wallHeight") - finite(aff, "aff"); }
export function dimensionChain(points, tolerance = EPSILON) {
    const sorted = points.map((point) => finite(point, "dimension point")).sort((a, b) => a - b);
    const unique = sorted.filter((point, index) => index === 0 || Math.abs(point - sorted[index - 1]) > tolerance);
    return {
        points: unique,
        segments: unique.slice(1).map((end, index) => ({ start: unique[index], end, length: end - unique[index] })),
        overall: unique.length > 1 ? unique.at(-1) - unique[0] : 0,
    };
}
export function matchNearestTargets(values, targets, tolerance = EPSILON) {
    const source = values.map((value, index) => ({ index, value: finite(value, `value ${index + 1}`) }));
    const reference = targets.map((target, index) => ({ index, value: finite(target, `target ${index + 1}`) }));
    const pairs = source.flatMap((value) => reference.map((target) => ({ valueIndex: value.index, targetIndex: target.index, distance: Math.abs(value.value - target.value) })))
        .sort((a, b) => a.distance - b.distance || a.valueIndex - b.valueIndex || a.targetIndex - b.targetIndex);
    const assignedValues = new Set(), assignedTargets = new Set(), matches = Array(source.length).fill(null);
    for (const pair of pairs) {
        if (assignedValues.has(pair.valueIndex) || assignedTargets.has(pair.targetIndex)) continue;
        assignedValues.add(pair.valueIndex);
        assignedTargets.add(pair.targetIndex);
        matches[pair.valueIndex] = { targetIndex: pair.targetIndex, target: reference[pair.targetIndex].value, distance: pair.distance, exact: pair.distance <= tolerance };
    }
    return matches;
}
export function stackFromClearOpenings(firstTop, thickness, openings) { let top = finite(firstTop, "firstTop"); const th = finite(thickness, "thickness"); if (th <= 0)
    throw new RangeError("thickness must be positive"); const shelves = [{ top, bottom: top - th, thickness: th }]; for (const opening of openings) {
    const clear = finite(opening, "clear opening");
    if (clear < 0)
        throw new RangeError("clear opening cannot be negative");
    top += clear + th;
    shelves.push({ top, bottom: top - th, thickness: th, clearBelow: clear });
} return shelves; }
export function placeIntervals(items) { let cursor = 0; return items.map((item) => { const width = finite(item.width, "interval width"); const x = item.x === undefined ? cursor : finite(item.x, "interval position"); const placed = { ...item, x, end: x + width }; cursor = placed.end; return placed; }); }
export function materializeIntervalPositions(items) { return placeIntervals(items).map((placed) => { const item = { ...placed }; delete item.end; return item; }); }
export function placeSections(sections) { return placeIntervals(sections); }
export function intervalsOverlap(a, b, tolerance = EPSILON) { return a.x < b.end - tolerance && b.x < a.end - tolerance; }
export function auditIntervals(items, boundaryLength, labeler = (_item, index) => `Item ${index + 1}`) {
    const boundary = finite(boundaryLength, "boundary length");
    const placed = placeIntervals(items);
    const checks = [];
    placed.forEach((item, index) => {
        const label = labeler(item, index);
        checks.push({ id: `interval-size-${index}`, pass: item.width > 0, message: `${label} width is ${item.width}\"` });
        checks.push({ id: `interval-boundary-${index}`, pass: item.x >= 0 && item.end <= boundary + EPSILON, message: `${label} spans ${item.x}\"–${item.end}\" on a ${boundary}\" boundary` });
    });
    for (let first = 0; first < placed.length; first++) for (let second = first + 1; second < placed.length; second++) {
        if (intervalsOverlap(placed[first], placed[second])) checks.push({ id: `interval-overlap-${first}-${second}`, pass: false, message: `${labeler(placed[first], first)} overlaps ${labeler(placed[second], second)}` });
    }
    const occupied = placed.reduce((total, item) => total + Math.max(0, item.width), 0);
    return { pass: checks.every((check) => check.pass), placed, occupied, unassigned: boundary - occupied, checks };
}
export function rectFromAff(rect) {
    const x = finite(rect.x, "rectangle x");
    const bottom = finite(rect.bottom, "rectangle bottom");
    const width = finite(rect.width, "rectangle width");
    const height = finite(rect.height, "rectangle height");
    return { x, bottom, width, height, left: x, right: x + width, top: bottom + height };
}
export function rectanglesOverlap(a, b, tolerance = EPSILON) {
    const first = rectFromAff(a), second = rectFromAff(b);
    return first.left < second.right - tolerance && second.left < first.right - tolerance && first.bottom < second.top - tolerance && second.bottom < first.top - tolerance;
}
export function horizontalSegmentIntersectsRect(x1, x2, aff, rect, tolerance = EPSILON) {
    const left = Math.min(finite(x1, "segment x1"), finite(x2, "segment x2"));
    const right = Math.max(Number(x1), Number(x2));
    const y = finite(aff, "segment AFF");
    const target = rectFromAff(rect);
    return left < target.right - tolerance && target.left < right - tolerance && y > target.bottom + tolerance && y < target.top - tolerance;
}
export function auditWall(wall) { const checks = []; const intervalAudit = auditIntervals(wall.sections, wall.width, (_section, index) => `Section ${index + 1}`); const used = intervalAudit.occupied; checks.push(...intervalAudit.checks); checks.push({ id: "positive", pass: wall.width > 0 && wall.height > 0, message: "Wall dimensions are positive" }); checks.push({ id: "height", pass: wall.height >= 84, message: `${wall.height}\" wall height` }); for (const [index, opening] of wall.openings.entries()) {
    const positive = opening.width > 0 && opening.height > 0;
    const inside = positive && opening.x >= 0 && opening.bottom >= 0 && opening.x + opening.width <= wall.width + EPSILON && opening.bottom + opening.height <= wall.height + EPSILON;
    checks.push({ id: `opening-size-${index}`, pass: positive, message: `${opening.label || "Opening"} has positive width and height` });
    checks.push({ id: `opening-${index}`, pass: inside, message: `${opening.label || "Opening"} fits within the wall` });
    if (opening.kind && opening.kind !== "door" && opening.kind !== "window") checks.push({ id: `fixed-depth-${index}`, pass: Number(opening.depth) > 0, message: `${opening.label || "Fixed item"} has positive plan depth` });
} return { pass: checks.every((check) => check.pass), used, remainder: wall.width - used, checks }; }
export function serializeProject(project) { return JSON.stringify(project); }
export function roundTripProject(project) { return JSON.parse(serializeProject(project)); }
