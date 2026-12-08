import {
  defineErrorCatalog,
  initLogger,
  type DrainContext,
  type LoggerConfig,
  type LogLevel,
  type RedactConfig,
} from 'evlog'
import {initLog, log as consoleLog} from 'evlog/client'

const EMAIL_ADDRESS =
  /(?<![\w.+@-])[\w.+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,63}(?![\w@-])/g

export const LOG_REDACTION: RedactConfig = {
  builtins: ['bearer', 'iban', 'creditCard', 'ipv4', 'phone', 'jwt', 'secrets'],
  patterns: [EMAIL_ADDRESS],
}

export function startLogger(
  level: LogLevel | 'off',
  options: Omit<LoggerConfig, 'enabled' | 'minLevel' | 'redact' | 'sampling'> & {readonly redact: boolean},
): void {
  initLogger({...options, redact: options.redact ? LOG_REDACTION : false, minLevel: level === 'off' ? 'fatal' : level})
}

export function printWidgetEvent({event}: DrainContext): void {
  consoleLog[event.level](event)
}

export function startWidgetLogger(
  level: LogLevel | 'off',
  redact: boolean,
  drain: (context: DrainContext) => void = printWidgetEvent,
): void {
  startLogger(level, {env: {service: 'conciv-widget'}, redact, pretty: false, silent: true, drain})
}

export function startPageLog(level: LogLevel | 'off', redact: boolean, drain?: (context: DrainContext) => void): void {
  initLog({enabled: level !== 'off', minLevel: level === 'off' ? 'fatal' : level, service: 'conciv-widget'})
  startWidgetLogger(level, redact, drain)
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
