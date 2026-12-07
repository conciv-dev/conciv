/// <reference lib="dom" />
import {startLogger} from '@conciv/errors'
import {log} from 'evlog'
import {readLogLevel, readLogRedact, type LogLevel} from '@conciv/types/config-types'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'

export function startPageLog(level: LogLevel, redact: boolean): void {
  startLogger(level, {
    env: {service: 'conciv-page'},
    redact,
    _suppressDrainWarning: true,
  })
}

export function logWidgetFailure(error: unknown): void {
  log.error({action: 'widget', message: 'the widget failed to start', error})
}

async function mountWidget(logLevel: LogLevel, logRedact: boolean, loginCode: string | undefined): Promise<void> {
  const {mountConciv} = await import('@conciv/app')
  await mountConciv({logLevel, logRedact, loginCode})
}

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

export function startConcivWidget(port: number, chosen?: LogLevel, redact?: boolean): void {
  if (!canMount(port)) return
  const level = readLogLevel({config: chosen})
  const redacting = readLogRedact({config: redact})
  startPageLog(level, redacting)
  window.__CONCIV_API_BASE__ ??= `http://127.0.0.1:${port}`
  const loginCode = consumeMagicLinkCode()
  const startWhenReady = (): void => {
    mountWidget(level, redacting, loginCode).catch(logWidgetFailure)
  }
  if (document.readyState !== 'loading') return startWhenReady()
  document.addEventListener('DOMContentLoaded', startWhenReady, {once: true})
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}
