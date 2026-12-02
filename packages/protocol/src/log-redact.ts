import type {RedactConfig, WideEvent} from 'evlog'
import {runEnrichAndDrain} from 'evlog/toolkit'

const LOG_REDACT = {
  builtins: ['creditCard', 'ipv4', 'phone', 'jwt', 'bearer', 'iban', 'secrets'],
  patterns: [/(?<![\w.+\-/@])[\w.+-]{1,64}@[A-Za-z\d-]{1,63}(?:\.[A-Za-z\d-]{1,63})*\.[A-Za-z]{2,63}\b/g],
} satisfies RedactConfig

export function redactLogEvent(event: WideEvent): Promise<void> {
  return runEnrichAndDrain(event, {redact: LOG_REDACT, drain: () => undefined}, undefined)
}
