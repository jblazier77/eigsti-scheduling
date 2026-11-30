# Development plan

This is the current queue. Detailed historical decisions and verification records remain in decisions.md and status.md; older pending/application statements there are superseded by the checkpoints below.

## Verified checkpoint

- Latest user-confirmed GitHub backup: **fe13f1e**, phase-0-foundation, clean/up-to-date before the current D64–D68 batch.
- Applied database migrations: **0001–0016**. Never rerun applied migrations or their bundles.
- 0014: user confirmed **48 checks, 0 failed, synthetic fixtures removed**. Calendar views, commitments, moving dates and simplified calendar cards passed the user's reported desktop review.
- Core jobs, contacts/files, work/lead ownership, queues, optional-date scheduling/staffing, rain/filler tags, scopes/trades, material availability, one-save quick work and subcontractor commitments are implemented.
- No production deployment or pilot release is claimed.

## Current development batch: UI simplicity before pilot testing

D62: independent phone-first simplification, less whitespace, understandable buttons/icons and fewer everyday expanders. Compact spacing/navigation; always-visible scope labels; PM keeps all scope choices while readers see selected scopes; inline crew/material pencils; compact subcontractor contact rows; direct contact notes; linked job/queue titles instead of redundant links; no empty history accordion. Existing permissions, field values, command/retry behavior and one Save/Cancel flows are preserved.

Implemented locally: final combined batch has **190 Node checks and TypeScript passing**. **No SQL update**. Actual phone/tablet review and a final successful release build remain pending; see current status for the successful earlier build and final Windows EPERM. Automated Chrome screenshot capture was unavailable, so no visual acceptance is claimed. Batch is uncommitted; see ui-simplicity.md.

D61 employee management is implemented/applied (0016, reported expected 33-check success), user-reported name editing and deactivate/reactivate controls worked, and code is backed up as 0b5b259. Existing-session access revocation, role forgery, actual concurrent/fault and device checks remain separate. D60 archive/restore remains applied and accepted; handoff notes remain removed.

## Pilot preparation D63 implemented locally

Prepared hosting/Node configuration, isolated build command, preview/data-mode safeguards, employee/subcontractor session refresh coverage, encrypted database/Auth/private-file packages and verification/extraction tools, read-only readiness SQL, anonymous hosted-access checks and secret-free CI. See pilot-handoff.md for the single grouped owner/operator checklist. No new schema migration. Actual provisioning, live backup, daily offsite execution, managed restore, device/concurrency checks and pilot approval remain pending.

## Remaining initial pilot queue, in order

1. Save/push D62/D63; complete final production build in ordinary PowerShell or prepared CI, then grouped UI review. No SQL rerun.
2. Keep manual pilot provisioning/reset; verify admin access, deactivation and reactivation. Automated email workflows remain deferred.
3. Consolidated phone/tablet usability, role/access, leads-helping-on-other-work, concurrent scheduling and uncertain-save/fault checks. Reconcile legacy scenarios with planning-only work rather than reintroducing completion reporting.
4. Operational readiness: export and isolated database/auth/private-file restore drill, recovery instructions, realistic load/performance checks.
5. Hosting and limited pilot rollout: access without this computer running, final environment/security/operating checks, release candidate and pilot acceptance.

## Deferred or removed

- Dedicated handoff-note feature: **removed by user**, D60.
- SMTP/DNS, automated email invitations and self-service forgotten-password emails: post-pilot (user's Phase 2 list), see post-pilot.md.
- Google integration, notifications, daily completion/check-off screens and a separate return-work workflow are outside the authorized initial UI scope.

## Operating rules

Keep the carpenter-facing UI concise: inline edits, minimal clicks, one Save/Cancel per context. Dates/times are optional; multiple date-only jobs per day are supported. Expected material dates never assert actual delivery. A Lead account can coordinate one work entry and be helping crew on another; responsibility stays with the assigned work/coordinating lead. PM defaults to My jobs and can select All jobs. Calendar views are Day/Week/Two weeks/Month.

Use the user's ordinary PowerShell for a reliable backend-connected dev server. Stop dev before production builds. Run automated checks during development; group user acceptance into useful batches. Keep applied SQL immutable and use guarded new migrations with synthetic fixtures removed before commit. Record only observed browser/database/build results. Do not claim outstanding phone, concurrency, restore or pilot checks from automated unit tests.

## Next development batch after October 25 team review

User requested recording these items now and implementing them after tonight's local testing, together with the remaining review feedback. No implementation or SQL application is claimed. Restore drill and paid hosting are deferred while local review continues. Latest user-confirmed pushed checkpoint is fe13f1e, clean/up-to-date. Live encrypted backup and OneDrive web download verification passed; database restore remains unverified.

- D64: Unified job creation/details page. At the top show the minimum required job fields with Save job immediately below. Show the remaining usual scope, contacts, work, schedule and attachments sections below so optional information can be entered in the same creation flow. Allow a minimal save or saving additional supplied information without navigating through a separate short creation screen. Reuse the details layout/components; preserve drafts, permissions and safe save/retry behavior. Design how unsaved related records and uploads are handled before implementation; do not imply a record exists before confirmed creation.
- D65: Simple PM job priority. Provide a small editable priority number on customer job cards in the PM job list. Lower numbers sort first; blank priorities follow numbered jobs. Leads see the same saved job priority/order within the jobs they may access. Use a stable existing order for equal/blank numbers. Keep a single job-level value, PM editing, simple numeric entry and no scoring, categories or separate priority workflow. Show the same priority near the top of the job-details card/page so the lead can see it without returning to the list. This orders job lists; do not reorder a lead's explicit work queue or calendar dates.

## October 26 additions to the next review batch (queued, not implemented)

- D66: PM landing dashboard keeps My jobs and adds a compact, prominent Help needed summary for the PM's own jobs. Show each affected job/task, planned date when available, helpers requested/assigned and remaining shortfall, with a direct link or inline staffing edit. Include undated requests as Undated without reserving staff. Count distinct eligible assigned helpers, excluding the coordinating lead; show partial as well as entirely unfilled requests. Clear when filled and retain existing visibility rules. Reuse the staffing-warning logic; no notifications, completion reporting or separate dashboard workflow.
- D67: Optional approximate duration in days for every work task, entered during Add work and editable later by PM and authorized lead. Use a compact Estimated days field; support fractional days (for example 0.5). Missing remains unknown rather than zero. Show on the work card. Estimate is planning information, not actual time tracking or automatic calendar/staff booking. Validate positive values and retain estimates through scheduling edits.
- D68: Simplify saved work into concise, complete cards. Make the work/task name bold and prominent, with clearly discoverable in-place editing. Show applicable saved description, responsible lead, estimated days, date/time, requested/assigned help and shortfall, materials/readiness/expected date and notes in a compact readable layout. Use direct clickable fields or an accessible small pencil, one Save/Cancel per edit context, and retain drafts/error feedback. Avoid routine expand arrows, duplicate planning/staffing save buttons and another page for ordinary edits. Keep role/access boundaries; no new Finish/Complete controls.

These extend D64/D65. Implementation authorized October 26; see current batch result below.

## Current batch result: D64–D68

Implemented locally with 199 Node tests and successful isolated production build. Full-page job setup, numeric priority/order/detail marker, own-job help dashboard, fractional estimated days and bold directly editable work cards are prepared. One guarded 0017 SQL batch with 56 checks is ready, not applied; browser acceptance and commit/push are pending. See planning-review.md. Restore drill and paid hosting remain deferred by owner while local team testing continues.

0017 corrected guarded batch APPLIED, user confirmed 56 checks and 0 failed on October 26. Do not rerun it. D64–D68 grouped local UI review and commit/push remain pending.

D68 revision authorized October 26: remove click-to-edit/expansion modes from active work. Every authorized work card exposes its work/lead/days/material/date/crew inputs together with one Save/Cancel. Remove separate bulk, material and date/crew editors on job details. New guarded 0018 (27 checks) is prepared, not applied; see unified-work-editor.md. No automatic rename from material to task.

0018 APPLIED: user confirmed the expected guarded result (27 checks, 0 failed, synthetic fixtures removed). This supersedes earlier pending/application-failure notes. Do not rerun 0018 or earlier updates. Combined work-card browser acceptance, ordinary-PowerShell final build confirmation and commit/push remain pending.

D65 refinement implemented: PM edits priority directly on each job card; auto-save on blur/Enter and re-sort after confirmed save. No edit-mode button or SQL update. Read-only users retain the numeric badge. Local typecheck and 14 focused checks pass; browser acceptance and commit/push pending.

Work-card helper selector refined: explicit Assign helper dropdown beside Helpers needed for scheduled work, assigned names/shortfall visible, one Save and existing permission/booking checks. No new SQL; TypeScript and 15 focused tests pass. Await user review.

D69: correct undated first-save helper workflow and PM multi-select. Implemented locally for job work cards and Add work on existing jobs. No manual helper count prerequisite; selected people determine minimum spaces. One guarded 0019 with 25 checks is prepared, not applied. 211 Node tests and TypeScript pass. Named-helper selection on the full new-job draft remains separate, not claimed here. See first-save-helpers.md.

0019 APPLIED: user confirmed 25 checks, 0 failed on October 26. The guarded batch passed and removed synthetic fixtures before commit. Do not rerun 0019 or earlier updates. Final local validation: 211 Node tests, TypeScript and isolated production build passed. PM multi-select browser acceptance and saving/pushing the current local changes remain pending.


## D70: Add employee from the app (October 26)
Administrator-only Add employee is implemented locally with name/email/temporary password/roles (Helper default). It creates a confirmed Auth account without email delivery, then enrolls the app profile through a service-role-only RPC. Existing employee edits and role/deactivation protections remain. A dedicated server-only SUPABASE_ADMIN_KEY was configured privately from the matching-project operator credential; no operator database URL or backup passphrase is used by the app. No key or password is returned, logged, placed in client bundles or profile/audit tables.

Auth and profile writes are separate transactions: an interrupted enrollment may leave an Auth-only account with no app access. The unchanged request can recover that account using deterministic ID and server-signed metadata, without resetting its password, adopting an existing email account, overwriting a profile or deleting accounts. Active administrator authority is checked before provisioning, again before enrollment, and under the database enrollment lock. Password changes remain self-service in My account; forgotten-password resets stay manual and SMTP/invitations stay deferred. Temporary passwords are retained only in the form until success/close; no forced first-login password change is claimed.

0020 is PREPARED, NOT APPLIED: guarded bundle with 12 fictional checks, fixture rollback before commit. Local verification and live browser acceptance tracked in status.md. Restart dev after private environment configuration. No new live account was created during implementation.

0020 APPLIED: user confirmed the expected guarded result (12 checks, 0 failed, 0020 applied; synthetic fixtures removed) on October 26. Do not rerun 0020 or earlier migrations. Administrator Add employee is ready for grouped browser acceptance: create a fictional helper, confirm Employees and staffing visibility, and verify sign-in with the temporary password. Local tests/build passed; browser acceptance and commit/push remain pending.

## D71: Crew during full new-job setup (October 26)
New-job Add work now loads the scoped active helper/lead directory and shows the same always-visible multi-select helper choices. The responsible lead is excluded and selecting people increases helper spaces without requiring manual count entry. Date remains optional for count-only work; named crew requires a date. Existing employee creation remains in Employees. The same Save job creates all job details, tasks, dates, helpers and contacts in one database transaction; file upload remains post-confirmation with its existing retry behavior.

0021 is prepared, NOT APPLIED, with 15 guarded synthetic checks. It changes only create_job_workspace nested work creation to delegate to the already-applied create_staffed_work; existing workspace receipts, PM/active authority, legacy request guards and database staffing/conflict rules are retained. New backend rejects duplicate/ineligible crew, coordinating lead as helper, missing dates and insufficient spaces. No earlier migration edited or rerun. Live SQL/browser acceptance and commit/push are pending.

0021 APPLIED: user confirmed the expected guarded result (15 checks, 0 failed, 0021 applied; synthetic fixtures removed) on October 26. Do not rerun 0021 or earlier migrations. Full new-job helper multi-select is ready for browser review. 223 Node tests, TypeScript and final isolated production build passed; browser acceptance and commit/push remain pending.

## D72: Scheduled work without an assigned lead (October 26)
User explicitly chose to retain dates and named helpers while the lead is Not assigned yet. Implemented locally for new-job setup, Add work and existing date/card editors. Lead needed is visible on the work card and calendar independently of helper shortfalls. Assigning a responsible lead from the unified work card also fills its unassigned scheduled lead fields in the same save, preserving dates/helpers; a selected helper becoming the coordinating lead is removed from helping duty rather than duplicated. Existing specifically assigned coordinating leads are retained.

0022 is PREPARED, NOT APPLIED: visits.coordinator_id becomes nullable. PM-only null-coordinator creation/clearing uses existing scheduling commands, real helper reservations, conflict validation, receipts and audit. No placeholder person, implied lead booking or extra direct table access. Null-safe authorization is explicit in date, staffing, card, staff-directory and legacy progress commands so other leads cannot edit/claim unassigned scheduled work. Date uniqueness uses null-safe coordinator comparison. Create-work plan coordinator may match a null responsible lead. 28 guarded fictional SQL checks cover full creation, helper visibility, actual timed reservations/conflicts/rollback, later lead assignment, lead clearing, cancellation, and denial of unrelated/helper-lead writes. Live application and grouped UI acceptance remain pending.

0022 APPLIED: user confirmed 28 checks, 0 failed on October 26 after reviewing the Supabase destructive-operation warning. Guarded batch enforces synthetic fixture rollback before commit. Do not rerun 0022 or earlier migrations. PM can retain scheduled dates and named helpers without an assigned lead; Lead needed warning and later assignment are ready for grouped browser acceptance. 228 Node tests, TypeScript and isolated production build passed. Browser acceptance and commit/push remain pending.

## D73: Saturday work (October 26)
User identified Saturday as the date-validation failure and confirmed saving work with a date and no lead otherwise succeeded. D72 browser acceptance for no-lead dated save is recorded; later lead assignment remains separately unconfirmed. Saturday scheduling is now implemented locally alongside Monday-Friday. Sunday remains excluded. Calendar work rendering and actual named-person reservations include Saturdays, including multi-day ranges, and skip Sundays. Existing 7:00 AM-3:30 PM time limits and maximum 31-calendar-day span remain.

0023 is prepared, NOT APPLIED: guarded 16-check fixture-rollback batch. It replaces the workday constraint and private reservation rebuild helper, adds Saturday reservations for existing planned multi-day explicit time blocks, and fails/rolls back if those additions produce a conflict. It does not change named assignments, dates, ownership or history. Date-only entries remain nonexclusive; Sunday stays invalid as a start/end. No prior applied migration edited. Browser review and commit/push pending.

0023 APPLIED: user reported the Saturday update worked as expected after the guarded instructions (16 checks, 0 failed, synthetic fixtures removed). Do not rerun 0023 or earlier migrations. Saturday scheduling is enabled; multi-day work includes Saturdays and skips Sundays. No separate Saturday browser save/calendar confirmation or commit/push is inferred from the SQL acknowledgment. 230 Node tests, TypeScript and isolated production build passed.

## D74: Vendor pricing (October 29)
Implemented locally: dual-type company contacts, one Pricing page, private original uploads, conservative PDF/XLSX/CSV extraction and optional browser English OCR, reviewed publication, search/comparison and history. Operator recovery includes pricing originals. 0024 PREPARED, NOT APPLIED: 40 guarded SQL checks. Real vendor layout/OCR acceptance and live SQL checks remain pending; see vendor-pricing.md. Existing demo jobs retained. Production hosting, paid provisioning, daily backups and isolated restore remain deferred.

## D75: Remove work (October 31)
Implemented locally with PM-only inline confirmation, atomic scheduling cancellation/crew release, Removed history and blocked stale/legacy edits. 0025 PREPARED, NOT APPLIED: 38 guarded fictional SQL checks. See remove-work.md. No existing jobs modified; live SQL and browser acceptance pending.

D75 owner acceptance, October 31: applied 0025 (38 checks, 0 failed) and confirmed removal works well after the stable API fix. The reported removal issue is resolved. Code checkpoint/push remains separate from this browser acceptance.
## Closet Designer integration execution

Approved audit scope: [closet-integration-audit.md](closet-integration-audit.md). The user authorized implementation after reviewing the audit. Local employee module and guarded 0026 are prepared; migration is **not applied**. Current implementation, verification and remaining release gates are recorded in [status.md](status.md) and [closet-integration-operations.md](closet-integration-operations.md). Continue this single integration scope; do not start a second backend, customer sign-in or permanent synchronization effort.

## Pending Closet update build — November 24

Owner approved implementation and a consolidated production release after collecting feedback. Authoritative batch: [closet-update-build.md](closet-update-build.md). CU01-CU04 are now implemented locally: unified employee steps, distinct Job/Design/Room navigation, consolidated controls, clear lifecycle/readiness wording and document context. All 480 tests, TypeScript and optimized production build passed. Switch the configured preview to this completed batch before browser review; no external deployment is claimed. Preserve geometry, standards, saved-project compatibility and accepted access/history/save protections. See status.md for Recovery Test-only 0027 application and prior browser acceptance; foundation migrations, hosting, source reconciliation and other release work remain distinct from the completed UI build. Owner's production-release authorization persists; no redundant approval is needed solely because the earlier queue was a feedback draft.

## Next Job update JD01-JD04

Owner authorized optional contract signed date, separate themed job-detail cards, lead assignment/date/priority ordering and named lead colors. Implementation and local checks complete (492 tests, TypeScript, optimized build). Prepared additive 0028 with guarded 34-check batch; Recovery Test execution and browser review pending before preview sync or production release. No database changes performed. See [job-details-update-build.md](job-details-update-build.md).

## Pricing feedback — PR01 (implemented locally; database rehearsal pending)

Owner requested recording this for a later combined build, explicitly do not implement now: show which comparable pricing items are least expensive and sort lowest to highest. Actual monetary costs may be shown only to employees with the PM role. Other permitted pricing users should receive relative ordering/lowest-price indication without monetary amounts. Enforce confidentiality in server/database/API responses and review price-bearing source/download paths, not merely hide displayed numbers. Preserve product/specification and selling-unit comparability so rankings do not misleadingly compare unlike quantities. Administrator status alone does not satisfy the explicit PM-only cost requirement. Acceptance: PM sees ranked comparable items and actual costs; authorized non-PMs see rank/indicator without receiving costs; existing access restrictions remain. No feature, schema or production changes made for this queued item.

## Next combined build — owner review collection (November 25)

Status: owner authorized the performance review and queued development work on November 28. Safe cleanup and PR01 are implemented locally; 0029 Recovery Test rehearsal and browser review are pending. Hosted test setup has not started; email workflows remain post-pilot.

- PR01 — Pricing: sort comparable items lowest to highest, clearly identify the lowest-priced option, and expose actual monetary costs only to employees with the PM role. Authorized non-PMs see relative order/indicator without receiving monetary costs. Enforce through backend responses and relevant price-bearing source/download paths, not UI hiding alone. Preserve specification, quantity and selling-unit comparability. Already scoped above; one queued item, not a second implementation.
- Later phase — automated email invitations and self-service forgotten-password emails remain deferred until after the pilot. Retain existing manual account setup/reset. Track this deferral here for completeness; it is not pulled into the next build automatically.
- Additional owner review items: pending. Recent Closet CU01-CU06 and Job JD01-JD04 implementations are available in the configured Recovery Test preview; the corrected 0028 batch passed 36 checks with fixtures removed and unchanged existing rows. No repeat migration is requested.

No feature, database, hosting or production changes made by recording this list.

## November 28 performance and PR01 execution

Read-only review completed before changes; findings, selected fixes and deferred risky rewrites are recorded in [performance-pricing-review.md](performance-pricing-review.md). Implemented independent-read concurrency, existing request-scoped read identity reuse, server pricing comparisons, reduced non-PM metadata queries and PM-only actual cost/source access. Prepared generated normalized pricing search text and guarded 0029 with 32 SQL checks. Automated tests/TypeScript/production build passed locally; SQL rehearsal and preview/browser acceptance pending. No database/deployment change; no geometry or saved-project changes. Earlier PR01 hold is superseded by this authorization; post-pilot email work remains deferred.

## UI role review — explicit approval per proposal

UI01 main navigation approved and implemented; 502 tests, TypeScript and production build passed. Role-filtered top desktop/fixed bottom phone bar and More; no database changes. UI02 field-readable text is proposed only, NOT APPROVED. No additional UI updates until explicit owner approval. See [ui-role-review.md](ui-role-review.md). Combined preview sync still awaits the previously prepared pricing 0029 rehearsal; no deployment performed.

UI02 field-readable text explicitly approved and implemented: screen-only 16 px working text, 18–20 px key headings, minimum 14 px useful supporting text, stronger contrast and compact spacing. Month overview, drawings and printing excluded. Corrected duplicated old footer clearance while retaining measured new-nav space. 502 tests and TypeScript passed; final build tracked in status.md. UI03 visible edit labels is a proposal only, not approved or implemented. Preview remains unchanged pending the combined update rehearsal.

UI03 explicit edit labels approved and implemented: Edit details, Edit contact, Edit dates & crew beside pencils, with unchanged authority/forms/Save/Cancel and phone wrapping. Full verification is recorded in status.md. UI04 consistent save feedback remains proposal-only; no implementation authorized yet.


November 28 UI04 explicitly approved and implemented locally: one shared feedback view for job/contact/work/date/material/queue/classification/directory/employee edits and pricing review. Shows Unsaved changes, Saving, Saved, or an unconfirmed-save Retry prompt; a new dirty edit overrides previous success. Ordinary Closet save status uses the same view only for editors; detailed conflict/recovery/Final-validation messages remain. Existing manual/automatic timing, command payloads, request receipts, Save/Cancel and exact retries are unchanged. Destructive actions, authentication and file-transfer progress retain their operation-specific details. Pricing publication/draft visibility detail and error focus remain. Regression checks cover saved-then-edited work and pricing forms without extra writes, pending/uncertain state, retained validation and exact publication retry. 507 Node tests, TypeScript and optimized Next 16.4.6 build PASSED. Runtime/config 188 inputs, 9e453b35698b6f6e95c326197e719065c6992f458cbe3217cc09a82a3098ce03. No preview sync, database change, production deployment or commit/push. Prepared PR01 0029 Recovery Test rehearsal and actual phone/browser acceptance remain separate pending checks. UI05 simpler job filters is a proposal only; no UI05 implementation authorized. See docs/ui-role-review.md.


November 28 UI05 explicitly approved and implemented locally: grouped secondary job status/work-tag filters in one native Filter jobs disclosure; selected filters remain visible while closed. PM My Jobs / All Jobs and New job remain primary. Reset filters retains ownership and returns Active / All work at page zero. Lead/helper access, assignment/lead colors, global start/contract/priority ordering, query scope and paging remain unchanged. 509 Node tests, TypeScript and optimized Next 16.4.6 production build PASSED. Runtime/config 188 inputs, 48c7b7c666d32095e3b049042b1edbf2c12dd0a455ba2c9f4ae56f3433de90ae. No preview sync, database change, production deployment or commit/push. Prepared PR01 0029 Recovery Test rehearsal and actual phone/browser review remain pending.


November 28 UI06 explicitly approved and implemented locally: full day/week/two-week schedule job headers have clearly labelled Call and Directions actions using existing authorized phone/address data. The customer/job/contact-anchor link remains. Missing call/address data suppresses unavailable actions; Google Maps uses the same encoded destination as job details and opens separately. Compact month headers are unchanged. No new queries, schedule changes or permissions. Regression checks cover full views for PM/lead/helper, address encoding, missing data and month exclusion. 510 Node tests, TypeScript and optimized Next 16.4.6 production build PASSED. Runtime/config 188 inputs, 6eeb7ebb650fadb2be04ab99e8d81988799c802135cd4e75de87c11a31328213. No preview sync, database change, production deployment or commit/push. Prepared PR01 0029 rehearsal and physical browser/phone acceptance remain pending.


November 30 operator screenshot confirms Recovery Test ufmcvbbfnbpbcwiypued guarded 0029 completed: checks=32, failed=0, existing_rows_unchanged=true, result="0029 applied; synthetic fixtures removed". Earlier attempt pasted a PowerShell command into SQL and failed syntax at Get before any SQL application; the later actual batch succeeded. Do not rerun 0029. Owner confirmed preview stopped. Controlled source-only sync to C:/Users/jrbla/AppData/Local/Temp/eigsti-closet-review-20261123 completed, with old marker fingerprint verified before copying and new preview fingerprint matching the tested build afterward: 188 inputs, 6eeb7ebb650fadb2be04ab99e8d81988799c802135cd4e75de87c11a31328213. Existing Recovery Test private configuration retained without changes. Combined performance/PR01 and approved UI01-UI06 now copied; UI07 skipped. Preview restart and actual browser/phone acceptance pending. No foundation migration, production deployment or commit/push performed.


## JD05 - Automatic initial work for new jobs (approved November 30)

Owner authorized creating one initial work item automatically from selected job scopes, with General work when no scope is selected. New job setup now opens with this editable item and lead/date/crew/material controls ready. Its generated name follows scope choices until the user edits the work name; subsequent scope changes do not replace a custom name. Add work retains the existing process for additional tasks/leads. At least one work draft remains in new-job setup. The untouched automatic draft does not make a fresh form dirty. Saving uses the existing atomic create_job_workspace command and its request identity; an empty work array is normalized to one scope-named item before the ordinary validation/transport path. Explicit supplied work is not given another automatic item. No database migration or rewrite/backfill of existing jobs/work. No changes to job edits, roles, queues or scheduling permissions. Tests cover no/one/multiple scopes, immediate lead/date/helper controls, customized-name preservation, adding/removing extra work, atomic payloads, exact uncertain retries and non-PM denial. Preview sync waits until the operator stops the running preview.


November 30 JD05 automatic initial work implemented and verified locally: new-job setup starts with one editable scope-named work item (General work fallback), with lead/date/crew controls available immediately. Only the automatic untouched name follows draft scope changes; custom names stay. Existing atomic workspace creation receives explicit validated work and stable retry identity. No migration or existing job/work data changes. All 513 Node tests and TypeScript PASSED. Optimized Next 16.4.6 production build PASSED on a fresh-output retry after Windows EPERM creating a temporary prerender directory; no source change needed. Verified runtime/config 188 inputs, 54a0e260e217efaaa86e2c7ebdde8d9de29e3d4dc116337f88668926027e6220. Running Recovery Test preview remains on prior verified combined build 6eeb7ebb650fadb2be04ab99e8d81988799c802135cd4e75de87c11a31328213. Await owner stopping preview, then controlled source sync/restart and new-job browser review. No production deployment or Git commit/push.
