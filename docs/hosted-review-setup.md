# Hosted employee review setup — November 30, 2026

Status: prepared, not deployed. Owner authorized a shared testing address after accepting the local app. The local preview has been stopped. This is the current handoff for this review session; historical October pilot instructions describing an extra new database or migrations 0001–0016 are not the procedure for this existing review environment.

## Intended first hosted review

Use the existing Next.js app and private GitHub repository jblazier77/eigsti-scheduling, hosted on Vercel with the existing Recovery Test project ufmcvbbfnbpbcwiypued. Keep fictional data and the Test workspace label. This makes the currently reviewed app accessible while Josh's laptop is off. It does not change the foundation project vglhojtrccygjgupxsrd or authorize real customer operations. No third backend, separate role directory, customer sign-in or public design sharing.

The application is tested at runtime fingerprint 188 inputs / 54a0e260e217efaaa86e2c7ebdde8d9de29e3d4dc116337f88668926027e6220. Migrations 0026/0027/0028/0029 have already passed the Recovery Test rehearsals. Do not rerun them. JD05 automatic initial work requires no migration. Approved UI01–UI06 are included; UI07 was skipped. Owner says the updated local app looks good; actual remote multi-user/phone acceptance remains to be recorded.

## Execution sequence

1. Confirm company-controlled Vercel account/team and proposed business plan quote. No account purchase is authorized by this document. No linked Vercel project or CLI authentication was found locally; deployment requires operator account access.
2. Save the reviewed local source to the existing GitHub repository, record the full commit and confirm clean-install CI. Original Git metadata is read-only to this agent, so operator PowerShell must perform the checkpoint. Avoid staging private environments, recovered data, account-password files, archives, generated build caches or node_modules. The private examples remain blank.
3. Import the existing GitHub repository into one Vercel project, using its reviewed branch/checkpoint (currently phase-0-foundation). Framework Next.js, Node 24.x, npm ci and npm run build are already configured. Select the correct commit; do not deploy the much older remote branch by accident.
4. Set the variables below privately in the hosting dashboard before deploying. For this initial review the data target remains Recovery Test, even if Vercel calls the stable URL its Production deployment. Do not copy local operator environments. Do not point test builds at the foundation. Any separate Vercel Preview target must receive its own explicit test configuration or remain unconfigured.
5. Deploy the reviewed commit, verify successful hosted build and record the exact HTTPS origin. Review Vercel deployment protection so invited employees can reach the application login without developer seats. Application login and RLS remain required. Never remove app authentication to resolve a host-access problem.
6. Review Recovery Test Auth settings against the hosted origin, keeping public signup disabled. Use existing individual employee accounts and manual account/reset workflow. No shared PM password, Google sign-in or automated emails. Add employee only if its server-only administration key is configured; never send that key to browsers or chats.
7. Run npm.cmd run pilot:check-host -- followed by the actual HTTPS origin. The check now covers 19 read-only unauthenticated routes, including Closet pages/API and original pricing sheets; a passing synthetic test is not a live hosted result.
8. Invite a small named group and record actual desktop/phone checks: PM creates one scope-named work item and date/lead, lead sees assigned work and own drafts, helper is read-only, pricing amounts/source restricted to PM, private photo/PDF access, Closet saves/history/conflict recovery, sign-out/sign-in and denied cross-user URLs. Test deactivation with a separate active session. Record failures before broader use.

## Hosting variables — actual keys entered privately

| Name | Hosted review value |
| --- | --- |
| EIGSTI_ENVIRONMENT | test |
| EIGSTI_DATA_MODE | synthetic |
| EIGSTI_EXPECTED_PROJECT_REF | ufmcvbbfnbpbcwiypued |
| SUPABASE_URL | https://ufmcvbbfnbpbcwiypued.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Recovery Test publishable key, entered privately |
| SUPABASE_ADMIN_KEY | Recovery Test secret/server key, entered privately only for existing employee enrollment/Final validation features; never NEXT_PUBLIC_ |

No database password, backup key, backup passphrase, .env.ops.local, decrypted restore folder or team-password JSON belongs in hosting/source. The app administration key is privileged and must remain server-only; operator database credentials and backup passphrases stay in the separate recovery setup. Ordinary app reads/writes still use employee tokens and database authorization.

## Later real customer pilot

Hosting this fictional review does not mean the foundation is ready for real customer operations. Before that cutover, reconcile original Closet cloud/device exports, make a current verified foundation backup, apply the required already-rehearsed migrations against the explicitly chosen foundation, set matching production credentials/mode and verify roles/files on real devices. Daily backup operation/failure monitoring, recovery ownership and a release rollback record remain open. Keep those open gates visible; do not repeat completed historical recovery drills merely because temporary reports aged out.

## Provider references checked for this handoff

- https://vercel.com/docs/git
- https://vercel.com/docs/environment-variables
- https://vercel.com/docs/deployment-protection

No hosted address, paid account, deployment, CI checkpoint or live hosted pass is claimed by preparing this handoff.


## Operator account progress

November 30 owner screenshots confirm the new Vercel team eigsti-scheduling started a 14-day Pro Trial. Original eigsti-construction Hobby team had no hosted project to transfer; paid immediate-charge upgrade was canceled in favor of the explicit trial flow. No project import/deployment yet. Local branch phase-0-foundation at 64f44ab0176277ae5a4bc1399367a99462315074 still has the reviewed uncommitted work; agent cannot mutate original Git metadata. Read-only Git candidate inventory: 463 tracked/non-ignored files, no private environment/backup/cache/account JSON paths and none over 20MB. Common-secret-format matches were reviewed as synthetic test literals only. Operator staging/checkpoint/push and clean-install CI remain next; no upload is claimed.
