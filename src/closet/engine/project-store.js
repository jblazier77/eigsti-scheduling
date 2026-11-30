export const WORKSPACE_VERSION = 1;
export const WORKSPACE_STORAGE_KEY = "eigsti-storage-projects-v1";
export const LEGACY_STORAGE_KEY = "eigsti-closet-v23";

const copy = value => JSON.parse(JSON.stringify(value));

export function createRoomRecord(room, id, name = room.name || "Room 1") {
  return { ...copy(room), id, name };
}

export function createProjectRecord(name, room, projectId, roomId) {
  const nextRoom = createRoomRecord(room, roomId, room.name || "Room 1");
  return { id: projectId, name, projectNumber:"", customer:{name:"",address:"",phone:"",email:""}, designer:"", status:"Draft", notes:"", activeRoomId: nextRoom.id, rooms: [nextRoom], updatedAt: new Date().toISOString() };
}

export function createWorkspace(project) {
  return { version: WORKSPACE_VERSION, activeProjectId: project.id, projects: [project] };
}

export function duplicateRoomRecord(room, id) {
  return createRoomRecord(room, id, `${room.name || "Room"} copy`);
}

export function normalizeWorkspace(raw, normalizeRoom, fallbackRoom, makeId) {
  if (raw?.version === WORKSPACE_VERSION && Array.isArray(raw.projects) && raw.projects.length) {
    const projects = raw.projects.map((project, projectIndex) => {
      const rooms = (Array.isArray(project.rooms) && project.rooms.length ? project.rooms : [fallbackRoom]).map((room, roomIndex) => ({ ...normalizeRoom(room), id:room.id || makeId("room"), name:room.name || `Room ${roomIndex + 1}` }));
      return { id:project.id || makeId("project"), name:project.name || `Project ${projectIndex + 1}`, projectNumber:project.projectNumber||"", customer:{name:project.customer?.name||"",address:project.customer?.address||"",phone:project.customer?.phone||"",email:project.customer?.email||""}, designer:project.designer||"", status:project.workflow && ["Draft","Customer Review","Changes Requested","Approved","Archived"].includes(project.status)?project.status:"Draft", ...(project.workflow?{workflow:copy(project.workflow)}:{}), notes:project.notes||"", activeRoomId:rooms.some(room=>room.id===project.activeRoomId)?project.activeRoomId:rooms[0].id, rooms, updatedAt:project.updatedAt || new Date().toISOString() };
    });
    return { version:WORKSPACE_VERSION, activeProjectId:projects.some(project=>project.id===raw.activeProjectId)?raw.activeProjectId:projects[0].id, projects };
  }
  const room = normalizeRoom(raw || fallbackRoom);
  return createWorkspace(createProjectRecord("Imported closet project", room, makeId("project"), makeId("room")));
}

export function replaceRoom(workspace, projectId, roomId, nextRoom) {
  return { ...workspace, projects:workspace.projects.map(project=>project.id===projectId?{...project,updatedAt:new Date().toISOString(),rooms:project.rooms.map(room=>room.id===roomId?{...nextRoom,id:roomId}:room)}:project) };
}
// Project titles are presentation derived from customer/job identity and room labels.
export function projectDisplayName(project) {
 const customer=String(project.customer?.name||'').trim()||'Customer not entered';
 const address=String(project.customer?.address||'').trim();
 const rooms=[...new Set((project.rooms||[]).map(r=>String(r.name||'').trim()).filter(Boolean))].join(', ');
 return [customer,address,rooms].filter(Boolean).join(' — ');
}
