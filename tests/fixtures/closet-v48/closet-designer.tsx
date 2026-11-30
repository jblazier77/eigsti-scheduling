"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readDesignMode, saveDesignMode } from "@/lib/view-preferences.js";
import Closet3D from "./closet-3d";
import ReviewWorkflow from "./review-workflow";
import AccountAdmin from "./account-admin";
import { workflow, staff, canAccess, reconcileEdit, constructionLabel } from "@/lib/review-workflow.js";
import { ArrowDownWideNarrow, Check, Download, Eye, EyeOff, FileDown, Plus, Printer, RotateCcw, Save, Settings2, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { affToY, auditWall, dimensionChain, nearlyEqual, placeSections, roundTripProject } from "@/lib/geometry-engine.js";
import { adjustableShelfRange, auditOpeningConflicts, auditSectionComponents, CLOSET, convertShelfPlacement, designGuideWarnings, drawerGeometry, editableComponents, normalizeDesignGuide, resolveComponents, sectionForRoomReview, sectionGuidance, sectionTopShelfUnderside, sectionVerticalDimensions, sortShelvesLowToHigh, standardWarningsForSection, standardWarningsForWall, supportHardwareForWall, verticalPanelsForWall } from "@/lib/closet-rules.js";
import { DEFAULT_PROJECT_BRIEF, normalizeProjectBrief, suggestSingleWallLayout } from "@/lib/layout-planner.js";
import { CAPACITY_DEFAULTS, capacityAssumptionWarnings, capacityReport, capacityRequirements, normalizeCapacityAssumptions } from "@/lib/capacity-engine.js";
import { auditRoomDimensions, planDoorSwing, planLineForOpening, planRectForFixedItem, planRectForSection, resizeRectangularRoomWalls, roomPlanConflicts } from "@/lib/room-engine.js";
import { projectDisplayName, createProjectRecord, createWorkspace, duplicateRoomRecord, LEGACY_STORAGE_KEY, normalizeWorkspace, WORKSPACE_STORAGE_KEY } from "@/lib/project-store.js";
import { normalizeRoomProject } from '@/lib/project-migration.js';
import { auditProjectRecord, auditRoomProject } from "@/lib/project-audit.js";

type SectionType = "adjustable" | "double" | "long" | "shelves" | "shoes" | "drawers" | "pantry" | "linen4" | "linen5";
type ComponentKind = "shelf" | "rod" | "drawer" | "divider";
type Component = {
  id: string;
  kind: ComponentKind;
  placement?: "aff" | "clear" | "bottom";
  value?: number;
  topAff?: number;
  bottomAff?: number;
  thickness?: number;
  x?: number;
};
type Section = {
  adjustableUse?: "clothing" | "pantry" | "linen";
  supportStyle?: "panels" | "wall-cleats";
  id: string;
  type: SectionType;
  x: number;
  width: number;
  depth: number;
  panelThickness: number;
  rodSetback: number;
  drawerSideClearance: number;
  label: string;
  components: Component[];
};
type OpeningKind = "door" | "window" | "washer" | "dryer" | "sink" | "fixed";
type Opening = {
  id: string;
  kind: OpeningKind;
  label: string;
  x: number;
  bottom: number;
  width: number;
  height: number;
  depth?: number;
  hinge?: "left" | "right";
  swing?: "in" | "out";
};
type Wall = {
  width: number;
  height: number;
  planningLeftClearance: number;
  planningRightClearance: number;
  sections: Section[];
  openings: Opening[];
};
type WallId = "wall-a" | "wall-b" | "wall-c" | "wall-d";
type WallRecord = Wall & {
  id: WallId;
  name: string;
  side: "left" | "back" | "right" | "entry";
};
type Room = { width: number; length: number; height: number };
type ClosetStandards = { [K in keyof typeof CLOSET]: number };
type DesignGuideSettings = ReturnType<typeof normalizeDesignGuide>;
type ProjectBrief = ReturnType<typeof normalizeProjectBrief>;
type CapacityAssumptions = ReturnType<typeof normalizeCapacityAssumptions>;
type LayoutMode = "single" | "walk-in";
type Project = {
  id: string;
  version: number;
  name: string;
  layoutMode: LayoutMode;
  measurementStatus: string;
  brief: ProjectBrief;
  capacityAssumptions: CapacityAssumptions;
  standards: ClosetStandards;
  designGuide: DesignGuideSettings;
  room: Room;
  walls: WallRecord[];
  wall: WallRecord;
};
type LocalJob = {
  workflow?: any;
  id: string;
  name: string;
  projectNumber: string;
  customer: { name: string; address: string; phone: string; email: string };
  designer: string;
  status: string;
  notes: string;
  activeRoomId: string;
  rooms: Project[];
  updatedAt: string;
};
type LocalWorkspace = {
  version: number;
  activeProjectId: string;
  projects: LocalJob[];
};

const DEFAULT_WALL_HEIGHT = 96;
const makeSection = (id: string, type: SectionType, x: number, width: number, label: string, height = DEFAULT_WALL_HEIGHT, standards: ClosetStandards = CLOSET, guide: DesignGuideSettings = normalizeDesignGuide()): Section => ({
  id,
  supportStyle: "wall-cleats",
  type,
  x,
  width,
  depth: standards.sectionDepth,
  panelThickness: standards.sideThickness,
  rodSetback: standards.rodCenterlineSetback,
  drawerSideClearance: standards.drawerSideClearance,
  label,
  components: editableComponents(type, height, standards, guide),
});
const initialGuide = normalizeDesignGuide();
const initialWalls: WallRecord[] = [
  {
    id: "wall-a",
    name: "Wall A",
    side: "left",
    width: 120,
    height: DEFAULT_WALL_HEIGHT,
    planningLeftClearance: 0,
    planningRightClearance: 0,
    sections: [makeSection("a", "drawers", 0, 30, "Drawers + shelves", DEFAULT_WALL_HEIGHT, CLOSET, initialGuide), makeSection("b", "double", 30, 32, "Double hang", DEFAULT_WALL_HEIGHT, CLOSET, initialGuide), makeSection("c", "long", 62, 32, "Long hang", DEFAULT_WALL_HEIGHT, CLOSET, initialGuide)],
    openings: [],
  },
  {
    id: "wall-b",
    name: "Wall B",
    side: "back",
    width: 96,
    height: DEFAULT_WALL_HEIGHT,
    planningLeftClearance: 0,
    planningRightClearance: 0,
    sections: [],
    openings: [],
  },
  {
    id: "wall-c",
    name: "Wall C",
    side: "right",
    width: 120,
    height: DEFAULT_WALL_HEIGHT,
    planningLeftClearance: 0,
    planningRightClearance: 0,
    sections: [],
    openings: [],
  },
  {
    id: "wall-d",
    name: "Wall D",
    side: "entry",
    width: 96,
    height: DEFAULT_WALL_HEIGHT,
    planningLeftClearance: 0,
    planningRightClearance: 0,
    sections: [],
    openings: [],
  },
];
const initialProject: Project = {
  id: "room-default",
  version: 26,
  name: "Primary closet",
  layoutMode: "walk-in",
  measurementStatus: "Approximate / planning only",
  brief: normalizeProjectBrief(DEFAULT_PROJECT_BRIEF),
  capacityAssumptions: normalizeCapacityAssumptions(),
  standards: { ...CLOSET },
  designGuide: initialGuide,
  room: { width: 96, length: 120, height: DEFAULT_WALL_HEIGHT },
  walls: initialWalls,
  wall: initialWalls[0],
};
const initialWorkspace: LocalWorkspace = createWorkspace(createProjectRecord("Untitled project", initialProject, "project-default", "room-default")) as LocalWorkspace;
const colors: Record<SectionType, string> = {
  adjustable: "#e6e9ea",
  double: "#dbe7ed",
  long: "#eee4d6",
  shelves: "#e6e9ea",
  shoes: "#e2eadf",
  drawers: "#e8dfe9",
  pantry: "#e8e3d4",
  linen4: "#e1e7e2",
  linen5: "#dce5e2",
};
const sectionTypeOptions: {
  value: SectionType;
  label: string;
  sectionLabel: string;
}[] = [
  { value: "double", label: "Double hang", sectionLabel: "Double hang" },
  { value: "long", label: "Long hang", sectionLabel: "Long hang" },
  { value: "shelves", label: "Shelves", sectionLabel: "Shelves" },
  { value: "adjustable", label: "Adjustable shelving", sectionLabel: "Adjustable shelving" },
  { value: "shoes", label: "Shoes", sectionLabel: "Shoes" },
  { value: "drawers", label: "Drawers", sectionLabel: "Drawers" },
  { value: "pantry", label: "Pantry", sectionLabel: "Pantry" },
  {
    value: "linen4",
    label: "Linen — 4 shelves",
    sectionLabel: "Linen — 4 shelves",
  },
  {
    value: "linen5",
    label: "Linen — 5 shelves",
    sectionLabel: "Linen — 5 shelves",
  },
];
const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : `${Number(n.toFixed(2))}`);
const printableDocument = (element: Element, title: string) => {
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map((node) => node.outerHTML).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}/"><title>${title}</title>${styles}<style>body{padding:18px}.build-sheet-toolbar{display:none!important}</style></head><body>${element.outerHTML}</body></html>`;
};
const printElement = (element: Element | null, title: string) => {
  if (!element) return;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", width: "1px", height: "1px", right: "0", bottom: "0", border: "0", opacity: "0" });
  document.body.appendChild(frame);
  const target = frame.contentWindow;
  if (!target) return window.print();
  target.document.open();
  target.document.write(printableDocument(element, title));
  target.document.close();
  const launch = () => {
    target.focus();
    target.print();
    window.setTimeout(() => frame.remove(), 1500);
  };
  window.setTimeout(launch, 250);
};
const downloadPrintFile = (element: Element | null, title: string, filename: string) => {
  if (!element) return;
  const url = URL.createObjectURL(new Blob([printableDocument(element, title)], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};
const fixedItemName = (kind: OpeningKind) =>
  ({
    door: "Door",
    window: "Window",
    washer: "Washer",
    dryer: "Dryer",
    sink: "Utility sink",
    fixed: "Fixed item",
  })[kind];
const makeOpening = (kind: OpeningKind, count: number): Opening =>
  kind === "door"
    ? {
        id: newId(kind),
        kind,
        label: `Door ${count}`,
        x: 12,
        bottom: 0,
        width: 30,
        height: 80,
        hinge: "left",
        swing: "in",
      }
    : kind === "window"
      ? {
          id: newId(kind),
          kind,
          label: `Window ${count}`,
          x: 24,
          bottom: 36,
          width: 30,
          height: 48,
        }
      : {
          id: newId(kind),
          kind,
          label: `${fixedItemName(kind)} ${count}`,
          x: 12,
          bottom: 0,
          width: kind === "sink" ? 30 : 27,
          height: kind === "sink" ? 36 : 39,
          depth: kind === "sink" ? 24 : 30,
        };
const guidanceStatus = (item: any) => (item.status === "within" ? "within standard" : item.status === "outside" ? "outside standard" : item.status === "not-recommended" ? "not recommended" : item.status === "occupied" ? `${item.obstructionCount} ${item.obstructionCount === 1 ? "drawer occupies" : "drawers occupy"} this span` : item.status === "additional" ? "additional shelf" : "calculated");
const shelfGuidanceText = (detail: any) => {
  const measure = detail.clearBelow === null ? `Lowest shelf top ${fmt(detail.topAff)}\" AFF` : detail.obstructions.length ? `${fmt(detail.clearBelow)}\" shelf-to-shelf · ${detail.obstructions.length} ${detail.obstructions.length === 1 ? "drawer occupies" : "drawers occupy"} span` : `${fmt(detail.usableClear)}\" clear below`;
  return detail.standard ? `${measure} · ${detail.standard}` : measure;
};
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const selectNumber = (event: React.FocusEvent<HTMLInputElement> | React.PointerEvent<HTMLInputElement>) => event.currentTarget.select();
const normalizeProject = (raw: any): Project => normalizeRoomProject(raw, newId) as Project;

const blankRoom = (name: string, source: Project): Project => {
  const room = { ...source.room };
  const walls = resizeRectangularRoomWalls(room, source.walls).map((wall) => ({
    ...wall,
    planningLeftClearance: 0,
    planningRightClearance: 0,
    sections: [],
    openings: [],
  })) as WallRecord[];
  const active = source.layoutMode === "single" ? walls[1] : walls[0];
  return {
    ...source,
    id: newId("room"),
    name,
    measurementStatus: "Approximate / planning only",
    brief: normalizeProjectBrief({
      ...DEFAULT_PROJECT_BRIEF,
      spaceType: source.brief.spaceType,
    }),
    room,
    walls,
    wall: active,
  };
};

function NumberField({ label, value, onChange, step = 0.25 }: { label: string; value: number; onChange: (n: number) => void; step?: number }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        onFocus={selectNumber}
        onPointerUp={(e) => {
          e.preventDefault();
          selectNumber(e);
        }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function RoomWallNav({ project, activeWallId, cornerConflicts, onNameChange, onRoomChange, onBriefChange, onLayoutChange, onSelectWall }: { project: Project; activeWallId: WallId; cornerConflicts: any[]; onNameChange: (name: string) => void; onRoomChange: (room: Room) => void; onBriefChange: (patch: Partial<ProjectBrief>) => void; onLayoutChange: (mode: LayoutMode) => void; onSelectWall: (id: WallId) => void }) {
  const failures = auditRoomDimensions(project.room).filter((check) => !check.pass);
  const visibleWalls = project.layoutMode === "single" ? project.walls.filter((wall) => wall.id === "wall-b") : project.walls;
  return (
    <section className="room-shell">
      <div className="room-shell-heading">
        <div>
          <p className="eyebrow">Step 1 · Room size</p>
          <h2>Name and measure the room</h2>
          <p>Customer measurements create a preliminary planning draft. Eigsti will field-verify every dimension before construction.</p>
        </div>
        <div className="room-setup-fields">
          <label className="field">
            <span>Room name or label</span>
            <input value={project.name} onChange={(e) => onNameChange(e.target.value)} placeholder="Primary closet, hall pantry…" />
          </label>
          <div className="room-dimensions">
            <NumberField label="Room width" value={project.room.width} onChange={(width) => onRoomChange({ ...project.room, width })} />
            <NumberField label="Room depth" value={project.room.length} onChange={(length) => onRoomChange({ ...project.room, length })} />
            <NumberField label="Wall height" value={project.room.height} onChange={(height) => onRoomChange({ ...project.room, height })} />
          </div>
        </div>
      </div>
      {failures.length > 0 && (
        <div className="room-warning" role="status">
          {failures.map((check) => (
            <span key={check.id}>
              <ShieldAlert />
              {check.message}
            </span>
          ))}
        </div>
      )}
      <div className="room-type-step">
        <div>
          <p className="eyebrow">Step 2 · Room type</p>
          <h2>What are you designing?</h2>
          <p>The room type controls the questions, presets, and recommendations that follow.</p>
        </div>
        <div className="space-choice-grid compact">
          {spaceChoices.map((choice) => (
            <button key={choice.value} type="button" className={project.brief.spaceType === choice.value ? "space-choice selected" : "space-choice"} aria-pressed={project.brief.spaceType === choice.value} onClick={() => onBriefChange({ spaceType: choice.value })}>
              <span className="space-choice-check">{project.brief.spaceType === choice.value ? <Check /> : null}</span>
              <strong>{choice.title}</strong>
              <small>{choice.description}</small>
            </button>
          ))}
        </div>
        <div className="layout-choice" role="group" aria-label="Choose wall layout">
          <button type="button" className={project.layoutMode === "single" ? "selected" : ""} aria-pressed={project.layoutMode === "single"} onClick={() => onLayoutChange("single")}>
            <strong>Single wall / reach-in</strong>
            <span>Design one main wall without corner planning.</span>
          </button>
          <button type="button" className={project.layoutMode === "walk-in" ? "selected" : ""} aria-pressed={project.layoutMode === "walk-in"} onClick={() => onLayoutChange("walk-in")}>
            <strong>Walk-in / multiple walls</strong>
            <span>Design all four walls with full-room clearance checks.</span>
          </button>
        </div>
      </div>
      <div className="wall-nav-heading">
        <div>
          <p className="eyebrow">Step 3 · Choose a wall</p>
          <h2>{project.layoutMode === "single" ? "Main design wall" : "Room walls"}</h2>
        </div>
        <small>{project.layoutMode === "single" ? "Other wall designs are preserved if you switch back to multiple walls." : "Wall direction follows the arrows shown in Room plan."}</small>
      </div>
      <div className={`wall-tabs ${project.layoutMode === "single" ? "single" : ""}`} role="tablist" aria-label="Choose a room wall">
        {visibleWalls.map((wall) => {
          const conflicts = cornerConflicts.filter((item) => item.wallIds.includes(wall.id)).length;
          return (
            <button type="button" role="tab" aria-selected={wall.id === activeWallId} className={wall.id === activeWallId ? "wall-tab active" : "wall-tab"} key={wall.id} onClick={() => onSelectWall(wall.id)}>
              <span>{project.layoutMode === "single" ? "Main wall" : wall.name}</span>
              <strong>{project.layoutMode === "single" ? "front elevation" : wall.side}</strong>
              <small>
                {fmt(wall.width)}&quot; · {wall.sections.length} section
                {wall.sections.length === 1 ? "" : "s"}
                {wall.openings.length ? ` · ${wall.openings.length} fixed item${wall.openings.length === 1 ? "" : "s"}` : ""}
              </small>
              {project.layoutMode === "walk-in" && conflicts > 0 && (
                <em>
                  <ShieldAlert />
                  {conflicts} room {conflicts === 1 ? "conflict" : "conflicts"}
                </em>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function OverheadPlan({ project, activeWallId, conflicts, onSelectWall }: { project: Project; activeWallId: WallId; conflicts: any[]; onSelectWall: (id: WallId) => void }) {
  const room = project.room,
    pad = 24,
    visibleWalls = project.layoutMode === "single" ? project.walls.filter((wall) => wall.id === "wall-b") : project.walls;
  const shownConflicts = project.layoutMode === "single" ? [] : conflicts;
  const wallLine = (wall: WallRecord) => {
    const active = wall.id === activeWallId,
      props = {
        stroke: active ? "#a78037" : "#172a3a",
        strokeWidth: active ? 2.2 : 1.1,
      };
    if (wall.side === "left") return <line x1="0" y1="0" x2="0" y2={room.length} {...props} />;
    if (wall.side === "back") return <line x1="0" y1="0" x2={room.width} y2="0" {...props} />;
    if (wall.side === "right") return <line x1={room.width} y1="0" x2={room.width} y2={room.length} {...props} />;
    return <line x1="0" y1={room.length} x2={room.width} y2={room.length} {...props} />;
  };
  const openingGraphic = (wall: WallRecord, item: Opening) => {
    const line = planLineForOpening(room, wall, item);
    if (item.kind === "window")
      return (
        <g key={`${wall.id}-${item.id}`}>
          <line {...line} className="plan-opening window" />
          <title>
            {item.label}: {fmt(item.width)}&quot; wide
          </title>
        </g>
      );
    if (item.kind === "door") {
      const swing = planDoorSwing(room, wall, item),
        cross = (swing.latch.x - swing.hinge.x) * (swing.open.y - swing.hinge.y) - (swing.latch.y - swing.hinge.y) * (swing.open.x - swing.hinge.x);
      return (
        <g key={`${wall.id}-${item.id}`}>
          <line {...line} className="plan-opening door" />
          {swing.inward && (
            <>
              <path d={`M ${swing.latch.x} ${swing.latch.y} A ${swing.radius} ${swing.radius} 0 0 ${cross > 0 ? 1 : 0} ${swing.open.x} ${swing.open.y}`} className="plan-door-arc" />
              <line x1={swing.hinge.x} y1={swing.hinge.y} x2={swing.open.x} y2={swing.open.y} className="plan-door-leaf" />
            </>
          )}
          <title>
            {item.label}: {fmt(item.width)}&quot; · {item.swing === "out" ? "out-swing" : "in-swing"}
          </title>
        </g>
      );
    }
    const rect = planRectForFixedItem(room, wall, item);
    return (
      <g key={`${wall.id}-${item.id}`}>
        <rect {...rect} className="plan-fixed-item" />
        <text x={rect.x + rect.width / 2} y={rect.y + rect.height / 2 + 1} textAnchor="middle" className="plan-fixed-label">
          {fixedItemName(item.kind)}
        </text>
      </g>
    );
  };
  return (
    <section className="overhead-shell">
      <div className="overhead-heading">
        <div>
          <p className="eyebrow">True-scale plan view</p>
          <h2>{project.layoutMode === "single" ? "Main wall plan" : "Whole-room clearance"}</h2>
          <p>Exact depths are checked across every wall. Inward door swings and drawer-use clearances are included.</p>
        </div>
        <div className={shownConflicts.length ? "room-plan-status conflict" : "room-plan-status clear"}>
          {shownConflicts.length ? (
            <>
              <ShieldAlert />
              {shownConflicts.length} room {shownConflicts.length === 1 ? "conflict" : "conflicts"}
            </>
          ) : (
            <>
              <Check />
              {project.layoutMode === "single" ? "Single wall active" : "Room clear"}
            </>
          )}
        </div>
      </div>
      <div className="overhead-layout">
        <div className="plan-canvas">
          <svg className="overhead-svg" viewBox={`${-pad} ${-pad} ${room.width + pad * 2} ${room.length + pad * 2}`} aria-label={`Overhead plan of ${project.name}`}>
            <defs>
              <marker id="plan-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
                <path d="M0,0 L5,2.5 L0,5 z" className="plan-arrow-head" />
              </marker>
            </defs>
            <rect x="0" y="0" width={room.width} height={room.length} fill="#fbfcfc" stroke="#172a3a" strokeWidth="1" />
            {visibleWalls.flatMap((wall) =>
              wall.sections.map((section, index) => {
                const rect = planRectForSection(room, wall, section);
                return (
                  <g key={`${wall.id}-${section.id}`}>
                    <rect {...rect} className={`plan-section ${wall.id === activeWallId ? "active" : ""}`} />
                    {rect.width >= 8 && rect.height >= 8 && (
                      <text x={rect.x + rect.width / 2} y={rect.y + rect.height / 2 + 1} textAnchor="middle" className="plan-section-label">
                        {index + 1}
                      </text>
                    )}
                  </g>
                );
              }),
            )}
            {visibleWalls.flatMap((wall) => wall.openings.map((item) => openingGraphic(wall, item)))}
            {project.walls.map((wall) => (
              <g key={`line-${wall.id}`}>{wallLine(wall)}</g>
            ))}
            <g className="plan-origins">
              <line x1="3" y1={room.length - 5} x2="3" y2="9" markerEnd="url(#plan-arrow)" />
              <text x="6" y={room.length - 6}>
                A: 0&quot;
              </text>
              <line x1="5" y1="3" x2={Math.max(10, room.width - 9)} y2="3" markerEnd="url(#plan-arrow)" />
              <text x="5" y="8">
                B: 0&quot;
              </text>
              <line x1={room.width - 3} y1="5" x2={room.width - 3} y2={Math.max(10, room.length - 9)} markerEnd="url(#plan-arrow)" />
              <text x={room.width - 6} y="9" textAnchor="end">
                C: 0&quot;
              </text>
              <line x1={room.width - 5} y1={room.length - 3} x2="9" y2={room.length - 3} markerEnd="url(#plan-arrow)" />
              <text x={room.width - 5} y={room.length - 7} textAnchor="end">
                D: 0&quot;
              </text>
            </g>
            {shownConflicts.map((conflict) => {
              const { x, y } = conflict.point;
              return (
                <g key={conflict.id}>
                  <circle cx={x} cy={y} r="4" className="plan-conflict" />
                  <text x={x + 6} y={y - 5} className="plan-conflict-label">
                    CONFLICT
                  </text>
                </g>
              );
            })}
            <text x={room.width / 2} y="-7" textAnchor="middle" className="plan-wall-label">
              Wall B · back · {fmt(room.width)}&quot;
            </text>
            <text x={room.width / 2} y={room.length + 11} textAnchor="middle" className="plan-wall-label">
              Wall D · entry · {fmt(room.width)}&quot;
            </text>
            <text x="-8" y={room.length / 2} textAnchor="middle" transform={`rotate(-90 -8 ${room.length / 2})`} className="plan-wall-label">
              Wall A · left · {fmt(room.length)}&quot;
            </text>
            <text x={room.width + 10} y={room.length / 2} textAnchor="middle" transform={`rotate(90 ${room.width + 10} ${room.length / 2})`} className="plan-wall-label">
              Wall C · right · {fmt(room.length)}&quot;
            </text>
          </svg>
        </div>
        <aside className="corner-panel">
          <h3>{project.layoutMode === "single" ? "Fixed-item key" : "Room clearance review"}</h3>
          {project.layoutMode === "single" ? (
            <p>
              <Check />
              Only the main wall is included in this layout.
            </p>
          ) : shownConflicts.length ? (
            shownConflicts.map((conflict) => (
              <button type="button" key={conflict.id} onClick={() => onSelectWall(conflict.wallIds[0])}>
                <ShieldAlert />
                <span>
                  <strong>{conflict.type.replaceAll("-", " ")}</strong>
                  {conflict.message}
                </span>
              </button>
            ))
          ) : (
            <p>
              <Check />
              Sections, fixed items, door swings, drawers, and inside corners are clear.
            </p>
          )}
          {project.layoutMode === "walk-in" && <small>Touching edges are allowed. Conflicts are reported without moving authoritative geometry.</small>}
        </aside>
      </div>
    </section>
  );
}

const standardGroups: {
  title: string;
  items: { key: keyof ClosetStandards; label: string; help: string }[];
}[] = [
  {
    title: "Materials & spans",
    items: [
      {
        key: "shelfThickness",
        label: "Shelf thickness",
        help: "Default shelf material thickness",
      },
      {
        key: "sideThickness",
        label: "Panel thickness",
        help: "Default vertical side-panel and divider thickness",
      },
      {
        key: "maxUnsupported",
        label: "Max unsupported shelf",
        help: "Warn when a shelf span exceeds this width",
      },
    ],
  },
  {
    title: "Depth & clearances",
    items: [
      {
        key: "sectionDepth",
        label: "Section depth",
        help: "Default depth for every shelf in the section",
      },
      {
        key: "rodCenterlineSetback",
        label: "Rod CL from back",
        help: "Rod centerline distance from the back wall",
      },
      {
        key: "drawerSideClearance",
        label: "Drawer side gap",
        help: "Clearance on each side of a drawer",
      },
    ],
  },
  {
    title: "General shelves",
    items: [
      {
        key: "foldedFirstTop",
        label: "First shelf top AFF",
        help: "Starting shelf height for a shelf section",
      },
      {
        key: "foldedClear",
        label: "Clear shelf spacing",
        help: "Recommended clear opening between shelves",
      },
    ],
  },
  {
    title: "Shoe shelves",
    items: [
      {
        key: "shoeFirstTop",
        label: "First shoe shelf AFF",
        help: "Starting top height for shoe shelves",
      },
      {
        key: "shoeClear",
        label: "Clear shoe spacing",
        help: "Recommended clear opening between shoe shelves",
      },
    ],
  },
  {
    title: "Hanging",
    items: [
      {
        key: "rodToShelfBottom",
        label: "Rod below shelf bottom",
        help: "Vertical distance from rod bottom to shelf underside",
      },
      {
        key: "doubleLowShelfBottom",
        label: "Lower double-hang shelf bottom",
        help: "Shelf underside AFF; rod bottom is derived",
      },
      {
        key: "doubleHighShelfBottom",
        label: "Upper standard-wall shelf bottom",
        help: "Shelf underside AFF below 108-inch walls",
      },
      {
        key: "walkInHighShelfBottom",
        label: "Upper tall-wall shelf bottom",
        help: "Shelf underside AFF on 108-inch or taller walls",
      },
      {
        key: "longShelfBottom",
        label: "Long-hang shelf bottom",
        help: "Shelf underside AFF; rod bottom is derived",
      },
    ],
  },
];

function StandardsEditor({ standards, onChange }: { standards: ClosetStandards; onChange: (standards: ClosetStandards) => void }) {
  return (
    <section className="control-card standards-card">
      <div className="standards-heading">
        <div>
          <h2>Editable design standards</h2>
          <p>These values guide new presets and produce advisory warnings. Editing them never changes the current drawing.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onChange({ ...CLOSET })}>
          <RotateCcw />
          Restore Eigsti defaults
        </Button>
      </div>
      <div className="standards-groups">
        {standardGroups.map((group) => (
          <fieldset key={group.title}>
            <legend>{group.title}</legend>
            {group.items.map((item) => (
              <div className="standard-field" key={item.key}>
                <NumberField label={item.label} value={standards[item.key]} onChange={(value) => onChange({ ...standards, [item.key]: value })} />
                <p>{item.help}</p>
              </div>
            ))}
          </fieldset>
        ))}
      </div>
    </section>
  );
}

const capacityGroups: {
  title: string;
  items: {
    key: keyof CapacityAssumptions;
    label: string;
    help: string;
    step?: number;
  }[];
}[] = [
  {
    title: "Clothing",
    items: [
      {
        key: "garmentSpacing",
        label: "Everyday garment width",
        help: "Planning inches of rod per hanging item.",
      },
      {
        key: "longGarmentSpacing",
        label: "Long garment width",
        help: "Planning inches of rod per dress, coat, or robe.",
      },
      {
        key: "foldedStackWidth",
        label: "Folded stack width",
        help: "Planning shelf width for one folded stack.",
      },
    ],
  },
  {
    title: "Shoes, shelves & drawers",
    items: [
      {
        key: "shoePairWidth",
        label: "Shoe pair width",
        help: "Planning shelf width per pair of shoes.",
      },
      {
        key: "shoeShelvesPerSection",
        label: "Shoe shelves per section",
        help: "Usable shoe shelves assumed in one section.",
        step: 1,
      },
      {
        key: "foldedShelvesPerSection",
        label: "Folded shelves per section",
        help: "Usable folded-clothing shelves assumed in one section.",
        step: 1,
      },
      {
        key: "drawersPerSection",
        label: "Drawers per section",
        help: "Drawer count produced by the current drawer preset.",
        step: 1,
      },
    ],
  },
  {
    title: "Folded-clothing amounts",
    items: [
      {
        key: "foldedSmallStacks",
        label: "Small amount",
        help: "Estimated number of folded stacks.",
        step: 1,
      },
      {
        key: "foldedMediumStacks",
        label: "Medium amount",
        help: "Estimated number of folded stacks.",
        step: 1,
      },
      {
        key: "foldedLargeStacks",
        label: "Large amount",
        help: "Estimated number of folded stacks.",
        step: 1,
      },
    ],
  },
  {
    title: "Planning & section widths",
    items: [
      {
        key: "planningUtilization",
        label: "Usable capacity percent",
        help: "Reserve for breathing room and real-world variation.",
        step: 1,
      },
      {
        key: "minimumSectionWidth",
        label: "Minimum section width",
        help: "Smallest section the guided planner may propose.",
      },
      {
        key: "preferredSectionWidth",
        label: "Preferred section width",
        help: "Starting width used for drawer sections.",
      },
      {
        key: "maximumSectionWidth",
        label: "Maximum section width",
        help: "Largest unsupported section the planner may propose.",
      },
    ],
  },
];

function CapacityAssumptionsEditor({ assumptions, onChange }: { assumptions: CapacityAssumptions; onChange: (assumptions: CapacityAssumptions) => void }) {
  const warnings = capacityAssumptionWarnings(assumptions);
  return (
    <section className="control-card standards-card capacity-card">
      <div className="standards-heading">
        <div>
          <h2>Storage Capacity Assumptions</h2>
          <p>Editable planning estimates used to size suggested layouts. They never move an existing drawing.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onChange(normalizeCapacityAssumptions())}>
          <RotateCcw />
          Restore capacity defaults
        </Button>
      </div>
      {warnings.length > 0 && (
        <div className="guide-validation" role="status">
          {warnings.map((warning) => (
            <p key={warning}>
              <ShieldAlert />
              {warning}
            </p>
          ))}
        </div>
      )}
      <div className="standards-groups capacity-groups">
        {capacityGroups.map((group) => (
          <fieldset key={group.title}>
            <legend>{group.title}</legend>
            {group.items.map((item) => (
              <div className="standard-field" key={item.key}>
                <NumberField label={item.label} value={assumptions[item.key]} step={item.step || 0.25} onChange={(value) => onChange({ ...assumptions, [item.key]: value })} />
                <p>{item.help}</p>
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <p className="capacity-source-note">Starting values are conservative planning assumptions synthesized from the project&apos;s closet-capacity research. Adjust them as Eigsti field experience improves the model.</p>
    </section>
  );
}

function CapacityProof({ project }: { project: Project }) {
  if (project.brief.spaceType !== "closet")
    return (
      <section className="control-card capacity-proof">
        <h2>Room-type planning proof</h2>
        <p>Closet garment, shoe, and folded-clothing capacity calculations are hidden because this project is set to {project.brief.spaceType}. The selected room&apos;s shelf presets and exact wall geometry remain available.</p>
        <p className="capacity-proof-note">
          <ShieldAlert />
          Room-type-specific capacity assumptions for pantry, linen, and laundry spaces will remain separate from closet assumptions.
        </p>
      </section>
    );
  const requirements = capacityRequirements(project.brief, project.capacityAssumptions);
  const sections = project.walls.flatMap((wall) => wall.sections);
  const report = capacityReport(project.brief, sections, project.capacityAssumptions);
  const unused = project.walls.reduce((total, wall) => total + Math.max(0, wall.width - wall.sections.reduce((sum, section) => sum + section.width, 0)), 0);
  return (
    <section className="control-card capacity-proof">
      <h2>Whole-closet capacity proof</h2>
      <p>Customer needs are compared with the combined storage provided across all four walls.</p>
      {requirements.length === 0 ? (
        <p className="empty-note">No closet storage demand is currently entered.</p>
      ) : (
        <div className="schedule-wrap">
          <table>
            <thead>
              <tr>
                <th>Need</th>
                <th>Requested</th>
                <th>Calculation</th>
                <th>Est. wall width</th>
              </tr>
            </thead>
            <tbody>
              {requirements.map((item) => (
                <tr key={item.type}>
                  <td>{item.name}</td>
                  <td>
                    {fmt(item.requested)} {item.unit}
                  </td>
                  <td>{item.reason}</td>
                  <td>{fmt(item.requiredWidth)}&quot;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>All-wall result</h3>
      <div className="capacity-result-grid">
        {report.map((item: any) => (
          <div className={`capacity-result ${item.status}`} key={item.type}>
            <strong>{item.name}</strong>
            <span>
              {fmt(item.provided)} of {fmt(item.requested)} {item.unit}
            </span>
            <b>{item.status.replaceAll("-", " ")}</b>
          </div>
        ))}
      </div>
      {unused > 0 && <p className="capacity-unused">{fmt(unused)}&quot; of total wall length remains unassigned before corner-clearance review.</p>}
      <p className="capacity-proof-note">
        <ShieldAlert />
        Planning estimates only. Full-room clearance and final field dimensions require Eigsti review.
      </p>
    </section>
  );
}

function DesignGuideEditor({ guide, onChange }: { guide: DesignGuideSettings; onChange: (guide: DesignGuideSettings) => void }) {
  const warnings = designGuideWarnings(guide);
  const updateObject = (group: "foldedClear" | "shoeClear" | "pantryClear" | "workstation", key: string, value: number) =>
    onChange({
      ...guide,
      [group]: { ...guide[group], [key]: value },
    } as DesignGuideSettings);
  const updateArray = (group: "linenFourAff" | "linenFiveAff" | "pantryAff" | "pantryTallAff", index: number, value: number) =>
    onChange({
      ...guide,
      [group]: guide[group].map((current: number, itemIndex: number) => (itemIndex === index ? value : current)),
    } as DesignGuideSettings);
  const arrayEditor = (title: string, group: "linenFourAff" | "linenFiveAff" | "pantryAff" | "pantryTallAff", help: string) => (
    <fieldset>
      <legend>{title}</legend>
      <p className="fieldset-help">{help}</p>
      <div className="guide-aff-grid">
        {guide[group].map((value: number, index: number) => (
          <NumberField key={`${group}-${index}`} label={`Shelf ${index + 1} top AFF`} value={value} onChange={(next) => updateArray(group, index, next)} />
        ))}
      </div>
    </fieldset>
  );
  return (
    <section className="control-card standards-card guide-standards-card">
      <div className="standards-heading">
        <div>
          <h2>Editable Design Guide</h2>
          <p>These values control reference guidance, preset creation, and advisories. Existing drawing dimensions remain unchanged. Hanging and construction values remain in the standards editor above.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onChange(normalizeDesignGuide())}>
          <RotateCcw />
          Restore guide defaults
        </Button>
      </div>
      {warnings.length > 0 && (
        <div className="guide-validation" role="status">
          {warnings.map((warning) => (
            <p key={warning}>
              <ShieldAlert />
              {warning}
            </p>
          ))}
        </div>
      )}
      <div className="standards-groups guide-standards-groups">
        <fieldset>
          <legend>Folded clothing</legend>
          <NumberField label="Minimum clear" value={guide.foldedClear.min} onChange={(value) => updateObject("foldedClear", "min", value)} />
          <NumberField label="Preferred clear" value={guide.foldedClear.preferred} onChange={(value) => updateObject("foldedClear", "preferred", value)} />
          <NumberField label="Maximum clear" value={guide.foldedClear.max} onChange={(value) => updateObject("foldedClear", "max", value)} />
        </fieldset>
        <fieldset>
          <legend>Shoes</legend>
          <NumberField label="Minimum clear" value={guide.shoeClear.min} onChange={(value) => updateObject("shoeClear", "min", value)} />
          <NumberField label="Preferred clear" value={guide.shoeClear.preferred} onChange={(value) => updateObject("shoeClear", "preferred", value)} />
          <NumberField label="Maximum clear" value={guide.shoeClear.max} onChange={(value) => updateObject("shoeClear", "max", value)} />
          <NumberField label="Not recommended at or below" value={guide.shoeClear.notRecommended} onChange={(value) => updateObject("shoeClear", "notRecommended", value)} />
        </fieldset>
        {arrayEditor("Linen — 4 shelves", "linenFourAff", "Exact shelf-top AFF preset.")}
        {arrayEditor("Linen — 5 shelves", "linenFiveAff", "Exact shelf-top AFF preset.")}
        {arrayEditor("Pantry — standard wall", "pantryAff", "Exact shelf-top AFF preset below 108 inches.")}
        {arrayEditor("Pantry — 108-inch+ wall", "pantryTallAff", "Exact shelf-top AFF preset for walls 108 inches or taller.")}
        <fieldset>
          <legend>Pantry opening references</legend>
          <NumberField label="Small-item opening" value={guide.pantryClear.small} onChange={(value) => updateObject("pantryClear", "small", value)} />
          <NumberField label="Tall-item opening" value={guide.pantryClear.tall} onChange={(value) => updateObject("pantryClear", "tall", value)} />
        </fieldset>
        <fieldset>
          <legend>Workstation reference</legend>
          <NumberField label="Work surface AFF" value={guide.workstation.workSurfaceAff} onChange={(value) => updateObject("workstation", "workSurfaceAff", value)} />
          <NumberField label="Upper shelves begin AFF" value={guide.workstation.upperShelfStartAff} onChange={(value) => updateObject("workstation", "upperShelfStartAff", value)} />
        </fieldset>
      </div>
    </section>
  );
}

function DesignGuide({ standards, guide }: { standards: ClosetStandards; guide: DesignGuideSettings }) {
  const guideCards = [
    {
      title: "Adjustable shelving", tag: "Spacing guidance",
      rows: ["clothing", "pantry", "linen"].map(use => {
        const range = adjustableShelfRange({adjustableUse:use}, standards, guide);
        return [range.label, `${range.min}–${range.max}" clear`];
      }),
      note: "Choose the intended use in Section construction settings. Ranges include their endpoints; there is no fixed first-shelf height. Linen guidance comes from the clear gaps in the current linen presets. Changing guidance never moves shelves.",
    },
    {
      title: "Long hanging",
      tag: "Selectable preset",
      rows: [
        ["Shelf underside", `${fmt(standards.longShelfBottom)}\" AFF`],
        ["Rod bottom", `${fmt(standards.longShelfBottom - standards.rodToShelfBottom)}\" AFF`],
      ],
      note: "The rod is derived exactly below the shelf underside.",
    },
    {
      title: "Double hanging",
      tag: "Selectable preset",
      rows: [
        ["Standard shelf undersides", `${fmt(standards.doubleLowShelfBottom)}\" and ${fmt(standards.doubleHighShelfBottom)}\" AFF`],
        ["Standard rod bottoms", `${fmt(standards.doubleLowShelfBottom - standards.rodToShelfBottom)}\" and ${fmt(standards.doubleHighShelfBottom - standards.rodToShelfBottom)}\" AFF`],
        ['108" wall upper shelf', `${fmt(standards.walkInHighShelfBottom)}\" AFF`],
      ],
      note: "On a 108-inch or taller wall, the upper shelf uses the tall-wall standard.",
    },
    {
      title: "Folded clothes & storage",
      tag: "Guideline",
      rows: [
        ["Typical clear opening", `${guide.foldedClear.min}\"–${guide.foldedClear.max}\"`],
        ["Preferred guidance", `${fmt(guide.foldedClear.preferred)}\" clear`],
        ["Current preset default", `${fmt(standards.foldedClear)}\" clear`],
      ],
      note: "Clear opening is measured between shelf surfaces and includes shelf thickness in the next top-AFF calculation.",
    },
    {
      title: "Shoes & boots",
      tag: "Selectable preset",
      rows: [
        ["First shelf top", `${fmt(standards.shoeFirstTop)}\" AFF`],
        ["Typical clear opening", `${guide.shoeClear.min}\"–${guide.shoeClear.max}\"`],
        ["Preferred guidance", `${fmt(guide.shoeClear.preferred)}\" clear`],
        ["Current preset default", `${fmt(standards.shoeClear)}\" clear`],
      ],
      note: `${guide.shoeClear.notRecommended}\" spacing is not recommended because deeper shelves make shoes difficult to see and reach. Allow extra height for boots. Slanted shoe shelving requires a separate purchased system.`,
    },
    {
      title: "Linen — 4 shelves",
      tag: "Selectable preset",
      rows: [
        ["Exact shelf-top AFF", guide.linenFourAff.map((value) => `${value}\"`).join(" · ")],
        [
          "Shelf-top steps",
          guide.linenFourAff
            .slice(1)
            .map((value, index) => `${fmt(value - guide.linenFourAff[index])}\"`)
            .join(" · "),
        ],
      ],
      note: "Selecting Linen — 4 shelves creates these exact editable shelf heights.",
    },
    {
      title: "Linen — 5 shelves",
      tag: "Selectable preset",
      rows: [
        ["Exact shelf-top AFF", guide.linenFiveAff.map((value) => `${value}\"`).join(" · ")],
        [
          "Shelf-top steps",
          guide.linenFiveAff
            .slice(1)
            .map((value, index) => `${fmt(value - guide.linenFiveAff[index])}\"`)
            .join(" · "),
        ],
      ],
      note: "Selecting Linen — 5 shelves creates these exact editable shelf heights.",
    },
    {
      title: "Pantry",
      tag: "Selectable preset",
      rows: [
        ['96" wall shelf tops', guide.pantryAff.map((value) => `${value}\"`).join(" · ")],
        ['108"+ wall shelf tops', guide.pantryTallAff.map((value) => `${value}\"`).join(" · ")],
        ["Typical openings", `${guide.pantryClear.tall}\" tall items · ${guide.pantryClear.small}\" small items`],
      ],
      note: `The first shelf begins at ${fmt(guide.pantryAff[0])} inches AFF, leaving usable floor storage below.`,
    },
    {
      title: "Workstation",
      tag: "Reference",
      rows: [
        ["Work surface", `${guide.workstation.workSurfaceAff}\" AFF`],
        ["Upper shelves begin", `${guide.workstation.upperShelfStartAff}\" AFF`],
      ],
      note: "Upper shelves are normally shallower, with one shelf below the work surface when useful.",
    },
    {
      title: "Shelf support",
      tag: "Construction rule",
      rows: [
        ["Maximum unsupported span", `${fmt(standards.maxUnsupported)}\"`],
        ["Wider span", "Add a bracket or divider"],
      ],
      note: "A wider shelf may be designed only as a documented exception. The drawing stays unchanged and carries an advisory until support is resolved.",
    },
  ];
  return (
    <section className="design-guide">
      <header className="guide-intro">
        <div>
          <p className="eyebrow">Eigsti starting standards</p>
          <h2>Design Guide</h2>
          <p>Use these dimensions to begin a design. Presets create exact, editable geometry; later changes are allowed and are reported as advisories rather than moved automatically.</p>
        </div>
        <div className="guide-key">
          <strong>Dimension references</strong>
          <span>
            <b>AFF</b> = above finished floor
          </span>
          <span>
            <b>Clear</b> = open space between shelf surfaces
          </span>
        </div>
      </header>
      <div className="guide-grid">
        {guideCards.map((card) => (
          <article className="guide-card" key={card.title}>
            <div className="guide-card-heading">
              <h3>{card.title}</h3>
              <span>{card.tag}</span>
            </div>
            <dl>
              {card.rows.map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p>{card.note}</p>
          </article>
        ))}
      </div>
      <aside className="guide-rule">
        <ShieldAlert />
        <div>
          <strong>Standards guide; dimensions control.</strong>
          <p>Selecting a preset writes exact shelf or rod records once. Editing a standard or opening this guide never changes the current wall.</p>
        </div>
      </aside>
    </section>
  );
}

function SupportTakeoff({wall,standards=CLOSET}: {wall:Wall;standards?:ClosetStandards}) {
 const hardware=supportHardwareForWall(wall,standards);
 const kinds=["shelf bracket","shelf / rod bracket","rod bracket","rail","adjustable bracket","cleat"];
 return <section className="support-takeoff"><h3>Support hardware required</h3><p>H labels on the elevation identify the individual pieces in the component schedule. Maximum unsupported span: 32″. Existing dividers count only where they reach the supported member.</p><dl>{kinds.map(kind=><div key={kind}><dt>{kind}</dt><dd>{hardware.filter((h:any)=>h.kind===kind).length}</dd></div>)}</dl><p>Cleats: ¾″ thick × 1¾″ tall × shelf depth. Rail coverage and bracket symbols are schematic; select compatible load-rated hardware and fixing details before construction.</p></section>;
}

function componentRows(wall: Wall, standards: ClosetStandards = CLOSET) {
  return placeSections(wall.sections).flatMap((section: any, sectionIndex: number) =>
    resolveComponents(section.components).map((item: any, index: number) => {
      const prefix = `S${sectionIndex + 1}.${index + 1}`;
      if (item.kind === "shelf")
        return {
          id: item.id,
          ref: prefix,
          section: section.label,
          item: "Shelf",
          horizontal: `${fmt(section.x)}\"–${fmt(section.end)}\" from wall left`,
          vertical: item.placement === "bottom" ? `Bottom ${fmt(item.bottomAff)}\" AFF` : `Top ${fmt(item.topAff)}\" AFF`,
          size: `${fmt(section.width)}\" W × ${fmt(section.depth)}\" D × ${fmt(item.thickness)}\" T`,
        };
      if (item.kind === "rod")
        return {
          id: item.id,
          ref: prefix,
          section: section.label,
          item: "Rod",
          horizontal: `${fmt(section.x)}\"–${fmt(section.end)}\" from wall left`,
          vertical: `Bottom ${fmt(item.bottomAff)}\" AFF`,
          size: `${fmt(section.width)}\" span · CL ${fmt(section.rodSetback)}\" from back`,
        };
      if (item.kind === "drawer") {
        const drawer = drawerGeometry(section);
        return {
          id: item.id,
          ref: prefix,
          section: section.label,
          item: "Drawer",
          horizontal: `${fmt(drawer.x)}\"–${fmt(drawer.x + drawer.width)}\" from wall left`,
          vertical: `${fmt(item.bottomAff)}\"–${fmt(item.topAff)}\" AFF`,
          size: `${fmt(drawer.width)}\" W × ${fmt(item.topAff - item.bottomAff)}\" H · ${fmt(drawer.clearance)}\" side gaps`,
        };
      }
      return {
        id: item.id,
        ref: prefix,
        section: section.label,
        item: "Divider",
        horizontal: `${fmt(section.x + item.x)}\" from wall left`,
        vertical: `${fmt(item.bottomAff)}\"–${fmt(item.topAff)}\" AFF`,
        size: `${fmt(item.thickness)}\" T × ${fmt(item.topAff - item.bottomAff)}\" H`,
      };
    }),
  ).concat(supportHardwareForWall(wall,standards).map((h:any,index:number)=>({id:h.id,ref:`H${index+1}`,section:h.sectionLabel,item:h.kind,horizontal:`${fmt(h.x)}" from wall left`,vertical:`${fmt(h.bottom)}"–${fmt(h.bottom+h.height)}" AFF`,size:h.kind === "cleat"?`¾" × 1¾" × ${fmt(h.depth)}" shelf depth`:h.kind === "rail"?`${fmt(h.height)}" coverage; hardware to verify`:"1 required; hardware to verify"})));
}

function verticalDimensionPoints(wall: Wall) {
  return dimensionChain([0, wall.height, ...verticalPanelsForWall(wall).map((panel: any) => panel.height), ...wall.openings.flatMap((opening) => [opening.bottom, opening.bottom + opening.height]), ...wall.sections.flatMap((section) => resolveComponents(section.components).flatMap((item: any) => (item.kind === "rod" ? [item.bottomAff] : item.kind === "shelf" ? [item.placement === "bottom" ? item.bottomAff : item.topAff] : [item.bottomAff, item.topAff])))]).points;
}

function SectionProfile({ section }: { section: Section }) {
  const hasRod = resolveComponents(section.components).some((component: any) => component.kind === "rod");
  const topUnderside = sectionTopShelfUnderside(section);
  const viewWidth = Math.max(section.depth + 8, 26);
  return (
    <section className="profile-card">
      <div>
        <h3>Section {section.label} — side profile</h3>
        <p>
          Every shelf is {fmt(section.depth)}&quot; deep. {section.type === "adjustable" ? "Back-wall rails support the adjustable brackets." : section.supportStyle === "wall-cleats" ? "Wall-end cleats replace side boards where eligible; see the elevation and support schedule." : `Vertical panels stop at ${fmt(topUnderside)}″ AFF.`}
        </p>
      </div>
      <svg className="profile-svg" viewBox={`-3 -3 ${viewWidth} 19`} aria-label={`True-scale side profile for ${section.label}`} xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="0" x2="0" y2="12" stroke="#172a3a" strokeWidth=".45" />
        <text x="0" y="14.5" textAnchor="middle" fontSize="2.2">
          back wall
        </text>
        <rect x="0" y="2" width={section.depth} height=".75" fill="#fff" stroke="#172a3a" strokeWidth=".2" />
        <line x1="0" y1="5" x2={section.depth} y2="5" stroke="#172a3a" strokeWidth=".2" />
        <line x1="0" y1="4" x2="0" y2="6" stroke="#172a3a" strokeWidth=".2" />
        <line x1={section.depth} y1="4" x2={section.depth} y2="6" stroke="#172a3a" strokeWidth=".2" />
        <text x={section.depth / 2} y="7.5" textAnchor="middle" fontSize="2.3">
          {fmt(section.depth)}&quot; shelf depth
        </text>
        {hasRod && (
          <>
            <circle cx={section.rodSetback} cy="10.5" r=".55" fill="#4d5960" />
            <line x1="0" y1="9" x2={section.rodSetback} y2="9" stroke="#4d5960" strokeDasharray=".7 .45" strokeWidth=".18" />
            <text x={section.rodSetback / 2} y="8.3" textAnchor="middle" fontSize="2.05">
              {fmt(section.rodSetback)}&quot; to rod CL
            </text>
          </>
        )}
      </svg>
    </section>
  );
}

function Elevation({ wall, standards = CLOSET, guide = initialGuide, build = false, svgRef, activeSectionId, focusedSectionId, showSpacing = false, spaceType }: { spaceType?: string; wall: Wall; standards?: ClosetStandards; guide?: DesignGuideSettings; build?: boolean; svgRef?: React.Ref<SVGSVGElement>; activeSectionId?: string; focusedSectionId?: string | null; showSpacing?: boolean }) {
  const placed = placeSections(wall.sections);
  const panels = verticalPanelsForWall(wall);
  const ordinatePoints = verticalDimensionPoints(wall);
  return (
    <svg ref={svgRef} className={`elevation ${build ? "build-elevation" : ""}`} viewBox={`-25 -10 ${wall.width + (build ? 82 : 43)} ${wall.height + 36}`} aria-label={build ? "Dimensioned true-scale build elevation" : "True-scale wall elevation"} xmlns="http://www.w3.org/2000/svg">
      {build && (
        <>
          <title>Dimensioned single-wall build elevation</title>
          <desc>Drawing coordinates and dimensions use decimal inches. Finished floor is zero inches AFF.</desc>
        </>
      )}
      <rect x="0" y="0" width={wall.width} height={wall.height} fill="#fff" stroke="#172a3a" strokeWidth=".6" />
      {placed.map((section: any) => (
        <g className={focusedSectionId ? (section.id === focusedSectionId ? "elevation-section focused" : "elevation-section dimmed") : "elevation-section"} key={section.id}>
          <rect x={section.x} y="0" width={section.width} height={wall.height} fill={build ? "#fff" : colors[section.type as SectionType]} fillOpacity={build ? "1" : ".62"} stroke={build ? "#111" : "#60717d"} strokeWidth=".25" />
          {resolveComponents(section.components).map((item: any, i: number) => {
            if (item.kind === "rod")
              return (
                <g key={item.id}>
                  <line x1={section.x} y1={affToY(item.bottomAff, wall.height)} x2={section.end} y2={affToY(item.bottomAff, wall.height)} stroke="#4d5960" strokeWidth=".7" />
                  <text x={section.x + section.width / 2} y={affToY(item.bottomAff, wall.height) + 3.2} textAnchor="middle" fontSize="2.5">
                    rod bottom {fmt(item.bottomAff)}&quot; AFF
                  </text>
                </g>
              );
            if (item.kind === "shelf") {
              const shelfY = affToY(item.topAff, wall.height),
                labelAff = item.placement === "bottom" ? item.bottomAff : item.topAff;
              return (
                <g key={item.id}>
                  <rect x={section.x} y={shelfY} width={section.width} height={item.thickness} fill="#fff" stroke="#172a3a" strokeWidth=".22" />
                  <text className="shelf-aff-label" x={section.end - 1} y={Math.max(2.4, shelfY - 1)} textAnchor="end" fontSize="2.25" fill="#172a3a" stroke="#fff" strokeWidth=".7" paintOrder="stroke">
                    {item.placement === "bottom" ? "bottom " : ""}
                    {fmt(labelAff)}&quot; AFF
                  </text>
                </g>
              );
            }
            if (item.kind === "drawer") {
              const drawer = drawerGeometry(section);
              return <rect key={item.id} x={drawer.x} y={affToY(item.topAff, wall.height)} width={Math.max(0.1, drawer.width)} height={item.topAff - item.bottomAff} fill="#f9f7f2" stroke="#172a3a" strokeWidth=".25" />;
            }
            return <rect key={item.id} x={section.x + item.x} y={affToY(item.topAff, wall.height)} width={item.thickness} height={item.topAff - item.bottomAff} fill="#d8dde0" stroke="#172a3a" strokeWidth=".24" />;
          })}
          <text className="section-elevation-label" x={section.x + section.width / 2} y="-3" textAnchor="middle" fontSize="2.7">
            {section.label}
          </text>
        </g>
      ))}
      {showSpacing &&
        placed
          .filter((section: any) => section.id === activeSectionId)
          .flatMap((section: any) =>
            sectionVerticalDimensions(sectionForRoomReview(section, spaceType), wall.height, standards, guide).map((detail: any, index: number) => {
              const leftLane = index % 2 === 0,
                x = leftLane ? section.x + Math.min(3, section.width * 0.18) : section.end - Math.min(3, section.width * 0.18),
                topY = affToY(detail.endAff, wall.height),
                bottomY = affToY(detail.startAff, wall.height),
                middle = (topY + bottomY) / 2,
                showLabel = Math.abs(detail.endAff - detail.startAff) >= 3 && section.width >= 12;
              return (
                <g className={`spacing-overlay ${detail.status}`} key={`spacing-${section.id}-${detail.id}`}>
                  <title>{detail.label}</title>
                  <line x1={x} y1={topY} x2={x} y2={bottomY} />
                  <line x1={x - 1} y1={topY} x2={x + 1} y2={topY} />
                  <line x1={x - 1} y1={bottomY} x2={x + 1} y2={bottomY} />
                  {showLabel && (
                    <text x={leftLane ? x + 1.5 : x - 1.5} y={middle + 0.8} textAnchor={leftLane ? "start" : "end"}>
                      {detail.label}
                    </text>
                  )}
                </g>
              );
            }),
          )}
      {panels
        .filter((panel: any) => panel.height > 0)
        .map((panel: any) => (
          <g className="vertical-side-panel" key={panel.id}>
            <rect x={panel.x} y={affToY(panel.height, wall.height)} width={panel.thickness} height={panel.height} fill="#c8d0d4" fillOpacity=".82" stroke="#172a3a" strokeWidth=".22" />
            <title>{`Vertical panel at ${fmt(panel.boundary)}\" from wall left; ${fmt(panel.height)}\" high × ${fmt(panel.depth)}\" deep × ${fmt(panel.thickness)}\" thick`}</title>
          </g>
        ))}
      {wall.openings.map((o, index) => (
        <g key={o.id} className={`fixed-condition ${o.kind}`}>
          <rect x={o.x} y={affToY(o.bottom + o.height, wall.height)} width={o.width} height={o.height} fill={build ? "#fff" : o.kind === "door" ? "#fff4e5" : "#e7f4f8"} fillOpacity=".9" stroke={build ? "#111" : o.kind === "door" ? "#9a5b18" : "#23657c"} strokeWidth=".65" strokeDasharray={o.kind === "window" ? "1.5 1" : "none"} />
          <text x={o.x + o.width / 2} y={affToY(o.bottom + o.height / 2, wall.height) - 1.5} textAnchor="middle" fontSize="2.7" fontWeight="700" fill={build ? "#111" : o.kind === "door" ? "#7b4714" : "#174e63"}>
            {o.label || `${o.kind === "door" ? "Door" : "Window"} ${index + 1}`}
          </text>
          <text x={o.x + o.width / 2} y={affToY(o.bottom + o.height / 2, wall.height) + 2} textAnchor="middle" fontSize="2.15" fill="#33444e">
            {fmt(o.width)}&quot; W × {fmt(o.height)}&quot; H
          </text>
          <text x={o.x + o.width / 2} y={affToY(o.bottom + o.height / 2, wall.height) + 5} textAnchor="middle" fontSize="2.15" fill="#33444e">
            L {fmt(o.x)}&quot; · B {fmt(o.bottom)}&quot; AFF
          </text>
        </g>
      ))}
      {supportHardwareForWall(wall,standards).map((h:any,i:number)=><g key={h.id}><title>{`H${i+1}: ${h.kind} at ${fmt(h.x)} inches from left, ${fmt(h.bottom+h.height)} inches AFF`}</title><rect x={h.kind==="cleat"?h.x:h.x-h.width/2} y={affToY(h.bottom+h.height,wall.height)} width={h.width} height={h.height} fill={h.kind==="cleat"?"#b58b4a":"#536877"}/><text x={h.x+1} y={affToY(h.bottom,wall.height)+2.5} fontSize="2" fill="#172a3a">H{i+1}</text></g>)}
      {Array.from({ length: Math.floor(wall.height) + 1 }, (_, i) => i).map((i) => (
        <g key={i}>
          <line x1="-8" y1={affToY(i, wall.height)} x2={i % 12 === 0 ? -4.3 : i % 6 === 0 ? -5.2 : -6.4} y2={affToY(i, wall.height)} stroke="#44515a" strokeWidth=".14" />
          {i % 12 === 0 && (
            <text x="-10" y={affToY(i, wall.height) + 1} textAnchor="end" fontSize="2.6">
              {i}
            </text>
          )}
        </g>
      ))}
      <text x="-8" y="-3" textAnchor="middle" fontSize="2.6">
        1&quot; ticks
      </text>
      {placed.map((s: any) => (
        <g key={`d-${s.id}`}>
          <line x1={s.x} y1={wall.height + 7} x2={s.end} y2={wall.height + 7} stroke="#172a3a" strokeWidth=".25" />
          <line x1={s.x} y1={wall.height + 5} x2={s.x} y2={wall.height + 9} stroke="#172a3a" strokeWidth=".25" />
          <line x1={s.end} y1={wall.height + 5} x2={s.end} y2={wall.height + 9} stroke="#172a3a" strokeWidth=".25" />
          <text x={s.x + s.width / 2} y={wall.height + 12} textAnchor="middle" fontSize="2.8">
            {fmt(s.width)}&quot;
          </text>
        </g>
      ))}
      <line x1="0" y1={wall.height + 18} x2={wall.width} y2={wall.height + 18} stroke="#172a3a" strokeWidth=".32" />
      <text x={wall.width / 2} y={wall.height + 23} textAnchor="middle" fontSize="3.2">
        {fmt(wall.width)}&quot; OVERALL
      </text>
      {build && (
        <g className="ordinate-chain">
          {ordinatePoints.map((aff: number) => (
            <g key={`aff-${aff}`}>
              <line x1={wall.width} y1={affToY(aff, wall.height)} x2={wall.width + 8} y2={affToY(aff, wall.height)} stroke="#111" strokeWidth=".18" />
              <circle cx={wall.width + 10} cy={affToY(aff, wall.height)} r=".65" fill="#111" />
              <text x={wall.width + 12} y={affToY(aff, wall.height) + 0.85} fontSize="2.35">
                {fmt(aff)}&quot; AFF
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

function BuildSheet({ project, ready, wallAudit, componentAudits, openingAudit, standardWarnings, approvalLabel = "Not Approved for Construction" }: { project: Project; ready: boolean; wallAudit: any; componentAudits: any[]; openingAudit: any; standardWarnings: any[]; approvalLabel?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const rows = componentRows(project.wall,project.standards);
  const panels = verticalPanelsForWall(project.wall);
  const failures = [...wallAudit.checks, ...componentAudits.flatMap((a) => a.checks), ...openingAudit.checks].filter((check: any) => !check.pass);
  const exportSvg = () => {
    if (!svgRef.current) return;
    const source = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${source}`], { type: "image/svg+xml" }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-elevation.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="build-sheet">
      <p className="construction-stamp">{approvalLabel}</p>
      <div className="build-sheet-toolbar">
        <div>
          <h2>
            {project.wall.name} — {project.wall.side} wall carpenter build sheet
          </h2>
          <p>Switch walls above to review or export each authoritative elevation</p>
        </div>
        <div>
          <Button variant="outline" onClick={exportSvg}>
            <FileDown />
            Export SVG
          </Button>
          <Button onClick={(event) => printElement(event.currentTarget.closest(".build-sheet"), `${project.name} — ${project.wall.name}`)}>
            <Printer />
            Print / Save PDF
          </Button>
          <Button variant="outline" onClick={(event) => downloadPrintFile(event.currentTarget.closest(".build-sheet"), `${project.name} — ${project.wall.name}`, `${project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${project.wall.id}-print.html`)}>
            <Download />
            Download print file
          </Button>
        </div>
      </div>
      <article className="sheet-page">
        <header className="sheet-title">
          <div>
            <p>Eigsti Construction</p>
            <h2>{project.name}</h2>
          </div>
          <dl>
            <div>
              <dt>Wall</dt>
              <dd>
                {fmt(project.wall.width)}&quot; W × {fmt(project.wall.height)}
                &quot; H
              </dd>
            </div>
            <div>
              <dt>Measurement</dt>
              <dd>{project.measurementStatus}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd className={ready ? "sheet-ready" : "sheet-blocked"}>{ready ? "APPROVAL ELIGIBLE" : "NOT APPROVED TO BUILD"}</dd>
            </div>
          </dl>
        </header>
        <div className="sheet-drawing">
          <Elevation spaceType={project.brief.spaceType} wall={project.wall} standards={project.standards} guide={project.designGuide} build svgRef={svgRef} />
          <SupportTakeoff wall={project.wall} standards={project.standards}/>
        </div>
        <section className="sheet-section">
          <h3>Dimension schedule</h3>
          <div className="schedule-wrap">
            <table className="schedule">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Section</th>
                  <th>Component</th>
                  <th>Horizontal location</th>
                  <th>Vertical location</th>
                  <th>Size</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.ref}-${row.id}`}>
                    <td>{row.ref}</td>
                    <td>{row.section}</td>
                    <td>{row.item}</td>
                    <td>{row.horizontal}</td>
                    <td>{row.vertical}</td>
                    <td>{row.size}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="sheet-section">
          <h3>Section depth and panel schedule</h3>
          <div className="schedule-wrap">
            <table className="schedule">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Section</th>
                  <th>From wall left</th>
                  <th>Width</th>
                  <th>Shelf depth</th>
                  <th>Top shelf underside</th>
                  <th>Rod CL from back</th>
                  <th>Drawer width</th>
                </tr>
              </thead>
              <tbody>
                {placeSections(project.wall.sections).map((section: any, index: number) => {
                  const drawer = drawerGeometry(section),
                    hasRod = resolveComponents(section.components).some((component: any) => component.kind === "rod"),
                    hasDrawer = resolveComponents(section.components).some((component: any) => component.kind === "drawer");
                  return (
                    <tr key={section.id}>
                      <td>S{index + 1}</td>
                      <td>{section.label}</td>
                      <td>{fmt(section.x)}&quot;</td>
                      <td>{fmt(section.width)}&quot;</td>
                      <td>{fmt(section.depth)}&quot;</td>
                      <td>{fmt(sectionTopShelfUnderside(section))}&quot; AFF</td>
                      <td>{hasRod ? `${fmt(section.rodSetback)}\"` : `—`}</td>
                      <td>{hasDrawer ? `${fmt(drawer.width)}\"` : `—`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <table className="schedule panel-schedule">
            <thead>
              <tr>
                <th>Panel</th>
                <th>Boundary from wall left</th>
                <th>Height to shelf underside</th>
                <th>Depth</th>
                <th>Thickness</th>
              </tr>
            </thead>
            <tbody>
              {panels
                .filter((panel: any) => panel.height > 0)
                .map((panel: any) => (
                  <tr key={panel.id}>
                    <td>{panel.id.replace("panel-", "P")}</td>
                    <td>{fmt(panel.boundary)}&quot;</td>
                    <td>{fmt(panel.height)}&quot; AFF</td>
                    <td>{fmt(panel.depth)}&quot;</td>
                    <td>{fmt(panel.thickness)}&quot;</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
        {project.wall.openings.length > 0 && (
          <section className="sheet-section">
            <h3>Door and window schedule</h3>
            <div className="schedule-wrap">
              <table className="schedule">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Type</th>
                    <th>Name</th>
                    <th>From left corner</th>
                    <th>Bottom AFF</th>
                    <th>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {project.wall.openings.map((opening, index) => (
                    <tr key={opening.id}>
                      <td>O{index + 1}</td>
                      <td className="capitalize">{opening.kind}</td>
                      <td>{opening.label}</td>
                      <td>{fmt(opening.x)}&quot;</td>
                      <td>{fmt(opening.bottom)}&quot;</td>
                      <td>
                        {fmt(opening.width)}&quot; W × {fmt(opening.height)}
                        &quot; H
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <div className="sheet-notes">
          <section>
            <h3>Drawing rules</h3>
            <ul>
              <li>Written dimensions govern; do not scale from a screen or print.</li>
              <li>All vertical dimensions are above finished floor (AFF).</li>
              <li>Section depth governs every shelf depth within that section.</li>
              <li>Side panels terminate at the highest supported shelf underside; shared panels use the taller adjoining height.</li>
              <li>Rod depth is measured from the back wall to the rod centerline.</li>
              <li>Drawer width is section opening width minus the two recorded side clearances.</li>
              <li>Hanging shelves are dimensioned to the shelf underside; rods are dimensioned to the rod bottom.</li>
              <li>Rod bottom is {fmt(project.standards.rodToShelfBottom)}&quot; below the standard shelf underside.</li>
              <li>Shelf and divider thickness is shown per component; current standard is {fmt(project.standards.shelfThickness)}&quot;.</li>
              <li>Standard deviations are advisory and do not alter drawn dimensions.</li>
              <li>Verify field dimensions before fabrication.</li>
            </ul>
          </section>
          <section>
            <h3>Audit / verification</h3>
            {failures.length ? (
              failures.map((check: any) => (
                <p className="sheet-warning" key={check.id}>
                  ⚠ {check.message}
                </p>
              ))
            ) : (
              <p className="sheet-ok">✓ Geometry audits pass.</p>
            )}
            {project.measurementStatus !== "Field verified by Eigsti" && <p className="sheet-warning">⚠ Field verification by Eigsti is required.</p>}
            {standardWarnings.length > 0 && (
              <>
                <h3>Out of standard — advisory</h3>
                {standardWarnings.map((warning: any) => (
                  <p className="sheet-advisory" key={warning.id}>
                    △ {warning.message}
                  </p>
                ))}
              </>
            )}
          </section>
        </div>
      </article>
    </section>
  );
}

function ProjectDetails({ project, onChange }: { project: LocalJob; onChange: (patch: Partial<LocalJob>) => void }) {
  const updateCustomer = (key: keyof LocalJob["customer"], value: string) => onChange({ customer: { ...project.customer, [key]: value } });
  const summary = [project.customer.name || "Customer not entered", project.projectNumber && `Job ${project.projectNumber}`, project.status].filter(Boolean).join(" · ");
  return (
    <details className="project-details">
      <summary className="project-details-heading">
        <div>
          <p className="eyebrow">Customer &amp; job information</p>
          <h2>{project.name}</h2>
          <small>{summary}</small>
        </div>
        <span>Edit details</span>
      </summary>
      <div className="project-details-grid">
        <label>
          <span>Customer name</span>
          <input value={project.customer.name} onChange={(e) => updateCustomer("name", e.target.value)} />
        </label>
        <label>
          <span>Project number</span>
          <input value={project.projectNumber} onChange={(e) => onChange({ projectNumber: e.target.value })} />
        </label>
        <label className="wide">
          <span>Project address</span>
          <input value={project.customer.address} onChange={(e) => updateCustomer("address", e.target.value)} />
        </label>
        <label>
          <span>Phone</span>
          <input value={project.customer.phone} onChange={(e) => updateCustomer("phone", e.target.value)} />
        </label>
        <label>
          <span>Email</span>
          <input type="email" value={project.customer.email} onChange={(e) => updateCustomer("email", e.target.value)} />
        </label>
        <label>
          <span>Designer / estimator</span>
          <input value={project.designer} onChange={(e) => onChange({ designer: e.target.value })} />
        </label>
        <label>
          <span>Project status</span>
          <output>{project.status}</output>
        </label>
        <label className="full">
          <span>Project notes</span>
          <textarea value={project.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Scope, customer preferences, site conditions, or follow-up items…" />
        </label>
      </div>
    </details>
  );
}

function PackagePlan({ room }: { room: Project }) {
  const pad = 18,
    visibleWalls = room.layoutMode === "single" ? room.walls.filter((wall) => wall.id === "wall-b") : room.walls;
  return (
    <svg className="package-plan-svg" viewBox={`${-pad} ${-pad} ${room.room.width + pad * 2} ${room.room.length + pad * 2}`} aria-label={`True-scale plan for ${room.name}`}>
      <rect x="0" y="0" width={room.room.width} height={room.room.length} fill="#fff" stroke="#172a3a" strokeWidth="1" />
      {visibleWalls.flatMap((wall) =>
        wall.sections.map((section, index) => {
          const rect = planRectForSection(room.room, wall, section);
          return (
            <g key={`${wall.id}-${section.id}`}>
              <rect {...rect} className="package-plan-section" />
              <text x={rect.x + rect.width / 2} y={rect.y + rect.height / 2 + 1} textAnchor="middle">
                {wall.name.replace("Wall ", "")}
                {index + 1}
              </text>
            </g>
          );
        }),
      )}
      {visibleWalls.flatMap((wall) =>
        wall.openings.map((item) => {
          if (item.kind === "door" || item.kind === "window") {
            const line = planLineForOpening(room.room, wall, item);
            return <line key={`${wall.id}-${item.id}`} {...line} className={`package-plan-opening ${item.kind}`} />;
          }
          const rect = planRectForFixedItem(room.room, wall, item);
          return <rect key={`${wall.id}-${item.id}`} {...rect} className="package-plan-fixed" />;
        }),
      )}
      <text x={room.room.width / 2} y="-6" textAnchor="middle">
        Wall B · {fmt(room.room.width)}&quot;
      </text>
      <text x={room.room.width / 2} y={room.room.length + 10} textAnchor="middle">
        Wall D · {fmt(room.room.width)}&quot;
      </text>
      <text x="-7" y={room.room.length / 2} textAnchor="middle" transform={`rotate(-90 -7 ${room.room.length / 2})`}>
        Wall A · {fmt(room.room.length)}&quot;
      </text>
      <text x={room.room.width + 8} y={room.room.length / 2} textAnchor="middle" transform={`rotate(90 ${room.room.width + 8} ${room.room.length / 2})`}>
        Wall C · {fmt(room.room.length)}&quot;
      </text>
    </svg>
  );
}

function CustomerReview({ job, room, onEdit, onPrepare }: { job: LocalJob; room: Project; onEdit: (tab: string) => void; onPrepare: () => void }) {
  const audit = useMemo(() => auditRoomProject(room), [room]);
  const visibleWalls = room.layoutMode === "single" ? room.walls.filter((wall) => wall.id === "wall-b") : room.walls;
  const sections = visibleWalls.flatMap((wall) => wall.sections);
  const fixedItems = visibleWalls.flatMap((wall) => wall.openings);
  const capacity = room.brief.spaceType === "closet" ? capacityReport(room.brief, sections, room.capacityAssumptions) : [];
  const needsRoom = audit.dimensionChecks.some((item: any) => !item.pass),
    needsLayout = !audit.geometryPass,
    needsMeasure = room.measurementStatus !== "Field verified by Eigsti";
  return (
    <section className="customer-review">
      <header>
        <div>
          <p className="eyebrow">Review your planning request</p>
          <h2>
            {job.customer.name ? `${job.customer.name} — ` : ""}
            {room.name}
          </h2>
          <p>Check the information below. Eigsti Construction will confirm measurements and construction details before anything is built.</p>
        </div>
        <span className={needsRoom || needsLayout ? "customer-status needs-info" : "customer-status ready"}>{needsRoom || needsLayout ? "Needs a little more information" : "Ready for Eigsti review"}</span>
      </header>
      <div className="customer-review-grid">
        <article>
          <h3>Room information</h3>
          <p>
            <strong>
              {fmt(room.room.width)}&quot; wide × {fmt(room.room.length)}&quot; long × {fmt(room.room.height)}&quot; high
            </strong>
          </p>
          <p>
            {room.layoutMode === "single" ? "One main design wall" : "Four-wall walk-in plan"} · {room.brief.spaceType}
          </p>
          {needsRoom && <p className="customer-help">Please enter a width, length, and height greater than zero.</p>}
          <Button size="sm" variant="outline" onClick={() => onEdit("info")}>
            Edit room information
          </Button>
        </article>
        <article>
          <h3>Storage plan</h3>
          <p>
            <strong>
              {sections.length} section{sections.length === 1 ? "" : "s"}
            </strong>{" "}
            across {visibleWalls.length} wall
            {visibleWalls.length === 1 ? "" : "s"}
          </p>
          <p>
            {fixedItems.length} door, window, appliance, or fixed item
            {fixedItems.length === 1 ? "" : "s"} entered
          </p>
          {needsLayout && <p className="customer-help">Part of the layout needs adjustment to fit the available wall or avoid a fixed item. Eigsti can help resolve this.</p>}
          <Button size="sm" variant="outline" onClick={() => onEdit("guided")}>
            Edit storage needs
          </Button>
        </article>
        {capacity.length > 0 && (
          <article>
            <h3>Estimated capacity</h3>
            {capacity.map((item: any) => (
              <p key={item.type}>
                <strong>{item.name}:</strong> {fmt(item.provided)} of {fmt(item.requested)} {item.unit}
              </p>
            ))}
            <small>These are planning estimates based on the current editable assumptions.</small>
          </article>
        )}
        <article>
          <h3>What happens next</h3>
          <p>{needsMeasure ? "Eigsti Construction still needs to field-check the measurements before final approval." : "Measurements are marked as field verified by Eigsti Construction."}</p>
          <p>Standard variations are reviewed internally and do not automatically change your design.</p>
        </article>
      </div>
      <div className="customer-review-plan">
        <PackagePlan room={room} />
      </div>
      <aside className="customer-submit">
        <div>
          <strong>{job.status === "Customer review" ? "Planning request marked ready" : "Ready to finish this planning draft?"}</strong>
          <p>This saves the project as ready for Eigsti review. It does not approve the design for construction.</p>
        </div>
        <Button onClick={onPrepare} disabled={needsRoom}>
          {job.status === "Customer review" ? <Check /> : null}
          {job.status === "Customer review" ? "Ready for Eigsti review" : "Mark ready for Eigsti review"}
        </Button>
      </aside>
    </section>
  );
}

function ProjectDashboard({ project, onSelectRoom }: { project: LocalJob; onSelectRoom: (id: string) => void }) {
  const result = useMemo(() => auditProjectRecord(project), [project]);
  return (
    <section className="project-dashboard">
      <div className="project-dashboard-heading">
        <div>
          <p className="eyebrow">Whole-project approval</p>
          <h2>{project.name}</h2>
          <p>Every room must have valid dimensions, passing full-room geometry, and Eigsti field verification.</p>
        </div>
        <div className={result.pass ? "project-ready" : "project-blocked"}>
          {result.pass ? <Check /> : <ShieldAlert />}
          {result.readyCount} of {result.rooms.length} rooms approval eligible
        </div>
      </div>
      <div className="project-status-grid">
        {result.rooms.map(({ room, audit }: any) => (
          <article key={room.id} className={audit.pass ? "ready" : "blocked"}>
            <header>
              <div>
                <h3>{room.name}</h3>
                <p>
                  {room.brief.spaceType} · {room.layoutMode === "single" ? "single wall" : "walk-in"}
                </p>
              </div>
              <strong>{audit.pass ? "Approval eligible" : "Needs review"}</strong>
            </header>
            <div className="status-checks">
              <span className={audit.dimensionPass ? "pass" : "fail"}>{audit.dimensionPass ? <Check /> : <ShieldAlert />}Room dimensions</span>
              <span className={audit.geometryPass ? "pass" : "fail"}>{audit.geometryPass ? <Check /> : <ShieldAlert />}Full-room geometry</span>
              <span className={audit.fieldVerified ? "pass" : "fail"}>{audit.fieldVerified ? <Check /> : <ShieldAlert />}Field verification</span>
              <span className={audit.standards.length ? "advisory" : "pass"}>
                {audit.standards.length ? <ShieldAlert /> : <Check />}
                {audit.standards.length} standard deviation
                {audit.standards.length === 1 ? "" : "s"}
              </span>
            </div>
            {!audit.dimensionPass &&
              audit.dimensionChecks
                .filter((item: any) => !item.pass)
                .map((item: any) => (
                  <p className="dashboard-warning" key={item.id}>
                    {item.message}
                  </p>
                ))}
            {audit.walls
              .filter((wall: any) => !wall.pass)
              .map((wall: any) => (
                <p className="dashboard-warning" key={wall.id}>
                  {wall.name}: {wall.failures.length} geometry issue
                  {wall.failures.length === 1 ? "" : "s"}
                </p>
              ))}
            {audit.planConflicts.length > 0 && (
              <p className="dashboard-warning">
                {audit.planConflicts.length} room conflict
                {audit.planConflicts.length === 1 ? "" : "s"}
              </p>
            )}
            <Button size="sm" variant="outline" onClick={() => onSelectRoom(room.id)}>
              Open room
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProjectPackage({ project: record, roomOnly = false, approvalLabel }: { project: LocalJob; roomOnly?: boolean; approvalLabel?: string }) {
  const project = useMemo(() => ({...record,name:projectDisplayName(record)}), [record]);
  const result = useMemo(() => auditProjectRecord(project), [project]);
  const packageTitle = roomOnly ? `${project.rooms[0]?.name} — room package` : "Complete project package";
  return (
    <section className="project-package">
      <p className="construction-stamp">{approvalLabel || constructionLabel(project)}</p>
      <div className="build-sheet-toolbar">
        <div>
          <h2>{packageTitle}</h2>
          <p>Customer information, approval summary, room plans, wall elevations, fixed items, and capacity results</p>
        </div>
        <div className="package-print-actions">
          <Button onClick={(event) => printElement(event.currentTarget.closest(".project-package"), `${project.name} — ${packageTitle}`)}>
            <Printer />
            Print / Save selected PDF
          </Button>
          <Button variant="outline" onClick={(event) => downloadPrintFile(event.currentTarget.closest(".project-package"), `${project.name} — ${packageTitle}`, `${project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-print.html`)}>
            <Download />
            Download print file
          </Button>
        </div>
      </div>
      {!roomOnly && <article className="sheet-page project-cover">
        <header>
          <p>Eigsti Construction</p>
          <h1>{project.name}</h1>
          <span className={result.pass ? "sheet-ready" : "sheet-blocked"}>{result.pass ? "PROJECT APPROVAL ELIGIBLE" : "PROJECT NOT APPROVED TO BUILD"}</span>
        </header>
        <dl className="project-cover-info">
          <div>
            <dt>Customer</dt>
            <dd>{project.customer.name || "Not entered"}</dd>
          </div>
          <div>
            <dt>Project number</dt>
            <dd>{project.projectNumber || "Not entered"}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{project.customer.address || "Not entered"}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{project.customer.phone || "Not entered"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{project.customer.email || "Not entered"}</dd>
          </div>
          <div>
            <dt>Designer / estimator</dt>
            <dd>{project.designer || "Not entered"}</dd>
          </div>
          <div>
            <dt>Project status</dt>
            <dd>{project.status}</dd>
          </div>
          <div>
            <dt>Room approval</dt>
            <dd>
              {result.readyCount} of {result.rooms.length}
            </dd>
          </div>
        </dl>
        {project.notes && (
          <section className="package-notes">
            <h2>Project notes</h2>
            <p>{project.notes}</p>
          </section>
        )}
        <section className="sheet-section">
          <h2>Room approval summary</h2>
          <table className="schedule">
            <thead>
              <tr>
                <th>Room</th>
                <th>Use</th>
                <th>Dimensions</th>
                <th>Geometry</th>
                <th>Field verified</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {result.rooms.map(({ room, audit }: any) => (
                <tr key={room.id}>
                  <td>{room.name}</td>
                  <td className="capitalize">{room.brief.spaceType}</td>
                  <td>{audit.dimensionPass ? "Pass" : "Check"}</td>
                  <td>{audit.geometryPass ? "Pass" : "Check"}</td>
                  <td>{audit.fieldVerified ? "Yes" : "No"}</td>
                  <td>{audit.pass ? "Eligible" : "Not approved"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </article>}
      {result.rooms.map(({ room, audit }: any) => {
        const visibleWalls = room.layoutMode === "single" ? room.walls.filter((wall: WallRecord) => wall.id === "wall-b") : room.walls;
        const capacity =
          room.brief.spaceType === "closet"
            ? capacityReport(
                room.brief,
                visibleWalls.flatMap((wall: WallRecord) => wall.sections),
                room.capacityAssumptions,
              )
            : [];
        return (
          <section className="package-room" key={room.id}>
            <article className="sheet-page room-summary-page">
              <header className="sheet-title">
                <div>
                  <p>{project.name}</p>
                  <h2>{room.name}</h2>
                </div>
                <dl>
                  <div>
                    <dt>Room</dt>
                    <dd>
                      {fmt(room.room.width)}&quot; W × {fmt(room.room.length)}
                      &quot; L × {fmt(room.room.height)}&quot; H
                    </dd>
                  </div>
                  <div>
                    <dt>Measurement</dt>
                    <dd>{room.measurementStatus}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd className={audit.pass ? "sheet-ready" : "sheet-blocked"}>{audit.pass ? "APPROVAL ELIGIBLE" : "NOT APPROVED"}</dd>
                  </div>
                </dl>
              </header>
              <div className="package-plan">
                <PackagePlan room={room} />
              </div>
              {capacity.length > 0 && (
                <section className="sheet-section">
                  <h3>Capacity summary</h3>
                  <table className="schedule">
                    <thead>
                      <tr>
                        <th>Storage need</th>
                        <th>Requested</th>
                        <th>Provided</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {capacity.map((item: any) => (
                        <tr key={item.type}>
                          <td>{item.name}</td>
                          <td>
                            {fmt(item.requested)} {item.unit}
                          </td>
                          <td>
                            {fmt(item.provided)} {item.unit}
                          </td>
                          <td>{item.status.replaceAll("-", " ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <section className="sheet-section package-audit">
                <h3>Room audit</h3>
                {audit.dimensionChecks
                  .filter((item: any) => !item.pass)
                  .map((item: any) => (
                    <p className="sheet-warning" key={item.id}>
                      ⚠ {item.message}
                    </p>
                  ))}
                {audit.walls.flatMap((wall: any) =>
                  wall.failures.map((item: any) => (
                    <p className="sheet-warning" key={`${wall.id}-${item.id}`}>
                      ⚠ {wall.name}: {item.message}
                    </p>
                  )),
                )}
                {audit.planConflicts.map((item: any) => (
                  <p className="sheet-warning" key={item.id}>
                    ⚠ {item.message}
                  </p>
                ))}
                {!audit.fieldVerified && <p className="sheet-warning">⚠ Field verification by Eigsti is required.</p>}
                {audit.dimensionPass && audit.geometryPass && audit.fieldVerified && <p className="sheet-ok">✓ All blocking approval checks pass.</p>}
                {audit.standards.map((item: any) => (
                  <p className="sheet-advisory" key={item.id}>
                    △ {item.message}
                  </p>
                ))}
              </section>
            </article>
            {visibleWalls.map((wall: WallRecord) => {
              const rows = componentRows(wall,room.standards);
              return (
                <article className="sheet-page package-wall-page" key={wall.id}>
                  <header className="sheet-title">
                    <div>
                      <p>{room.name}</p>
                      <h2>
                        {wall.name} — {wall.side} wall
                      </h2>
                    </div>
                    <dl>
                      <div>
                        <dt>Wall</dt>
                        <dd>
                          {fmt(wall.width)}&quot; W × {fmt(wall.height)}&quot; H
                        </dd>
                      </div>
                      <div>
                        <dt>Sections</dt>
                        <dd>{wall.sections.length}</dd>
                      </div>
                      <div>
                        <dt>Fixed items</dt>
                        <dd>{wall.openings.length}</dd>
                      </div>
                    </dl>
                  </header>
                  <div className="sheet-drawing">
                    <Elevation spaceType={room.brief.spaceType} wall={wall} standards={room.standards} guide={room.designGuide} build />
                    <SupportTakeoff wall={wall} standards={room.standards}/>
                  </div>
                  {rows.length > 0 && (
                    <section className="sheet-section">
                      <h3>Component schedule</h3>
                      <table className="schedule">
                        <thead>
                          <tr>
                            <th>Ref</th>
                            <th>Section</th>
                            <th>Component</th>
                            <th>Horizontal</th>
                            <th>Vertical</th>
                            <th>Size</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row: any) => (
                            <tr key={`${row.ref}-${row.id}`}>
                              <td>{row.ref}</td>
                              <td>{row.section}</td>
                              <td>{row.item}</td>
                              <td>{row.horizontal}</td>
                              <td>{row.vertical}</td>
                              <td>{row.size}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}
                  {wall.openings.length > 0 && (
                    <section className="sheet-section">
                      <h3>Fixed-item schedule</h3>
                      <table className="schedule">
                        <thead>
                          <tr>
                            <th>Ref</th>
                            <th>Name</th>
                            <th>Type</th>
                            <th>From left</th>
                            <th>Bottom AFF</th>
                            <th>Width × height</th>
                            <th>Plan depth</th>
                          </tr>
                        </thead>
                        <tbody>
                          {wall.openings.map((item: Opening, index: number) => (
                            <tr key={item.id}>
                              <td>F{index + 1}</td>
                              <td>{item.label}</td>
                              <td className="capitalize">{item.kind}</td>
                              <td>{fmt(item.x)}&quot;</td>
                              <td>{fmt(item.bottom)}&quot;</td>
                              <td>
                                {fmt(item.width)}&quot; × {fmt(item.height)}
                                &quot;
                              </td>
                              <td>{item.depth ? `${fmt(item.depth)}"` : "N/A"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
    </section>
  );
}

function ComponentEditor({ section, sections, standards, guide, wallHeight, wallWidth, outOfStandard, onSelectSection, onSectionChange, onChange, onApplyStandards }: { section: Section; sections: Section[]; standards: ClosetStandards; guide: DesignGuideSettings; wallHeight: number; wallWidth: number; outOfStandard: boolean; onSelectSection: (id: string) => void; onSectionChange: (patch: Partial<Section>) => void; onChange: (components: Component[]) => void; onApplyStandards: () => void }) {
  const [sortNotice, setSortNotice] = useState(false);
  const guidance = sectionGuidance(section, wallHeight, standards, guide);
  const shelfDetails = new Map(guidance.shelves.map((detail: any) => [detail.id, detail]));
  const update = (id: string, patch: Partial<Component>) => onChange(section.components.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const remove = (id: string) => onChange(section.components.filter((c) => c.id !== id));
  const changeShelfPlacement = (id: string, index: number, placement: "aff" | "clear" | "bottom") => {
    onChange(convertShelfPlacement(section.components, index, placement));
  };
  const add = (kind: ComponentKind) => {
    const base: Component = { id: newId(kind), kind };
    if (kind === "shelf")
      Object.assign(base, {
        placement: "bottom",
        value: standards.longShelfBottom,
        thickness: standards.shelfThickness,
      });
    if (kind === "rod")
      Object.assign(base, {
        value: standards.longShelfBottom - standards.rodToShelfBottom,
      });
    if (kind === "drawer") Object.assign(base, { bottomAff: 24, topAff: 30 });
    if (kind === "divider")
      Object.assign(base, {
        x: 16,
        bottomAff: 0,
        topAff: wallHeight,
        thickness: standards.sideThickness,
      });
    onChange([...section.components, base]);
  };
  const shelfCount = section.components.filter((component) => component.kind === "shelf").length;
  useEffect(() => setSortNotice(false), [section.id]);
  const sortShelves = () => {
    onChange(sortShelvesLowToHigh(section.components));
    setSortNotice(true);
  };
  return (
    <section className="control-card component-card">
      <Tabs value={section.id} onValueChange={onSelectSection} className="section-tabs-shell">
        <TabsList className="section-tabs" aria-label="Choose a wall section to edit">
          {sections.map((item, index) => (
            <TabsTrigger className="section-tab" key={item.id} value={item.id}>
              <span className="section-tab-number">{index + 1}</span>
              <span>{item.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <details className="section-settings" open>
        <summary>
          <Settings2 />
          Section construction settings{" "}
          <span>
            {fmt(section.depth)}&quot; deep · {fmt(section.panelThickness)}
            &quot; panels
          </span>
        </summary>
        <div className="section-settings-grid">
          {section.type === "adjustable" && <label>Adjustable shelving use<select value={section.adjustableUse || "clothing"} onChange={e => onSectionChange({adjustableUse:e.target.value as Section["adjustableUse"]})}><option value="clothing">Clothing</option><option value="pantry">Pantry</option><option value="linen">Linen</option></select></label>}
          <NumberField label="Shelf depth" value={section.depth} onChange={(depth) => onSectionChange({ depth })} />
          <NumberField label="Panel thickness" value={section.panelThickness} onChange={(panelThickness) => onSectionChange({ panelThickness })} />
          {section.components.some((component) => component.kind === "rod") && <NumberField label="Rod CL from back" value={section.rodSetback} onChange={(rodSetback) => onSectionChange({ rodSetback })} />} {section.components.some((component) => component.kind === "drawer") && <NumberField label="Drawer side gap" value={section.drawerSideClearance} onChange={(drawerSideClearance) => onSectionChange({ drawerSideClearance })} />}
          <div className="section-align-actions">
            <Button size="sm" variant="outline" onClick={() => onSectionChange({ x: 0 })}>
              Align left
            </Button>
            <Button size="sm" variant="outline" onClick={() => onSectionChange({ x: Math.max(0, wallWidth - section.width) })}>
              Align right
            </Button>
          </div>
        </div>
      </details>
      <label className="support-choice">Shelf support construction<select value={section.type === "adjustable" ? "rails" : section.supportStyle || "panels"} onChange={e=>{
        if(e.target.value === "rails") { if(section.components.some(c=>c.kind!=="shelf")){window.alert("Adjustable shelving is for shelf-only sections. Use the section type selector to create a new shelf layout.");return;} onSectionChange({type:"adjustable",label:"Adjustable shelving"}); }
        else onSectionChange({supportStyle:e.target.value as "panels"|"wall-cleats",...(section.type==="adjustable"?{type:"shelves" as SectionType,label:"Shelves"}:{})});
      }}><option value="panels">Vertical support boards</option><option value="wall-cleats">Wall cleats at side-wall ends</option><option value="rails">Adjustable back-wall rails</option></select></label>
      <p className="support-help">Wall cleats apply only at the wall's left/right ends with solid side walls. Confirm those side walls before choosing cleats. Interior ends keep vertical boards; drawer sections retain their boards. Rails and brackets are schematic until hardware and fixing details are confirmed.</p>
      <div className="component-toolbar">
        <div>
          <h2>
            Edit section {sections.findIndex((item) => item.id === section.id) + 1} — {section.label}
          </h2>
          <p>
            {section.width}&quot; wide × {section.depth}&quot; deep · starts {section.x}&quot; from left · edit exact component dimensions below
          </p>
        </div>
        <div className="component-actions">
          <div className="component-add">
            {(["shelf", "rod", "drawer", "divider"] as ComponentKind[]).map((kind) => (
              <Button key={kind} size="sm" variant="outline" onClick={() => add(kind)}>
                <Plus /> {kind}
              </Button>
            ))}
          </div>
          <Button className="sort-shelves" size="sm" onClick={sortShelves} disabled={shelfCount < 2}>
            <ArrowDownWideNarrow />
            Sort shelves low → high
          </Button>
          {outOfStandard && (
            <Button className="apply-standards" size="sm" variant="outline" onClick={onApplyStandards}>
              <RotateCcw />
              Apply current standards
            </Button>
          )}
        </div>
      </div>
      {outOfStandard && (
        <p className="standard-apply-note">
          <ShieldAlert /> This section is out of standard. Applying standards replaces its current components, depth, panel thickness, rod setback, and drawer clearance; nothing changes until you choose that action.
        </p>
      )}
      {sortNotice && (
        <p className="sort-notice" role="status">
          <Check /> Shelves sorted from lowest to highest top AFF.
        </p>
      )}

      <aside className="section-guidance" aria-label={`Guidance for ${section.label}`}>
        <div>
          <span className="guidance-kicker">Active-section guidance</span>
          <strong>{guidance.title}</strong>
          <p>{guidance.summary}</p>
          {guidance.missingPresetAff.length > 0 && (
            <p className="guidance-missing">
              <ShieldAlert /> Missing preset shelf {guidance.missingPresetAff.length === 1 ? "top" : "tops"}: {guidance.missingPresetAff.map((value: number) => `${fmt(value)}\" AFF`).join(" · ")}
            </p>
          )}
        </div>
        {guidance.dimensions.length > 0 && (
          <div className="guidance-openings">
            <span>{guidance.metricLabel}</span>
            <div>
              {guidance.dimensions.map((detail: any) => (
                <span className={`guidance-chip ${detail.status}`} key={detail.id}>
                  {detail.label} <b>{guidanceStatus(detail)}</b>
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>
      {section.components.length === 0 && <p className="empty-note">No components in this section.</p>}
      {section.components.map((c, index) => {
        const detail: any = shelfDetails.get(c.id);
        return (
          <div className="component-editor" key={c.id}>
            <div className="component-number">{index + 1}</div>
            <div>
              <strong>{c.kind}</strong>
              <span>{c.kind === "shelf" && c.placement === "clear" ? "clear opening from prior shelf" : "exact placement"}</span>
              {detail && !(["double", "long"] as SectionType[]).includes(section.type) && <span className={`component-spacing ${detail.status}`}>{shelfGuidanceText(detail)}</span>}
            </div>
            {c.kind === "shelf" && (
              <>
                <NumberField label={c.placement === "clear" ? "Clear" : c.placement === "bottom" ? "Bottom AFF" : "Top AFF"} value={c.value || 0} onChange={(value) => update(c.id, { value })} />
                <details className="component-advanced">
                  <summary>Advanced</summary>
                  <div>
                    <label className="field">
                      <span>Placement method</span>
                      <Select value={c.placement || "aff"} onValueChange={(placement: "aff" | "clear" | "bottom") => changeShelfPlacement(c.id, index, placement)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="aff">Top AFF</SelectItem>
                          <SelectItem value="bottom">Bottom AFF</SelectItem>
                          <SelectItem value="clear">Clear opening</SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    <NumberField label="Thickness" value={c.thickness || 0.75} onChange={(thickness) => update(c.id, { thickness })} />
                  </div>
                </details>
              </>
            )}
            {c.kind === "rod" && <NumberField label="Rod bottom AFF" value={c.value || 0} onChange={(value) => update(c.id, { value })} />}
            {c.kind === "drawer" && (
              <>
                <NumberField label="Bottom AFF" value={c.bottomAff || 0} onChange={(bottomAff) => update(c.id, { bottomAff })} />
                <NumberField label="Top AFF" value={c.topAff || 0} onChange={(topAff) => update(c.id, { topAff })} />
              </>
            )}
            {c.kind === "divider" && (
              <>
                <NumberField label="From left" value={c.x || 0} onChange={(x) => update(c.id, { x })} />
                <NumberField label="Top AFF" value={c.topAff || 0} onChange={(topAff) => update(c.id, { topAff })} />
                <details className="component-advanced">
                  <summary>Advanced</summary>
                  <div>
                    <NumberField label="Bottom AFF" value={c.bottomAff || 0} onChange={(bottomAff) => update(c.id, { bottomAff })} />
                    <NumberField label="Thickness" value={c.thickness || 0.75} onChange={(thickness) => update(c.id, { thickness })} />
                  </div>
                </details>
              </>
            )}
            <Button aria-label={`Remove component ${index + 1}`} size="icon" variant="ghost" onClick={() => remove(c.id)}>
              <Trash2 />
            </Button>
          </div>
        );
      })}
    </section>
  );
}

const spaceChoices = [
  {
    value: "closet",
    title: "Closet",
    description: "Walk-in or reach-in storage for hanging clothes, folded clothing, shoes, and drawers.",
  },
  {
    value: "pantry",
    title: "Pantry",
    description: "Food, small appliances, bulk items, and floor storage.",
  },
  {
    value: "linen",
    title: "Linen closet",
    description: "Towels, bedding, toiletries, and household supplies.",
  },
  {
    value: "laundry",
    title: "Laundry / utility",
    description: "Appliances, supplies, hanging or drying space, and utility shelving.",
  },
];

function GuidedSetup({ project, onProjectChange, onGenerate, onSelectWall }: { project: Project; onProjectChange: (project: Project) => void; onGenerate: () => void; onSelectWall: (id: WallId) => void }) {
  const brief = project.brief;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const updateBrief = (patch: Partial<ProjectBrief>) => onProjectChange({ ...project, brief: { ...brief, ...patch } });
  const setGuidedWall = (patch: Partial<Wall>) => onProjectChange({ ...project, wall: { ...project.wall, ...patch } });
  const addGuidedOpening = (kind: OpeningKind) => {
    const count = project.wall.openings.filter((item) => item.kind === kind).length + 1;
    setGuidedWall({
      openings: [...project.wall.openings, makeOpening(kind, count)],
    });
  };
  const updateGuidedOpening = (id: string, patch: Partial<Opening>) =>
    setGuidedWall({
      openings: project.wall.openings.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  const removeGuidedOpening = (id: string) =>
    setGuidedWall({
      openings: project.wall.openings.filter((item) => item.id !== id),
    });
  const preview = suggestSingleWallLayout(brief, project.wall, project.capacityAssumptions);
  return (
    <div className="guided-shell">
      <aside className="planning-notice">
        <ShieldAlert />
        <div>
          <strong>Planning concept only</strong>
          <p>Final measurements and design must be field verified by Eigsti Construction before fabrication.</p>
        </div>
      </aside>
      <section className="guided-intro">
        <div>
          <p className="eyebrow">Guided wall setup</p>
          <h2>{project.layoutMode === "single" ? "Plan the main wall" : `Plan ${project.wall.name}`}</h2>
          <p>Add fixed items first, then tell us what the selected room needs to store.</p>
        </div>
        <span>{project.name || "Unnamed room"}</span>
      </section>
      {project.layoutMode === "walk-in" && (
        <nav className="guided-wall-switcher" aria-label="Choose another wall to plan">
          <div>
            <strong>Choose a wall</strong>
            <span>Move between walls without leaving this step.</span>
          </div>
          <div className="guided-wall-tabs" role="tablist">
            {project.walls.map((wall) => (
              <button type="button" role="tab" aria-selected={wall.id === project.wall.id} className={wall.id === project.wall.id ? "active" : ""} key={wall.id} onClick={() => onSelectWall(wall.id)}>
                <b>{wall.name}</b>
                <small>{wall.side} · {wall.sections.length ? `${wall.sections.length} section${wall.sections.length === 1 ? "" : "s"}` : "not started"}</small>
              </button>
            ))}
          </div>
        </nav>
      )}
      <div className="guided-grid">
        <section className="control-card guided-card">
          <div className="guided-step">
            <span>4</span>
            <div>
              <h2>{project.layoutMode === "single" ? "Main wall" : `${project.wall.name} — ${project.wall.side} wall`}</h2>
              <p>Measure from this wall&apos;s left corner. Enter doors, windows, appliances, and fixtures before generating a layout.</p>
            </div>
          </div>
          <div className="wall-size-summary">
            <span>Wall size from room dimensions</span>
            <strong>
              {fmt(project.wall.width)}&quot; wide × {fmt(project.wall.height)}
              &quot; high
            </strong>
            <small>Change Room size above to update the matching walls.</small>
          </div>
          <div className="corner-clearance-planner">
            <div>
              <strong>Leave room at the corners</strong>
              <p>Reserve open wall space before creating the next suggestion. Existing accepted sections will not move until you choose “Use this layout.”</p>
            </div>
            <div className="two">
              <NumberField label="Open space at left corner" value={project.wall.planningLeftClearance} onChange={(planningLeftClearance) => setGuidedWall({ planningLeftClearance })} />
              <NumberField label="Open space at right corner" value={project.wall.planningRightClearance} onChange={(planningRightClearance) => setGuidedWall({ planningRightClearance })} />
            </div>
          </div>
          <div className="opening-measure-help">
            <span>LEFT CORNER</span>
            <div>
              <b>← distance from left →</b>
              <i>fixed item</i>
            </div>
          </div>
          <div className="guided-opening-title">
            <strong>What is fixed on this wall?</strong>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => addGuidedOpening("door")}>
                <Plus />
                Door
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => addGuidedOpening("window")}>
                <Plus />
                Window
              </Button>
              {brief.spaceType === "laundry" && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={() => addGuidedOpening("washer")}>
                    <Plus />
                    Washer
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => addGuidedOpening("dryer")}>
                    <Plus />
                    Dryer
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => addGuidedOpening("sink")}>
                    <Plus />
                    Sink
                  </Button>
                </>
              )}
            </div>
          </div>
          {project.wall.openings.length === 0 && <p className="guided-note">No fixed items entered. The full wall will be available for the suggested layout.</p>}
          {project.wall.openings.map((opening) => {
            const kindNumber = project.wall.openings.filter((item) => item.kind === opening.kind).findIndex((item) => item.id === opening.id) + 1;
            return (
              <article className="guided-opening" key={opening.id}>
                <div className="guided-opening-head">
                  <strong>
                    {fixedItemName(opening.kind)} {kindNumber}
                  </strong>
                  <Button aria-label={`Remove ${opening.label}`} size="icon" variant="ghost" onClick={() => removeGuidedOpening(opening.id)}>
                    <Trash2 />
                  </Button>
                </div>
                <div className="guided-opening-fields">
                  <NumberField label="From left" value={opening.x} onChange={(x) => updateGuidedOpening(opening.id, { x })} />
                  <NumberField label="Width" value={opening.width} onChange={(width) => updateGuidedOpening(opening.id, { width })} />
                  {opening.kind === "window" && <NumberField label="Bottom above floor" value={opening.bottom} onChange={(bottom) => updateGuidedOpening(opening.id, { bottom })} />}
                  <NumberField label="Height" value={opening.height} onChange={(height) => updateGuidedOpening(opening.id, { height })} />
                  {opening.kind === "door" && (
                    <>
                      <label className="field">
                        <span>Hinges when facing door</span>
                        <select value={opening.hinge || "left"} onChange={(e) => updateGuidedOpening(opening.id, { hinge: e.target.value as "left" | "right" })}>
                          <option value="left">Left side</option>
                          <option value="right">Right side</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>Door opens</span>
                        <select value={opening.swing || "in"} onChange={(e) => updateGuidedOpening(opening.id, { swing: e.target.value as "in" | "out" })}>
                          <option value="in">Into this room</option>
                          <option value="out">Out of this room</option>
                        </select>
                      </label>
                    </>
                  )}
                  {!["door", "window"].includes(opening.kind) && <NumberField label="Depth into room" value={opening.depth || 0} onChange={(depth) => updateGuidedOpening(opening.id, { depth })} />}
                </div>
              </article>
            );
          })}
        </section>
        <section className="control-card guided-card">
          <div className="guided-step">
            <span>5</span>
            <div>
              <h2>{brief.spaceType === "closet" ? "What needs to fit?" : brief.spaceType === "pantry" ? "How will the pantry be used?" : brief.spaceType === "laundry" ? "How will the laundry room be used?" : "How will the linen space be used?"}</h2>
              <p>Only questions and recommendations for the selected room type are shown.</p>
            </div>
          </div>
          {brief.spaceType === "closet" ? (
            <>
              <div className="two">
                <NumberField label="People using space" value={brief.users} step={1} onChange={(users) => updateBrief({ users })} />
                <label className="field">
                  <span>Main priority</span>
                  <select value={brief.priority} onChange={(e) => updateBrief({ priority: e.target.value })}>
                    <option value="balanced">Balanced storage</option>
                    <option value="hanging">Hanging clothes</option>
                    <option value="shelves">Folded clothes</option>
                    <option value="shoes">Shoes</option>
                  </select>
                </label>
              </div>
              <p className="storage-choice-label">What should this wall store?</p>
              <div className="storage-choice-grid">
                {[
                  { label: "Hanging clothes", active: brief.hangingItems > 0, on: () => updateBrief({ hangingItems: brief.hangingItems > 0 ? 0 : 64 }) },
                  { label: "Long hanging", active: brief.longHangingItems > 0, on: () => updateBrief({ longHangingItems: brief.longHangingItems > 0 ? 0 : 4 }) },
                  { label: "Folded clothes", active: brief.foldedAmount !== "none", on: () => updateBrief({ foldedAmount: brief.foldedAmount !== "none" ? "none" : "medium" }) },
                  { label: "Shoes", active: brief.shoePairs > 0, on: () => updateBrief({ shoePairs: brief.shoePairs > 0 ? 0 : 12 }) },
                  { label: "Drawers", active: brief.drawerCount > 0, on: () => updateBrief({ drawerCount: brief.drawerCount > 0 ? 0 : 2 }) },
                ].map((choice) => (
                  <button type="button" key={choice.label} className={choice.active ? "selected" : ""} aria-pressed={choice.active} onClick={choice.on}>
                    {choice.active ? <Check /> : <Plus />}
                    <span>{choice.label}</span>
                  </button>
                ))}
              </div>
              <div className="guided-counts simplified">
                {brief.hangingItems > 0 && <NumberField label="Approximate hanging items" value={brief.hangingItems} step={1} onChange={(hangingItems) => updateBrief({ hangingItems })} />}
                {brief.longHangingItems > 0 && <NumberField label="Long dresses, coats or robes" value={brief.longHangingItems} step={1} onChange={(longHangingItems) => updateBrief({ longHangingItems })} />}
                {brief.shoePairs > 0 && <NumberField label="Pairs of shoes" value={brief.shoePairs} step={1} onChange={(shoePairs) => updateBrief({ shoePairs })} />}
                {brief.foldedAmount !== "none" && (
                  <label className="field">
                    <span>Folded clothing</span>
                    <select value={brief.foldedAmount} onChange={(e) => updateBrief({ foldedAmount: e.target.value })}>
                      <option value="small">Small amount</option>
                      <option value="medium">Medium amount</option>
                      <option value="large">Large amount</option>
                    </select>
                  </label>
                )}
                {brief.drawerCount > 0 && <NumberField label="Drawers wanted" value={brief.drawerCount} step={1} onChange={(drawerCount) => updateBrief({ drawerCount })} />}
              </div>
              <p className="guided-note">Unselected storage types are excluded from the suggested layout.</p>
            </>
          ) : (
            <p className="use-specific-note">{brief.spaceType === "pantry" ? "Uses the editable pantry shelf presets and keeps floor storage below the first shelf." : brief.spaceType === "laundry" ? "Creates editable utility shelving around the exact appliances and fixtures entered on this wall." : "Uses the recommended four- or five-shelf linen preset for the available width."}</p>
          )}
          <label className="field">
            <span>{brief.spaceType === "laundry" ? "Laundry equipment and storage notes" : "Storage notes (optional)"}</span>
            <textarea value={brief.notes} onChange={(e) => updateBrief({ notes: e.target.value })} placeholder={brief.spaceType === "closet" ? "Boots, luggage, uniforms, shared sides…" : brief.spaceType === "pantry" ? "Stand mixer, bulk cases, tall cereal boxes…" : brief.spaceType === "laundry" ? "Side-by-side washer and dryer, utility sink, hampers, hanging-dry space…" : "King bedding, bath towels, cleaning supplies…"} />
          </label>
        </section>
      </div>
      <section className="guided-result">
        <div>
          <p className="eyebrow">Suggested starting layout</p>
          <h2>{preview.summary}</h2>
          <p>
            {preview.notes}
            {preview.unusedWidth > 0 ? ` ${fmt(preview.unusedWidth)}\" remains open based on the entered needs.` : ""}
          </p>
          <div className="proposal-wall" aria-label="Suggested wall layout preview">
            {preview.sections.map((section, index) => (
              <div
                className={`proposal-section proposal-${section.type}`}
                style={{
                  left: `${(section.x / project.wall.width) * 100}%`,
                  width: `${(section.width / project.wall.width) * 100}%`,
                }}
                key={`${section.type}-${index}`}
              >
                <b>{index + 1}</b>
                <span>{section.label}</span>
              </div>
            ))}
            {project.wall.openings.map((opening) => (
              <div
                className="proposal-opening"
                style={{
                  left: `${(opening.x / project.wall.width) * 100}%`,
                  width: `${(opening.width / project.wall.width) * 100}%`,
                }}
                key={opening.id}
              >
                Opening
              </div>
            ))}
          </div>
          <div className="proposal-reasons">
            {preview.capacity.map((item: any) => (
              <p className={`capacity-${item.status}`} key={item.type}>
                <Check />
                <span>
                  <strong>{item.name}:</strong> {fmt(item.provided)} of {fmt(item.requested)} {item.unit} · {item.status.replaceAll("-", " ")}
                </span>
              </p>
            ))}
            {preview.exclusions.map((reason: string) => (
              <p className="excluded" key={reason}>
                <Check />
                <span>{reason}</span>
              </p>
            ))}
          </div>
        </div>
        <Button onClick={() => setConfirmOpen(true)} disabled={!preview.sections.length}>
          <Sparkles />
          Review suggested layout
        </Button>
      </section>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Use this suggested layout?</AlertDialogTitle>
            <AlertDialogDescription>
              This will replace the {project.wall.sections.length} section
              {project.wall.sections.length === 1 ? "" : "s"} currently in the Detailed Editor. Wall dimensions, doors, windows, standards, and guide settings will not change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="dialog-layout-list">
            {preview.sections.map((section, index) => (
              <p key={`${section.type}-confirm-${index}`}>
                <b>
                  {index + 1}. {section.label}
                </b>
                <span>
                  {fmt(section.width)}&quot; wide · starts {fmt(section.x)}
                  &quot; from left
                </span>
              </p>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current layout</AlertDialogCancel>
            <AlertDialogAction onClick={onGenerate}>Use this layout</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ProjectRoomBar({ workspace, activeProject, activeRoom, saveStatus, onSelectProject, onRenameProject, onNewProject, onDeleteProject, onSelectRoom, onNewRoom, onDuplicateRoom, onDeleteRoom }: { workspace: LocalWorkspace; activeProject: LocalJob; activeRoom: Project; saveStatus: string; onSelectProject: (id: string) => void; onRenameProject: (name: string) => void; onNewProject: () => void; onDeleteProject: () => void; onSelectRoom: (id: string) => void; onNewRoom: () => void; onDuplicateRoom: () => void; onDeleteRoom: () => void }) {
  const roomReady = (room: Project) => auditRoomProject(room).pass;
  return (
    <section className="project-room-bar">
      <div className="project-row">
        <div className="project-title">
          <p className="eyebrow">Project</p>
          <label>
            <span className="sr-only">Open project</span>
            <select value={activeProject.id} onChange={(e) => onSelectProject(e.target.value)}>
              {workspace.projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {projectDisplayName(item)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="project-name-field">
          <span>Project name</span>
          <output>{projectDisplayName(activeProject)}</output>
        </label>
        <div className="project-actions">
          <Button size="sm" variant="outline" onClick={onNewProject}>
            <Plus />
            New project
          </Button>
          <Button size="sm" variant="ghost" disabled={workspace.projects.length === 1} onClick={onDeleteProject}>
            <Trash2 />
            Delete project
          </Button>
          <span className="autosave-status" role="status">
            <Check />
            {saveStatus}
          </span>
        </div>
      </div>
      <div className="room-row">
        <div>
          <p className="eyebrow">Rooms in this project</p>
          <div className="room-tabs" role="tablist" aria-label="Choose a room">
            {activeProject.rooms.map((room) => {
              const ready = roomReady(room);
              return (
                <button type="button" role="tab" aria-selected={room.id === activeRoom.id} className={room.id === activeRoom.id ? "room-tab active" : "room-tab"} key={room.id} onClick={() => onSelectRoom(room.id)}>
                  <strong>{room.name}</strong>
                  <span>
                    {room.brief.spaceType} · {room.layoutMode === "single" ? "single wall" : "walk-in"}
                  </span>
                  <em className={ready ? "room-ready" : "room-review"}>{ready ? "Approval eligible" : "Needs review"}</em>
                </button>
              );
            })}
          </div>
        </div>
        <div className="room-actions">
          <Button size="sm" variant="outline" onClick={onNewRoom}>
            <Plus />
            New room
          </Button>
          <Button size="sm" variant="outline" onClick={onDuplicateRoom}>
            Duplicate room
          </Button>
          <Button size="sm" variant="ghost" disabled={activeProject.rooms.length === 1} onClick={onDeleteRoom}>
            <Trash2 />
            Delete room
          </Button>
        </div>
      </div>
    </section>
  );
}

export default function ClosetDesigner({ authenticatedUser }: { authenticatedUser: { id: string; email: string; displayName: string } }) {
  const [workspace, rawSetWorkspace] = useState<LocalWorkspace>(initialWorkspace);
  const [actor, setActor] = useState({role:"Customer",id:authenticatedUser.email});
  const serverVersion = useRef(0);
  const saveQueue = useRef(Promise.resolve());
  const setWorkspace = (action: any) => rawSetWorkspace(current => {
    const next = typeof action === "function" ? action(current) : action;
    if(typeof action !== "function") return next;
    return {...next,projects:next.projects.map((item:any)=>{const before=current.projects.find(p=>p.id===item.id);return before?reconcileEdit(before,item,actor):item;})};
  });
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Loading shared projects…");
  const [interfaceMode, setInterfaceMode] = useState<"customer" | "eigsti">("customer");
  const [activeWallId, setActiveWallId] = useState<WallId>("wall-a");
  const [activeTab, setActiveTab] = useState("info");
  const [documentScope, setDocumentScope] = useState("project");
  const [activeSectionId, setActiveSectionId] = useState("a");
  const [focusedSectionId, setFocusedSectionId] = useState<string | null>(null);
  const [showSpacing, setShowSpacing] = useState(false);
  const [designView, setDesignView] = useState<"plan" | "elevation" | "3d">("plan");
  const [editorOpen, setEditorOpen] = useState(false);
  const [showDeviationList, setShowDeviationList] = useState(false);
  const [saved, setSaved] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const storedProject = workspace.projects.find((item) => item.id === workspace.activeProjectId) || workspace.projects[0];
  const activeProject = {...storedProject,name:projectDisplayName(storedProject)};
  const project = activeProject.rooms.find((item) => item.id === activeProject.activeRoomId) || activeProject.rooms[0];
  const setProject = (action: Project | ((current: Project) => Project)) =>
    setWorkspace((current) => {
      const job = current.projects.find((item) => item.id === current.activeProjectId) || current.projects[0];
      const room = job.rooms.find((item) => item.id === job.activeRoomId) || job.rooms[0];
      const next = typeof action === "function" ? (action as (current: Project) => Project)(room) : action;
      const sharedChanged = next.standards !== room.standards || next.designGuide !== room.designGuide || next.capacityAssumptions !== room.capacityAssumptions;
      const rooms = job.rooms.map((item) =>
        item.id === room.id
          ? { ...next, id: room.id }
          : sharedChanged
            ? {
                ...item,
                standards: next.standards,
                designGuide: next.designGuide,
                capacityAssumptions: next.capacityAssumptions,
              }
            : item,
      );
      return {
        ...current,
        projects: current.projects.map((item) => (item.id === job.id ? { ...item, rooms, updatedAt: new Date().toISOString() } : item)),
      };
    });
  const updateActiveJob = (patch: Partial<LocalJob>) =>
    setWorkspace((current) => ({
      ...current,
      projects: current.projects.map((item) => (item.id === activeProject.id ? { ...item, ...patch, updatedAt: new Date().toISOString() } : item)),
    }));
  const cornerConflicts = useMemo(() => roomPlanConflicts(project.room, project.walls), [project.room, project.walls]);
  const wallAudit = useMemo(() => auditWall(project.wall), [project.wall]);
  const componentAudits = useMemo(() => project.wall.sections.map((section) => auditSectionComponents(section, project.wall.height)), [project.wall.sections, project.wall.height]);
  const openingAudit = useMemo(() => auditOpeningConflicts(project.wall,project.standards), [project.wall, project.standards]);
  const standardWarnings = useMemo(() => standardWarningsForWall(project.wall, project.standards, project.designGuide, project.brief.spaceType), [project.wall, project.standards, project.designGuide, project.brief.spaceType]);
  const roomStandardWarnings = useMemo(
    () =>
      (project.layoutMode === "single" ? project.walls.filter((wall) => wall.id === "wall-b") : project.walls).flatMap((wall) =>
        wall.sections.flatMap((section, sectionIndex) =>
          standardWarningsForSection(section, wall.height, project.standards, sectionIndex, project.designGuide, project.brief.spaceType).map((warning: any) => ({ ...warning, wallId: wall.id, wallName: wall.name, sectionId: section.id, sectionNumber: sectionIndex + 1, sectionLabel: sectionForRoomReview(section, project.brief.spaceType).label })),
        ),
      ),
    [project.layoutMode, project.walls, project.standards, project.designGuide, project.brief.spaceType],
  );
  const componentPass = componentAudits.every((a) => a.pass);
  const fieldVerified = project.measurementStatus === "Field verified by Eigsti";
  const ready = fieldVerified && wallAudit.pass && componentPass && openingAudit.pass;
  const roomProjectAudit = useMemo(() => auditRoomProject(project), [project]);
  const wholeRoomReady = roomProjectAudit.pass;
  const placementFailures = wallAudit.checks.filter((check: any) => !check.pass && String(check.id).startsWith("interval-"));
  const nextSectionX = project.wall.sections.reduce((right, section) => Math.max(right, section.x + section.width), 0);
  const activeSection = project.wall.sections.find((s) => s.id === activeSectionId) || project.wall.sections[0];
  const activeSectionIndex = project.wall.sections.findIndex((section) => section.id === activeSection?.id);
  const activeStandardWarnings = useMemo(
    () => activeSection ? standardWarningsForSection(activeSection, project.wall.height, project.standards, activeSectionIndex, project.designGuide, project.brief.spaceType) : [],
    [activeSection, activeSectionIndex, project.wall.height, project.standards, project.designGuide, project.brief.spaceType],
  );
  const setWall = (patch: Partial<Wall>) =>
    setProject((p) => {
      const wall = { ...p.wall, ...patch };
      return {
        ...p,
        wall,
        walls: p.walls.map((item) => (item.id === activeWallId ? { ...item, ...patch } : item)),
      };
    });
  const selectWall = (id: WallId) => {
    const wall = project.walls.find((item) => item.id === id);
    if (!wall) return;
    setProject((current) => ({ ...current, wall }));
    setActiveWallId(id);
    setActiveSectionId(wall.sections[0]?.id || "");
    setFocusedSectionId(null);
  };
  const openDeviation = (warning: any) => {
    selectWall(warning.wallId);
    setActiveSectionId(warning.sectionId);
    setFocusedSectionId(warning.sectionId);
    setActiveTab("designer");
    setShowDeviationList(false);
  };
  const updateRoom = (room: Room) =>
    setProject((current) => {
      const walls = resizeRectangularRoomWalls(room, current.walls) as WallRecord[];
      const active = walls.find((wall) => wall.id === activeWallId) || walls[0];
      return { ...current, room, walls, wall: active };
    });
  const updateLayoutMode = (layoutMode: LayoutMode) =>
    setProject((current) => {
      const target = layoutMode === "single" ? current.walls.find((wall) => wall.id === "wall-b") || current.walls[0] : current.walls.find((wall) => wall.id === activeWallId) || current.walls[0];
      setActiveWallId(target.id);
      setActiveSectionId(target.sections[0]?.id || "");
      return { ...current, layoutMode, wall: target };
    });
  const updateSection = (id: string, patch: Partial<Section>) =>
    setWall({
      sections: project.wall.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  const changeType = (id: string, type: SectionType) => {
    const option = sectionTypeOptions.find((item) => item.value === type);
    updateSection(id, {
      type,
      label: option?.sectionLabel || type,
      components: type === "adjustable" && project.wall.sections.find(s=>s.id===id)?.components.every(c=>c.kind==="shelf") ? project.wall.sections.find(s=>s.id===id)!.components : editableComponents(type, project.wall.height, project.standards, project.designGuide),
    });
  };
  const removeSection = (id: string) => {
    const remaining = project.wall.sections.filter((s) => s.id !== id);
    setWall({ sections: remaining });
    if (id === activeSectionId) setActiveSectionId(remaining[0]?.id || "");
    if (id === focusedSectionId) setFocusedSectionId(null);
  };
  const addOpening = (kind: OpeningKind) => {
    const count = project.wall.openings.filter((opening) => opening.kind === kind).length + 1;
    setWall({ openings: [...project.wall.openings, makeOpening(kind, count)] });
  };
  const updateOpening = (id: string, patch: Partial<Opening>) =>
    setWall({
      openings: project.wall.openings.map((opening) => (opening.id === id ? { ...opening, ...patch } : opening)),
    });
  const removeOpening = (id: string) =>
    setWall({
      openings: project.wall.openings.filter((opening) => opening.id !== id),
    });
  const generateSuggestedLayout = () => {
    const suggestion = suggestSingleWallLayout(project.brief, project.wall, project.capacityAssumptions);
    const sections = suggestion.sections.map((item: any) => makeSection(newId("section"), item.type, item.x, item.width, item.label, project.wall.height, project.standards, project.designGuide));
    setWall({ sections });
    setActiveSectionId(sections[0]?.id || "");
    setActiveTab(interfaceMode === "customer" ? "plan" : "designer");
  };
  const toggleSpacing = () =>
    setShowSpacing((current) => {
      const next = !current;
      localStorage.setItem("eigsti-show-spacing", String(next));
      return next;
    });
  const activateRoom = (job: LocalJob, room: Project) => {
    setActiveWallId(room.wall.id);
    setActiveSectionId(room.wall.sections[0]?.id || "");
    setFocusedSectionId(null);
    setActiveTab("guided");
    setWorkspace((current) => ({
      ...current,
      activeProjectId: job.id,
      projects: current.projects.map((item) => (item.id === job.id ? { ...item, activeRoomId: room.id } : item)),
    }));
  };
  const selectProject = (id: string) => {
    const job = workspace.projects.find((item) => item.id === id);
    if (!job) return;
    const room = job.rooms.find((item) => item.id === job.activeRoomId) || job.rooms[0];
    activateRoom(job, room);
  };
  const selectRoom = (id: string) => {
    const room = activeProject.rooms.find((item) => item.id === id);
    if (room) activateRoom(activeProject, room);
  };
  const newRoom = () => {
    const room = blankRoom(`Room ${activeProject.rooms.length + 1}`, project);
    setWorkspace((current) => ({
      ...current,
      projects: current.projects.map((item) =>
        item.id === activeProject.id
          ? {
              ...item,
              activeRoomId: room.id,
              rooms: [...item.rooms, room],
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    setActiveWallId(room.wall.id);
    setActiveSectionId("");
    setActiveTab("guided");
  };
  const duplicateRoom = () => {
    const room = normalizeProject(duplicateRoomRecord(project, newId("room")));
    setWorkspace((current) => ({
      ...current,
      projects: current.projects.map((item) =>
        item.id === activeProject.id
          ? {
              ...item,
              activeRoomId: room.id,
              rooms: [...item.rooms, room],
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    setActiveWallId(room.wall.id);
    setActiveSectionId(room.wall.sections[0]?.id || "");
  };
  const deleteRoom = () => {
    if (activeProject.rooms.length === 1 || !window.confirm(`Delete ${project.name}? This cannot be undone.`)) return;
    const rooms = activeProject.rooms.filter((item) => item.id !== project.id);
    const room = rooms[0];
    setWorkspace((current) => ({
      ...current,
      projects: current.projects.map((item) =>
        item.id === activeProject.id
          ? {
              ...item,
              rooms,
              activeRoomId: room.id,
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    setActiveWallId(room.wall.id);
    setActiveSectionId(room.wall.sections[0]?.id || "");
  };
  const newLocalProject = () => {
    const room = blankRoom("Room 1", normalizeProject(initialProject));
    const job = createProjectRecord(`New project ${workspace.projects.length + 1}`, room, newId("project"), room.id) as LocalJob;
    setWorkspace((current) => ({
      ...current,
      activeProjectId: job.id,
      projects: [...current.projects, job],
    }));
    setActiveWallId(room.wall.id);
    setActiveSectionId("");
    setActiveTab("guided");
  };
  const deleteLocalProject = () => {
    if(actor.role !== "Admin" || activeProject.status !== "Archived") { window.alert("Only Admin can permanently delete an archived project."); return; }
    if (!window.confirm(`Permanently delete ${activeProject.name}, its rooms, and all revision history? This cannot be undone.`)) return;
    const projects = workspace.projects.filter((item) => item.id !== activeProject.id);
    if (!projects.length) projects.push(createProjectRecord("Untitled project", initialProject, newId("project"), newId("room")) as LocalJob);
    const job = projects[0],
      room = job.rooms.find((item) => item.id === job.activeRoomId) || job.rooms[0];
    setWorkspace({ ...workspace, projects, activeProjectId: job.id });
    setActiveWallId(room.wall.id);
    setActiveSectionId(room.wall.sections[0]?.id || "");
  };
  const importProject = (raw: any) => {
    const imported = normalizeWorkspace(raw, normalizeProject, initialProject, newId) as LocalWorkspace;
    const source = imported.projects[0];
    const rooms = source.rooms.map((room) => ({ ...room, id: newId("room") }));
    const job: LocalJob = {
      ...source,
      id: newId("project"),
      name: `${source.name} (imported)`,
      status: "Draft",
      workflow: {...workflow(source),pending:null},
      rooms,
      activeRoomId: rooms[0].id,
      updatedAt: new Date().toISOString(),
    };
    setWorkspace((current) => ({
      ...current,
      activeProjectId: job.id,
      projects: [...current.projects, job],
    }));
    const room = rooms[0];
    setActiveWallId(room.wall.id);
    setActiveSectionId(room.wall.sections[0]?.id || "");
    setActiveTab("guided");
  };
  const applyLoadedWorkspace = (next: LocalWorkspace) => {
    rawSetWorkspace(next);
    const job = next.projects.find((item) => item.id === next.activeProjectId) || next.projects[0];
    const room = job?.rooms.find((item) => item.id === job.activeRoomId) || job?.rooms[0];
    if (room) {
      setActiveWallId(room.wall.id);
      setActiveSectionId(room.wall.sections[0]?.id || "");
    }
  };
  const persistWorkspace = (next: LocalWorkspace, checkpoint = false, reason = "Autosave") => {
    if (!staff(actor)) return Promise.resolve();
    setSaveStatus("Saving online…");
    saveQueue.current = saveQueue.current.then(async () => {
      const response = await fetch("/api/workspace", { method:"PUT", headers:{"content-type":"application/json"}, body:JSON.stringify({ workspace:next, expectedVersion:serverVersion.current, checkpoint, reason }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The shared project could not be saved.");
      serverVersion.current = result.version;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(next));
      setSaveStatus("Saved online");
    }).catch((error) => setSaveStatus(error instanceof Error ? error.message : "Online save failed — your device backup is retained."));
    return saveQueue.current;
  };
  const save = async () => {
    await persistWorkspace(workspace, true, "Manual save");
    setSaved(true);
    setTimeout(() => setSaved(false), 1400);
  };
  const reload = async () => {
    setSaveStatus("Loading shared projects…");
    const response = await fetch("/api/workspace", { cache:"no-store" });
    const result = await response.json();
    if (!response.ok || !result.workspace) { setSaveStatus(result.error || "No shared project is available."); return; }
    const next = normalizeWorkspace(result.workspace, normalizeProject, initialProject, newId) as LocalWorkspace;
    serverVersion.current = result.version;
    applyLoadedWorkspace(next);
    setSaveStatus("Saved online");
  };
  const exportJson = () => {
    const exportWorkspace = {
      version: workspace.version,
      activeProjectId: activeProject.id,
      projects: [activeProject],
    };
    const blob = new Blob([JSON.stringify(exportWorkspace, null, 2)], {
        type: "application/json",
      }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${
      activeProject.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "eigsti-project"
    }.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  useEffect(() => {
    try { setShowSpacing(localStorage.getItem("eigsti-show-spacing") === "true"); } catch {}
    void (async () => {
      try {
        const response = await fetch("/api/workspace", { cache:"no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Shared projects are unavailable.");
        const nextActor = { role:result.user.role, id:result.user.email };
        setActor(nextActor);
        let restoredMode: "customer" | "eigsti" = "customer";
        try { restoredMode = readDesignMode(localStorage, authenticatedUser.id, nextActor.role); } catch {}
        setInterfaceMode(restoredMode);
        setActiveTab(restoredMode === "eigsti" ? "designer" : "info");
        serverVersion.current = result.version;
        if (result.workspace?.projects?.length) {
          applyLoadedWorkspace(normalizeWorkspace(result.workspace, normalizeProject, initialProject, newId) as LocalWorkspace);
        } else if (["Admin","Carpenter / PM"].includes(nextActor.role)) {
          const stored = localStorage.getItem(WORKSPACE_STORAGE_KEY);
          const legacy = localStorage.getItem(LEGACY_STORAGE_KEY) || localStorage.getItem("eigsti-closet-v22") || localStorage.getItem("eigsti-closet-v21") || localStorage.getItem("eigsti-closet-v20") || localStorage.getItem("eigsti-closet-v19") || localStorage.getItem("eigsti-closet-v18") || localStorage.getItem("eigsti-closet-v17") || localStorage.getItem("eigsti-closet-v16") || localStorage.getItem("eigsti-closet-v15") || localStorage.getItem("eigsti-closet-v14") || localStorage.getItem("eigsti-closet-v13") || localStorage.getItem("eigsti-closet-v12") || localStorage.getItem("eigsti-closet-v11") || localStorage.getItem("eigsti-closet-v10") || localStorage.getItem("eigsti-closet-v9") || localStorage.getItem("eigsti-closet-v7");
          const migrated = stored || legacy ? normalizeWorkspace(JSON.parse(stored || legacy || "null"), normalizeProject, initialProject, newId) as LocalWorkspace : initialWorkspace;
          applyLoadedWorkspace(migrated);
          const savedResponse = await fetch("/api/workspace", { method:"PUT", headers:{"content-type":"application/json"}, body:JSON.stringify({ workspace:migrated, expectedVersion:result.version, checkpoint:true, reason:stored || legacy ? "Local project migration" : "Production workspace initialized" }) });
          const savedResult = await savedResponse.json();
          if (!savedResponse.ok) throw new Error(savedResult.error || "The shared workspace could not be initialized.");
          serverVersion.current = savedResult.version;
        }
        setSaveStatus("Saved online");
      } catch (error) {
        setSaveStatus(error instanceof Error ? error.message : "Shared projects are unavailable.");
      } finally { setHydrated(true); }
    })();
  }, []);
  useEffect(() => {
    if (!hydrated || !staff(actor)) return;
    const timer = setTimeout(() => {
      try { localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace)); } catch {}
      void persistWorkspace(workspace);
    }, 700);
    return () => clearTimeout(timer);
  }, [workspace, hydrated, actor.role]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const copy = roundTripProject(project);
    if (!nearlyEqual(copy.wall.width, project.wall.width)) throw new Error("Round-trip changed geometry");
  }, [project]);
  useEffect(() => {
    if (!hydrated) return;
    try { saveDesignMode(localStorage, authenticatedUser.id, actor.role, interfaceMode); } catch {}
  }, [hydrated, interfaceMode, actor.role, authenticatedUser.id]);
  const roleBar = <section className="workflow-rolebar"><div><strong>{authenticatedUser.displayName}</strong><p>{actor.id}</p></div><span className="account-role">{actor.role}</span><a href="/signout-with-chatgpt?return_to=/">Sign out</a></section>;
  const applyReviewAction = async (action:string,input:any) => {
    const response = await fetch("/api/workspace/review", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({ projectId:activeProject.id, action, input, expectedVersion:serverVersion.current }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The review action could not be saved.");
    serverVersion.current = result.version;
    rawSetWorkspace(current=>({...current,projects:current.projects.map(p=>p.id===result.project.id?result.project:p)}));
    setSaveStatus("Saved online");
  };
  const renderSnapshot = (snapshot:any,label:string) => <><ProjectPackage project={snapshot} approvalLabel={label}/>{snapshot.rooms.map((room:any)=><Closet3D key={room.id} project={room}/>)}</>;
  const reviewPanel = <ReviewWorkflow key={activeProject.id} project={activeProject} actor={actor} onAction={applyReviewAction} renderSnapshot={renderSnapshot}/>;
  if(activeProject.status === "Archived" && staff(actor)) return <div className="app-shell">{roleBar}<h1>Archived project</h1><label>Project<select value={activeProject.id} onChange={e=>selectProject(e.target.value)}>{workspace.projects.map(p=><option key={p.id} value={p.id}>{projectDisplayName(p)} — {p.status}</option>)}</select></label>{reviewPanel}{actor.role === "Admin" && <Button variant="destructive" onClick={deleteLocalProject}>Permanently delete archived project</Button>}</div>;
  if(actor.role === "Customer") {
    const shared=workspace.projects.filter(p=>canAccess(p,actor)&&p.status!=="Archived");
    const selected=shared.find(p=>p.id===activeProject.id)||shared[0];
    return <div className="app-shell">{roleBar}<h1>Customer review</h1>{!selected?<p>No projects are explicitly shared with this customer email.</p>:<><label>Shared project<select value={selected.id} onChange={e=>selectProject(e.target.value)}>{shared.map(p=><option key={p.id} value={p.id}>{projectDisplayName(p)}</option>)}</select></label><ReviewWorkflow key={selected.id} project={selected} actor={actor} onAction={applyReviewAction} renderSnapshot={renderSnapshot}/></>}</div>;
  }
  return (
    <main className={`app-shell mode-${interfaceMode}`}>
      {roleBar}
      <p className="construction-stamp">{activeProject.status} · {constructionLabel(activeProject)}</p>
      <header className="topbar">
        <div>
          <p className="eyebrow">Eigsti Construction</p>
          <h1>Storage Designer</h1>
          <p>{interfaceMode === "customer" ? "Plan your storage space" : "Eigsti Design Tools · exact inches · true-scale plans and elevations"}</p>
        </div>
        {interfaceMode === "eigsti" ? (
          <div className="status-badges">
            <div className={`build-badge ${wholeRoomReady ? "ready" : "blocked"}`}>
              {wholeRoomReady ? <Check size={16} /> : <ShieldAlert size={16} />} {wholeRoomReady ? `${project.layoutMode === "single" ? "Main wall" : "Whole room"} approval eligible` : `${project.layoutMode === "single" ? "Main wall" : "Whole room"} not approved`}
            </div>
            {project.layoutMode === "walk-in" && cornerConflicts.length > 0 && (
              <div className="standard-badge corner-badge">
                <ShieldAlert size={16} />
                {cornerConflicts.length} room {cornerConflicts.length === 1 ? "conflict" : "conflicts"}
              </div>
            )}
            {roomStandardWarnings.length > 0 && (
              <div className="deviation-menu">
                <button type="button" className="standard-badge" aria-expanded={showDeviationList} onClick={() => setShowDeviationList((open) => !open)}>
                  <ShieldAlert size={16} />
                  {roomStandardWarnings.length} standard {roomStandardWarnings.length === 1 ? "deviation" : "deviations"}
                  <span>{showDeviationList ? "Hide" : "Show"}</span>
                </button>
                {showDeviationList && (
                  <div className="deviation-popover" role="region" aria-label="Standard deviations">
                    <header>
                      <strong>Advisory standard deviations</strong>
                      <small>These do not block or change the drawing.</small>
                    </header>
                    <div>
                      {roomStandardWarnings.map((warning: any) => (
                        <button type="button" key={`${warning.wallId}-${warning.sectionId}-${warning.id}`} onClick={() => openDeviation(warning)}>
                          <b>{warning.wallName} · Section {warning.sectionNumber} — {warning.sectionLabel}</b>
                          <span>{warning.message}</span>
                          <small>Open and focus this section</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="customer-draft-status">
            <span>Planning draft</span>
            <small>Eigsti will verify before construction</small>
          </div>
        )}
      </header>
      <nav className="mode-switch" aria-label="Choose design mode">
        <button
          type="button"
          className={interfaceMode === "customer" ? "active" : ""}
          aria-pressed={interfaceMode === "customer"}
          onClick={() => {
            setInterfaceMode("customer");
            setActiveTab("info");
            setFocusedSectionId(null);
            setShowDeviationList(false);
          }}
        >
          <strong>Customer Design</strong>
          <span>Simple planning steps</span>
        </button>
        <button
          type="button"
          className={interfaceMode === "eigsti" ? "active" : ""}
          aria-pressed={interfaceMode === "eigsti"}
          onClick={() => {
            setInterfaceMode("eigsti");
            setActiveTab("designer");
          }}
        >
          <strong>Eigsti Design Tools</strong>
          <span>Technical editing and build review</span>
        </button>
      </nav>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="workspace">
        <TabsList className={interfaceMode === "customer" ? "customer-tabs" : "eigsti-tabs"}>
          {interfaceMode === "customer" ? (
            <>
              <TabsTrigger value="info">
                <b>1</b>Project &amp; room
              </TabsTrigger>
              <TabsTrigger value="guided">
                <b>2</b>Storage needs
              </TabsTrigger>
              <TabsTrigger value="plan">
                <b>3</b>Room plan
              </TabsTrigger>
              <TabsTrigger value="customer-review">
                <b>4</b>Review &amp; submit
              </TabsTrigger>
              <TabsTrigger value="guide">Design guide</TabsTrigger>
            </>
          ) : (
            <>
              <TabsTrigger value="guided">Guided setup</TabsTrigger>
              <TabsTrigger value="designer">Design workspace</TabsTrigger>
              <TabsTrigger value="review">Project review</TabsTrigger>
              <TabsTrigger value="approvals">Review &amp; approvals</TabsTrigger>
              <TabsTrigger value="package">Project documents</TabsTrigger>
              <TabsTrigger value="guide">Design guide</TabsTrigger>

              {actor.role === "Admin" && <TabsTrigger value="rules">Admin settings</TabsTrigger>}
            </>
          )}
        </TabsList>
      {interfaceMode === "eigsti" && <ProjectRoomBar workspace={workspace} activeProject={activeProject} activeRoom={project} saveStatus={saveStatus} onSelectProject={selectProject} onRenameProject={(name) => updateActiveJob({ name })} onNewProject={newLocalProject} onDeleteProject={deleteLocalProject} onSelectRoom={selectRoom} onNewRoom={newRoom} onDuplicateRoom={duplicateRoom} onDeleteRoom={deleteRoom} />}
      {interfaceMode === "eigsti" && <ProjectDetails project={activeProject} onChange={updateActiveJob} />}
      {interfaceMode === "eigsti" && activeTab !== "designer" && (
        <RoomWallNav
          project={project}
          activeWallId={activeWallId}
          cornerConflicts={cornerConflicts}
          onNameChange={(name) => setProject((current) => ({ ...current, name }))}
          onRoomChange={updateRoom}
          onBriefChange={(patch) =>
            setProject((current) => ({
              ...current,
              brief: { ...current.brief, ...patch },
            }))
          }
          onLayoutChange={updateLayoutMode}
          onSelectWall={selectWall}
        />
      )}

        <TabsContent value="info">
          <div className="customer-start">
            <ProjectDetails project={activeProject} onChange={updateActiveJob} />
            <RoomWallNav
              project={project}
              activeWallId={activeWallId}
              cornerConflicts={cornerConflicts}
              onNameChange={(name) => setProject((current) => ({ ...current, name }))}
              onRoomChange={updateRoom}
              onBriefChange={(patch) =>
                setProject((current) => ({
                  ...current,
                  brief: { ...current.brief, ...patch },
                }))
              }
              onLayoutChange={updateLayoutMode}
              onSelectWall={selectWall}
            />
            <div className="customer-next">
              <Button onClick={() => setActiveTab("guided")}>Continue to storage needs</Button>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="guided">
          <GuidedSetup
            project={project}
            onProjectChange={(next) =>
              setProject((current) => ({
                ...next,
                walls: current.walls.map((wall) => (wall.id === activeWallId ? next.wall : wall)),
              }))
            }
            onGenerate={generateSuggestedLayout}
            onSelectWall={selectWall}
          />
          {interfaceMode === "customer" && (
            <div className="customer-next">
              <Button variant="outline" onClick={() => setActiveTab("info")}>
                Back
              </Button>
              <Button onClick={() => setActiveTab("plan")}>Continue to room plan</Button>
            </div>
          )}
        </TabsContent>
        <TabsContent value="customer-review">
          <CustomerReview job={activeProject} room={project} onEdit={setActiveTab} onPrepare={() => {setInterfaceMode("eigsti");setActiveTab("approvals");}} />
        </TabsContent>
        <TabsContent value={activeTab === "plan" ? "plan" : "designer"} className="unified-design">
          <section className="editor-toolbar">
            <div>
              <p className="eyebrow">Design workspace</p>
              <h2>
                {project.name} · {project.wall.name}
              </h2>
              <span>
                {fmt(project.wall.width)}&quot; W × {fmt(project.wall.height)}
                &quot; H · {project.wall.side} wall
              </span>
            </div>
            <label>
              <span>Wall</span>
              <select value={activeWallId} onChange={(e) => selectWall(e.target.value as WallId)}>
                {(project.layoutMode === "single" ? project.walls.filter((wall) => wall.id === "wall-b") : project.walls).map((wall) => (
                  <option key={wall.id} value={wall.id}>
                    {wall.name} — {wall.side}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Measurement status</span>
              <select value={project.measurementStatus} onChange={(e) => setProject({ ...project, measurementStatus: e.target.value })}>
                <option>Approximate / planning only</option>
                <option>Measured by customer</option>
                <option>Field verified by Eigsti</option>
              </select>
            </label>
            <div className={wholeRoomReady ? "editor-approval ready" : "editor-approval blocked"}>
              {wholeRoomReady ? <Check /> : <ShieldAlert />}
              {wholeRoomReady ? "Approval eligible" : "Not approved"}
            </div>
          </section>
          <div className={focusedSectionId ? "main-grid focused" : "main-grid"}>
            <section className="drawing-panel">
              {!fieldVerified && (
                <aside className="planning-notice compact">
                  <ShieldAlert />
                  <div>
                    <strong>Planning concept only</strong>
                    <p>Final measurements and design must be field verified by Eigsti Construction before fabrication.</p>
                  </div>
                </aside>
              )}
              <div className="workspace-view-switch" role="group" aria-label="Design view">
                {([['plan','Room plan'],['elevation','Wall elevation'],['3d','3D']] as const).map(([view,label]) => <Button key={view} aria-pressed={designView === view} variant={designView === view ? "default" : "outline"} onClick={() => setDesignView(view)}>{label}</Button>)}
              </div>
              <label className="touch-section-select">Section
                <select value={activeSection?.id || ""} onChange={(e) => { setActiveSectionId(e.target.value); setFocusedSectionId(null); setEditorOpen(true); }}>
                  {!project.wall.sections.length && <option value="">No sections yet</option>}
                  {project.wall.sections.map((section,index) => <option key={section.id} value={section.id}>Section {index+1} — {section.label}</option>)}
                </select>
              </label>
              {designView === "3d" ? <Closet3D project={project} /> : designView === "plan" ? <OverheadPlan project={project} activeWallId={activeWallId} conflicts={cornerConflicts} onSelectWall={selectWall} /> : <>
              <div className="panel-heading">
                <div>
                  <h2>{project.wall.name} elevation</h2>
                  <p>
                    {focusedSectionId && activeSection ? `Focused on Section ${activeSectionIndex + 1} — ${activeSection.label}. ` : ""}
                    Shelf heights use their authoritative top or bottom AFF reference.
                  </p>
                </div>
                <div className="drawing-tools">
                  <span>1 SVG unit = 1 inch</span>
                  <Button className={focusedSectionId ? "focus-section active" : "focus-section"} size="sm" variant="outline" disabled={!activeSection} aria-pressed={Boolean(focusedSectionId)} onClick={() => setFocusedSectionId((current) => (current ? null : activeSection?.id || null))}>
                    {focusedSectionId ? "Exit section focus" : `Focus on Section ${activeSectionIndex + 1}`}
                  </Button>
                  <Button size="sm" variant="outline" disabled={!activeSection} aria-pressed={showSpacing} onClick={toggleSpacing}>
                    {showSpacing ? <EyeOff /> : <Eye />}
                    {showSpacing ? "Hide" : "Show"} vertical spacing
                  </Button>
                </div>
              </div>
              {focusedSectionId && activeSection && (
                <div className="focus-banner">
                  <Eye />
                  <span>
                    <strong>Section {activeSectionIndex + 1} focus</strong>Other sections are dimmed. Only this section&apos;s component and construction settings are shown.
                  </span>
                </div>
              )}
              {project.wall.sections.length > 0 && (
                <nav className="elevation-section-picker" aria-label="Choose and focus a section in the elevation">
                  {project.wall.sections.map((section, index) => (
                    <button
                      type="button"
                      key={section.id}
                      className={section.id === activeSection?.id ? "active" : ""}
                      aria-pressed={section.id === focusedSectionId}
                      onClick={() => {
                        setActiveSectionId(section.id);
                        setFocusedSectionId(section.id);
                      }}
                    >
                      <b>Section {index + 1}</b>
                      <span>{section.label}</span>
                    </button>
                  ))}
                </nav>
              )}
              <div className="canvas">
                <Elevation spaceType={project.brief.spaceType} wall={project.wall} standards={project.standards} guide={project.designGuide} activeSectionId={activeSection?.id} focusedSectionId={focusedSectionId} showSpacing={showSpacing} />
              </div>
              </>}
            </section>
            <aside className="controls touch-editor">
              <Button className="editor-toggle" aria-expanded={editorOpen} onClick={() => setEditorOpen(!editorOpen)}>{editorOpen ? "Collapse editor" : "Edit sections & dimensions"}</Button>
              <div className={editorOpen ? "editor-body open" : "editor-body"}>
              <section className="control-card compact-sections">
                <div className="card-title">
                  <div>
                    <h2>Sections</h2>
                    <p className="card-help">Position the sections; edit construction details in the selected section below the drawing.</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const s = makeSection(newId("section"), "shelves", nextSectionX, 24, "Shelves", project.wall.height, project.standards, project.designGuide);
                      setWall({ sections: [...project.wall.sections, s] });
                      setActiveSectionId(s.id);
                    }}
                  >
                    <Plus /> Add
                  </Button>
                </div>
                {placementFailures.map((failure: any) => (
                  <div className="section-overflow" key={failure.id}>
                    <ShieldAlert /> {failure.message}
                  </div>
                ))}
                {project.wall.sections.map((s, i) => (
                  <div className={`section-editor compact ${s.id === activeSectionId ? "active" : ""}`} key={s.id}>
                    <strong>{i + 1}</strong>
                    <Select value={s.type} onValueChange={(type: SectionType) => changeType(s.id, type)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sectionTypeOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <label className="section-dimension">
                      <span>From left</span>
                      <input
                        aria-label={`Section ${i + 1} from left corner`}
                        type="number"
                        inputMode="decimal"
                        step=".25"
                        value={s.x}
                        onFocus={selectNumber}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          selectNumber(e);
                        }}
                        onChange={(e) => updateSection(s.id, { x: Number(e.target.value) })}
                      />
                    </label>
                    <label className="section-dimension">
                      <span>Width</span>
                      <input
                        aria-label={`Section ${i + 1} width`}
                        type="number"
                        inputMode="decimal"
                        step=".25"
                        value={s.width}
                        onFocus={selectNumber}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          selectNumber(e);
                        }}
                        onChange={(e) => updateSection(s.id, { width: Number(e.target.value) })}
                      />
                    </label>
                    <Button aria-label={`Edit section ${i + 1} components`} size="icon" variant="ghost" onClick={() => setActiveSectionId(s.id)}>
                      <Settings2 />
                    </Button>
                    <Button aria-label={`Remove section ${i + 1}`} size="icon" variant="ghost" onClick={() => removeSection(s.id)}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </section>
              {activeSection && (
                <ComponentEditor
                  section={sectionForRoomReview(activeSection, project.brief.spaceType)}
                  sections={project.wall.sections}
                  standards={project.standards}
                  guide={project.designGuide}
                  wallHeight={project.wall.height}
                  wallWidth={project.wall.width}
                  outOfStandard={activeStandardWarnings.length > 0}
                  onSelectSection={(id) => {
                    setActiveSectionId(id);
                    if (focusedSectionId) setFocusedSectionId(id);
                  }}
                  onSectionChange={(patch) => updateSection(activeSection.id, patch)}
                  onChange={(components) => updateSection(activeSection.id, { components })}
                  onApplyStandards={() =>
                    updateSection(activeSection.id, {
                      depth: project.standards.sectionDepth,
                      panelThickness: project.standards.sideThickness,
                      rodSetback: project.standards.rodCenterlineSetback,
                      drawerSideClearance: project.standards.drawerSideClearance,
                      type: sectionForRoomReview(activeSection, project.brief.spaceType).type,
                      components: editableComponents(sectionForRoomReview(activeSection, project.brief.spaceType).type, project.wall.height, project.standards, project.designGuide),
                    })
                  }
                />
              )}{" "}
              <SupportTakeoff wall={project.wall} standards={project.standards}/>
              <details className="control-card collapsible-card">
                <summary>
                  <span>
                    <strong>Fixed items</strong>
                    <small>{project.wall.openings.length ? `${project.wall.openings.filter((item) => item.kind === "door").length} doors · ${project.wall.openings.filter((item) => item.kind === "window").length} windows · ${openingAudit.pass ? "no conflicts" : "conflict found"}` : "None entered"}</small>
                  </span>
                  <b>Edit</b>
                </summary>
                <div className="opening-actions">
                  <Button variant="outline" size="sm" onClick={() => addOpening("door")}>
                    <Plus /> Door
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addOpening("window")}>
                    <Plus /> Window
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addOpening("washer")}>
                    <Plus /> Washer
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addOpening("dryer")}>
                    <Plus /> Dryer
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addOpening("sink")}>
                    <Plus /> Sink
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addOpening("fixed")}>
                    <Plus /> Other
                  </Button>
                </div>
                {project.wall.openings.map((opening, index) => (
                  <article className="opening-editor" key={opening.id}>
                    <div className="opening-editor-head">
                      <strong>F{index + 1}</strong>
                      <label>
                        <span>Type</span>
                        <select
                          value={opening.kind}
                          onChange={(e) => {
                            const kind = e.target.value as OpeningKind;
                            updateOpening(opening.id, {
                              kind,
                              depth: ["door", "window"].includes(kind) ? undefined : opening.depth || 24,
                              ...(kind === "door" ? { hinge: opening.hinge || "left", swing: opening.swing || "in" } : {}),
                            });
                          }}
                        >
                          <option value="door">Door</option>
                          <option value="window">Window</option>
                          <option value="washer">Washer</option>
                          <option value="dryer">Dryer</option>
                          <option value="sink">Utility sink</option>
                          <option value="fixed">Other fixed item</option>
                        </select>
                      </label>
                      <label>
                        <span>Name</span>
                        <input value={opening.label} onChange={(e) => updateOpening(opening.id, { label: e.target.value })} />
                      </label>
                      <Button aria-label={`Remove ${opening.label}`} size="icon" variant="ghost" onClick={() => removeOpening(opening.id)}>
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="opening-dimensions">
                      <NumberField label="From left corner" value={opening.x} onChange={(x) => updateOpening(opening.id, { x })} />
                      <NumberField label="Bottom AFF" value={opening.bottom} onChange={(bottom) => updateOpening(opening.id, { bottom })} />
                      <NumberField label="Width" value={opening.width} onChange={(width) => updateOpening(opening.id, { width })} />
                      <NumberField label="Height" value={opening.height} onChange={(height) => updateOpening(opening.id, { height })} />
                      {opening.kind === "door" && (
                        <>
                          <label className="field">
                            <span>Hinge side</span>
                            <select value={opening.hinge || "left"} onChange={(e) => updateOpening(opening.id, { hinge: e.target.value as "left" | "right" })}>
                              <option value="left">Left</option>
                              <option value="right">Right</option>
                            </select>
                          </label>
                          <label className="field">
                            <span>Swing</span>
                            <select value={opening.swing || "in"} onChange={(e) => updateOpening(opening.id, { swing: e.target.value as "in" | "out" })}>
                              <option value="in">Into room</option>
                              <option value="out">Out of room</option>
                            </select>
                          </label>
                        </>
                      )}
                      {!["door", "window"].includes(opening.kind) && <NumberField label="Depth into room" value={opening.depth || 0} onChange={(depth) => updateOpening(opening.id, { depth })} />}
                    </div>
                  </article>
                ))}
              </details>
              <details className="control-card collapsible-card audit">
                <summary>
                  <span>
                    <strong>Review</strong>
                    <small>
                      {wallAudit.pass && componentPass && openingAudit.pass ? "Geometry passes" : `${[...wallAudit.checks, ...componentAudits.flatMap((a) => a.checks), ...openingAudit.checks].filter((c: any) => !c.pass).length} blocking issues`} · {standardWarnings.length} advisories · {fieldVerified ? "field verified" : "verification required"}
                    </small>
                  </span>
                  <b>Details</b>
                </summary>
                {wallAudit.checks.map((c: any) => (
                  <div key={c.id} className={c.pass ? "pass" : "fail"}>
                    {c.pass ? <Check /> : <ShieldAlert />}
                    <span>{c.message}</span>
                  </div>
                ))}
                {componentAudits
                  .flatMap((a) => a.checks)
                  .filter((c) => !c.pass)
                  .map((c) => (
                    <div key={c.id} className="fail">
                      <ShieldAlert />
                      <span>{c.message}</span>
                    </div>
                  ))}
                {openingAudit.checks.map((c: any) => (
                  <div key={c.id} className={c.pass ? "pass" : "fail"}>
                    {c.pass ? <Check /> : <ShieldAlert />}
                    <span>{c.message}</span>
                  </div>
                ))}
                {standardWarnings.map((warning: any) => (
                  <div key={warning.id} className="advisory">
                    <ShieldAlert />
                    <span>
                      <strong>Out of standard:</strong> {warning.message}
                    </span>
                  </div>
                ))}
                {!fieldVerified && (
                  <div className="fail">
                    <ShieldAlert />
                    <span>Build approval requires “Field verified by Eigsti.”</span>
                  </div>
                )}
              </details>
              <details className="control-card collapsible-card project-actions-menu">
                <summary>
                  <span>
                    <strong>Project actions</strong>
                    <small>{saveStatus}</small>
                  </span>
                  <b>Open</b>
                </summary>
                <div className="actions">
                  <Button onClick={save}>
                    <Save />
                    {saved ? "Saved" : "Save now"}
                  </Button>
                  <Button variant="outline" onClick={reload}>
                    <RotateCcw />
                    Reload shared project
                  </Button>
                  <Button variant="outline" onClick={exportJson}>
                    <Download />
                    Export project
                  </Button>
                  <Button variant="outline" onClick={() => importRef.current?.click()}>
                    Import project
                  </Button>
                  <input
                    ref={importRef}
                    hidden
                    type="file"
                    accept="application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) f.text().then((t) => importProject(JSON.parse(t)));
                      e.target.value = "";
                    }}
                  />
                </div>
              </details>
              </div>
            </aside>
          </div>
          {interfaceMode === "customer" && <div className="customer-next"><Button variant="outline" onClick={() => setActiveTab("guided")}>Back to storage needs</Button><Button onClick={() => setActiveTab("customer-review")}>Review planning request</Button></div>}
        </TabsContent>
        <TabsContent value="approvals">{reviewPanel}</TabsContent>
        <TabsContent value="review">
          <ProjectDashboard
            project={activeProject}
            onSelectRoom={(id) => {
              selectRoom(id);
              setActiveTab("guided");
            }}
          />
        </TabsContent>
        <TabsContent value="package">
          <section className="control-card document-scope">
            <h2>Project documents</h2>
            <label>View and print<select value={documentScope} onChange={(e) => setDocumentScope(e.target.value)}><option value="project">Entire project</option><option value="room">Selected room — {project.name}</option><option value="wall">Selected wall — {project.wall.name}</option></select></label>
            <p>Choose the room and wall above. Printing includes only the scope shown below.</p>
          </section>
          {documentScope === "wall" ? <BuildSheet approvalLabel={constructionLabel(activeProject)} project={project} ready={ready} wallAudit={wallAudit} componentAudits={componentAudits} openingAudit={openingAudit} standardWarnings={standardWarnings} /> : <ProjectPackage project={documentScope === "room" ? { ...activeProject, rooms: activeProject.rooms.filter((room) => room.id === project.id) } : activeProject} roomOnly={documentScope === "room"} approvalLabel={constructionLabel(activeProject)} />}
        </TabsContent>
        <TabsContent value="guide">
          <DesignGuide standards={project.standards} guide={project.designGuide} />
        </TabsContent>
        <TabsContent value="build">
          <BuildSheet approvalLabel={constructionLabel(activeProject)} project={project} ready={ready} wallAudit={wallAudit} componentAudits={componentAudits} openingAudit={openingAudit} standardWarnings={standardWarnings} />
        </TabsContent>
        <TabsContent value={actor.role === "Admin" ? "rules" : "admin-unavailable"}>
          <div className="rules-grid">
            <AccountAdmin />
            <StandardsEditor standards={project.standards} onChange={(standards) => setProject((current) => ({ ...current, standards }))} />
            <DesignGuideEditor guide={project.designGuide} onChange={(designGuide) => setProject((current) => ({ ...current, designGuide }))} />
            <CapacityAssumptionsEditor assumptions={project.capacityAssumptions} onChange={(capacityAssumptions) => setProject((current) => ({ ...current, capacityAssumptions }))} />
            <CapacityProof project={project} />
            <section className="control-card">
              <h2>Project and room rules</h2>
              <ul>
                <li>Customer Design is the default four-step planning workflow; Eigsti Design Tools contains technical editing, project review, packages, build sheets, and admin settings.</li>
                <li>Switching interface modes changes navigation and wording only; it never changes saved project geometry.</li>
                <li>A local project can contain multiple independently measured rooms.</li>
                <li>Each room preserves its own dimensions, walls, fixed items, sections, layout mode, and verification status.</li>
                <li>Standards, Design Guide values, and capacity assumptions are shared across rooms in the active project.</li>
                <li>Changes autosave to the shared workspace after a short delay; Save now also records a named server checkpoint.</li>
                <li>The Detailed Editor keeps authoritative position and AFF inputs visible while secondary construction, fixed-item, audit, and project actions remain collapsible.</li>
                <li>The compact plan reference uses the same true-scale room geometry as the full Room Plan tab.</li>
                <li>Section focus dims other elevation sections and hides unrelated editor panels; switching section tabs moves the focus without changing geometry.</li>
                <li>Collapsing an editor area or entering focus changes presentation only and never changes geometry.</li>
                <li>Duplicating a room copies every dimension but assigns a new permanent room identity.</li>
                <li>Older single-room save files migrate into a one-room project without changing geometry.</li>
                <li>Deleting a room or project requires confirmation and is not reversible.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Authoritative drawing contract</h2>
              <ul>
                <li>Internal unit is decimal inches.</li>
                <li>Finished floor is the 0&quot; AFF datum.</li>
                <li>Written dimensions override visual appearance.</li>
                <li>Each section uses an exact From left corner position, width, and depth.</li>
                <li>Intentional gaps between sections are allowed.</li>
                <li>Section overlaps or placement outside the wall block approval.</li>
                <li>Align left and Align right write an exact position; they do not add hidden constraints.</li>
                <li>“X inches up” means clear opening unless explicitly labeled top AFF.</li>
                <li>Standards guide new presets but never override drawn dimensions.</li>
                <li>AI can interpret intent, but cannot move construction components.</li>
                <li>Only geometry errors and field-verification status block approval; standard deviations are advisory.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Section construction rules</h2>
              <ul>
                <li>Default section and shelf depth is 15.75&quot;; depth remains editable by section.</li>
                <li>Every shelf within one section uses that section&apos;s depth and full width.</li>
                <li>Vertical side panels and dividers default to 0.75&quot; material.</li>
                <li>A vertical panel terminates at the underside of the highest shelf it supports.</li>
                <li>A shared panel between adjoining sections uses the taller adjoining shelf underside.</li>
                <li>Rods span the full section and default to a centerline 12&quot; from the back wall.</li>
                <li>Drawers are 0.25&quot; narrower on each side than their section opening.</li>
                <li>Pantry and Linen presets create exact top-AFF shelf records from the Design Guide.</li>
                <li>Changing a preset shelf creates an advisory and never moves it automatically.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Established stack proof</h2>
              <table>
                <tbody>
                  {[
                    ["Base shelf", 3],
                    ["Shelf 2", 10.75],
                    ["Shelf 3", 18.5],
                    ["Drawer 1 top", 31.5],
                    ["Drawer 2 top", 37.5],
                    ["Shelf above drawers", 54.25],
                    ["Added shelf", 74],
                  ].map(([name, top]) => (
                    <tr key={String(name)}>
                      <td>{name}</td>
                      <td>{top}&quot; AFF</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="proof">
                <Check /> Clear-opening math reconciles with exact material thickness.
              </p>
            </section>
            <section className="control-card">
              <h2>Component editor rules</h2>
              <ul>
                <li>Hanging shelves use bottom AFF; other shelves can use top AFF or clear opening.</li>
                <li>Rods use bottom AFF.</li>
                <li>The standard rod bottom is 3&quot; below the shelf underside above it.</li>
                <li>Drawers use exact bottom and top AFF.</li>
                <li>A shelf-to-shelf span containing a drawer is occupied and is not described as usable clear space.</li>
                <li>Pantry and linen shelves match the nearest available preset height; inserted shelves never shift later exact matches.</li>
                <li>Dividers use exact X position, bottom, top, and thickness.</li>
                <li>Out-of-wall components and physical overlaps block approval.</li>
                <li>“Apply current standards” is the only standards action that replaces existing section construction geometry.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Full-room clearance rules</h2>
              <ul>
                <li>Every section and fixed item is projected into the room from its exact wall position and depth.</li>
                <li>Footprints on different walls may touch, but any area overlap blocks approval.</li>
                <li>Doors default to a left-hinged inward swing; hinge side and inward/outward swing remain editable.</li>
                <li>An inward door uses its exact opening width as the swing radius and is checked against sections and fixed items.</li>
                <li>A drawer section reserves an operating zone equal to the section depth beyond the cabinet face.</li>
                <li>Corner, opposing-wall, door-swing, drawer-use, and cross-wall fixed-item conflicts are reported without moving geometry.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Fixed-item rules</h2>
              <ul>
                <li>Horizontal position is measured from the wall&apos;s left corner.</li>
                <li>Vertical position uses bottom AFF; doors default to 0&quot; AFF.</li>
                <li>Width, height, location, type, and name remain editable.</li>
                <li>Appliances and fixtures also require their exact depth into the room.</li>
                <li>Any fixed-item conflict with a shelf, rod, drawer, divider, or side panel blocks approval.</li>
                <li>The engine reports conflicts and never moves geometry automatically.</li>
              </ul>
            </section>
            <section className="control-card">
              <h2>Room plan and corner rules</h2>
              <ul>
                <li>The overhead plan uses the exact room width and length; one SVG unit equals one inch.</li>
                <li>Section footprints use their exact wall position, width, and depth.</li>
                <li>Appliances and fixtures use their exact entered width and plan depth.</li>
                <li>Doors and windows use exact wall-position lines; no unentered plan depth or swing is inferred.</li>
                <li>Wall arrows show the 0&quot; origin and increasing measurement direction: A entry to back, B left to right, C back to entry, and D right to left.</li>
                <li>Single-wall mode includes only the main wall in approval and preserves the other wall designs.</li>
                <li>Adjoining sections conflict when each enters the other section&apos;s depth zone at a shared inside corner.</li>
                <li>Touching edges are allowed; overlapping plan footprints block whole-room approval.</li>
                <li>Corner warnings never move or resize a section.</li>
              </ul>
            </section>
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}
