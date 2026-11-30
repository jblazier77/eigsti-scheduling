# Closet stale-save API fix (0027)

Prepared November 24, 2026. NOT applied by the agent. Recovery Test first.

The browser's stale second tab received HTTP 503 after about 16 seconds instead of a conflict. The employee gateway's upstream timeout is 15 seconds. A read-only pg_stat_activity check found no blocked/idle-in-transaction sessions at the observation time. That does not exclude an earlier lock or an active retry loop.

The private save function deliberately raises SQLSTATE 40001 when the expected revision is stale. Supabase documents that PostgREST 14 can repeatedly retry this deterministic error: https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b . Earlier direct PostgreSQL concurrency tests bypassed this API behavior. The documented behavior fits the browser failure; successful live HTTP conflict acceptance remains required to establish resolution.

## Exact scope

- Add 0027, replacing only public.save_closet_design and public.finalize_closet_design wrappers. Catch 40001 only when the exact message is `Design changed. Reload before saving.`, then return PT409. Rethrow other serialization failures.
- Preserve private.change_closet, revision checks, database locks, request receipts, permissions, project/version rows and every geometry/source compatibility rule. CREATE OR REPLACE retains function owner/grants.
- Let the application recognize PT409 alongside the prior format. Existing recovery controls and exact-request retries remain.
- Reuse the complete 58 rollback-only fixtures, changing the expected public stale-save code, and add 4 checks for stale Final, unchanged private implementation and retained RPC grants. All 62 must pass before fixture rollback and the only COMMIT.

## Operator sequence

1. Download local changes from the conflicted second tab (operator confirmed complete). Keep both tabs; do not reload.
2. Stop the port-4311 preview with Ctrl+C. Synchronize the two changed server files into the configured test copy and verify its full fingerprint before refreshing its marker. Preserve private configuration.
3. In Recovery Test ufmcvbbfnbpbcwiypued only, run database/batches/0027_closet_api_conflicts.sql. Requires 0026, refuses already/partially applied wrappers, has bounded lock/statement timeouts, and rolls back all synthetic fixtures before committing the two function definitions.
4. Expected summary: 62 checks, 0 failed, 0027 applied; synthetic fixtures removed. If it errors, inspect the outcome before retrying. Never rerun 0026, restore over the database, or delete browser-created designs.
5. Restart the isolated preview. Retry the exact pending request in the second tab. It must promptly show a newer-revision conflict and retain its edits; verify the first tab's saved revision/title and history were not overwritten.
6. If an old request still loops, inspect active authenticator sessions and API/Postgres logs. Only cancel a backend positively identified as the test design's save; do not terminate unidentified sessions or restart production.

Scheduling foundation vglhojtrccygjgupxsrd remains untouched; its eventual deployment needs both 0026 and this fix, plus the remaining release gates. The original applied 0026 files remain immutable. No automatic rollback is appropriate while stale browser requests remain: reverting the wrappers would reintroduce the retry problem. Any rollback must first stop test writes and restore the two original public SQL wrappers from 0026 after reviewing the reason; private data/history need no rollback.

Local validation: 23 focused transport, geometry compatibility, lifecycle/retry and migration-structure tests passed. The 62 live SQL checks and browser re-test are pending.
