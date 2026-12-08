import {startLogger} from '@conciv/errors'
import type {LogLevel} from '@conciv/types/config-types'

export function startCliLog(level: LogLevel, redact: boolean): void {
  startLogger(level, {
    env: {service: 'conciv-cli'},
    redact,
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: ({event}) => {
      process.stderr.write(`${JSON.stringify(event)}\n`)
    },
  })
}
