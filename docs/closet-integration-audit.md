# Closet Designer integration: audit and implementation scope

Date: October 31, 2026 (America/Chicago).

## Decision and boundaries

Proceed with an employee-only Closet Designer module inside Scheduling. Reuse Scheduling's Next.js application, Supabase project, employee accounts, role directory and deployment. Preserve the existing geometry engines rather than rewriting them. Replace the old identity, customer review access and whole-workspace persistence boundary.

This is the audit and proposed implementation scope, not a completed integration or authorization to apply a migration. No live data, schema, account, sharing policy or deployment was changed. No customer authentication, public sharing, independent design grants, new backend service or permanent synchronization is included.

**Release readiness: blocked pending full source-data export, live Supabase verification, fresh dependency advisory checks, migration rehearsal and recovery tests.** The source architecture and compatibility contracts are established; compatibility of every actual saved project is not yet established.

## Evidence and authoritative sources

### Scheduling foundation

- Repository: `jblazier77/eigsti-scheduling`, branch `phase-0-foundation`.
- Local HEAD and cached origin branch: `64f44ab` (vendor pricing checkpoint). A fresh GitHub HEAD check failed because network/DNS access was unavailable; cached tracking is not proof that GitHub has no newer commits.
- Preserve the existing uncommitted calendar, work-removal and related changes. Do not reset, stash, revert, overwrite or treat the committed tree alone as the latest accepted behavior.
- `docs/status.md` records migrations 0001–0025 applied, including owner-reported 0025 checks and successful browser removal. This is historical operator evidence, not a fresh live-schema verification. Never rerun these migrations simply to integrate designs.
- Existing Supabase foundation: `vglhojtrccygjgupxsrd`. Existing documentation still describes a fictional-data/test workspace and pending production hosting/restore gates. Treat it as the designated foundation; do not claim it is already a verified production deployment or silently change its environment guards.

| Concern | Authoritative Scheduling files |
| --- | --- |
| Identity and active employee membership | `src/lib/session.ts`, `src/lib/supabase-server.ts`, `src/server/supabase.ts`, `src/proxy.ts` |
| Existing role definitions | `src/domain/access.ts`, `src/domain/employees.ts`, `src/server/employee-onboarding.ts` |
| Database access and assignments | `database/migrations/0001_jobs_and_access.sql` through `0025_remove_work.sql`, applied in order; later definitions supersede earlier definitions |
| Employee lifecycle | `0016_employee_management.sql`, `0020_employee_accounts.sql`, `/employees`, `/account` |
| Job links and module placement | `src/app/components/shell.tsx`, `src/app/jobs/[id]/page.tsx`, `src/app/components/job-workspace.tsx` |
| Mutation transport and request bounds | `src/server/mutation-http.ts`, existing job removal API routes and pricing routes |
| Runtime/deployment | `package.json`, `package-lock.json`, `next.config.ts`, `vercel.json`, `.github/workflows/` |
| Recovery | `scripts/ops/backup-core.mjs`, `archive.mjs`, `prepare-restore.mjs`, `docs/operations.md`, `docs/pilot-recovery.md` |

### Closet Designer reference

- Existing Site: **Eigsti Closet Designer**, project `appgprj_6a92f86a7a308191bd1ba6b581f6e29c`.
- Latest saved Site version inspected: **48**, source commit **257b92564cd5057375cdaa4637c27e4fa1a22754**. Its live URL is `https://eigsti-closet-designer.jbcblaze77.chatgpt.site`.
- Local source: `C:/Users/jrbla/.codex/.chatgpt-projects/g-p-6a92f3d5d57881919ec350e09fc43e98/eigsti-closet-designer`.
- Local Git HEAD matches that source commit. All **141 tracked files** match their committed Git blobs after accounting for CRLF checkout conversion: 5 exact byte matches, 136 line-ending-only matches, no other tracked-file differences. This is stronger evidence than the old Library text capture or the August ZIPs; neither is the current implementation source.
- Source retrieval through the Site helper did not complete and was stopped. The verified existing checkout supplies the reference; no source push or Site publication occurred.

| Preserve or adapt | Reference files and contract |
| --- | --- |
| Geometry, coordinates and tolerances | `lib/geometry-engine.js` |
| Construction standards, resolved shelves/rods/drawers/panels/hardware | `lib/closet-rules.js` |
| Multiwall plan, openings, corner conflicts and resizing | `lib/room-engine.js` |
| Guided planning and advisory capacity | `lib/layout-planner.js`, `lib/capacity-engine.js` |
| Audit/field-verification gates | `lib/project-audit.js` |
| Legacy room normalization | `lib/project-migration.js` |
| Workspace/project/room envelope and duplication | `lib/project-store.js` |
| Employee editor, SVG elevations, documents and printing | `app/closet-designer.tsx`, `app/number-input-selection.tsx`, `app/globals.css` and imported UI components |
| 3D model and view | `lib/closet-scene.js`, `app/closet-3d.tsx` |
| Historical revisions and approval records | `lib/review-workflow.js`; preserve its historical data, replace its current access/status workflow |
| Old backend to retire after cutover | `lib/server-workspace.ts`, `lib/access-control.js`, `db/schema.ts`, `app/chatgpt-auth.ts`, `app/account-admin.tsx`, `app/api/users/route.ts`, `app/api/workspace/**` |

## Audit findings

### Risks in priority order

| Priority | Finding | Required control |
| --- | --- | --- |
| Release blocker | Complete cloud/history/device export is unavailable; live Supabase state and fresh GitHub head are not verified | Finish Phase 0; no production import from partial data |
| High | Old staff/customer roles and company-wide workspace do not match job-based employee access | Per-design RLS/commands using the one employee/assignment directory; deny direct and history bypasses |
| High | Legacy normalization can reconstruct metadata or turn an unfamiliar status into Draft | Retain raw text/hash first; keep new lifecycle metadata outside the legacy normalization boundary |
| High | Source workspace update and checkpoint insertion are not shown as one transaction | Atomic current revision + snapshot + receipt writes, conflict checks and concurrency tests |
| High | Old manual Save awaits an error-swallowing queue and then sets its saved indicator | Return explicit success/failure; never show saved after failure/conflict; retain unsaved local work |
| Medium | Global CSS, framework/build differences and full starter dependencies can regress Scheduling | Scoped module styles, minimal dependency closure, visual checks and one Next build |
| Medium | Whole-workspace transfer/history and cross-project conflict domain grow with company use | Paginated metadata, active-design payloads, immutable per-design revisions, bounded saves |
| Release blocker | Restore rehearsal and current package advisory audit are unverified | Exercise recovery and rerun advisory checks before release |

### Architecture and dependencies

Scheduling runs Next **16.4.2**, React **19.3.1**, TypeScript **7.0.2**, Node **24.x**, Supabase SSR and the Supabase JS client. Closet Designer declares Next **16.2.6**, React **19.2.6** and a Vinext/Vite/Cloudflare build with Drizzle/D1, Tailwind 4, component libraries and Three.js. A shared Next label does not make these builds interchangeable.

Keep Scheduling's installed framework and build. Port only the editor's actual dependency closure: initially Button/Tabs/Select/AlertDialog, their imports, icons, scoped styling, and Three.js for 3D. Resolve the closure from imports before adding packages; do not copy its entire starter dependency list. Do not bring Vinext, Wrangler, D1, Drizzle or ChatGPT identity into the integrated runtime. Validate React compatibility through a clean install and production build.

Replace the editor's Vite-specific `import.meta.env.DEV` check with the equivalent supported Next development condition. Scope the Closet CSS and Tailwind reset/theme effects to its module, including portals and print documents. The reference stylesheet contains global `body`, `:root`, universal and shared class rules that could change Scheduling's appearance. Do not import it globally unchanged. Preserve existing print vectors, dimensions, scale and fallback download behavior.

Installed Next guides were read for authentication, data security and lazy loading. Relevant migration guidance is local under `node_modules/next/dist/docs/`; read the route/proxy guides again when implementing those files.

### Database and persistence

The live Closet D1 schema exposes `app_users`, `workspace_state`, and `workspace_versions`. A read-only row inspection found workspace revision **5**, updated **2026-10-16**, but the response **truncated the JSON cell**. That cell is not a valid complete export. Project counts, project identities, room counts, historical coverage, JSON hashes and migration completeness cannot be inferred from the truncated response. Do not import or save it.

The reference backend stores every project in one `workspace_state` row and rewrites the entire workspace. It uses a workspace-wide expected-version check. Checkpoint history insertion follows the state write as a separate awaited operation; the source does not show an enclosing transaction making both atomic. Ordinary autosaves do not create a named history snapshot.

The integrated design boundary must be **one record per design**, with multiple rooms retained inside that design's versioned JSON. A design may be linked to one Scheduling job or be an unassigned draft. Multiple designs per job are allowed. No geometry tables, room-by-room ACLs or permanent source-destination synchronization are needed.

### Security and authorization

Scheduling already validates identity through Supabase Auth and then reads the live active employee profile. Normal data requests use the employee token, not an administrative key. PostgreSQL RLS and narrowly granted commands form the data boundary. Keep these controls and check every route, read, export, history request and mutation.

The current `canReadJob`/database job-access rules do **not** treat admin as PM. Blindly reusing PM-only gates would deny the required admin design access. Add design policies derived from the existing employee roles and job assignments; do not broaden unrelated Scheduling permissions or create a separate design-role directory. Admin-only users need a narrowly authorized job picker for linking designs, not implicit access to every job management command.

The old Closet roles (`Admin`, `Carpenter / PM`, `Customer`) and customer email allowlists must not become authorization inputs in Supabase. Historical author/customer/approval fields may remain inside preserved JSON as evidence only. Do not auto-create employees from old customer accounts or map identities by name/email without explicit reconciliation.

Current helping access derives from existing assignment entitlements. The visit rebuild source includes noncancelled visits, so a completed assignment can retain access on an open job. Inventory the effective assignment rules during live verification and use the same assignment truth for designs. Do not accidentally introduce a second, differently maintained design-assignment list. Removed/cancelled assignments, job lifecycle changes and deactivation require negative tests.

Current JSON mutation handling already validates Origin/Fetch Metadata and bounds streamed bodies. Design endpoints should reuse it with a design-specific measured limit; the **32 KB Server Action limit** must not be increased globally merely to carry large designs. Source `validWorkspace` checks only the outer envelope, which is insufficient for bounded imports. Add structural/size/depth validation while preserving nonpositive dimensions as draft validation issues rather than silently repairing them.

Browser workspace backups currently contain whole-project data under shared origin-local keys. They will not transfer automatically to the Scheduling origin. Scope any integrated recovery drafts to employee and design, clear them on sign-out, and never rehydrate them for a different employee. Prefer memory during a session unless local recovery is explicitly needed. Permission revocation cannot retract a document already downloaded; subsequent online access must be denied.

### Performance and backend efficiency

- Whole-workspace reads/writes create unnecessary transfer, history growth and cross-project conflicts. Replace these during the integration with paginated metadata lists and active-design reads/saves. Do not download all JSON or every revision when opening a list.
- Preserve the existing 700 ms edit debounce, coalesce unchanged drafts, allow one in-flight save per design and avoid saving view-only selection/camera state. A manual Save records a named checkpoint; do not claim saved until the server acknowledges it.
- History stores immutable design snapshots with server actor/time/action/summary, not another nested copy of the entire company workspace on every keystroke. Preserve existing nested legacy history once; avoid recursively adding new history inside snapshots.
- Keep 3D and its dependencies on the design route and load Three.js only for the 3D view. The source already dynamically imports Three.js, renders on controls/resize changes, and disposes GPU resources; preserve these existing efficiencies.
- Reuse request-local identity checks where safe, never cache employee membership or private designs across requests/users. Do not substitute stale JWT role claims for live employee checks.
- `JobWorkspace` currently loads two independent authorized read-only directories sequentially. They can run in parallel with identical conditions, requests and results. This is the bounded local performance improvement selected for this audit; it removes one sequential wait without changing database commands or UI.
- Staff options currently require per-visit requests. Batching could help larger jobs, but needs an authorized, bounded RPC and measured query plans; defer it to the backend phase. No speculative index, global lock change, dependency upgrade or cache policy change is justified as a zero-risk audit optimization.
- No live latency, query-plan, payload-size distribution, hosting-cost or memory baseline was obtained. Measure these with actual sanitized project sizes before choosing limits/indexes or claiming a speedup percentage.

### Saved-project compatibility

The preserved outer format is workspace **version 1**, with `activeProjectId` and `projects`; room normalization produces room **version 26**. Keys include `eigsti-storage-projects-v1`, `eigsti-closet-v23` and older fallbacks through v7. These names are import discovery aids, not a claim that every historic version has been exhaustively tested.

Keep original project/room/component IDs inside the JSON; assign separate database UUIDs instead of rewriting embedded IDs. Preserve fractional inches, exact X/AFF coordinates, component ordering, wall directions, room dimensions including entered zero/negative values, per-section depth/material/setback/clearance, openings/fixed items, stored standards, warnings, capacity assumptions, support hardware, customer details and legacy revision evidence.

Current standards observed in code include 0.75-inch shelf/panel thickness, 15.75-inch section depth, 12-inch rod centerline setback, 0.25-inch drawer clearance per side, 62-inch long-hang shelf bottom and 3-inch rod-to-shelf separation. These are defaults, not permission to overwrite stored project values. Existing normalization has legacy fallbacks and materializes missing positions. Preserve it as the reference algorithm and prove the same results; do not silently apply current presets to existing projects.

**Raw preservation must precede normalization.** PostgreSQL JSONB does not preserve original whitespace/key order/number spelling, and `normalizeWorkspace` reconstructs project metadata and recognizes only the legacy statuses. Keep the complete original export as immutable text plus SHA-256, as well as the parsed/versioned design snapshot. Do not feed new `Final` metadata through the old normalizer, which would turn it into `Draft`.

Keep technical field verification, geometry validity and the employee workflow separate. `Final` is a fixed employee-issued design revision, not proof of customer approval. Retain the reference geometry/field-verification gates for finalizing fabrication documents. Legacy `Approved` can map to Final only when the matching approved snapshot and reference audit are verified; otherwise import as Draft with its legacy approval evidence. `Customer Review`/`Changes Requested` become Draft, preserving history. Archived and soft-deleted source designs remain Archived with their provenance retained. No customer-review workflow is recreated.

## Proposed access and lifecycle contract

All rights require an active employee account. Multiple roles combine their allowed rights; helper-only accounts never receive edit rights.

| Employee | Read/list/history/export | Create/edit/save | Link/relink | Final/archive/restore |
| --- | --- | --- | --- | --- |
| Admin | All designs | All editable designs | Any eligible job; review affected access | All; Final requires reference audit gates |
| PM | All designs | All editable designs | Any eligible job; review affected access | All; Final requires reference audit gates |
| Lead | Assigned-job designs and own unassigned drafts | Drafts within that same scope; create own unassigned draft or assigned-job design | Own unassigned draft to an assigned open job; broader relinking goes to PM/admin | Finalize after gates and archive/restore within authorized scope; cannot edit Archived or overwrite a Final snapshot |
| Helper | Associated assigned-job designs only | None | None | None |

This adds no design-grant UI. The proposed lead lifecycle rights follow their ownership responsibility; they remain subject to the same assignment checks as edits. Unassigned designs must be Draft (or Archived), not Final. PM/admin can change the owner of an unassigned draft in the app, including when its creator leaves; creator/audit attribution never changes.

Editing a Final design starts a new Draft and retains its last Final version for reference. Archived is read-only. Restore creates an audited revision and returns to Draft; a prior Final stays in history. Restoring a historical version creates a new current Draft snapshot, never rewrites history, never replays old job links/owners/permissions and never silently substitutes an old Final for a newer Final.

Archiving a job does not delete designs or rewrite their status. It makes linked designs read-only until the job is restored; admin/PM can still view history. Lead/helper visibility follows the effective existing job-assignment boundary. Link changes recheck source and destination, revoke former-job access immediately for later requests, and preserve link-change events outside the old geometry payload. No hard-delete UI is included.

## Exact phased implementation scope

### Phase 0 — Complete audit evidence and freeze a baseline

1. Refresh the GitHub head when connectivity is available; reconcile accepted local uncommitted changes and record a clean integration checkpoint without dropping existing work.
2. Obtain a **complete** old workspace and all saved workspace checkpoints, with revision/time/count/byte size/hash. Export browser-only projects from each relevant device/account at the old origin; do not assume the cloud row contains them all. Inventory conflicts and legacy soft-deleted records. No import from truncated viewer data.
3. Recheck live Supabase project identity, effective schema/RLS/grants/indexes/functions and migration state against 0001–0025, without executing migrations. Run fresh dependency advisory checks and establish actual deployment status/cost.
4. Create sanitized representative fixtures from the complete export: legacy single-wall, four-wall, multiple rooms, unusual dimensions, customized standards/components, archived, approved and older revisions. Freeze SVG/build/3D/audit results and the source hash manifest.
5. Apply only the bounded local read-parallelization optimization described above and validate it. No source Closet edits or migration yet.

Exit: source and real-data inventory complete, operator can identify the baseline and recover it, audit gaps closed or explicitly accepted. This audit report is the review point before schema/production work.

### Phase 1 — Add the smallest database and save boundary

Prepare one new numbered additive migration after the freshly verified current sequence (0026 only if 0025 is still latest). Do not modify/reapply earlier migrations.

- `public.closet_designs`: design UUID, optional job UUID, draft owner UUID, title, Draft/Final/Archived status, current revision, current snapshot reference, last Final reference, server timestamps/actors. Indexed metadata queries by job/owner/status/update time with deterministic pagination.
- `public.closet_design_versions`: immutable version UUID, design UUID, increasing revision, payload schema version, full JSONB snapshot/hash, server actor/time, action, meaningful summary, optional restore-source/final reference. Unique design+revision; history pages omit JSON until selected.
- `private.closet_import_batches`: immutable original complete export text/hash/source version, reconciliation manifest and source-to-design mappings. Only authorized administrative commands read full imports; no employee-wide raw company export.
- Narrow RLS read policies and transactional commands for create/save/final/archive/restore/link/ownership/import; no direct client UPDATE/DELETE of versions. Definer functions use fixed search paths, explicit grants and the current active employee/assignment checks.
- Every mutation supplies `expectedRevision` and a stable request UUID. Check authorization and revision in the transaction, update the design and insert its version/history atomically. A stale revision returns 409; a retry of the identical acknowledged request returns the original result. A reused request UUID with changed content fails. Never apply Scheduling's latest-save-wins rule to designs.
- Keep metadata/link/status authority outside legacy client-controlled JSON. Use the existing command receipt infrastructure where suitable, with stable saved-version results. Recheck authority before returning a replayed result too.
- Integrate existing scheduling/employee lock order before taking design locks, with concurrent-save/reassignment/deactivation tests. Start with the established scheduling mutex for these short transactions if required by existing assignment operations; measure contention before considering a narrower protocol. Do not serialize every JSON keystroke or alter existing scheduling locks casually.
- Set measured UTF-8 body/JSON shape/depth/count limits that accept the inventory. Retain invalid geometry as recoverable drafts; only the established audit gates block Final. Reject malformed/unsupported versions without replacing the existing saved project.

Exit: guarded fixture rollback SQL checks plus independent concurrent-connection tests prove access, atomic history, conflict/retry behavior, linking and job/employee lifecycle handling in an isolated disposable rehearsal environment. It is temporary validation infrastructure, not another runtime backend.

### Phase 2 — Employee module and behavior-preserving port

- Add `/designs`, `/designs/new`, `/designs/[id]`, history/restore UI and bounded `/api/designs/**` endpoints inside Scheduling. Add corresponding session-refresh coverage in `src/proxy.ts`.
- Add a Designs navigation entry and linked job design list. Use existing employee/job screens for routine administration. Job name/address/contact are defaults for a new design, not a live sync that overwrites old project/customer snapshots.
- Port only the established editor dependency closure into scoped module files. Preserve detailed/guided editing, standards controls, section focus, numeric input behavior, openings, multiple rooms/walls, 2D/3D, capacity guidance, true-scale SVG and print packages. A simpler planning view may remain an employee editing aid; no customer identity or sharing controls remain.
- Replace global workspace persistence with the Phase 1 per-design gateway. No reads/writes to D1, old `/api/workspace`, old account-admin routes or ChatGPT sign-in/sign-out from the new module.
- Add plain-language saved/saving/failed/conflict feedback. On conflict keep the local draft and provide reload/compare or save-as-new-draft recovery; never silently overwrite or discard it. Serialize saves, skip identical snapshots, retain frozen retry payloads after uncertain responses, and distinguish autosave from named manual/lifecycle revisions.
- Provide new/copy/import/export, job linking/relinking, draft owner reassignment, Final, start-new-draft, Archive, Restore and history comparison through the app. Helpers see read-only geometry/documents/history within job access. Legacy customer grants are not consulted.

Exit: source fixture equivalence for geometry/audits/3D/SVG/printing, role-negative browser/API tests, direct Supabase access tests, Scheduling regressions and fresh production build pass. Review phone, tablet, desktop, print and multi-tab saves.

### Phase 3 — Rehearse and perform one-time migration

1. Back up both systems, including the complete old workspace/checkpoints and any browser-only exports. Verify hashes and rehearse an isolated restore before cutover.
2. Dry-run import: parse/version-check, preserve raw bytes, validate without auto-repair, report counts/status mappings/identity conflicts/unlinked projects and prove source/destination geometry equivalence. Do not match jobs solely by a similar customer name/address.
3. Through an admin import/reconciliation screen, explicitly confirm employee ownership and job mappings. Unknown source authors remain legacy attribution; import ownership defaults to the importing admin until reconciled. Unmatched drafts remain visible to admin/PM, not to all leads. Historical workspace snapshots split into immutable per-design versions without inventing intermediate autosaves or employee approvals.
4. Make import idempotent using source hash + source project/checkpoint identity. Duplicate/conflicting device exports require reconciliation, not last-write-wins. Generate per-project success/hold/error results and a resumable manifest; failed projects do not count as imported.
5. Freeze old writes for final export, capture any changes since rehearsal, verify final counts/hashes/revisions/history and rerun the dry-run checks. No live two-way sync.
6. Apply reviewed additive SQL and import only after the review point; deploy the tested employee module in the one Scheduling deployment. Validate as admin, PM, lead, helper and deactivated/unassigned users.
7. After acceptance, retire old write paths and customer access. Retain a sealed source archive/checkpoint for recovery; stop operating the old app as a live second system. Retiring its deployment is a separate explicit cutover action, not something this audit has done.

Exit: every source project accounted for as imported or explicitly held, historical snapshots preserved, appropriate assignments govern access, staff acceptance and rollback evidence recorded.

### Phase 4 — Operations and handoff

Deliver one plain-language operating guide in the app/help documentation covering:

- Add/edit/deactivate employee; choose existing roles; resolve work/draft ownership before deactivation; no routine SQL or manual design permission grants.
- Create a design, link it to the correct job, recover a conflicting save, issue Final, start a new Draft, archive/restore, compare and restore an earlier version.
- Deploy: use the one Git repository and deployment; record the code checkpoint and required migration; verify preview/test environment guards; apply only the reviewed additive migration; deploy tested code; complete the short role/save/print checklist. Software releases remain an operator task, not a new in-app code editor.
- Backup: use the existing encrypted operator backup and offsite copy. Its full PostgreSQL dump should include new tables, but add design/version/import counts and hashes to the manifest and verify actual restored rows, employee sign-in and private file coverage. Database history is not an independent backup. Keep decryption keys separately and establish the currently pending daily runner/restore checks.
- Migration: export old cloud and device projects, verify complete files, run dry-run, review mapping/held rows, freeze old writes, import once, verify totals and accept the new module.
- Rollback: first disable design writes/module entry points and export any post-cutover design changes; leave Scheduling available. Roll back application code while retaining additive tables/history. Do not restore the whole shared database over newer scheduling data or drop imported designs. Before cutover, abandon/retry staging safely; after cutover, any return to the old designer requires a reconciled export of new revisions before old writes resume. Keep both sides write-frozen during that reconciliation.

Exit: a nondeveloper operator can carry out ordinary employee/job/design tasks from the app, identify a failed save, locate a backup and follow an exercised recovery/deployment checklist. No ongoing engineering-only link/restore workflow remains.

## Verification record and limits

- Scheduling baseline: **269 Node tests passed**, 0 failed.
- Scheduling TypeScript: `tsc --noEmit --incremental false` passed.
- Closet reference: **201 existing Node checks passed**, 0 failed, using its actual source. Excluded `rendered-html.test.mjs`, which requires a freshly built legacy Worker. This is not a new Next integration build or a browser acceptance claim.
- Source provenance: 141 tracked files checked against the version-48 commit; only checkout line endings differ.
- Read-only live Closet inspection: table names and workspace revision/time established; JSON content was truncated. No complete live export or historic inventory was obtained.
- Live Supabase metadata probe: failed DNS resolution before connection; effective schema, grants, row counts and query plans remain unverified.
- Fresh npm advisory audit: failed DNS resolution for the registry. Do not report zero current vulnerabilities from the earlier October 29 audit.
- Fresh GitHub ref check: unavailable. No source dependency upgrades, database changes, fixture writes, migration execution, real project import, account changes or deployment occurred in this audit.
- Safe local optimization completed: `JobWorkspace` now requests lead and planning-staff directories in parallel, retaining the original authorization conditions and request payloads. Only this bounded runtime change was made by this audit; pre-existing work-removal changes in the same file were retained.
- After that optimization: **269 Scheduling tests passed**, 0 failed; a fresh isolated production build passed compilation, TypeScript, page generation and optimization. Existing behavior tests were reused; no new tests that merely mirror the parallelization were added. Actual hosted latency and browser acceptance were not measured.
- Exact reference hashes and provenance are recorded in [closet-integration-source-manifest.json](closet-integration-source-manifest.json). This manifest contains source-code fingerprints, not saved project JSON or credentials.
