# November 1 recovery drill

## Reviewed identities and evidence

Scheduling foundation: `vglhojtrccygjgupxsrd`. Temporary Recovery Test: `ufmcvbbfnbpbcwiypued`. The drill script is fixed to the latter, uses its Session pooler user, and never connects to the former. Keep Scheduling's runtime and backup-source settings unchanged.

Verified backup run: `2026-11-01T21-41-25-465Z-9418a5ab-f8fc-4c56-be96-9356f7a96a84`. Original and downloaded encrypted archive SHA-256: `a370771229df57617f448cc9c2f2eef216d473cc1b55e87db9e868de37aeaee3`. Extracted database.dump SHA-256: `d1578587ca0d56d8bfbdb166fcc994e3959aa7728468aafea1ac5d0df1687f2d` (738,782 bytes). The preparation script verifies this exact dump and source/run identity.

Owner's live target check confirmed PostgreSQL 17.11, no application tables/private schema, no Auth users, no buckets/objects, and the required API roles. The read-only schema export succeeded. All 35 Auth/Storage table definitions were compared. Auth tables match exactly. Target storage.buckets lacks the source's DISABLED-only versioning constraint; column definitions and the other constraints match. Leave the target provider schema intact and create private, unversioned buckets in the subsequent Storage API step. No Vault secrets or MFA-factor/encrypted provider records were found in the backup; unsupported nonempty managed-account tables stop preparation.

## Exact restore scope

`scripts/ops/restore-recovery-test.mjs` prepares a one-backup, one-target procedure. It restores application/private schemas, all their data and object access rules, Auth account/identity/session data, the Auth refresh-token sequence and the nine custom Storage policies. It excludes managed Auth/Storage DDL, provider migration records, Vault secrets, Realtime subscriptions, global roles, automatic provider grants, buckets/object metadata and physical storage files. Existing target provider schemas remain managed by Supabase.

The package accounts for 52 restored tables and 851 rows, including 15 jobs, 23 work items, 10 total profiles and 10 Auth users. The earlier readiness count of 7 describes active profiles, not total profiles. No Closet designs exist in this backup. This command does not apply 0026 or import old Closet projects.

The driver refreshes the target schema/empty-state checks, validates package file hashes, and uses a single PostgreSQL transaction with ON_ERROR_STOP. A transaction lock and in-transaction empty-target checks prevent a second restore from overwriting the first. It adjusts application-object creation defaults and restores the source's explicit object ACLs. Replication-trigger suppression is local to this transaction during the import; normal behavior is restored before final checks. Row counts, application RLS, denied direct employee job writes and identity relationships are checked before commit. It contains no database drop, reset or destructive cleanup step.

After commit, a read-only dump compares exact COPY column lists, row counts and sorted row-data hashes with the archive for all 52 tables. Plaintext exports remain in the private local recovery folder, outside Git/OneDrive. Do not upload them or paste their contents into chat. They contain Auth recovery data. Native errors remain private; fixed diagnostic messages are shown instead.

## Operator command

The reviewed package is at:

`C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101\restore-plan-FVdE6R\plan.json`

In the existing Scheduling PowerShell window, the recovery password may still be held as a SecureString. If it was cleared, first run `Read-Host` again as shown in the integration operations guide. Do not change `.env.local` or `.env.ops.local` to the recovery project.

```powershell
$recoveryPlan = "$env:TEMP\Eigsti-Recovery-20261101\restore-plan-FVdE6R\plan.json"
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/restore-recovery-test.mjs --apply "$recoveryPlan"
```

This command **writes to Recovery Test only**. Send its final summary; keep account data, keys and SQL exports private. The expected successful report includes table_data_hashes_match=true, 52 tables, 851 rows and the counts above. It deliberately keeps database_restore_verified=false until file recovery and restored sign-in are demonstrated. **The operator subsequently completed this restore successfully:** all 52 tables/851 rows match, source_database_changed=false. Do not rerun --apply against this populated target.

If the command fails or the response is lost, do not reset the project or rerun an apply against nonempty data. Inspect the outcome without applying again:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/restore-recovery-test.mjs --verify "$recoveryPlan"
```

A failed verification may mean no transaction committed, an incomplete comparison or a real mismatch. Diagnose it before choosing any next action. Missing files or modified package hashes require re-preparation and review, not bypassing the check.

## Remaining acceptance

### Private files: prepared next operator step

The local restored database result was independently read and confirms the successful report. Both original file bytes still match the verified manifest hashes/sizes. `scripts/ops/restore-recovery-files.mjs` binds to this backup's exact manifest SHA-256 (`8ecdfcf9f9649b048eaceb7fadba150629d682ad386af3f850cc9bc827252489`), requires the accepted database result, and targets only Recovery Test's HTTPS Storage API. It creates the two private STANDARD/unversioned buckets with their original 10 MiB/20 MiB limits and MIME allowlists, then uploads the original immutable keys. It never updates/deletes existing buckets or overwrites files. Matching existing bytes are accepted on retry; unexpected buckets/objects/settings or mismatching bytes stop the run. New provider object IDs/timestamps are expected; application records retain their original object paths. No storage table rows are inserted through SQL.

In Recovery Test, open Project Settings > API Keys and copy a secret API key or legacy service_role key privately. Use the recovery project's key, not its database password or Scheduling's keys. Enter it only in the local prompt below. No key is saved by the helper or passed in command arguments. It does not load or edit either application's environment files. Legacy keys must identify the recovery reference; opaque secret keys are validated by the target API.

```powershell
$recoveryStorageKey = Read-Host "Recovery Test secret API key" -AsSecureString
```

Paste the recovery key at that prompt. Then run:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryStorageKey).Password) | node scripts/ops/restore-recovery-files.mjs "$env:TEMP\Eigsti-Recovery-20261101"
Remove-Variable recoveryStorageKey
```

This writes only to Recovery Test. Success requires two verified private buckets and two downloaded object hashes matching the manifest. Send only the summary. The helper records storage-result.json beside the extracted archive; sign-in and employee access acceptance remain pending, so database_restore_verified stays false. If interrupted, retry the same command after checking the error; matching completed files are verified and preserved. The recovery script performs no source API calls, SQL restore or 0026 migration. Requests are fixed-origin, certificate-verified HTTPS, bounded and reject redirects.

**The operator completed this file step successfully:** both private buckets and both objects verified, 2 upload attempts, downloaded hashes match, source database unchanged. The saved storage-result.json was independently inspected. No secret key is retained by the helper; the operator removed the PowerShell key variable.

### Restored employee sign-in: next prepared step

`scripts/ops/check-recovery-signin.mjs` accepts the recovery project's **publishable** API key and the operator's normal Scheduling email/password through URI-encoded JSON on stdin. Administrative/secret keys and source-project legacy keys are rejected. The normal password works because the account was restored; no password reset, new user or role change is requested. The script loads the already-existing private fictional demo credential file from the configured backup folder without printing it. That file contains the two leads and four helpers; no new credentials are created or saved.

Run these three lines one at a time, entering each requested value:

```powershell
$recoveryPublicKey = Read-Host "Recovery Test publishable API key"
$recoveryEmail = Read-Host "Your normal Scheduling sign-in email"
$recoveryLoginPassword = Read-Host "Your normal Scheduling sign-in password" -AsSecureString
```

Then run:

```powershell
[Uri]::EscapeDataString((@{key=$recoveryPublicKey;email=$recoveryEmail;password=[Net.NetworkCredential]::new('', $recoveryLoginPassword).Password} | ConvertTo-Json -Compress)) | node scripts/ops/check-recovery-signin.mjs "$env:TEMP\Eigsti-Recovery-20261101"
Remove-Variable recoveryPublicKey,recoveryEmail,recoveryLoginPassword
```

This creates and closes seven temporary Auth sessions in Recovery Test, including the restored admin/PM, two leads and four helpers. It uses the actual Scheduling gateway to verify tokens with Auth and read active employee profiles. Visible open/archived jobs must exactly match the restored snapshot's existing Scheduling rules; admin-only design access is not used to widen Scheduling permissions. Direct employee table writes must be rejected, tested against a UUID absent from the snapshot. Anonymous job reads and both public/authenticated download routes for the two known private objects must deny access. Sign-in naturally updates Auth activity in the test target, so its Auth row hashes may differ afterward. No passwords/roles/application job rows/source data are edited, and no emails/messages are sent.

Success is saved to signin-result.json with role/count evidence only. Combined with the accepted database/file reports, it sets database_restore_verified=true for this recovery drill. It separately reports browser_acceptance_verified=false; browser/phone review, independent concurrency and the new Closet migration checks remain pending. A failed sign-in stops acceptance and attempts to close the current test session; it never resets credentials. Keep all login credentials and response tokens out of chat.

**Live restored-account acceptance PASSED:** all seven accounts verified. Admin/PM sees 15 jobs; leads see 5 and 4; helpers see 1, 1, 2 and 2. All match the restored assignment scopes. Direct employee job writes, anonymous job reads and anonymous private-file reads were denied. All temporary test sessions closed. Source/app job data unchanged. database_restore_verified=true; browser_acceptance_verified=false. The operator cleared the public-key/email/password variables afterward. No credentials or public keys are recorded here.

### Next: 0026 rehearsal in Recovery Test only

The original Scheduling project still has no 0026 change from this work. `scripts/ops/rehearse-closet.mjs` is restricted to the fixed Recovery Test project and requires the accepted seven-account recovery report. It reads the current 0025/0026 state, snapshots existing public/private row counts/hashes, copies the reviewed 0026 batch locally, and executes its single guarded transaction and 58 checks. Synthetic fixtures roll back before schema commit. It independently checks fixture removal, empty design/version/import tables, enabled RLS and unchanged existing Scheduling data. It never restores/reset data, imports Closet source projects or contacts the foundation.

Use the Recovery Test **database password**, held in the existing `$recoveryPassword` SecureString. If that variable was cleared or the terminal restarted, first collect it with `Read-Host ... -AsSecureString` as before; do not use an API key or the employee sign-in password.

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/rehearse-closet.mjs --apply "$env:TEMP\Eigsti-Recovery-20261101"
```

This applies 0026 **only to Recovery Test**. Expected output: checks=58, failed=0, synthetic_fixtures_removed=true, existing_app_data_unchanged=true and production_0026_applied=false. SQL errors disclose only SQLSTATE, batch line number and known failing check labels, never raw native diagnostics. Send the full safe report/error before retrying. Do not run the production batch yet.

If 0026 is already present or a completion response was lost, inspect without reapplying:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/rehearse-closet.mjs --verify "$env:TEMP\Eigsti-Recovery-20261101"
```

A missing/different completion receipt is reported as unconfirmed checks, never invented as 58 passing checks. Four local wrapper tests cover fixed-target execution, unchanged-row verification, refusal to reapply, uncertain-result inspection and safe SQL diagnostics. The live 58-check SQL rehearsal remains pending until the operator provides its result. Separate simultaneous-connection/role-change tests and browser/print acceptance follow it.

November 2: the first operator --apply attempt stopped with BACKUP_FAILED before any applying progress marker. The accepted recovery file remains intact; no rehearsal output directory was found. Cause is not yet confirmed. The updated wrapper reports a fixed stage and safe local error code, and provides a read-only diagnostic mode. Run this before another apply attempt:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/rehearse-closet.mjs --check "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

This uses the recorded explicit directory rather than assuming the restarted terminal's TEMP value. It reads local acceptance/SQL and target schema metadata only; no folder, backup, restore or migration is created. Report/error details identify the failing stage without displaying credentials or raw native output. Check mode also reports an already-installed 0026 without reapplying it. Eleven focused tests pass, including the no-write diagnostic branch. Do not infer the failure was caused by the password or Wi-Fi without its diagnostic result.

The diagnostic identified empty/unsupported local password input; re-entry resolved it. A successful --check confirmed no 0026 and no fixtures. The first SQL run then failed at line 351 with 42601: an extra closing parenthesis in the synthetic rollback-test data builder. That test fixture is corrected to the same literal JSON, and the 58-check batch regenerated. The migration DDL is unchanged. Because the failure preceded the only COMMIT, its transaction rolls back when psql exits. No completion receipt exists. The next --apply checks current schema/fixtures and compares the retained baseline before using the corrected batch copy; no reset/restore is needed. 31 related local tests pass, but the corrected live SQL rehearsal still needs its successful operator result.

**The corrected live SQL rehearsal PASSED:** 58 checks, 0 failed, fixture cleanup, unchanged 26 original app tables, empty design tables, RLS and completion receipt verified. 0026 is applied in Recovery Test only. Do not rerun the migration there. Scheduling's foundation was not changed.

### Next: independent simultaneous-save check

`scripts/ops/closet-concurrency.mjs` uses the existing fictional lead and a dedicated synthetic unassigned draft. It does not change employees, assignments or jobs. It holds save A open, starts save B in a second database session at the same expected revision, and requires distinct backend PIDs plus an observed blocking relationship before committing A. B must then fail with 40001. An exact retry of A must replay revision 2, with exactly the initial/create and winning-save versions and no losing-save receipt. This proves real database overlap rather than only sequential API calls.

The test then removes its one synthetic draft, versions and three exact request IDs in a guarded transaction, and compares every original public/private table with its saved baseline. A session-level drill lock excludes a second runner during the test. Existing designs or matching request IDs cause a stop before fixture creation. The baseline and safe result are stored in the private closet-concurrency folder. PostgreSQL credentials stay in process memory; native errors are suppressed except a safe SQLSTATE/stage.

With the same Recovery Test database password still held locally:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/closet-concurrency.mjs --run "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

This writes only its synthetic draft/history in Recovery Test and removes them afterward. Send the result/error before retrying. Expected: simultaneous_save_verified=true, distinct_database_connections=true, blocking_observed=true, conflict_sqlstate=40001, exact_retry_verified=true, synthetic_design_removed=true and existing_app_data_unchanged=true. This does not establish role/assignment-race or browser acceptance; those remain explicit pending fields.

If the terminal is killed or Wi-Fi interrupts cleanup, do not reset/restore the project or delete designs manually. After reviewing the failure, recover only the reserved test resources with:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/closet-concurrency.mjs --cleanup "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

Cleanup requires the saved baseline and checks the synthetic draft's owner/title/unassigned state before deleting anything. It is restricted to the reserved draft UUID and its exact version/request identifiers, never all designs or a prefix-wide deletion. It verifies original data after cleanup and never reports a cleanup-only run as successful concurrency acceptance. Four local driver tests cover overlap/commit ordering, conflict/replay, cleanup on failure, collision refusal and distinct-PID observation; actual multi-connection execution is pending.

**The live simultaneous-save check PASSED:** independent backend sessions, blocking observed, 1 winning save, losing SQLSTATE 40001, exact retry with no duplicate history, synthetic draft/receipts removed, 29 original application tables unchanged. Source database unchanged. No need to repeat this completed check.

### Next: role and assignment changes while a save waits

`scripts/ops/closet-access-races.mjs` requires that accepted CAS result. It creates one new synthetic Auth/profile lead and a new temporary job-information grant against an existing open test job, then creates one linked synthetic draft. Existing employee profiles, job rows and assignment rows are not edited. The new fixture is not a usable customer/login feature and receives no password or email; it is removed when the check finishes.

Three independent transaction pairs test:

1. Deactivate the synthetic lead while its save waits; after commit, the save must fail 42501 and design/history reads return zero rows.
2. Change the synthetic lead to Helper while its save waits; the save must fail 42501, while its assigned design/history remain readable.
3. Revoke the synthetic actor's temporary job grant while its save waits; the save must fail 42501 and design/history reads return zero rows.

Every case proves distinct backend PIDs and observes the blocking relationship before releasing the access-change commit. Each observation uses a fresh marker, preventing cached results from another case. Failed saves must leave revision 1, one initial history entry and no request receipt. The script restores only the synthetic actor's test state between cases and confirms a final save succeeds at revision 2. It then removes its exact synthetic resources, verifies every original app table hash and checks that the Auth user count is restored.

With the Recovery Test database password still held in the same PowerShell window:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/closet-access-races.mjs --run "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

This writes only test-target fixture resources and removes them afterward. Send the full result/error before retrying. Expected: role_assignment_races_verified=true, three blocking/42501 results with visible counts 0/1/0, restored_test_access_verified=true, synthetic_employee_and_design_removed=true, existing_app_data_unchanged=true and auth_user_count_unchanged=true. Production remains unchanged and not ready until the other release gates pass.

If interrupted, retain its private baseline and use only the scoped cleanup after reviewing the error:

```powershell
[Uri]::EscapeDataString([Net.NetworkCredential]::new('', $recoveryPassword).Password) | node scripts/ops/closet-access-races.mjs --cleanup "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

Cleanup checks the reserved Auth email, profile name/allowed fixture roles, design owner/title/job and saved baseline; it deletes only the reserved actor/design and exact dependent test request/grant rows. It does not drop/reset the database or delete by a broad ID prefix. A cleanup-only run cannot claim race acceptance. Five local tests exercise three-case ordering, helper read preservation, cleanup on failure, collision refusal, precise mutation scope and fresh per-race observation markers. Actual server-side access-race results remain pending.

**The live access-race check PASSED:** all three cases blocked then denied writes with 42501; read/history counts were 0/1/0, all revisions unchanged, test access restored successfully, fixtures removed and original 29 app tables/Auth user count unchanged. No need to repeat these completed backend checks.

### Next: browser review in the isolated app copy

The prepared copy at `C:\Users\jrbla\AppData\Local\Temp\eigsti-closet-review-20261031` contains the same application's current 179 runtime/config files and a matching dependency install. Read-only verification passed. It is outside OneDrive so Next's cache/AGENTS/type-file generation does not trigger deletion prompts in the source checkout. The source foundation environment remains unchanged. Port 4311 is reserved for this review; port 4310 remains the original app if running.

On Recovery Test's API Keys page, privately copy its Publishable key and Secret key (or legacy service_role). Run the following lines one at a time, answering each local prompt:

```powershell
$previewPublicKey = Read-Host "Recovery Test publishable API key"
$previewSecretKey = Read-Host "Recovery Test secret API key" -AsSecureString
```

Then configure only the isolated copy:

```powershell
[Uri]::EscapeDataString((@{public_key=$previewPublicKey;secret_key=[Net.NetworkCredential]::new('', $previewSecretKey).Password} | ConvertTo-Json -Compress)) | node scripts/ops/recovery-preview.mjs --configure "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
Remove-Variable previewPublicKey,previewSecretKey
```

The helper verifies both keys against Recovery Test, writes its .env.local only in the isolated folder and never prints keys. The server key is SUPABASE_ADMIN_KEY, never NEXT_PUBLIC_. This temporary private file must stay local and outside Git/shared support logs; retain it until review/cleanup is completed. The helper refuses to overwrite an existing private environment file or use a differing source copy. No source environment file or database is changed by setup. Four local preview tests pass.

After its successful setup summary, start the review server from the original Scheduling folder with:

```powershell
node scripts/ops/recovery-preview.mjs --start "C:\Users\jrbla\AppData\Local\Temp\Eigsti-Recovery-20261101"
```

The launcher rechecks runtime fingerprints and target settings, strips inherited source/backup/DB variables, uses development/test/synthetic settings, binds 127.0.0.1:4311, and refuses an occupied port or competing automatically loaded dotenv file. It does not deploy. Keep that PowerShell window open; wait for Ready, then open http://127.0.0.1:4311/designs. Sign in with the restored normal Scheduling employee credentials. Stop using Ctrl+C and wait for the prompt.

Begin with the office account: open Designs, create a clearly named browser-review draft linked to a fictional open job, change a dimension and wait for Saved online. Review 2D, 3D and print behavior, then deliberate checkpoints, conflict recovery, Final gates, start-draft, history restore, archive/restore, job link and owner tasks in groups. Helper/lead UI scope and responsive phone/tablet views follow. These UI-created test designs intentionally persist in Recovery Test until review is complete; do not rerun the empty-design database drills or bulk-delete them to satisfy old fixture expectations.

No preview server or keys have been configured yet at this checkpoint. Actual browser/phone/print acceptance remains pending. Source project exports/reconciliation, online install/advisory checks and the other production gates still apply before cutover. No second production app or permanent synchronization is introduced.

Restore both private buckets/files through the target Storage API and verify downloaded bytes against the manifest. Test fresh sign-in against the target, employee role boundaries, representative jobs/files and relations. Source JWTs and service credentials are not copied into the new project's configuration; fresh target sign-in is required. Record outcome and elapsed time. Keep both encrypted backup copies. Cleanup of decrypted recovery folders and deletion of the temporary project happen only after acceptance and an explicit cleanup instruction.

After recovery passes, rehearse the prepared 58-check 0026 batch and independent concurrent-save/role-change tests in this temporary target. Source Closet export reconciliation, clean online dependency checks, browser/phone/print acceptance and the other release gates still apply before production cutover.

## Validation

26 focused recovery/backup tests pass, including encryption/corruption checks, fixed-target/environment isolation, managed-schema differences, row-hash comparisons, provider-object exclusion, nonempty-target refusal, single-transaction transport, modified-file rejection and verification after an uncertain result without reapplying. Additional file tests cover private settings, byte hashes, lost upload responses, same-file replay, unexpected/conflicting objects, corrupt local files, bounded fixed-origin transport, and no overwrite/delete behavior. The live database-row restore passed separately. Live file recovery, restored sign-in and employee access remain pending.

Provider procedure reviewed: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore (manual logical restore, managed-schema customizations and local replication-trigger handling). The reviewed custom-format archive is filtered into a target-specific package rather than blindly replaying every provider object.
