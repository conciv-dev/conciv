import {initLogger, type DrainContext} from 'evlog'
import {eventWrite, type WrittenLogs} from './log-settings.js'
import type {EvlogWrite} from '../effect-log.js'

export function writeEventToStderr({event}: DrainContext): void {
  process.stderr.write(`${JSON.stringify(event)}\n`)
}

export function stderrWrite(service: string, logs: () => WrittenLogs): EvlogWrite {
  return eventWrite({service, logs, drain: writeEventToStderr})
}

export function startEvlogConsole({silent}: {readonly silent: boolean}): void {
  initLogger({silent, redact: false, _suppressDrainWarning: true})
}
