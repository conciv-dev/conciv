import {initLogger, type LoggerConfig, type LogLevel, type RedactConfig} from 'evlog'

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
