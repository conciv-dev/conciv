import type {DrainContext, LogLevel} from 'evlog'
import {initLog, log as consoleLog} from 'evlog/client'
import {startLogger} from '../start-logger.js'

export function printWidgetEvent({event}: DrainContext): void {
  consoleLog[event.level](event)
}

export function startPageLog(level: LogLevel | 'off', redact: boolean, drain = printWidgetEvent): void {
  initLog({enabled: level !== 'off', minLevel: level === 'off' ? 'fatal' : level, service: 'conciv-widget'})
  startLogger('trace', {env: {service: 'conciv-widget'}, redact, pretty: false, silent: true, drain})
}
