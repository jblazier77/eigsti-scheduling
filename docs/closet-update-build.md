# Closet Designer update build

Created November 24, 2026. Status: implemented locally as one consolidated update; 480 tests, TypeScript and production build passed. Updated browser review and live deployment are not yet claimed. Completed acceptance evidence remains in status.md.

Owner approved implementation and a consolidated production release on November 24, stating employee use has not begun and they will advise when it does. This supersedes the earlier feedback-collection pause and any assumed requirement for multiple incremental releases. Continue ordinary verification, backup/compatibility protection and rollback preparation; do not ask again for the already-authorized release merely because this document originally said to collect feedback first.

## Queued items

| ID | Requested update | Acceptance |
| --- | --- | --- |
| CU01 | Remove or replace remaining customer-facing process wording in the integrated employee designer, including Customer review and Ready for Eigsti review. Review guided planning and project review screens for leftover customer handoffs; retain useful employee planning tools. | Employees can follow the full process without customer submission, customer review, customer sign-in or sharing steps. |
| CU02 | Make status and readiness wording consistent across the editor, reviews, history, drawings and printed documents. Use Draft, Final and Archived for employee design lifecycle; clearly distinguish geometry/field-verification readiness from an issued Final. Review legacy Approved/approval eligible terminology rather than mechanically removing every use of approval. | A readiness indicator cannot be mistaken for a saved Final. Documents reflect the current employee status; historical source evidence remains intact. |
| CU03 | Simplify the overlapping navigation: the top-level Guided planning / Simple planning steps and Eigsti Design Tools modes duplicate the Guided setup tab inside Eigsti Design Tools. Owner finds the two setup paths confusing. Consolidate into one clear employee entry point and a consistent path through setup, design workspace, review and documents. Review whether the extra mode selector is needed; preserve useful setup controls rather than deleting their functionality. | Employees know where to start and do not have to choose between two similarly named guided setup/planning paths. Existing room, standards, geometry and document capabilities remain available; the final navigation layout is part of the consolidated update scope. |

## CU04 - Consolidate job, design and room identification

Explicit navigation hierarchy: **Customer / Scheduling job → Closet design → Room**. Customer information provides job context; this update does not introduce another customer directory or customer authentication. One job may have multiple independent designs, and one design may contain multiple rooms. **Version history belongs to the whole design:** a revision captures all rooms together, not a separate revision tree for each room. Draft, Final and Archived likewise describe the design lifecycle.

Expected navigation: **Jobs → Designs for this job → Open design → Select room**, with the linked job, design name, status/current revision and Version history accessible from the design workspace. Retain the employee-wide All designs entry and own unassigned drafts; do not require an assigned job before starting a draft. Make the route back to the job/design list clear without relying on the browser Back button. These are navigation clarifications within CU04, not changes to the stored project hierarchy or access rules.

Owner screenshot shows Project selector, Project name output and Customer & job information repeating the same long customer/address/room title. These are different original controls, but the integrated module renders one saved design document per design, so the project selector/name output does not communicate a useful distinction. The details card additionally edits embedded customer/address/project-number fields.

Queue a single compact design header showing the saved **design name** and **linked Scheduling job** distinctly. Keep **rooms within this design** as their own selector/actions. Remove redundant read-only project-name displays and avoid a one-option project selector when there is nothing to switch. Clearly label creation/navigation as New design / All designs rather than an ambiguous New project.

Show job/customer information once in a concise details area with a clear link to the associated Scheduling job. The linked job remains authoritative for routine job management. Preserve legacy document metadata and historical snapshots; do not silently overwrite or discard embedded imported fields, change geometry, or permanently synchronize old and new apps. Specify how current job details versus saved document details appear in exports before changing those behaviors.

Acceptance: employees can identify the job, saved design and active room without repeated combined headings or competing names; room add/duplicate/delete remains discoverable; useful customer/job facts stay accessible without a competing job-management form. Include CU04 in the consolidated update scope before implementation.

## Constraints for this batch

- **Show each important fact or control once per screen, in a clear primary location.** Apply this across the Closet workspace: job/customer/address, design name, active room, status/revision, save feedback and primary actions. Consolidate repeated headings, summary cards, status banners and controls rather than merely renaming them. Changing tabs may present the information needed for that view, but must not recreate redundant stacked summaries. Standalone printed/exported documents still need their own identification and status. Retain contextual warnings at the decision they affect without repeating the same warning in several places. Acceptance review must explicitly check for duplicate information across the complete visible screen, including the Scheduling shell and embedded designer.
- Keep one Scheduling app, Supabase database, employee authentication system, role directory and deployment. Customer authentication and public sharing remain excluded; they are already absent from the integrated module.
- Preserve geometry calculations, material/measurement standards, saved JSON compatibility and original historical evidence. Customer name/contact fields and customer-supplied measurement provenance are project facts, not customer access; do not delete them as part of wording cleanup.
- Keep assignment-based access, field-verification/geometry Final checks, revision conflicts and meaningful history. Preserve today's accepted recovery and lifecycle behavior.
- Do not retire or modify the original standalone designer during UI cleanup. Source export reconciliation and controlled cutover remain separate release work.
- CU01-CU04 have been approved and implemented as one update. New feedback may be recorded separately without silently expanding this release.

## Implementation and validation — November 24

- One employee navigation path: Setup, Design, Review, Documents; Design guide and administrator Standards remain accessible. Customer-mode switching and customer-review submission UI removed; useful planning, wall, section and room functions retained.
- One editable design-name heading, one lifecycle/revision/save display, one Scheduling job context and one room selector. Room rename/delete live under Room options; add/duplicate remain direct. Duplicate project selection, generated-name cards, branded editor header, status banners and secondary save controls removed.
- Scheduling header/sign-out available on design and history screens. These screens use one primary navigation area instead of repeating its links in the footer. Other Scheduling pages retain their existing footer by default.
- Document details remain editable once within Setup. They are saved design snapshots used in exports, not a second Scheduling job editor; linking/renaming does not overwrite stored customer metadata. Current design title is passed into current document presentation without rewriting historical JSON. Readiness uses Checks passed / Checks incomplete; issued Final and Archived document stamps are explicit.
- Current unassigned-draft owner remains selected after reload; assigning the same owner again is disabled. Design-unavailable pages now refer to a design. Scoped readability, checkbox sizing, wrapping tabs and small-screen layouts updated; actual phone/tablet acceptance remains separate.
- No changes to geometry engines, material/measurement standards, saved JSON structure, assignment permissions, CAS/exact-retry behavior or existing historical evidence. No additional database migration for this UI batch. Initial foundation application of 0026 and 0027 remains separate from these UI changes; those migrations are applied only in Recovery Test so far.
- Full local suite: **480 passed, 0 failed**. TypeScript passed. Full optimized Next 16.4.6 production build passed outside OneDrive. Rendering tests confirm one employee workflow and no writes on initial render; fractional SVGs and all numerical/material output still match the source renderer after only enumerated copy changes.
- Matching build copy: `C:\Users\jrbla\AppData\Local\Temp\eigsti-next-1646-check-20261124`. Verified 181 runtime/config inputs, SHA-256 `79a8c723270b1be4c24cfd076f7a9d8a1e2479de2f900145b7c2db7f959d7fb3`. No private environment copied to this build folder. Existing configured browser preview has not yet received this consolidated UI update.
- No commit/push or external deployment performed. Vercel config exists, but this workspace has no local Vercel project link or connected deployment capability; that does not establish whether a remote Vercel project exists. Do not call localhost a live deployment. Source export reconciliation and existing operational release checks remain recorded, not assumed complete.

## Additional owner items

Record later feedback with a stable CU number and a concrete acceptance condition. CU01-CU04 are the completed scope of this consolidated local build.

### CU05 - Designs for this job dropdown

Owner requested a dropdown matching the Scheduling job selector. Implemented a native selector in the existing job context, replacing the job-filtered gallery link. Current design remains selected; other accessible designs for the saved linked job are listed by name and Draft/Final/Archived status. Selecting another design opens it using normal browser navigation, preserving the existing unsaved-change warning. Selecting the current design does nothing. Job assignment remains a separate explicit command; unassigned drafts have no job-design selector. Helpers can use it to navigate their accessible read-only designs.

The server loads only design IDs, titles and statuses through the ordinary employee session and existing RLS. Choices are paginated so later designs are not silently omitted. No version JSON is fetched for these choices, and no new API route, permission model, database migration or save behavior was introduced.

Validation November 24: 484 tests passed, TypeScript passed, optimized Next 16.4.6 build passed. Tests cover scoped minimal employee-token reads, pagination, read-only navigation, unassigned drafts and preserving the dirty-document guard without saves. Matching runtime fingerprint: 181 files, SHA-256 `f3e7db81ec3514a629a0babb8e4a9ed97e6358c1f53c7de2ffac94730d0015e4`. CU01-CU04 were synced to the configured preview before this request; CU05 preview sync awaits stopping the running user-session preview. No production or database changes performed.

### CU06 - Explicit room actions

Owner approved simplifying the room card before the same preview restart as CU05. Room dropdown retained; actions are Add room, Duplicate room, Rename room and Delete room. Rename room expands only the room-name field and closes when another room is selected. Delete room is directly visible outside that expansion, retains its existing confirmation, and stays disabled for the final remaining room. Removed the vague Room options label. Existing rename, duplicate, creation and deletion logic remains unchanged; no geometry, standards, saved JSON or database changes.

Validation November 24: all 484 tests passed, including the updated employee setup rendering check and exact geometry/package comparison. Combined runtime fingerprint: 181 files, SHA-256 `3c2825f47b4310ae1447b2757bff06565ac817a4495c5e0de431bce165d0bcb3`. CU05/CU06 await one controlled preview stop/sync/restart; no production deployment performed.

November 24 CU05/CU06 preview sync completed after owner stopped the server: configured Recovery Test preview matches all 181 tested runtime/config inputs, hash 3c2825f47b4310ae1447b2757bff06565ac817a4495c5e0de431bce165d0bcb3. Private configuration unchanged; no database changes or deployment. Owner restart/browser review pending.
