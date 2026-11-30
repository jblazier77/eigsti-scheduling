import { placeSections } from "./geometry-engine.js";
import { CLOSET, drawerGeometry, resolveComponents, supportHardwareForWall, verticalPanelsForWall } from "./closet-rules.js";

// World X/Z match the overhead plan. World Y is inches above finished floor.
export function wallPoint3D(room, side, x, aff, depth = 0) {
  if (side === "left") return [depth, aff, room.length - x];
  if (side === "back") return [x, aff, depth];
  if (side === "right") return [room.width - depth, aff, x];
  return [room.width - x, aff, room.length - depth];
}

export function closetScene(project) {
  const walls = project.layoutMode === "single" ? project.walls.filter(w => w.id === "wall-b") : project.walls;
  const boxes = [], rods = [], outlines = [];
  let omitted = 0;
  const box = (wall, id, kind, x, bottom, width, height, depth, offset = 0) => {
    if (![x, bottom, width, height, depth, offset].every(Number.isFinite) || width <= 0 || height <= 0 || depth <= 0) { omitted++; return; }
    const a = wallPoint3D(project.room, wall.side, x, bottom, offset);
    const b = wallPoint3D(project.room, wall.side, x + width, bottom + height, offset + depth);
    boxes.push({ id: `${wall.id}-${id}`, wallId: wall.id, kind,
      center: a.map((n, i) => (n + b[i]) / 2), size: a.map((n, i) => Math.abs(n - b[i])) });
  };
  for (const wall of walls) {
    outlines.push({ id: wall.id, points: [[0, 0], [wall.width, 0], [wall.width, wall.height], [0, wall.height], [0, 0]].map(([x, y]) => wallPoint3D(project.room, wall.side, x, y)) });
    for (const section of placeSections(wall.sections)) {
      const depth = Number(section.depth ?? CLOSET.sectionDepth);
      for (const c of resolveComponents(section.components || [])) {
        const id = `${section.id}-${c.id}`;
        if (c.kind === "shelf") box(wall, id, "shelf", section.x, c.bottomAff, section.width, c.thickness, depth);
        if (c.kind === "divider") box(wall, id, "panel", section.x + c.x, c.bottomAff, c.thickness, c.topAff - c.bottomAff, depth);
        if (c.kind === "drawer") {
          const drawer = drawerGeometry(section);
          box(wall, id, "drawer", drawer.x, c.bottomAff, drawer.width, c.topAff - c.bottomAff, depth);
        }
        if (c.kind === "rod") {
          const setback = Number(section.rodSetback ?? CLOSET.rodCenterlineSetback);
          // Diameter is a visual convention only; the stored rod bottom remains exact.
          const radius = .625;
          if ([section.width, c.bottomAff, setback].every(Number.isFinite) && section.width > 0) rods.push({
            id: `${wall.id}-${id}`, radius,
            start: wallPoint3D(project.room, wall.side, section.x, c.bottomAff + radius, setback),
            end: wallPoint3D(project.room, wall.side, section.end, c.bottomAff + radius, setback),
          }); else omitted++;
        }
      }
    }
    for (const panel of verticalPanelsForWall(wall)) {
      if (panel.height > 0) box(wall, panel.id, "panel", panel.x, 0, panel.thickness, panel.height, panel.depth);
    }
    for(const h of supportHardwareForWall(wall,project.standards)) {
      box(wall,h.id,h.kind==='cleat'?'cleat':'hardware',h.kind==='cleat'?h.x:h.x-h.width/2,h.bottom,h.width,h.height,h.depth);
    }
    for (const item of wall.openings) {
      if (["door", "window"].includes(item.kind)) {
        outlines.push({ id: `${wall.id}-${item.id}`, kind: item.kind,
          points: [[item.x, item.bottom], [item.x + item.width, item.bottom], [item.x + item.width, item.bottom + item.height], [item.x, item.bottom + item.height], [item.x, item.bottom]].map(([x, y]) => wallPoint3D(project.room, wall.side, x, y)) });
      } else box(wall, item.id, "fixed", item.x, item.bottom, item.width, item.height, Number(item.depth));
    }
  }
  return { boxes, rods, outlines, omitted };
}
