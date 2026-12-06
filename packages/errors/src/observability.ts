import {defineErrorCatalog, initLogger, type LoggerConfig, type LogLevel, type RedactConfig} from 'evlog'

const EMAIL_ADDRESS =
  /(?<![\w.+@/-])[\w.+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,63}(?![\w@-])/g

const REDACTION: RedactConfig = {
  builtins: ['bearer', 'iban', 'creditCard', 'ipv4', 'phone', 'jwt', 'secrets'],
  patterns: [EMAIL_ADDRESS],
}

export function startLogger(level: LogLevel | 'off', options: Omit<LoggerConfig, 'enabled' | 'minLevel'>): void {
  initLogger({
    ...options,
    redact: options.redact === true ? REDACTION : options.redact,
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
