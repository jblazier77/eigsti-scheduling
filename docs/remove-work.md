# Remove a work item

Prepared October 31, 2026. Migration 0025 is NOT APPLIED.

On an open job, a PM sees a small trash icon on each active work card. Select it, then confirm Remove work. The confirmation identifies the task and states how many scheduled entries will be cancelled. Keep work closes the confirmation. Leads, helpers, admin-only accounts, archived jobs and historical work do not expose the control.

Removal is a planning action, not completion. The task is marked Removed and moves into Work history. Its description, materials, lead, planning notes, previous crew and scheduled records remain. Every planned date is cancelled using the existing scheduling command, releasing exclusive bookings and refreshing shared helper job access. Queue membership updates through the existing completion-state trigger. Other tasks, dates and job data are retained. There is no permanent DELETE or restore UI.

One transaction covers every cancellation, work state, queue change, audit and retry receipt. A cancellation failure rolls back all changes. The work timestamp prevents a stale task edit from being removed without refreshing. Uncertain client retries freeze the entire original request. The server rechecks active PM authority, validates the job/work relationship and retains microsecond timestamp precision. Removed tasks cannot be edited or reopened through legacy return/scheduling commands; database triggers also guard child dates and follow-up notes. Existing historical ownership access is retained; cancellation removes only visit-derived access when no qualifying assignments remain.

Apply database/batches/0025_remove_work.sql once after applied 0024. Its 38 prepared synthetic checks cover dated/undated and unassigned tasks, failed second cancellation rollback, booking/access release, actual crew rebooking, queue/history/audit retention, stale edits, retries and role denials. Fixtures roll back before the only commit. The batch stops if already applied. The agent has not run it against the source database or changed any real job.

Grouped browser acceptance after SQL: refresh an open job as PM, remove one disposable undated item, then one scheduled item. Confirm the item is absent from active work/calendar/queue, its history is labeled Removed and its crew can be assigned elsewhere. Check that a lead/helper has no trash control. SQL acceptance and actual browser removal remain pending until reported.

October 31 update: owner confirmed 0025 applied with 38 checks and 0 failed. Do not rerun it. Removal now loads the current active work version when opening confirmation, so an older rendered job page does not supply a missing timestamp. The PM sees the current description before confirmation; edits made afterward still cause a version conflict. This preparation performs no write.

Runtime compatibility update: removal preparation and mutation now use stable JSON routes instead of browser Server Action references. The developer log identified a stale action reference after restart. Internal authenticated handlers remain shared; the browser sends route-scoped IDs and an immutable timestamp/request payload, with private no-store responses and bounded same-origin POST validation. No database update is required for this fix.
