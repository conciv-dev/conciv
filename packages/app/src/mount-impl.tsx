import {createError} from 'evlog'
import {builtins} from './builtins.js'
import type {ConcivInit} from './mount.js'
import {createComponent, createRoot} from 'solid-js'
import {trackFocusVisible} from '@zag-js/focus-visible'
import type {PanelProxy} from '@conciv/protocol/widget'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createMemoryHistory} from '@tanstack/solid-router'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {type ConcivSettingsInit, readSettingsInit} from '@conciv/types/config-types'
import {ConcivApp, type EngineSource, type Platform} from '@internal/frontend-defaults'

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}

function claimFocusVisibleForPage(): void {
  trackFocusVisible({root: document})()
}

function metaContent(name: string): string {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? ''
}

function queryCore(): string {
  const raw = new URLSearchParams(window.location.search).get('core')
  if (!raw) return ''
  try {
    const url = new URL(raw, window.location.origin)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
    if (loopback || url.origin === window.location.origin) return raw
  } catch {}
  reportError(new Error('ignoring non-loopback cross-origin ?core= api base'))
  return ''
}

function resolveApiBase(): string {
  return window.__CONCIV_API_BASE__ ?? (metaContent('conciv-api-base') || queryCore()) ?? ''
}

function metaSettings(): ConcivSettingsInit {
  const read = readSettingsInit(metaContent('conciv-widget'))
  if (read.ok) return read.settings
  reportError(
    createError({
      message: 'conciv ignored the widget settings in the page',
      why: `The conciv-widget meta tag is not widget settings: ${read.detail}`,
      fix: 'Correct the settings your bundler plugin writes into the page. The widget started with its defaults.',
    }),
  )
  return {}
}

function connectPath(settings: ConcivSettingsInit): string {
  return settings.defaultOpen === true ? '/panel/connect?open=true' : '/panel/connect'
}

function initialApiBase(init: ConcivInit): string | undefined {
  const apiBase = init.apiBase ?? resolveApiBase()
  if (!apiBase && (init.plugins ?? []).length > 0) return undefined
  return apiBase
}

function engineSource(init: ConcivInit): EngineSource {
  if (init.engine === undefined) return {kind: 'address', apiBase: initialApiBase(init), tokenSource: init.engineToken}
  const {apiBase, connect} = OpaqueEngine.toInternal(init.engine)
  return {kind: 'given', connect: (page) => ({apiBase, connection: connect(page)})}
}

export function mountImpl({
  init,
  id,
  el,
  panel,
}: {
  init: ConcivInit
  id: WidgetId
  el: HTMLElement
  panel: PanelProxy
}): () => void {
  claimFocusVisibleForPage()
  const settings = init.settings ?? metaSettings()
  const engine = engineSource(init)
  const servers = engine.kind === 'address' && engine.apiBase === undefined
  const platform: Platform = {
    engine,
    id,
    tab: init.id === undefined ? 'fresh' : 'claim',
    navigation: servers ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})} : 'stored',
    host: {kind: 'element', el, surface: settings.surface === 'dock' ? 'dock' : 'page'},
    settings,
    plugins: init.plugins,
    builtins,
    grabProvider: init.grabProvider,
    loginCode: init.loginCode,
    logRedact: init.logRedact,
    panel,
    timings: init.timings,
    drafts: 'browser',
  }
  return createRoot((dispose) => {
    try {
      createComponent(ConcivApp, {platform})
    } catch (cause) {
      dispose()
      throw cause
    }
    return dispose
  })
}
