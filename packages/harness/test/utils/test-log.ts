import {plainLog, type PlainLog} from '@internal/log'
import {stderrWrite} from '@internal/log/server'

export function testLog(): PlainLog {
  return plainLog(stderrWrite('conciv-test', () => ({level: 'error', redact: false})))
}
