import {defineErrorCatalog, initLogger, type LoggerConfig, type LogLevel, type RedactConfig} from 'evlog'

const EMAIL_ADDRESS =
  /(?<![\w.+@-])[\w.+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,63}(?![\w@-])/g

const QUERY_PARAMETERS = /params:[\s\S]*$/g

const ALWAYS_REDACTED: RedactConfig = {builtins: false, patterns: [QUERY_PARAMETERS]}

export const LOG_REDACTION: RedactConfig = {
  builtins: ['bearer', 'iban', 'creditCard', 'ipv4', 'phone', 'jwt', 'secrets'],
  patterns: [EMAIL_ADDRESS, QUERY_PARAMETERS],
}

const RANKED: readonly LogLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

function levelConfig(level: LogLevel | 'off'): Pick<LoggerConfig, 'enabled' | 'minLevel' | 'sampling'> {
  if (level === 'off') return {enabled: false}
  const kept = (name: LogLevel): number => (RANKED.indexOf(name) >= RANKED.indexOf(level) ? 100 : 0)
  return {
    enabled: true,
    minLevel: level,
    sampling: {rates: {trace: kept('trace'), debug: kept('debug'), info: kept('info'), warn: kept('warn')}},
  }
}

export function startLogger(
  level: LogLevel | 'off',
  options: Omit<LoggerConfig, 'enabled' | 'minLevel' | 'redact' | 'sampling'> & {readonly redact: boolean},
): void {
  initLogger({...options, redact: options.redact ? LOG_REDACTION : ALWAYS_REDACTED, ...levelConfig(level)})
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
