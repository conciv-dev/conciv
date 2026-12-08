import {defineErrorCatalog, initLogger, type LoggerConfig, type LogLevel, type RedactConfig} from 'evlog'

const EMAIL_ADDRESS =
  /(?<![\w.+@-])[\w.+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,63}(?![\w@-])/g

export const LOG_REDACTION: RedactConfig = {
  builtins: ['bearer', 'iban', 'creditCard', 'ipv4', 'phone', 'jwt', 'secrets'],
  patterns: [EMAIL_ADDRESS],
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

export function startPageLog(level: LogLevel | 'off', redact: boolean): void {
  startLogger(level, {
    env: {service: 'conciv-page'},
    redact,
    _suppressDrainWarning: true,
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
  LOG_REDACTION_UNRESOLVED: {
    message: 'evlog resolved no redaction rules for LOG_REDACTION',
  },
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    observability: typeof observabilityErrors
  }
}
