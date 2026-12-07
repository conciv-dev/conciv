import {startLogger} from '@conciv/errors'
import {readLogLevel, readLogRedact} from '@conciv/types/config-types'

export function startTryLog(): void {
  const level = readLogLevel({env: process.env.CONCIV_LOG_LEVEL})
  startLogger(level, {
    env: {service: 'conciv-try'},
    redact: readLogRedact({env: process.env.CONCIV_LOG_REDACT}),
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: ({event}) => {
      process.stderr.write(`${JSON.stringify(event)}\n`)
    },
  })
}
