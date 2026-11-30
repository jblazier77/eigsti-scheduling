export const WALL_SIDES = Object.freeze(["left", "back", "right", "entry"]);

export function wallLengthForRoom(room, side) {
  return side === "left" || side === "right" ? Number(room.length) : Number(room.width);
}

export function resizeRectangularRoomWalls(room, walls) {
  return walls.map((wall) => ({
    ...wall,
    width: wallLengthForRoom(room, wall.side),
    height: Number(room.height),
  }));
}

export function auditRoomDimensions(room) {
  return [
    {
      id: "room-width",
      pass: Number(room.width) > 0,
      message: Number(room.width) > 0 ? "Room width is positive." : "Room width must be greater than zero.",
    },
    {
      id: "room-length",
      pass: Number(room.length) > 0,
      message: Number(room.length) > 0 ? "Room depth is positive." : "Room depth must be greater than zero.",
    },
    {
      id: "room-height",
      pass: Number(room.height) > 0,
      message: Number(room.height) > 0 ? "Room height is positive." : "Room height must be greater than zero.",
    },
  ];
}

export function planRectForSection(room, wall, section) {
  const depth = Number(section.depth) || 0;
  const start = Number(section.x) || 0;
  const width = Number(section.width) || 0;
  if (wall.side === "left")
    return {
      x: 0,
      y: Number(room.length) - start - width,
      width: depth,
      height: width,
    };
  if (wall.side === "back") return { x: start, y: 0, width, height: depth };
  if (wall.side === "right")
    return {
      x: Number(room.width) - depth,
      y: start,
      width: depth,
      height: width,
    };
  return {
    x: Number(room.width) - start - width,
    y: Number(room.length) - depth,
    width,
    height: depth,
  };
}

export function planLineForOpening(room, wall, opening) {
  const start = Number(opening.x);
  const end = start + Number(opening.width);
  if (wall.side === "left")
    return {
      x1: 0,
      y1: Number(room.length) - start,
      x2: 0,
      y2: Number(room.length) - end,
    };
  if (wall.side === "back") return { x1: start, y1: 0, x2: end, y2: 0 };
  if (wall.side === "right")
    return {
      x1: Number(room.width),
      y1: start,
      x2: Number(room.width),
      y2: end,
    };
  return {
    x1: Number(room.width) - start,
    y1: Number(room.length),
    x2: Number(room.width) - end,
    y2: Number(room.length),
  };
}

export function planRectForFixedItem(room, wall, item) {
  return planRectForSection(room, wall, {
    x: item.x,
    width: item.width,
    depth: item.depth || 0,
  });
}

export function planRectForDrawerClearance(room, wall, section) {
  const cabinet = planRectForSection(room, wall, section);
  const projection = Math.max(0, Number(section.depth) || 0);
  if (wall.side === "left")
    return {
      x: cabinet.x + cabinet.width,
      y: cabinet.y,
      width: projection,
      height: cabinet.height,
    };
  if (wall.side === "back")
    return {
      x: cabinet.x,
      y: cabinet.y + cabinet.height,
      width: cabinet.width,
      height: projection,
    };
  if (wall.side === "right")
    return {
      x: cabinet.x - projection,
      y: cabinet.y,
      width: projection,
      height: cabinet.height,
    };
  return {
    x: cabinet.x,
    y: cabinet.y - projection,
    width: cabinet.width,
    height: projection,
  };
}

const rectsOverlap = (a, b, tolerance = 1e-6) => a.x < b.x + b.width - tolerance && b.x < a.x + a.width - tolerance && a.y < b.y + b.height - tolerance && b.y < a.y + a.height - tolerance;
const circleIntersectsRect = (center, radius, rect, tolerance = 1e-6) => {
  const nearestX = Math.max(rect.x, Math.min(center.x, rect.x + rect.width));
  const nearestY = Math.max(rect.y, Math.min(center.y, rect.y + rect.height));
  return (nearestX - center.x) ** 2 + (nearestY - center.y) ** 2 < radius ** 2 - tolerance;
};

export function planDoorSwing(room, wall, door) {
  const line = planLineForOpening(room, wall, door);
  const hingeSide = door.hinge === "right" ? "right" : "left";
  const hinge = hingeSide === "left" ? { x: line.x1, y: line.y1 } : { x: line.x2, y: line.y2 };
  const latch = hingeSide === "left" ? { x: line.x2, y: line.y2 } : { x: line.x1, y: line.y1 };
  const radius = Math.max(0, Number(door.width) || 0);
  if (door.swing === "out")
    return {
      hinge,
      latch,
      open: latch,
      radius,
      inward: false,
      clearance: null,
    };
  const open = wall.side === "back" ? { x: hinge.x, y: hinge.y + radius } : wall.side === "entry" ? { x: hinge.x, y: hinge.y - radius } : wall.side === "left" ? { x: hinge.x + radius, y: hinge.y } : { x: hinge.x - radius, y: hinge.y };
  const clearance = {
    x: Math.min(hinge.x, latch.x, open.x),
    y: Math.min(hinge.y, latch.y, open.y),
    width: Math.max(hinge.x, latch.x, open.x) - Math.min(hinge.x, latch.x, open.x),
    height: Math.max(hinge.y, latch.y, open.y) - Math.min(hinge.y, latch.y, open.y),
  };
  return { hinge, latch, open, radius, inward: true, clearance };
}

const hasDrawer = (section) => (section.components || []).some((component) => component.kind === "drawer");

export function roomPlanConflicts(room, walls) {
  const conflicts = [];
  const sections = walls.flatMap((wall) =>
    (wall.sections || []).map((section) => ({
      wall,
      section,
      rect: planRectForSection(room, wall, section),
    })),
  );
  const fixed = walls.flatMap((wall) =>
    (wall.openings || [])
      .filter((item) => !["door", "window"].includes(item.kind))
      .map((item) => ({
        wall,
        item,
        rect: planRectForFixedItem(room, wall, item),
      })),
  );
  for (let first = 0; first < sections.length; first++)
    for (let second = first + 1; second < sections.length; second++) {
      const a = sections[first],
        b = sections[second];
      if (a.wall.id !== b.wall.id && rectsOverlap(a.rect, b.rect))
        conflicts.push({
          id: `section-${a.section.id}-${b.section.id}`,
          type: "section-overlap",
          wallIds: [a.wall.id, b.wall.id],
          sectionIds: [a.section.id, b.section.id],
          point: {
            x: (Math.max(a.rect.x, b.rect.x) + Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width)) / 2,
            y: (Math.max(a.rect.y, b.rect.y) + Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height)) / 2,
          },
          message: `${a.wall.name} ${a.section.label} overlaps ${b.wall.name} ${b.section.label} in plan.`,
        });
    }
  for (const cabinet of sections)
    for (const obstruction of fixed)
      if (cabinet.wall.id !== obstruction.wall.id && rectsOverlap(cabinet.rect, obstruction.rect))
        conflicts.push({
          id: `fixed-${cabinet.section.id}-${obstruction.item.id}`,
          type: "fixed-item",
          wallIds: [cabinet.wall.id, obstruction.wall.id],
          sectionIds: [cabinet.section.id],
          itemIds: [obstruction.item.id],
          point: {
            x: obstruction.rect.x + obstruction.rect.width / 2,
            y: obstruction.rect.y + obstruction.rect.height / 2,
          },
          message: `${cabinet.wall.name} ${cabinet.section.label} conflicts with ${obstruction.item.label} on ${obstruction.wall.name}.`,
        });
  for (const wall of walls)
    for (const door of (wall.openings || []).filter((item) => item.kind === "door")) {
      const swing = planDoorSwing(room, wall, door);
      if (!swing.inward || !swing.clearance) continue;
      for (const cabinet of sections)
        if (rectsOverlap(swing.clearance, cabinet.rect) && circleIntersectsRect(swing.hinge, swing.radius, cabinet.rect))
          conflicts.push({
            id: `door-${door.id}-${cabinet.section.id}`,
            type: "door-swing",
            wallIds: [wall.id, cabinet.wall.id],
            sectionIds: [cabinet.section.id],
            itemIds: [door.id],
            point: swing.hinge,
            message: `${door.label} inward swing conflicts with ${cabinet.wall.name} ${cabinet.section.label}.`,
          });
      for (const obstruction of fixed)
        if (rectsOverlap(swing.clearance, obstruction.rect) && circleIntersectsRect(swing.hinge, swing.radius, obstruction.rect))
          conflicts.push({
            id: `door-${door.id}-${obstruction.item.id}`,
            type: "door-swing",
            wallIds: [wall.id, obstruction.wall.id],
            itemIds: [door.id, obstruction.item.id],
            point: swing.hinge,
            message: `${door.label} inward swing conflicts with ${obstruction.item.label} on ${obstruction.wall.name}.`,
          });
    }
  for (const drawerSection of sections.filter((item) => hasDrawer(item.section))) {
    const clearance = planRectForDrawerClearance(room, drawerSection.wall, drawerSection.section);
    for (const cabinet of sections)
      if (cabinet.section.id !== drawerSection.section.id && rectsOverlap(clearance, cabinet.rect))
        conflicts.push({
          id: `drawer-${drawerSection.section.id}-${cabinet.section.id}`,
          type: "drawer-clearance",
          wallIds: [drawerSection.wall.id, cabinet.wall.id],
          sectionIds: [drawerSection.section.id, cabinet.section.id],
          point: {
            x: clearance.x + clearance.width / 2,
            y: clearance.y + clearance.height / 2,
          },
          message: `Open drawers in ${drawerSection.wall.name} ${drawerSection.section.label} conflict with ${cabinet.wall.name} ${cabinet.section.label}.`,
        });
    for (const obstruction of fixed)
      if (rectsOverlap(clearance, obstruction.rect))
        conflicts.push({
          id: `drawer-${drawerSection.section.id}-${obstruction.item.id}`,
          type: "drawer-clearance",
          wallIds: [drawerSection.wall.id, obstruction.wall.id],
          sectionIds: [drawerSection.section.id],
          itemIds: [obstruction.item.id],
          point: {
            x: clearance.x + clearance.width / 2,
            y: clearance.y + clearance.height / 2,
          },
          message: `Open drawers in ${drawerSection.wall.name} ${drawerSection.section.label} conflict with ${obstruction.item.label}.`,
        });
  }
  return conflicts.filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index);
}

const CORNERS = Object.freeze([
  {
    id: "left-back",
    name: "Left / back corner",
    first: "left",
    firstEnd: "end",
    second: "back",
    secondEnd: "start",
  },
  {
    id: "back-right",
    name: "Back / right corner",
    first: "back",
    firstEnd: "end",
    second: "right",
    secondEnd: "start",
  },
  {
    id: "right-entry",
    name: "Right / entry corner",
    first: "right",
    firstEnd: "end",
    second: "entry",
    secondEnd: "start",
  },
  {
    id: "entry-left",
    name: "Entry / left corner",
    first: "entry",
    firstEnd: "end",
    second: "left",
    secondEnd: "start",
  },
]);

const distanceFromEnd = (wall, section, end) => (end === "start" ? Number(section.x) : Number(wall.width) - Number(section.x) - Number(section.width));

export function roomCornerConflicts(walls) {
  const conflicts = [];
  for (const corner of CORNERS) {
    const firstWall = walls.find((wall) => wall.side === corner.first);
    const secondWall = walls.find((wall) => wall.side === corner.second);
    if (!firstWall || !secondWall) continue;
    for (const firstSection of firstWall.sections || [])
      for (const secondSection of secondWall.sections || []) {
        const firstGap = distanceFromEnd(firstWall, firstSection, corner.firstEnd);
        const secondGap = distanceFromEnd(secondWall, secondSection, corner.secondEnd);
        if (firstGap < Number(secondSection.depth) && secondGap < Number(firstSection.depth))
          conflicts.push({
            id: `${corner.id}-${firstSection.id}-${secondSection.id}`,
            cornerId: corner.id,
            corner: corner.name,
            wallIds: [firstWall.id, secondWall.id],
            sectionIds: [firstSection.id, secondSection.id],
            message: `${corner.name}: ${firstWall.name} ${firstSection.label} and ${secondWall.name} ${secondSection.label} overlap in plan.`,
          });
      }
  }
  return conflicts;
}
