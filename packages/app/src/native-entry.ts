import {z} from 'zod'
import {builtins} from '@conciv/plugin-ios/builtins'
import {mountConciv, type PluginEntry} from './mount.js'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import type {PanelDefinition, WidgetApi} from '@conciv/protocol/widget'
import {PANEL_EVENT, PANEL_TOGGLED_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'

type EngineAddress = {apiBase: string; engineToken?: () => Promise<string>}

function engineAddress(apiBase: string, search: string): EngineAddress {
  const token = new URLSearchParams(search).get(CONCIV_AUTH_TOKEN_QUERY_PARAM)
  if (!token) return {apiBase}
  return {apiBase, engineToken: () => Promise.resolve(token)}
}

function readLauncher(search: string): 'native' | 'mascot' {
  return new URLSearchParams(search).get('launcher') === 'mascot' ? 'mascot' : 'native'
}

function composeNative(plugins: ReturnType<typeof builtins>['builtins']): PluginEntry[] {
  return plugins.map(({id, plugin: {setup, ...declarations}}): PluginEntry => [
    {...declarations, id, windowEntry: setup && (async () => ({default: setup}))},
    {},
  ])
}

const PanelToggled = z.object({open: z.boolean()})

function readOpen(event: Event): boolean | undefined {
  const toggled = PanelToggled.safeParse(event instanceof CustomEvent ? event.detail : undefined)
  return toggled.success ? toggled.data.open : undefined
}

function nativePanel(host: HTMLElement, signal: AbortSignal): PanelDefinition {
  let open = false
  host.addEventListener(
    PANEL_TOGGLED_EVENT,
    (event) => {
      open = readOpen(event) ?? open
    },
    {signal},
  )
  const send = (command: WidgetPanelCommand, settles: (next: boolean) => boolean) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) return resolve()
      const finish = () => resolve()
      const follow = (event: Event) => {
        const next = readOpen(event)
        if (next === undefined || !settles(next)) return
        host.removeEventListener(PANEL_TOGGLED_EVENT, follow)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      signal.addEventListener('abort', finish, {once: true})
      host.addEventListener(PANEL_TOGGLED_EVENT, follow, {signal})
      host.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: command}))
    })
  return {
    open: () => (open ? Promise.resolve() : send('open', (next) => next)),
    close: () => (open ? send('close', (next) => !next) : Promise.resolve()),
    toggle: () => send('toggle', () => true),
  }
}

function mountNative(root: HTMLElement) {
  const page = new AbortController()
  const {signal} = page
  try {
    const widget: WidgetApi = {panel: nativePanel(root, signal)}
    const native = builtins((ref) => widget[ref], signal)
    const mounted = mountConciv(root, {
      plugins: composeNative(native.builtins),
      settings: {launcher: readLauncher(window.location.search)},
      ...engineAddress(native.apiBase, window.location.search),
      grabProvider: native.grabProvider,
    })
    window.addEventListener(
      'pagehide',
      (event) => {
        if (event.persisted) return
        try {
          mounted.unmount()
        } finally {
          page.abort()
        }
      },
      {signal},
    )
  } catch (cause) {
    page.abort()
    throw cause
  }
}

mountNative(document.querySelector<HTMLElement>('[data-conciv-native-root]') ?? document.body)
