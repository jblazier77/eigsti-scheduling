import test from 'node:test';
import assert from 'node:assert/strict';
import {postgresFailure,safeFailure,operationError} from '../scripts/ops/failures.mjs';
test('recovery diagnostics classify pooler startup and capacity failures without echoing details',()=>{
 for(const [raw,code] of [
  ['ERROR: RECOVERY_TARGET_NOT_EMPTY SECRET','RECOVERY_TARGET_NOT_EMPTY'],
  ['psql: error: service file "" not found SECRET','SERVICE_CONFIG_INVALID'],
  ['FATAL: unsupported startup parameter: options SECRET','POOLER_STARTUP_REJECTED'],
  ['FATAL: MaxClientsInSessionMode SECRET','POOLER_CAPACITY'],
  ['connection reset by peer SECRET','CONNECTION_TERMINATED'],
  ['canceling statement due to statement timeout SECRET','QUERY_TIMEOUT']
 ]){
  assert.equal(postgresFailure(raw),code);
  assert.ok(!safeFailure(operationError(postgresFailure(raw))).includes('SECRET'));
 }
});
