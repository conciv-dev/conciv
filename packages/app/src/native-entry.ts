import {Effect, Exit, Scope} from 'effect'
import {z} from 'zod'
import {builtins} from '@conciv/plugin-ios/builtins'
import type {PanelDefinition, WidgetApi} from '@conciv/protocol/widget'
import {PANEL_EVENT, PANEL_TOGGLED_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {createConciv, type PluginEntry} from './mount.js'

type EngineAddress = {apiBase: string; engineToken?: () => Promise<string>}

function engineAddress(apiBase: string, search: string): EngineAddress {
  const token = new URLSearchParams(search).get(CONCIV_AUTH_TOKEN_QUERY_PARAM)
  if (!token) return {apiBase}
  return {apiBase, engineToken: () => Promise.resolve(token)}
}

const root = document.querySelector<HTMLElement>('[data-conciv-native-root]') ?? document.body

function readLauncher(search: string): 'native' | 'mascot' {
  return new URLSearchParams(search).get('launcher') === 'mascot' ? 'mascot' : 'native'
}

function composeNative(plugins: typeof native.builtins): PluginEntry[] {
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

function nativePanel(host: HTMLElement): PanelDefinition {
  let open = false
  host.addEventListener(PANEL_TOGGLED_EVENT, (event) => {
    open = readOpen(event) ?? open
  })
  const send = (command: WidgetPanelCommand, settles: (next: boolean) => boolean) =>
    new Promise<void>((resolve) => {
      const follow = (event: Event) => {
        const next = readOpen(event)
        if (next === undefined || !settles(next)) return
        host.removeEventListener(PANEL_TOGGLED_EVENT, follow)
        resolve()
      }
      host.addEventListener(PANEL_TOGGLED_EVENT, follow)
      host.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: command}))
    })
  return {
    open: () => (open ? Promise.resolve() : send('open', (next) => next)),
    close: () => (open ? send('close', (next) => !next) : Promise.resolve()),
    toggle: () => send('toggle', () => true),
  }
}

const widget: WidgetApi = {panel: nativePanel(root)}

const scope = Effect.runSync(Scope.make())
const native = Effect.runSync(builtins((ref) => widget[ref]).pipe(Scope.provide(scope)))

const handle = createConciv({
  plugins: composeNative(native.builtins),
  settings: {launcher: readLauncher(window.location.search)},
  ...engineAddress(native.apiBase, window.location.search),
  grabProvider: native.grabProvider,
})

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  handle.unmount()
  void Effect.runPromise(Scope.close(scope, Exit.void))
})

handle.mount(root).catch(reportError)
