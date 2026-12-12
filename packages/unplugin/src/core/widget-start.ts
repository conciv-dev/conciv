/// <reference lib="dom" />
import {readLogRedact} from '@conciv/types/config-types'
import {consumeMagicLinkCode, watchMagicLinkCodes} from '@conciv/client/magic-link'
import type {WidgetRpc} from '@conciv/app'
import type {LinkCode} from '@conciv/protocol/magic-link'

export function logWidgetFailure(error: unknown): void {
  reportError(error)
}

async function mountWidget(logRedact: boolean, loginCode: LinkCode | undefined): Promise<WidgetRpc | undefined> {
  const {mountConciv} = await import('@conciv/app')
  return mountConciv({logRedact, loginCode})
}

export function isEnginePort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function canMount(port: number): boolean {
  return typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && isEnginePort(port)
}

function documentReady(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve()
  return new Promise((resolve) => document.addEventListener('DOMContentLoaded', () => resolve(), {once: true}))
}

export function mountWithSignInLinks(mount: (loginCode: LinkCode | undefined) => Promise<WidgetRpc | undefined>): void {
  const widget = Promise.resolve(consumeMagicLinkCode())
    .then(mount)
    .catch((error: unknown) => {
      logWidgetFailure(error)
      return undefined
    })
  watchMagicLinkCodes((link) => {
    widget.then((rpc) => rpc?.('engine').signIn(link)).catch(logWidgetFailure)
  })
}

export function startConcivWidget(port: number, redact?: boolean): void {
  if (!canMount(port)) return
  const redacting = readLogRedact({config: redact})
  window.__CONCIV_API_BASE__ ??= `http://127.0.0.1:${port}`
  mountWithSignInLinks((loginCode) => documentReady().then(() => mountWidget(redacting, loginCode)))
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}
