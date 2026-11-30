# Migration contract

`0001_jobs_and_access.sql` was corrected after a CASE-expression parse error and applied through the isolated Supabase test-project SQL Editor. User subsequently reported 35 checks, 0 failed from the database suite. Further functional changes now require a new migration; do not silently edit this applied migration. It requires Supabase Auth schemas and roles. It creates users, jobs, default work, audit/retry records, private information-access entitlements, read RLS and PM-only create/update commands. It grants no raw operational writes to employee roles.

Run `database/tests/` against an isolated Supabase instance before use. Node request tests do not prove SQL correctness or database authorization. Next: apply from empty, run all pgTAP and multi-connection tests, repeat clean setup; then add contacts/private files, account provisioning and the Next.js interface. Visit/staffing tables belong to Phase 2. Every migration must include its access boundary.

Apply identical ordered migrations in isolated test and production. Do not manually patch the production schema. Seed production with configuration only; demo records belong exclusively to local/test. Recovery and backward compatibility are separate from migration execution.

## 0002: additional job contacts (applied in test)

On 2026-10-21 the user reported successful application in the isolated test project, then 60 checks with no failures from the contact SQL suite. Full contacts production build also passed in normal user PowerShell. Browser verification remains pending. The setup instructions below are a reference for a fresh environment; do not rerun this applied migration on the same project. Further functional database changes require a new migration.

Apply `0002_job_contacts.sql` once, after 0001, through a new SQL Editor query in test project `vglhojtrccygjgupxsrd`. It runs in a transaction and adds no seed data or account changes. SHA-256 at preparation: `84a57017a9ec4ba63ee3d100f0fbe6c0550c683d85ef003f7058ee23e7998c6d`.

Adds `job_contacts` with job-based read RLS, authenticated SELECT only, and PM-only create/update/archive RPCs. Names are required; relationship/trade, US phone, email and shared notes are optional. Independent SQL validation, parent job/contact matching, audit events, narrow patches and creation retry deduplication are enforced. Removal archives without erasing history; replaying an old create does not restore a removed contact. Maximum 100 active contacts per job, enforced under a parent-row lock; the read client loads all 100. This is job-local contact information, including customer-side or trade contacts, not the company trade directory or subcontractor schedule.

After success, run `database/tests/0002_job_contacts.test.sql` (60 assertions, all fixtures rolled back). Neither this migration nor its SQL tests have been run by the agent. Do not rerun 0001 on the existing project. Do not drop tables as a retry strategy; inspect any SQL error first.

## 0003: private job files (applied in test)

Apply 0003_job_files.sql once after 0001/0002 in the same isolated test project. It creates a NEW private bucket eigsti-job-files with 10 MiB and MIME restrictions, job_files metadata, job/owner read/write checks, immutable object paths, restrictive Storage object boundaries and begin/finish/archive commands. Do not create the bucket manually first. A conflicting existing bucket causes the transaction to fail safely rather than overwrite its settings.

Prepared SHA-256: 66e04b2441ad17fdd3e9d6dfccff6b4ec1ba123e09529c687ecac676a8ff6dd5. No seed data or secrets. On 2026-10-21 user confirmed successful application, 66 SQL checks with 0 failures, full production build and basic desktop Storage upload/download/removal/helper upload denial. Do not rerun this applied migration; the preceding setup description is for fresh environments only. Phone, retry/fault and other remaining acceptance checks are recorded in docs/job-files.md, along with signed URL lifetimes and cleanup/recovery limits.

## 0004: work portions and lead ownership (applied in test)

Apply 0004_work_ownership.sql once after 0001-0003 in the isolated test project. Adds scoped lead/work read RPCs, PM-only retry-safe creation and narrow description/lead edits on open work/jobs. Existing work RLS automatically derives job access from ownership; raw writes remain denied. No seed data, role changes, emails or staff reservations. Prepared SHA-256: 469b2a638c2c960af44281a545cd33ba4249f6ccd1a211e6728f4eb10f0c6a82. User confirmed application, all 58 SQL checks passed and the original work build passed. Do not rerun this applied migration on the existing project. Inline editor Cancel/Save/refresh and full build passed; remaining portion/reassignment acceptance is pending. See docs/work-ownership.md.

## 0005: assigned lead contact creation (applied in test)

Replaces create_job_contact with PM-or-authorized-lead creation; repeats job scope authorization after the parent row lock. All validation/retry/audit/limit/archive-replay behavior retained; edit/archive and raw writes unchanged. SHA-256: 2a084f504f6d5f05d9f20fe8879d858dbe0ece87800fa77c7aa78691eecb0b86. User confirmed successful application, 32 SQL checks with no failures, full production build, lead add/refresh/no edit controls and helper direct-create denial. Do not rerun this applied migration; fresh environments apply it once after 0004. No old migration was changed. See docs/lead-contacts.md.

## 0006: atomic Work and leads card save (applied in test)

Adds update_job_work_batch: PM-only, 1-100 unique narrow row patches, parent job lock, existing per-work authorization/validation, all-or-none mutation/audit, canonical actor/request receipt and current work response on retry without replaying old edits. No old migration edited. SHA-256: a717a49ebe12998dc071bdf056eb4463a5dda80228cbd25381aa3efbaed93309. Apply once after 0005 in isolated test, then run 40-check suite and full normal-user build/browser acceptance. See docs/work-card-save.md.

0006 evidence: user confirmed successful application, 40 SQL checks/0 failed and full production build. Shared-card Cancel passed; client save-button completion correction awaits browser/full-build retest. Do not rerun applied 0006; subsequent correction changes only client code/styles.

0006 final checkpoint: user confirmed shared-card Cancel, corrected Save completion, refresh persistence and final production build passed. No SQL changed after application. Commit/push pending.

## 0007: ordered lead queues (prepared; NOT applied)

Private queue state/event snapshots, get/save employee RPCs, membership triggers on ownership/completion and job lifecycle, existing-work backfill, full-order validation and stable request receipts. PM-any/lead-own; raw writes and helper/admin-only access denied. One company-wide mutation advisory lock precedes queue row locks; reads remain lock-free. No paid service/employee fixtures/dates/staffing. Prepared SHA-256: 5e080ac2d88727e66ff696adba6dfe5c1c7488e0d3bf836fa2523dae09818d1e. Apply once after 0001-0006 in test, run new 58-check suite, full user build and browser/concurrent acceptance. See docs/lead-queues.md.

0008_scheduled_visits.sql: prepared, NOT applied. After applied 0001-0007 only. Visits, date-only plans/optional reservations, named staffing, private snapshots, scoped read/write RPCs and helper entitlement maintenance. See docs/scheduled-visits.md. 6285665 is the uploaded queue checkpoint.

0008 is now applied; user reported 60 checks/0 failed and pre-inline full build. Do not rerun. 0009_visit_card_save.sql is prepared, NOT applied: single atomic Save for visit fields and optional roster. See docs/visit-card-save.md.

0010_completion_and_returns.sql prepared, NOT applied. Preferred user update: database/batches/0010_completion_and_returns.sql combines this migration and all 60 checks atomically. Use the bundle ONCE after 0001-0009; do not also apply standalone migration. Successful bundle removes synthetic fixtures before committing DDL.

## Combined 0010/0011 update (current next action)

The earlier 0010-only bundle is superseded for this unapplied combined slice. Use database/batches/0010_0011_combined.sql ONCE after the known applied 0001-0009 checkpoint. It applies ordered 0010 completion/returns and 0011 job tags/trades, then runs 111 guarded SQL checks under fixture savepoints before committing. Preflight stops if either new table already exists or the 0009 RPC is absent. If any part was applied independently, stop and verify state before preparing a remaining update. Neither new migration is confirmed applied. Regenerate with node scripts/prepare-combined-batch.mjs. See docs/combined-batch.md.

0012_work_planning_and_materials.sql is prepared, NOT yet applied. Requires applied 0011. Prefer the guarded database/batches/0012_work_planning_and_materials.sql bundle with 42 rollback-only fixture checks; see docs/planning-and-materials.md. Do not rerun 0010/0011.

0012_work_planning_and_materials: APPLIED in isolated vglhojtrccygjgupxsrd. User screenshot confirms the guarded final result with 42 checks and synthetic fixtures removed after commit. Do not rerun this migration or its combined bundle. The initial failed test attempt was corrected before this successful application.

0013_quick_work.sql is prepared, NOT applied. Requires applied 0012; prefer database/batches/0013_quick_work.sql with 33 rollback-only fixture checks. See docs/quick-work.md. Do not rerun applied 0012 or older updates.

0013_quick_work is APPLIED in isolated vglhojtrccygjgupxsrd: user confirmed guarded '0013 applied; synthetic fixtures removed' result after the 33-check validation/fixture rollback/commit. Do not rerun 0013 or earlier bundles.

0014_subcontractor_commitments is prepared, NOT applied. Requires applied 0013. Use database/batches/0014_subcontractor_commitments.sql once: 48 guarded fixture checks, fixture rollback before schema commit, duplicate-application guard. Do not rerun 0001–0013. See docs/subcontractor-commitments.md.

0014 is APPLIED in isolated vglhojtrccygjgupxsrd: user confirmed 48 checks, 0 failed and synthetic fixtures removed after schema commit. Do not rerun the 0014 bundle or older updates. This supersedes earlier pending-0014 notes.

0015_job_archive is prepared, NOT applied. Requires applied 0014; prefer database/batches/0015_job_archive.sql once, with 35 guarded rollback-only fixture checks. Never rerun applied 0001–0014. See docs/job-archive.md.

0015 is APPLIED: user confirmed expected guarded result (35 checks, 0 failed, synthetic fixtures removed). Do not rerun its bundle or previous updates; earlier prepared/pending statements are superseded.

0016_employee_management is prepared, NOT applied. Requires applied 0015; prefer database/batches/0016_employee_management.sql once with 33 guarded synthetic checks. Prior 0001–0015 remain immutable. See docs/employee-management.md.

0016 application reported successful by user following the expected 33-check guarded update. Do not rerun 0016 or earlier bundles. Employee-screen/browser verification remains separate and pending.

0017_planning_review is PREPARED, NOT APPLIED. Apply its guarded database/batches/0017_planning_review.sql once after 0016; it runs 56 checks and rolls fixtures back before committing. Adds priority, estimated days, atomic job setup and scoped help summary. Never rerun 0001–0016.

0017 is now APPLIED: user confirmed 56 checks, 0 failed on October 26. Earlier pending statements are superseded. Do not rerun its bundle or older updates. Browser acceptance remains separate.

0018_unified_work_editor is PREPARED, NOT APPLIED. Use the guarded database/batches/0018_unified_work_editor.sql once after applied 0017. It contains 27 synthetic rollback-only checks and an atomic whole-work-card save command. Never rerun applied 0001–0017.

0018 APPLIED: user confirmed the expected guarded result (27 checks, 0 failed, synthetic fixtures removed). This supersedes earlier pending/application-failure notes. Do not rerun 0018 or earlier updates. Combined work-card browser acceptance, ordinary-PowerShell final build confirmation and commit/push remain pending.

0019_first_save_helpers is PREPARED, NOT APPLIED. Use database/batches/0019_first_save_helpers.sql once after applied 0018. It contains 25 guarded rollback-only checks for scoped staff lookup, atomic first-save staffing, retry/rollback and role boundaries. Do not rerun 0001–0018.

0020_employee_accounts: prepared, not applied. Service-only enrollment for administrator-created Auth accounts. Use guarded database/batches/0020_employee_accounts.sql once after applied 0019; 12 checks and fixture cleanup. Do not rerun 0001-0019.

0020 APPLIED: user confirmed the expected guarded result (12 checks, 0 failed, 0020 applied; synthetic fixtures removed) on October 26. Do not rerun 0020 or earlier migrations. Administrator Add employee is ready for grouped browser acceptance: create a fictional helper, confirm Employees and staffing visibility, and verify sign-in with the temporary password. Local tests/build passed; browser acceptance and commit/push remain pending.

0021_new_job_helpers prepared, not applied: 15 guarded checks, fixtures rolled back before commit. Apply once after applied 0020. Full new-job crew selection, same authenticated PM command and existing receipts.

0021 APPLIED: user confirmed the expected guarded result (15 checks, 0 failed, 0021 applied; synthetic fixtures removed) on October 26. Do not rerun 0021 or earlier migrations. Full new-job helper multi-select is ready for browser review. 223 Node tests, TypeScript and final isolated production build passed; browser acceptance and commit/push remain pending.

0022_unassigned_scheduled_work is prepared, not applied. Apply guarded batch once after applied 0021; 28 checks and synthetic cleanup. PM may retain scheduled date/helper crew without a lead.

0022 APPLIED: user confirmed 28 checks, 0 failed on October 26 after reviewing the Supabase destructive-operation warning. Guarded batch enforces synthetic fixture rollback before commit. Do not rerun 0022 or earlier migrations. PM can retain scheduled dates and named helpers without an assigned lead; Lead needed warning and later assignment are ready for grouped browser acceptance. 228 Node tests, TypeScript and isolated production build passed. Browser acceptance and commit/push remain pending.

0023_saturday_work prepared, not applied: 16 guarded checks. Apply once after applied 0022. Saturday scheduling and multi-day reservations, with Sunday excluded.

0023 APPLIED: user reported the Saturday update worked as expected after the guarded instructions (16 checks, 0 failed, synthetic fixtures removed). Do not rerun 0023 or earlier migrations. Saturday scheduling is enabled; multi-day work includes Saturdays and skips Sundays. No separate Saturday browser save/calendar confirmation or commit/push is inferred from the SQL acknowledgment. 230 Node tests, TypeScript and isolated production build passed.

0024_vendor_pricing PREPARED, NOT APPLIED: company contact types and private reviewed vendor pricing. Apply only its guarded database/batches/0024_vendor_pricing.sql after applied 0023. 40 synthetic checks; fixtures roll back before commit. No prior migration is rerun. See docs/vendor-pricing.md.

0025_remove_work PREPARED, NOT APPLIED. Guarded database/batches/0025_remove_work.sql adds Removed task state and one PM-only atomic removal command after applied 0024; 38 checks, fixture rollback before commit. No earlier migration rerun.
## Closet module update: 0026

`0026_closet_designs.sql` is **NOT APPLIED to Scheduling**. It is **APPLIED in Recovery Test only**, with 58 checks passed, 0 failed, fixture cleanup and unchanged pre-existing data confirmed. Do not rerun it there. Review [the integration operations guide](../../docs/closet-integration-operations.md) before production execution. The guarded batch requires 0025, rejects reruns, rolls fixtures back, then commits the additive schema once. Recovery has passed; independent concurrent-connection/role-race and application checks plus full original data inventory remain pending. Do not rerun earlier applied migrations or import truncated database-viewer JSON.

0028_job_details_and_order PREPARED, NOT APPLIED anywhere. Nullable contract signed date, existing PM job command extensions, employee-invoker job planning summary and narrow access-checked assigned-lead names/colors. Guarded database/batches/0028_job_details_and_order.sql has 34 rollback-fixture checks and existing-row hash verification before its single commit. Requires Scheduling 0025; does not require Closet 0026/0027. Recovery Test first; do not rerun applied migrations. See docs/job-details-update-build.md.

0028 Recovery Test attempt failed (42501, visits table intentionally RPC-only). Unreleased migration corrected to use private.job_summary_start with existing job and visit access checks, preserving denied table SELECT. Guarded batch regenerated with 36 checks. Confirm rollback before retrying; not applied to production.

0028 corrected Recovery Test batch PASSED, owner screenshot: 36 checks, 0 failed, existing_rows_unchanged=true, result=0028 applied; synthetic fixtures removed. Prior failed attempt rollback confirmed by owner (date column/view/lead helper all absent). Do not rerun 0028 in Recovery Test. Configured preview source synced to tested JD01-JD04 build: 182 runtime/config inputs, hash 61d04f464b8051d5f7df57f85fc05d88eccb1ec094528eefd6bf6d28d78e4e87. Private preview configuration unchanged. Owner restart/browser acceptance pending. No foundation database change or deployment performed.

0029_pricing_cost_access PREPARED, NOT APPLIED. Requires existing 0024 and 0028. PM-only costs/raw rows/sheet metadata/original files; rank-only search for existing non-PM readers; generated normalized search text with existing matching rules. Guarded batch has 32 rollback checks and existing-data hashes before its only commit. Private bucket/RLS and audited function definitions required. See docs/performance-pricing-review.md.
