import {startLogger} from '@conciv/errors'
import {readLogLevel, readLogRedact, type LogLevel} from '@conciv/types/config-types'

export function startHostLog(config: LogLevel | undefined, redact?: boolean): LogLevel {
  const level = readLogLevel({env: process.env.CONCIV_LOG_LEVEL, config})
  startLogger(level, {
    env: {service: 'conciv-unplugin'},
    redact: readLogRedact({env: process.env.CONCIV_LOG_REDACT, config: redact}),
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: ({event}) => {
      process.stderr.write(`${JSON.stringify(event)}\n`)
    },
  })
  return level
}
