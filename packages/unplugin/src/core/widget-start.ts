/// <reference lib="dom" />
import {readLogRedact} from '@conciv/types/config-types'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import type {LinkCode} from '@conciv/protocol/magic-link'

export {consumeMagicLinkCode}

export function logWidgetFailure(error: unknown): void {
  reportError(error)
}

async function mountWidget(logRedact: boolean, loginCode: LinkCode | undefined): Promise<void> {
  const {mountConciv} = await import('@conciv/app')
  await mountConciv({logRedact, loginCode})
}

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

export function startConcivWidget(port: number, redact?: boolean): void {
  if (!canMount(port)) return
  const redacting = readLogRedact({config: redact})
  window.__CONCIV_API_BASE__ ??= `http://127.0.0.1:${port}`
  const loginCode = consumeMagicLinkCode()
  const startWhenReady = (): void => {
    mountWidget(redacting, loginCode).catch(logWidgetFailure)
  }
  if (document.readyState !== 'loading') return startWhenReady()
  document.addEventListener('DOMContentLoaded', startWhenReady, {once: true})
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}
