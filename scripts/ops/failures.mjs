// Only fixed messages may leave operator diagnostics. Never echo native stderr.
const messages={
 AUTH_FAILED:'The database rejected the supplied password.',
 POOLER_PROJECT_MISMATCH:'The pooler could not find this project/user. Check the copied Session pooler host and project reference.',
 PASSWORD_MISSING:'PostgreSQL did not receive a database password.',
 CERTIFICATE_MISSING:'PostgreSQL could not find or read its root certificate.',
 TLS_VERIFY_FAILED:'The secure database certificate could not be verified.',
 TLS_HOST_MISMATCH:'The database certificate does not match the connection host.',
 DATABASE_PERMISSION_DENIED:'The database account cannot read an object required by this export.',
 DNS_FAILED:'The database hostname could not be resolved.',
 CONNECTION_FAILED:'The database connection could not be established.',
 CONNECTION_TIMEOUT:'The database connection timed out.',
 CONNECTION_CLOSED:'The database connection closed unexpectedly.',
 SNAPSHOT_TIMEOUT:'The snapshot query did not return a complete result within 30 seconds.',
 SNAPSHOT_FORMAT:'The snapshot query returned an unexpected result format.',
 SQL_INPUT_INVALID:'The database rejected a value in the operator query; no source changes were made.',
 DATABASE_SCHEMA_MISMATCH:'The operator query references a database object that is missing or has changed.',
 SNAPSHOT_FAILED:'The database snapshot could not be shared with the export.',
 POSTGRES_FAILED:'PostgreSQL reported an unclassified failure; raw output was suppressed.',
 POOLER_STARTUP_REJECTED:'The database pooler rejected a connection startup option.',
 POOLER_CAPACITY:'The database pooler has no available connection slots. Wait before retrying.',
 CONNECTION_TERMINATED:'The database connection was terminated during startup or the check.',
 QUERY_TIMEOUT:'The read-only query exceeded its statement or lock timeout.',
 SERVICE_CONFIG_INVALID:'PostgreSQL could not load its local connection service configuration.',
 RECOVERY_MANAGED_TABLE_COUNT:'The managed schema table inventory differs from the reviewed snapshot.',
 RECOVERY_MANAGED_SCHEMA_MISMATCH:'A managed table definition differs from the reviewed compatible layout.',
 RECOVERY_TOC_FORMAT:'The archive contains an unrecognized table-of-contents entry.',
 RECOVERY_TOC_INCOMPLETE:'The archive is missing expected application or access-rule entries.',
 RECOVERY_UNKNOWN_STORAGE_POLICY:'An unexpected storage policy requires review.',
 RECOVERY_BACKUP_MISMATCH:'The recovery package identity differs from the reviewed backup.',
 RECOVERY_DUMP_HASH_MISMATCH:'The extracted database archive no longer matches the verified backup hash.',
 RECOVERY_COPY_FORMAT:'The extracted row format could not be verified.',
 RECOVERY_DUPLICATE_TABLE:'A database table appears more than once in the row export.',
 RECOVERY_ENCRYPTED_OR_UNSUPPORTED_AUTH_DATA:'The archive contains managed account or encrypted records that need separate review.',
 RECOVERY_SNAPSHOT_COUNT_MISMATCH:'The archive counts differ from the reviewed recovery snapshot.',
 RECOVERY_TARGET_NOT_EMPTY_OR_COMPATIBLE:'The recovery target is not empty or has an incompatible PostgreSQL version.',
 RECOVERY_PLAN_MISMATCH:'The restore plan does not identify the reviewed backup and recovery target.',
 RECOVERY_PLAN_FILE_CHANGED:'A prepared restore file has changed; stop and review the plan.',
 RECOVERY_DATA_MISMATCH:'Restored table values or counts do not match the original archive.',
 RECOVERY_UNEXPECTED_ROWS:'Unexpected nonempty tables were found in the recovery target.',
 RECOVERY_TARGET_NOT_EMPTY:'The target changed or already contains data; the restore transaction was stopped.',
 RECOVERY_COUNT_MISMATCH:'A restored row count did not match; the transaction was stopped.',
 RECOVERY_RLS_MISSING:'An application table lacks row-level security; the transaction was stopped.',
 RECOVERY_DIRECT_JOB_WRITES:'Employee direct-write privileges are broader than expected; the transaction was stopped.',
 RECOVERY_IDENTITY_ORPHAN:'A restored sign-in identity has no matching account; the transaction was stopped.',
 RECOVERY_STORAGE_KEY:'Use a Recovery Test secret API key or its legacy service-role key, entered privately.',
 RECOVERY_BUCKET_MISMATCH:'A recovery bucket has unexpected privacy, size, MIME or versioning settings; no settings were overwritten.',
 RECOVERY_STORAGE_SIZE:'A storage response exceeded its expected size.',
 RECOVERY_STORAGE_PATH:'A file or storage path differs from the reviewed recovery scope.',
 RECOVERY_STORAGE_AUTH:'Recovery Test rejected the supplied API key or its storage permissions.',
 RECOVERY_STORAGE_API:'The recovery storage request did not complete successfully.',
 RECOVERY_STORAGE_UNEXPECTED:'Unexpected buckets or files were found; stop and review the recovery target.',
 RECOVERY_STORAGE_HASH:'File contents or sizes do not match the verified backup.',
 RECOVERY_PUBLIC_KEY:'Use Recovery Test\'s publishable API key or legacy anon key, not an administrative secret.',
 RECOVERY_SIGNIN_INPUT:'The local sign-in input is incomplete or invalid.',
 RECOVERY_SIGNIN_RESPONSE:'A recovery sign-in/access request returned an unexpected response.',
 RECOVERY_SIGNIN_ORIGIN:'A sign-in request attempted to leave the fixed Recovery Test origin.',
 RECOVERY_ANON_ACCESS:'Anonymous access exposed data that should be private; stop and review the target.',
 RECOVERY_SIGN_IN_FAILED:'A restored account could not sign in. Check the supplied office login or retained private demo credentials; no password reset was attempted.',
 RECOVERY_PROFILE_MISMATCH:'A restored account\'s active identity or employee roles do not match the verified snapshot.',
 RECOVERY_JOB_SCOPE:'An employee\'s visible jobs differ from the restored assignment scope.',
 RECOVERY_DIRECT_WRITE_ALLOWED:'Direct employee job writes were not denied as expected.',
 RECOVERY_SIGN_OUT_FAILED:'The temporary test sign-in session could not be confirmed closed.',
 RECOVERY_DEMO_ACCOUNTS:'The retained private demo-account file does not match the six restored fictional identities.',
 REHEARSAL_SQL_FAILED:'The Recovery Test SQL rehearsal failed; only its SQLSTATE, line number and known failed check labels may be displayed.',
 REHEARSAL_RESULT_INVALID:'The rehearsal command or result did not match the expected guarded batch.',
 REHEARSAL_BATCH_INVALID:'The prepared SQL batch changed or lacks its required transaction checks.',
 REHEARSAL_TARGET_INVALID:'Recovery Test is missing the expected foundation or contains conflicting fixture identities.',
 REHEARSAL_ALREADY_PRESENT:'0026 is already present in Recovery Test. Use verification instead of applying it again.',
 REHEARSAL_SCHEMA_ABSENT:'0026 is absent in Recovery Test; no successful rehearsal is confirmed.',
 REHEARSAL_POSTCHECK_FAILED:'The rehearsal schema, RLS, empty-design or fixture-cleanup checks failed.',
 REHEARSAL_LOCAL_FILE_MISSING:'A required local recovery folder, report or SQL file is missing. Use the recorded recovery folder; do not recreate the project or restore over it.',
 RECOVERY_INPUT_INVALID:'The locally supplied recovery database password is empty or has an unsupported format. Enter it again privately; no password reset was requested.',
 RECOVERY_TARGET_MISMATCH:'The requested recovery target differs from the fixed disposable test project; no connection was attempted.',
 RECOVERY_OPERATOR_ONLY:'Recovery tooling detected a hosting/application runtime environment. Run it in ordinary operator PowerShell; no connection was attempted.',
 CONCURRENCY_RESULT_INVALID:'The concurrency command or saved result did not match the expected test.',
 CONCURRENCY_SESSION_FAILED:'A test database session ended unexpectedly; no concurrency acceptance is confirmed.',
 CONCURRENCY_OVERLAP_NOT_PROVEN:'Independent overlapping database saves could not be demonstrated.',
 CONCURRENCY_REHEARSAL_REQUIRED:'The verified Recovery Test 58-check rehearsal is required first.',
 CONCURRENCY_ALREADY_RUNNING:'Another concurrency drill is holding the test lock. No new fixture was created.',
 CONCURRENCY_FIXTURE_COLLISION:'Recovery Test contains designs/request identities or employee state that conflict with the dedicated synthetic drill; nothing was reset.',
 CONCURRENCY_CONFLICT_MISSING:'The losing concurrent save did not return the expected revision conflict.',
 CONCURRENCY_REPLAY_FAILED:'Winner replay or revision/history verification failed.',
 ACCESS_RACE_RESULT_INVALID:'The access-race command or saved result is invalid.',
 ACCESS_RACE_CONCURRENCY_REQUIRED:'Verified overlapping-save acceptance in Recovery Test is required first.',
 ACCESS_RACE_FIXTURE_COLLISION:'The reserved synthetic employee/design scope conflicts with existing target state; nothing was reset.',
 ACCESS_RACE_DENIAL_MISSING:'A save raced an access change without the expected authorization denial.',
 ACCESS_RACE_SCOPE_FAILED:'Changed-role read scope, history or denied-save revision checks failed.',
 ACCESS_RACE_RESTORE_FAILED:'The synthetic employee could not save after its test access was restored.',
 ACCESS_RACE_CLEANUP_FAILED:'Synthetic account cleanup or the original Auth user count did not match.',
 PREVIEW_PATH_INVALID:'The preview directory or dependency paths are not the approved isolated local copy.',
 PREVIEW_SOURCE_CHANGED:'The isolated app copy differs from current runtime source; refresh and verify it before review.',
 PREVIEW_KEYS_INVALID:'The preview API keys are missing or have an invalid format.',
 PREVIEW_ACCEPTANCE_REQUIRED:'Verified Recovery Test access-race acceptance is required before browser setup.',
 PREVIEW_LOCAL_FILE_MISSING:'A local preview dependency or recovery evidence file is missing. Repair the isolated copy; do not repeat completed database migrations or restores.',
 PREVIEW_ALREADY_CONFIGURED:'The isolated preview already has a private environment file. Do not overwrite it blindly; review its target before starting.',
 PREVIEW_KEY_REJECTED:'Recovery Test rejected a supplied preview API key; no private configuration was written.',
 PREVIEW_CONFIG_MISMATCH:'The preview configuration or command does not match the approved Recovery Test target.',
 PREVIEW_PORT_IN_USE:'Port 4311 is already in use. Do not stop an unidentified process.',
 PREVIEW_SERVER_FAILED:'The isolated Next development server stopped with an error. Review its local output.',
 TOOL_UNAVAILABLE:'A PostgreSQL executable could not be started.',
 OPERATION_TIMEOUT:'The PostgreSQL operation exceeded its time limit.',
 FILE_ACCESS_DENIED:'Windows denied access to a required backup file or folder.',
 BACKUP_FAILED:'The operation did not complete; private error details were suppressed.'
};
export function postgresFailure(text=''){
 for(const code of ['RECOVERY_TARGET_NOT_EMPTY','RECOVERY_COUNT_MISMATCH','RECOVERY_RLS_MISSING','RECOVERY_DIRECT_JOB_WRITES','RECOVERY_IDENTITY_ORPHAN'])if(text.includes(code))return code;
 if(/service file.*(?:not found|could not|cannot)|definition of service.*not found/i.test(text))return 'SERVICE_CONFIG_INVALID';
 if(/unsupported startup parameter|unsupported.*(?:startup|options)|invalid startup packet|unrecognized configuration parameter/i.test(text))return 'POOLER_STARTUP_REJECTED';
 if(/MaxClientsInSessionMode|max clients reached|too many (?:clients|connections)|remaining connection slots/i.test(text))return 'POOLER_CAPACITY';
 if(/connection.*(?:terminated|reset by peer)|SSL SYSCALL error.*EOF/i.test(text))return 'CONNECTION_TERMINATED';
 if(/canceling statement due to (?:statement|lock) timeout|lock timeout/i.test(text))return 'QUERY_TIMEOUT';
 if(/Tenant or user not found/i.test(text))return 'POOLER_PROJECT_MISMATCH';
 if(/no password supplied/i.test(text))return 'PASSWORD_MISSING';
 if(/password authentication failed|28P01/i.test(text))return 'AUTH_FAILED';
 if(/root certificate file.*does not exist|could not (?:open|read).*certificate/i.test(text))return 'CERTIFICATE_MISSING';
 if(/server certificate.*does not match|hostname mismatch/i.test(text))return 'TLS_HOST_MISMATCH';
 if(/certificate verify failed|unable to get local issuer|self.signed certificate|SSL error.*certificate/i.test(text))return 'TLS_VERIFY_FAILED';
 if(/invalid input syntax/i.test(text))return 'SQL_INPUT_INVALID';
 if(/(?:relation|column|function).*does not exist/i.test(text))return 'DATABASE_SCHEMA_MISMATCH';
 if(/permission denied|must be (?:owner|superuser)/i.test(text))return 'DATABASE_PERMISSION_DENIED';
 if(/could not translate host|name or service not known|getaddrinfo/i.test(text))return 'DNS_FAILED';
 if(/timeout expired|connection timed out/i.test(text))return 'CONNECTION_TIMEOUT';
 if(/connection refused|network is unreachable|could not connect/i.test(text))return 'CONNECTION_FAILED';
 if(/server closed the connection|terminating connection/i.test(text))return 'CONNECTION_CLOSED';
 if(/snapshot.*does not exist|invalid snapshot identifier|cannot import.*snapshot/i.test(text))return 'SNAPSHOT_FAILED';
 return 'POSTGRES_FAILED';
}
export function operationError(code){const error=new Error(messages[code]??messages.BACKUP_FAILED);error.code=Object.hasOwn(messages,code)?code:'BACKUP_FAILED';return error;}
export function safeFailure(error){const code=Object.hasOwn(messages,error?.code)?error.code:['EPERM','EACCES'].includes(error?.code)?'FILE_ACCESS_DENIED':'BACKUP_FAILED';return '['+code+'] '+messages[code];}
