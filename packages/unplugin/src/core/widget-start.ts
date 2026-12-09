/// <reference lib="dom" />
import {plainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'
import {readLogLevel, type LogLevel} from '@conciv/types/config-types'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'

export function widgetFailure(level: LogLevel): (error: unknown) => void {
  const log = plainLog(consoleWrite({level, service: 'conciv-unplugin'}))
  return (error) => log.error('the widget failed to start', {action: 'widget', cause: error})
}

async function mountWidget(logLevel: LogLevel, loginCode: string | undefined): Promise<void> {
  const {mountConciv} = await import('@conciv/app')
  await mountConciv({logLevel, loginCode})
}

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

export function startConcivWidget(port: number, chosen?: LogLevel): void {
  if (!canMount(port)) return
  const level = readLogLevel({config: chosen})
  window.__CONCIV_API_BASE__ ??= `http://127.0.0.1:${port}`
  const loginCode = consumeMagicLinkCode()
  const startWhenReady = (): void => {
    mountWidget(level, loginCode).catch(widgetFailure(level))
  }
  if (document.readyState !== 'loading') return startWhenReady()
  document.addEventListener('DOMContentLoaded', startWhenReady, {once: true})
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}
