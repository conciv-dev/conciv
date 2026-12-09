import {log as evlog, type LogLevel} from 'evlog'
import {plainLog} from '../plain-api.js'

export function writeProcessLog(level: LogLevel, fields: Readonly<Record<string, unknown>>): void {
  evlog[level](fields)
}

export const log = plainLog(writeProcessLog)
