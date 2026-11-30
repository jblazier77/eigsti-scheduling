# Closet designs: operator guide and release record

## Current state

The employee module is implemented locally. Migration **0026 is NOT APPLIED to Scheduling**. It has passed its 58-check rehearsal in the temporary Recovery Test project, with fixtures removed and existing data unchanged. No original Closet Designer data was modified/imported and no deployment was made. Keep using the existing designer until the release checks below pass. Do not rerun 0026 in Recovery Test or run 0001-0025 again.

The production foundation remains Scheduling's one Next application and Supabase project. There is no customer login, sharing link, design-role directory, D1 connection or ongoing synchronization in the integrated module. The reference designer remains available only while migration/cutover is pending.

### Completed operator step: read-only connection check

In a normal PowerShell window, from the Eigsti Scheduling folder, run:

```powershell
npm.cmd run closet:readiness
```

Send the short result back to this work chat. This uses the existing private operator configuration, verifies the expected project and reads metadata only. It does not apply SQL, import projects, change employees or print credentials. The coding environment still cannot resolve the Supabase hostname; normal PowerShell previously reached it for backups. If `design_0026_present` is true, stop: do not rerun 0026; a follow-up migration must be prepared for the actual installed schema.

November 1 result: the operator successfully confirmed the expected project, PostgreSQL 17.11, applied 0025, absent 0026, enabled job/employee RLS, valid employee roles, denied direct employee job writes, 15 jobs, 7 active employees and 2 private buckets. No data changed.

### Completed operator step: verify the downloaded backup copy

The fresh encrypted backup succeeded on November 1. Run `2026-11-01T21-41-25-465Z-9418a5ab-f8fc-4c56-be96-9356f7a96a84` contains 4 archive files and 2 storage objects for the expected project. SHA-256: `a370771229df57617f448cc9c2f2eef216d473cc1b55e87db9e868de37aeaee3`. Integrity verification passed; database restore verification remains false.

Open OneDrive in a web browser, confirm this new archive is uploaded in **Eigsti Scheduling Backups**, and download a separate copy. From the same Scheduling PowerShell folder, run the following and enter the actual downloaded file path when prompted:

```powershell
$downloadedBackup = (Read-Host "Full path of the downloaded .eigsti-backup file").Trim('"')
npm.cmd run backup:verify -- "$downloadedBackup"
```

Compare the reported SHA-256 with the value above. Verify the downloaded copy, rather than the original synchronized path. This reads the archive only. Source export reconciliation, SQL/concurrency acceptance and an isolated database restore are still required before cutover; no migration is authorized by a checksum result alone.

The operator confirmed successful verification of the downloaded copy in Downloads on November 1: same run ID, expected project, 4 files, 2 storage objects and exact matching SHA-256; integrity_verified=true, database_restore_verified=false. The next recovery step is to identify a disposable matching Supabase target with a project reference different from vglhojtrccygjgupxsrd, then prepare an operator-reviewed restore. No target has been identified or restore executed in this integration session. Do not run restore commands against the foundation project.

The user subsequently supplied recovery project `ufmcvbbfnbpbcwiypued` (Eigsti Recovery Test). This is the temporary restore/rehearsal target only. Verify its server version, grants and current contents before any database writes. Local backup extraction/archive inspection comes first; no restore or target connection has occurred. Keep Scheduling's existing environment and backup-source configuration pointed at its foundation project.

Authenticated local extraction succeeded. The archive TOC is readable with PostgreSQL 17 tools; it contains provider-managed schemas as well as application schemas, so do not blindly restore the entire dump. The operator's Session pooler screenshot confirms `aws-0-us-east-1.pooler.supabase.com:5432`, user `postgres.ufmcvbbfnbpbcwiypued`. The prepared read-only target probe takes the new target password through standard input without saving it:

```powershell
$recoveryPassword = Read-Host "Recovery TEST database password" -AsSecureString
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/check-recovery-target.mjs
Remove-Variable recoveryPassword
```

Run the first line, enter the saved Recovery Test database password, then run the second and third lines. No password encoding/editing is needed. The script uses the existing operator PostgreSQL executable/certificate configuration, explicitly replaces database connection settings with the fixed test target, enforces certificate verification and a read-only session/transaction, and prints only selected metadata. It does not change environment files, restore, import or configure either project. A nonempty application target or PostgreSQL major mismatch is a stop requiring review, not permission to reset the target. Four local probe safety tests pass; live target results remain pending.

The first operator attempt stopped with POSTGRES_FAILED; it did not complete the target check or change database data. Revised the probe to clear startup PGOPTIONS and set local query/lock timeouts only after BEGIN READ ONLY, avoiding a potential pooler startup incompatibility. Added fixed, credential-safe classifications for rejected startup options, pooler capacity, terminated connections and query timeouts. The actual cause of the first failure is unconfirmed because native details were suppressed. Retry the same read-only command; no password reset or SSL relaxation is required by this evidence.

Root cause subsequently reproduced locally: the probe set PGSERVICEFILE to an empty string, which libpq treated as a filename and rejected before connecting (`service file "" not found`). It now removes inherited service variables instead. Six focused tests pass with regression checks for the corrected environment and safe error reporting. The prior startup-options hypothesis was not established; retry uses the corrected script with unchanged password and TLS protections.

The operator's corrected probe PASSED: Recovery Test is PostgreSQL 17.11 with no app tables, private schema, Auth users, buckets or objects. Required API roles are present. No database data changed. Before restoring managed Auth data, collect target definitions using the same password-input command with `--inspect-schema` appended. This refreshes the read-only check and writes only Auth/Storage schema definitions into a new temporary folder; it does not restore or export row data. Send the summary/path so the source archive definitions can be compared locally. Seven focused tests cover the probe/inspection and safe diagnostics. Actual restore and restored sign-in/file recovery remain pending.

Target schema inspection subsequently succeeded. The actual archive and target definitions were compared and a fixed-target restore package prepared; see [the concrete recovery procedure](recovery-test-20261101.md) for exact scope, command and uncertain-result handling. Auth definitions match; the reviewed Storage constraint difference leaves provider DDL intact. The package covers 52 tables/851 rows, restores application access rules, and verifies exact row hashes after a single guarded transaction. It does not restore storage bytes, apply 0026 or touch the foundation project. 22 related recovery tests pass. No live restore has been performed yet.

The live database portion subsequently PASSED: all 52 tables/851 rows match the backup exactly in Recovery Test. Do not rerun --apply. Two private files and restored sign-in/access remain pending. The fixed-target file helper and private key-entry instructions are prepared in the recovery procedure; 26 related recovery tests pass. No 0026 migration or production deployment has occurred.

Live file recovery subsequently PASSED: both private buckets/objects and downloaded hashes verified in Recovery Test, with no source changes. Restored sign-in/access is now the remaining recovery step. The recovery guide includes the prepared public-key/ordinary-login check for all seven active restored accounts, using retained private fictional lead/helper credentials and the operator's admin/PM login. No new accounts or password resets are required. New Auth activity is confined to Recovery Test. Browser/phone and 0026 SQL/concurrency acceptance remain separate release gates.

Restored sign-in/access subsequently PASSED for all seven accounts, with exact job scopes, direct-write denial and anonymous job/file denial; test sessions closed. database_restore_verified=true confirms this recovery drill. Browser acceptance remains false. The next operator step is the recovery guide's fixed-target `rehearse-closet.mjs --apply` command: 58 guarded SQL checks in Recovery Test only, with baseline-data/fixture/RLS verification. Four wrapper tests pass; actual SQL execution remains pending. This does not authorize skipping production release gates or applying 0026 to Scheduling yet.

The Recovery Test SQL rehearsal subsequently PASSED: 58 checks, 0 failed, 26 existing tables unchanged, synthetic fixtures removed, empty design tables and RLS verified. Next is the recovery guide's `closet-concurrency.mjs --run` command for genuinely overlapping saves and exact retry/history verification. It creates/removes a dedicated synthetic draft only, without changing employee/job/assignment rows. Role/assignment races, application/browser/print checks and complete original-source reconciliation still remain release gates.

The live independent-save check subsequently PASSED: real blocking, one winner, 40001 conflict, exact retry/no duplicate history and fixture cleanup, with all 29 app tables unchanged. Next is the recovery guide's `closet-access-races.mjs --run` command. It uses a new synthetic employee/draft/job grant for deactivation, Helper demotion and assignment-removal races, then removes them and compares original data. Existing employee/job/assignment records remain unchanged. Five access-race and four CAS-driver tests pass; actual access-race results and application/source reconciliation remain pending.

The live access races subsequently PASSED: all three waiting saves denied 42501, Helper kept its assigned read/history view, inactive/unassigned reads denied, access restore succeeded, exact fixture cleanup and unchanged 29 app tables/Auth count verified. The next step is isolated browser review using the recovery guide's `recovery-preview.mjs` helper. It reuses the verified same-app copy outside OneDrive, connects only to Recovery Test and serves port 4311. No review server or private preview environment has been started/configured yet.

## Everyday work after release

1. Sign into Scheduling with your normal employee account and choose **Designs**, or open a job and choose **Closet designs**.
2. Choose **New design**, enter a name and select the job. Use **Unassigned draft** if no job is ready. Admins and PMs see all designs; leads see their assigned jobs and their own unassigned drafts. Assigned helpers see drawings only.
3. Use Guided planning or Eigsti Design Tools. Room/wall dimensions, section focus, detailed construction inputs, 2D/3D and vector print packages use the preserved designer. The server is the saved-project authority.
4. Wait for **Saved online** before closing. A short pause autosaves; **Save checkpoint** records a deliberate checkpoint. Add a change note for meaningful manual/lifecycle revisions.
5. If the connection fails, **Retry same save** sends the unchanged request. If somebody else saved first, download your local changes, recover them as a new draft, or explicitly reload the saved design. Reload discards local edits. Failed saves must never be treated as success.
6. **Mark Final** requires a linked open job, Eigsti field verification and passing geometry checks in every room. This is an employee Final, not customer approval. **Start a new draft** keeps the earlier Final in history.
7. **Archive design** hides it from the current list without deleting it. Open Archived designs and **Restore as draft** to work on it again. An archived job's designs stay read-only until the job is restored.
8. **Version history** identifies who saved each revision, when, and what changed. Compare the drawings before restoring. Restore adds a new Draft; it keeps today's job link, owner and access. Old versions and prior Finals remain.
9. **Change job access** changes who can see the design. Verify the selected job first. PM/admin handle relinking; a lead can link their own unassigned draft to an assigned open job. No separate sharing/permissions screen exists.
10. Admins and PMs can assign a new owner to an unassigned draft. Administrators manage accounts in **Employees**. Reassign departing employees' drafts before deactivation when practical; office accounts can recover them afterward. No database editing is needed for these routine tasks.

## Importing a complete project export

An administrator opens **Import projects**, selects a complete JSON file and chooses **Check file and preview import**. Check the rooms, source status, resulting status and every job link. Keep unmatched projects unassigned for office review. Keep the original file. Only then select the review checkbox and import.

The import is one transaction: all projects in that file succeed or none do. The original UTF-8 text and its SHA-256 are stored privately before the transaction commits. The same bytes and mapping replay the original result; changing mappings for already imported bytes is rejected. Recover from an uncertain result by retrying the same import. A different export of the same project must be reconciled, not blindly imported over or beside it.

Import defaults legacy Approved/Customer Review/Changes Requested to **Draft**, preserving the original workflow/approval evidence inside the saved JSON and raw original. Archived/soft-deleted projects remain Archived. Issuing an employee Final is explicit. JSON v1/room v26 remains the geometry compatibility format; new metadata lives outside the old normalizer.

For full cloud history, the same Import screen now accepts a verified **cloud archive** containing complete `workspace_state` and `workspace_versions` exports, plus optional browser-only files. Ordinary one-project exports alone do not complete cloud checkpoint migration. The database viewer's truncated cell is not an export.

The October 31 read-only inventory found one current row at workspace revision **5** and one retained checkpoint at revision **1**. Their JSON cells are still unavailable in complete form. Source workspace revisions 2–4 have no retained checkpoint rows; the planner reports that gap and never invents those versions. Embedded review revisions, if present in the complete data, are preserved separately with their original IDs, authors and timestamps as historical evidence. They do not become employee accounts or new approvals.

Once the complete table exports are available as JSON arrays, prepare the archive offline:

```powershell
npm.cmd run closet:prepare-export -- --current "PATH_TO_CURRENT_EXPORT.json" --history "PATH_TO_CHECKPOINT_EXPORT.json" --out "PRIVATE_PATH_OUTSIDE_THE_PROJECT\closet-cloud-export.json"
```

Those paths are placeholders. Add `--device "PATH_TO_DEVICE_EXPORT.json"` for each browser-only export. The helper reads files and writes a new archive and review beside it, with no database connection. It refuses to overwrite existing outputs or write private source data inside the Git repository. The original file text, including whitespace and a UTF-8 BOM, is retained. Select the generated archive in Import projects and inspect the retained-version counts and every job mapping.

Missing rows, a source inventory mismatch, unsupported snapshots or conflicting device/cloud copies hold the affected projects and block cloud import. Resolve conflicts explicitly and refresh the inventory after source changes or write freeze. A project present only in history is preserved as Archived. A repeated archive replays its result; a different export cannot silently duplicate an already imported source identity. All snapshots and the exact source archive are committed in one transaction or rolled back together. The original author/date and the actual importing employee/date are displayed separately in Version history.

The importer is prepared and tested with synthetic exports; **no actual complete cloud archive has been obtained or imported**. Actual source size, hosted request limits and project equivalence remain release checks. Do not retire the old designer until every cloud/device project is accounted for and recovery is verified.

## Deployment and migration checks

The developer prepares code; the operator uses the one Scheduling deployment. There is no second backend to provision. This local build is not production approval.

Before applying 0026 to the designated foundation:

1. Confirm the latest remote Git head and retain the accepted local scheduling/removal work. Record the code checkpoint. No commit/push is claimed by this handoff.
2. Confirm the Supabase project and effective applied schema through 0025 with a read-only check. The operator confirmed this on November 1; 0026 was absent. Refresh the check if the foundation changes before rehearsal/application.
3. Obtain full old cloud/checkpoint/device exports. Record source version, timestamps, counts, hashes and every source project identity. Resolve conflicting exports and missing owners/job links. Compare representative real-project geometry, 3D, SVG and printed dimensions with the old app.
4. Run a clean online `npm ci`, fresh dependency advisory checks, all tests and the production build. The lockfile passed an offline `npm ci --dry-run` consistency check; local dependencies were restored from the verified reference install. This is not an online advisory clearance.
5. Rehearse the SQL in a disposable **matching Supabase environment** with the current Scheduling schema, Auth and Storage. Run `database/batches/0026_closet_designs.sql` there once. It contains 58 synthetic checks and rolls its fixtures back before its only commit. On any error, stop and roll back; do not proceed through partial output. The final expected report is 58 checks, 0 failed, fixtures removed. The checks are prepared, not executed here.
6. Test two independently signed-in browser/database connections: simultaneous revision saves, retry after a lost response, assignment removal during a save, deactivation, relinking and restore. Exactly one competing save should succeed. Helpers, unassigned leads, inactive and anonymous users must fail direct API/RPC access as well as UI writes/history reads outside their scope.
7. Test employee phones/tablets and printing. Test helper read-only drawings and admin-only access without granting the PM role. Existing Scheduling job permissions remain unchanged.
8. Create and verify an encrypted backup and offsite copy; rehearse an isolated restore. Record matching design/version/import counts and the version hash, plus successful sign-in/file recovery.
9. For cutover, freeze old writes, export the final complete source/history, reconcile changes since rehearsal and run the final import dry-run. Account for every source project/checkpoint as imported or explicitly held. No two-way sync.
10. Apply the reviewed additive migration once, deploy the verified Scheduling code, import through the reviewed migration workflow, and complete the employee-role/save/history/print checks. Then retire old writes/customer access and retain a sealed source archive. Keep only one application operating after acceptance.

The existing server-only `SUPABASE_ADMIN_KEY` is used for employee provisioning and the **narrow Final command only** in this module. The Final route first verifies the employee through their token and audits the exact stored snapshot using the preserved engine. Its service-only database command rechecks current employee/assignment access and revision. Ordinary design reads, saves, history, links and imports use the employee token. Never expose this key in a browser, client-prefixed variable, screenshot or backup report. No additional key or service is required.

## Backups

Use the existing operator commands described in [pilot-recovery.md](pilot-recovery.md). `npm run backup:create` creates an encrypted database/Auth/private-file package; use `backup:verify` on the downloaded offsite copy. After 0026, inventory records design/version/import counts and a deterministic version hash in the same held database snapshot used by `pg_dump`. The full database archive includes the design tables and original import text; there is no new storage bucket.

Verify those counts and hashes in an isolated restore, then sign in as test employees and open representative designs/history/files. A checksum-only archive check does not prove database restore. Retain the archive passphrase separately and complete the existing daily-runner/offsite/recovery setup before production use. Design history alone is not a backup.

## Rollback

- **Before cutover:** leave the old designer writable and authoritative. Abandon/retry the staging import safely; retain the original exports. Do not delete source projects or reset Scheduling.
- **After cutover:** stop design writes and export post-cutover design changes first. Roll back application code to the recorded checkpoint while retaining the additive tables and their history. Scheduling remains available. Do not restore the entire shared database over newer scheduling work and do not drop designs to make old code run.
- If returning temporarily to the old designer, reconcile the new revisions into a reviewed complete export before old writes resume. Keep both systems' design writes frozen during reconciliation; never create permanent synchronization.
- For disaster recovery, use an isolated matching Supabase restore and the existing operator guide. Only switch the application after account/data/file checks pass.

## OneDrive build files

Git ignore rules do not stop OneDrive from syncing generated `.next` output. Starting Next can clear/recreate that output and prompt OneDrive to delete many cached JS/CSS/map files. A screenshot of filenames cannot establish that every pending item is disposable; choose **Keep** until paths are verified. Do not suppress OneDrive deletion warnings or delete a mixed list blindly.

For local development, use a working clone outside OneDrive (for example under a dedicated local Projects folder); use Git for source checkpoints and the encrypted backup for data. Do not move/delete the existing source folder during an active migration. Production hosting builds do not need a running desktop preview. The preview started for this integration was stopped when the OneDrive prompt appeared; later verification uses a temporary copy outside OneDrive, with no private environment files copied.

## Implementation and verification record

- Preserved geometry/standards/room/scene engines match the audited v48 hashes.
- 133 preserved geometry/compatibility checks pass. A direct old-vs-integrated renderer comparison matches elevation SVG and full build-package markup for a customized fractional-dimension fixture.
- New tests exercise malformed/oversized imports, forged command fields, helper/inactive editor denial, exact stored-snapshot Final gates, conflict mapping, bounded same-origin requests, backup inventory and uncertain-save retry with newer local edits retained.
- Last full application verification: **431 Node tests passed**, 0 failed, and a fresh Next production build passed compilation, TypeScript and route generation outside OneDrive. Runtime/config files still match that verified copy. Focused tests cover late-edit draining, exact uncertain-status retry, Final receipt replay, strict effect remount, inventory/device conflicts and lossless packaging. Subsequent operator helpers are tested separately. **All 58 live SQL checks, recovery, CAS/retry and access-change races passed in Recovery Test**, with fixture cleanup and unchanged original data.
- Still pending: complete cloud-history reconciliation and real-project inventory, browser/phone/print and application acceptance, clean online dependency/advisory and remote Git checks, commit/push and production cutover. No source foundation migration, source Closet import or production deployment has occurred. Recovery Test is temporary; the production architecture remains one Next application, one Supabase project and one employee directory.
