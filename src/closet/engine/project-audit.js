import { auditWall } from "./geometry-engine.js";
import { auditOpeningConflicts, auditSectionComponents, standardWarningsForWall } from "./closet-rules.js";
import { auditRoomDimensions, roomCornerConflicts, roomPlanConflicts } from "./room-engine.js";

export function auditRoomProject(room) {
  const dimensionChecks = auditRoomDimensions(room.room);
  const includedWalls = room.layoutMode === "single" ? room.walls.filter((wall) => wall.id === "wall-b") : room.walls;
  const walls = includedWalls.map((wall) => {
    const geometry = auditWall(wall);
    const components = wall.sections.map((section) => auditSectionComponents(section, wall.height));
    const openings = auditOpeningConflicts(wall,room.standards);
    const failures = [...geometry.checks, ...components.flatMap((item) => item.checks), ...openings.checks].filter((check) => !check.pass);
    return {
      id: wall.id,
      name: wall.name,
      side: wall.side,
      pass: failures.length === 0,
      failures,
    };
  });
  const cornerConflicts = room.layoutMode === "single" ? [] : roomCornerConflicts(room.walls);
  const planConflicts = room.layoutMode === "single" ? [] : roomPlanConflicts(room.room, room.walls);
  const standards = includedWalls.flatMap((wall) => standardWarningsForWall(wall, room.standards, room.designGuide, room.brief?.spaceType));
  const dimensionPass = dimensionChecks.every((check) => check.pass);
  const geometryPass = walls.every((wall) => wall.pass) && planConflicts.length === 0;
  const fieldVerified = room.measurementStatus === "Field verified by Eigsti";
  return {
    pass: dimensionPass && geometryPass && fieldVerified,
    dimensionPass,
    geometryPass,
    fieldVerified,
    dimensionChecks,
    walls,
    cornerConflicts,
    planConflicts,
    standards,
  };
}

export function auditProjectRecord(project) {
  const rooms = project.rooms.map((room) => ({
    room,
    audit: auditRoomProject(room),
  }));
  return {
    pass: rooms.every((item) => item.audit.pass),
    readyCount: rooms.filter((item) => item.audit.pass).length,
    rooms,
  };
}
