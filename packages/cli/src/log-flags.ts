import {description, name, option, schema, toggle} from '@bomb.sh/router'
import {LogLevelSchema} from '@conciv/types/config-types'

export const verboseFlag = toggle(
  name('verbose'),
  description("print the CLI's debug logs to stderr (same as --log-level debug)"),
)

export const logLevelFlag = option(
  name('log-level'),
  description(
    "print the CLI's logs at this level or above to stderr: off, error (the default), warn, info, debug, trace",
  ),
  schema(LogLevelSchema.optional()),
)

export const logRedactFlag = toggle(
  name('log-redact'),
  description("mask emails, tokens, card numbers and similar values in the CLI's logs (CONCIV_LOG_REDACT)"),
)
