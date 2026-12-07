import {defineErrorCatalog, initLogger, type LoggerConfig, type LogLevel} from 'evlog'

export function startLogger(
  level: LogLevel | 'off',
  options: Omit<LoggerConfig, 'enabled' | 'minLevel' | 'redact'>,
): void {
  initLogger({...options, redact: false, enabled: level !== 'off', ...(level === 'off' ? {} : {minLevel: level})})
}

export function startPageLog(level: LogLevel | 'off'): void {
  startLogger(level, {
    env: {service: 'conciv-page'},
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
})

declare module 'evlog' {
  interface RegisteredErrorCatalogs {
    observability: typeof observabilityErrors
  }
}
