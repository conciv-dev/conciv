import {createComponent, createRoot} from 'solid-js'
import {createMemoryHistory} from '@tanstack/solid-router'
import type {Deferred} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {ConcivApp, type EngineSource, type Platform} from '@internal/frontend-defaults'
import {OpaqueEngine} from '@internal/frontend-app-api'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {ConcivInit} from './mount.js'
import {builtins} from './builtins.js'

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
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

function isSettingsInit(value: unknown): value is ConcivSettingsInit {
  return typeof value === 'object' && value !== null
}

function metaSettings(): ConcivSettingsInit {
  try {
    const parsed: unknown = JSON.parse(metaContent('conciv-widget') || '{}')
    return isSettingsInit(parsed) ? parsed : {}
  } catch {
    return {}
  }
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
  const {apiBase, connection} = OpaqueEngine.toInternal(init.engine)
  return {kind: 'given', engine: {apiBase, connection}}
}

export type WidgetName = {readonly id: WidgetId; readonly named: boolean}

export function mountImpl(
  init: ConcivInit,
  name: WidgetName,
  el: HTMLElement,
  widget: Deferred.Deferred<WidgetApi>,
): () => void {
  const settings = init.settings ?? metaSettings()
  const engine = engineSource(init)
  const servers = engine.kind === 'address' && engine.apiBase === undefined
  const platform: Platform = {
    engine,
    id: name.id,
    tab: name.named ? 'claim' : 'fresh',
    navigation: servers ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})} : 'stored',
    host: {kind: 'element', el, surface: settings.surface === 'dock' ? 'dock' : 'page'},
    settings,
    plugins: init.plugins,
    builtins,
    grabProvider: init.grabProvider,
    loginCode: init.loginCode,
    logRedact: init.logRedact,
    widget,
    timings: init.timings,
    drafts: 'browser',
  }
  return createRoot((dispose) => {
    createComponent(ConcivApp, {platform})
    return dispose
  })
}
