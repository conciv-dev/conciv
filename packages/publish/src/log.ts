import {startLogger} from '@conciv/errors'
import {evlogLoggerLayer} from '@conciv/errors/effect-log'
import {z} from 'zod'

const LogLevelSchema = z.enum(['off', 'error', 'warn', 'info', 'debug', 'trace'])
type LogLevel = z.infer<typeof LogLevelSchema>

function readLogLevel(sources: {readonly flag?: string | undefined; readonly env?: string | undefined}): LogLevel {
  const named = [sources.flag, sources.env].find((value) => value !== undefined && value !== '')
  const parsed = LogLevelSchema.safeParse(named?.toLowerCase())
  return parsed.success ? parsed.data : 'off'
}

export const logFlags = {
  verbose: {
    type: 'boolean',
    default: false,
    description: "print the CLI's debug logs to stderr (same as --log-level debug)",
  },
  'log-level': {
    type: 'string',
    description:
      "print the CLI's logs at this level or above to stderr: off (the default), error, warn, info, debug, trace",
  },
} as const

export function flaggedLogLevel(args: {
  readonly verbose: boolean
  readonly 'log-level'?: string | undefined
}): LogLevel {
  return readLogLevel({
    flag: args['log-level'] ?? (args.verbose ? 'debug' : undefined),
    env: process.env.CONCIV_LOG_LEVEL,
  })
}

export function publishLogs(tag: string, level: LogLevel) {
  startLogger(level, {
    env: {service: 'conciv-publish'},
    redact: false,
    pretty: false,
    silent: true,
    _suppressDrainWarning: true,
    drain: ({event}) => {
      process.stderr.write(`${JSON.stringify(event)}\n`)
    },
  })
  return evlogLoggerLayer({tag})
}
