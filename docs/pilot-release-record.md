# Pilot release record

Status: NOT RELEASED. Prepared 2026-10-24. Blank fields are not approvals.

| Gate | Evidence / result | Owner / date |
| --- | --- | --- |
| Reviewed commit pushed; clean checkout | 078ef7d pushed; later operator fixes uncommitted | |
| CI clean-install tests and production build | GitHub run 40139519707 succeeded for 078ef7d | |
| Final production build for release commit | GitHub production build passed for 078ef7d; later operator fixes pending checkpoint | |
| Pilot project identity / environment / hosting URL | Pending | |
| Clean-project migration application 0001-0016 | Pending; existing isolated project is already applied | |
| Read-only readiness SQL, ten PASS results | User reported all ten PASS on existing isolated project | |
| Actual database/Auth/private-file export | Fresh user-reported backup succeeded; 4 files, 2 storage objects; integrity verified. November 1 run recorded in status.md. Restore still pending. | 2026-11-01 |
| Actual native atomic archive publication | User ordinary-PowerShell run published verified encrypted archive successfully | 2026-10-24 |
| Separate offsite copy downloaded and verified | November 1 archive downloaded to Downloads; verification passed with the original run ID, counts and exact SHA-256. Same OneDrive account; independent account recovery not demonstrated. | User-reported, 2026-11-01 |
| Isolated database/Auth/file restore and sign-in | PASSED in Recovery Test ufmcvbbfnbpbcwiypued: 52 tables/851 rows match; both private buckets/objects match downloaded hashes; 7 restored accounts across admin/PM/lead/helper roles signed in with exact job scopes, direct-write denial and anonymous job/file denial. Test sessions closed. Browser acceptance is separate and pending. | User-reported, 2026-11-01 |
| Daily offsite runner and failure monitoring | Pending; no schedule enabled | |
| Manual accounts/reset and recovery administrator | Partial existing test evidence; pilot accounts pending | |
| PM/lead/helper scope and already-active deactivation | Existing role tests; hosted live-session check pending | |
| Leads helping others, date-only vs timed conflicts | Automated/earlier partial checks; grouped pilot check pending | |
| Actual concurrent editors and interrupted saves | Closet DB CAS and all 3 access races passed in Recovery Test: observed independent-session blocking, one CAS winner/40001 loser, exact retry/no duplicate history, 42501 after deactivation/demotion/assignment removal, helper read preserved, clean fixtures and unchanged 29 app tables/Auth count. Application/browser interrupted-save acceptance pending. | User-reported, 2026-11-02 |
| Phone/tablet navigation, photo/PDF, saved-state review | Pending | |
| Workload/load measurement and release rollback check | Pending | |
| Owner accepts named users/jobs and limited pilot | Pending | |
| Switch to pilot label and redeploy | Blocked by preceding gates | |

Keep this record free of passwords, tokens, database connection strings and customer details. Store the backup path/hash and recovery operator log privately; record only its reference here. Set user/job limits and review date with the owner. Keep the previous planning process available during the trial. Any failed gate remains visible with a resolution, not replaced by an assumption.
