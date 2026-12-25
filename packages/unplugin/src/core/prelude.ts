/// <reference lib="dom" />
import {consumeMagicLinkCode} from '@conciv/client/magic-link'

export type PreludeStart = {
  readonly apiBase: string | undefined
  readonly mount: (loginCode: string | undefined) => Promise<void>
}

export function startConcivPrelude(start: PreludeStart): void {
  if (start.apiBase !== undefined) window.__CONCIV_API_BASE__ ??= start.apiBase
  const loginCode = consumeMagicLinkCode()
  const mountWhenReady = (): void => void start.mount(loginCode).catch(reportError)
  if (document.readyState !== 'loading') return mountWhenReady()
  document.addEventListener('DOMContentLoaded', mountWhenReady, {once: true})
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}
