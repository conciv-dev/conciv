import {description, name, option, schema, toggle} from '@bomb.sh/router'
import {LogLevelSchema, readLogLevel, type LogLevel} from '@conciv/types/config-types'
import {hasFlag, readFlag} from './argv.js'

const LOG_LEVEL_FLAG = '--log-level'

const VERBOSE_FLAG = '--verbose'

export const verboseFlag = toggle(
  name('verbose'),
  description("print the CLI's debug logs to stderr (same as --log-level debug)"),
)

export const logLevelFlag = option(
  name('log-level'),
  description(
    "print the CLI's logs at this level or above to stderr: off (the default), error, warn, info, debug, trace",
  ),
  schema(LogLevelSchema.optional()),
)

export function flaggedLogLevel(argv: string[]): LogLevel {
  const verbose = hasFlag(argv, VERBOSE_FLAG) ? 'debug' : undefined
  return readLogLevel({flag: readFlag(argv, LOG_LEVEL_FLAG) ?? verbose, env: process.env.CONCIV_LOG_LEVEL})
}
