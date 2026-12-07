import {defineErrorCatalog, initLogger, type LoggerConfig, type LogLevel, type RedactConfig} from 'evlog'
import {redactEvent, resolveRedactConfig} from 'evlog/toolkit'

const EMAIL_ADDRESS =
  /(?<![\w.+@/-])[\w.+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,63}(?![\w@-])/g

export const LOG_REDACTION: RedactConfig = {
  builtins: ['bearer', 'iban', 'creditCard', 'ipv4', 'phone', 'jwt', 'secrets'],
  patterns: [EMAIL_ADDRESS],
}

const RESOLVED_LOG_REDACTION = /* @__PURE__ */ resolveRedactConfig(LOG_REDACTION) ?? LOG_REDACTION

export function redactLogFields(fields: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return redactEvent(fields, RESOLVED_LOG_REDACTION)
}

export function startLogger(
  level: LogLevel | 'off',
  options: Omit<LoggerConfig, 'enabled' | 'minLevel' | 'redact'> & {readonly redact: boolean},
): void {
  initLogger({
    ...options,
    redact: options.redact ? LOG_REDACTION : false,
    enabled: level !== 'off',
    ...(level === 'off' ? {} : {minLevel: level}),
  })
}

export const observabilityErrors = /* @__PURE__ */ defineErrorCatalog('observability', {
  LOG_RETENTION_INVALID: {
    message: ({reason}: {reason: string}) => `conciv: logRetention: ${reason}`,
    fix: 'Set logRetention to a duration such as 7d or 12h.',
  },
  RESOURCE_ATTRIBUTE_INVALID: {
    message: 'Invalid OTEL_RESOURCE_ATTRIBUTES entry',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    observability: typeof observabilityErrors
  }
}
