import {startLogger} from '../start-logger.js'
import type {DrainContext, LogLevel} from 'evlog'

export function writeEventToStderr({event}: DrainContext): void {
  process.stderr.write(`${JSON.stringify(event)}\n`)
}

export function startStderrLog(service: string, level: LogLevel | 'off', redact: boolean): void {
  startLogger(level, {
    env: {service},
    redact,
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: writeEventToStderr,
  })
}
