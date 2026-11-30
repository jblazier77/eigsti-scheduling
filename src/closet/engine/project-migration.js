import { materializeIntervalPositions } from './geometry-engine.js';
import { CLOSET, normalizeClosetStandards, normalizeDesignGuide } from './closet-rules.js';
import { normalizeProjectBrief } from './layout-planner.js';
import { normalizeCapacityAssumptions } from './capacity-engine.js';

const DEFAULT_WALL_HEIGHT = 96;

// Zero and negative entered dimensions belong to the audits, not migration.
// Only absent or nonnumeric values may use the legacy/default fallback.
const storedDimension = (value, fallback) =>
  value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value))
    ? Number(value)
    : fallback;

const normalizeSections = (sections = [], standards = CLOSET) =>
  materializeIntervalPositions(
    sections.map((section) => ({
      ...section,
      width: Number(section.width),
      depth: Number.isFinite(Number(section.depth)) ? Number(section.depth) : standards.sectionDepth,
      panelThickness: Number.isFinite(Number(section.panelThickness)) ? Number(section.panelThickness) : standards.sideThickness,
      rodSetback: Number.isFinite(Number(section.rodSetback)) ? Number(section.rodSetback) : standards.rodCenterlineSetback,
      drawerSideClearance: Number.isFinite(Number(section.drawerSideClearance)) ? Number(section.drawerSideClearance) : standards.drawerSideClearance,
    })),
  );
const normalizeWall = (raw, id, name, side, width, height, standards) => ({
  id,
  name,
  side,
  width: Number.isFinite(Number(raw?.width)) ? Number(raw.width) : width,
  height: Number.isFinite(Number(raw?.height)) ? Number(raw.height) : height,
  planningLeftClearance: Math.max(0, Number(raw?.planningLeftClearance) || 0),
  planningRightClearance: Math.max(0, Number(raw?.planningRightClearance) || 0),
  sections: normalizeSections(raw?.sections, standards),
  openings: (raw?.openings || []).map((opening, index) => {
    const kind = opening.kind || (String(opening.label).toLowerCase().includes("door") ? "door" : "window");
    return {
      ...opening,
      id: opening.id || `opening-${index}`,
      kind,
      ...(kind === "door"
        ? {
            hinge: opening.hinge === "right" ? "right" : "left",
            swing: opening.swing === "out" ? "out" : "in",
          }
        : {}),
    };
  }),
});
export const normalizeRoomProject = (raw, newId) => {
  const standards = normalizeClosetStandards(raw.standards);
  const designGuide = normalizeDesignGuide(raw.designGuide);
  const legacy = raw.wall || {};
  const room = {
    width: storedDimension(raw.room?.width, storedDimension(legacy.width, 96)),
    length: storedDimension(raw.room?.length, storedDimension(legacy.width, 120)),
    height: storedDimension(raw.room?.height, storedDimension(legacy.height, DEFAULT_WALL_HEIGHT)),
  };
  const sourceWalls = Array.isArray(raw.walls) && raw.walls.length ? raw.walls : [legacy];
  const definitions = [
    ["wall-a", "Wall A", "left", room.length],
    ["wall-b", "Wall B", "back", room.width],
    ["wall-c", "Wall C", "right", room.length],
    ["wall-d", "Wall D", "entry", room.width],
  ];
  const walls = definitions.map(([id, name, side, width], index) => normalizeWall(sourceWalls.find((item) => item.id === id) || sourceWalls[index], id, name, side, width, room.height, standards));
  const layoutMode = raw.layoutMode === "single" ? "single" : "walk-in";
  return {
    ...raw,
    id: raw.id || newId("room"),
    version: 26,
    layoutMode,
    brief: normalizeProjectBrief(raw.brief),
    capacityAssumptions: normalizeCapacityAssumptions(raw.capacityAssumptions),
    standards,
    designGuide,
    room,
    walls,
    wall: layoutMode === "single" ? walls[1] : walls[0],
  };
};

