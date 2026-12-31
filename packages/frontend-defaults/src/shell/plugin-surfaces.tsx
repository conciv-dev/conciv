import type {Log} from 'evlog'
import {usePanelOpen} from '../lib/panel.js'
import {usePluginsKnown} from '../runtime/plugin/root'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {usePageHost} from '../app/page-host-provider.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {usePluginAttachment} from '../runtime/plugin/attachment'
import {createTabCrash} from '../runtime/plugin/plugin-boundary'
import {FocusTrap, LayerHostContext} from '@conciv/ui-kit-system'
import {PluginSlot} from '@internal/frontend-app-api/plugin/render'
import {usePluginHost} from '@internal/frontend-app-api/plugin/host'
import {createMountedSession} from '../runtime/plugin/mounted-session'
import {getRouteApi, Navigate, useRouter} from '@tanstack/solid-router'
import {PanelTrigger} from '@internal/frontend-app-api/plugin/panel-trigger'
import {isPluginView, panelKey} from '@internal/frontend-app-api/plugin/panel-keys'
import {type Accessor, createMemo, For, onCleanup, Show, untrack, useContext} from 'solid-js'
import {createMobileViews, MobileViewContent, type MobileViews} from '../runtime/plugin/mobile'
import {type MountedSession, Panel, type SessionScreen, Slot} from '@conciv/frontend-plugin-api'
import {createRegion, panelInput, RegionContent} from '@internal/frontend-app-api/plugin/panels'

type RouteTabs = Parameters<typeof createRegion>[0]['tabs']

const AUTOFOCUS = '[autofocus], [data-autofocus]'

const viewRoute = getRouteApi('/panel/_authed/$sessionId/$view')

function createShownRegion() {
  const attachment = usePluginAttachment()
  const host = usePluginHost()
  const known = usePluginsKnown()

  return () => (host.ready() && known() === 'known' ? attachment.shownRegion() : undefined)
}

export function createPluginTabs(input: {view: Accessor<string | null>; open: (view: string) => void}) {
  const shownRegion = createShownRegion()
  const router = useRouter()
  const pendingView = () =>
    router
      .matchRoutes(router.latestLocation)
      .flatMap((match) => (match.routeId === '/panel/_authed/$sessionId/$view' ? [match.params.view] : []))
      .at(0)

  const routed = () => {
    const view = input.view()

    return view !== null && isPluginView(view) ? view : undefined
  }

  const tabs = {
    all: () => {
      const key = routed()

      return key ? [key] : []
    },
    active: routed,
    setActive: (key: string | undefined) => input.open(key ?? 'chat'),
    close: (key: string) => {
      if (key === untrack(routed)) input.open('chat')
    },
    remap: (rewrite: (key: string) => string) => {
      const key = routed()

      if (key === undefined) return
      const next = rewrite(key)

      if (next !== key && next !== pendingView()) input.open(next)
    },
  }

  const phone = usePageHost().phone
  const mobile = createMobileViews()

  const views = () => {
    const region = shownRegion()

    if (!region) return []

    const panelTabs = region.keys().flatMap((key) => {
      const entry = region.entry(key)

      if (phone() && entry?.provider.mobile) return []

      return [
        {
          id: key,
          label: entry?.tab.title ?? key,
          content: () => <PluginTabTrigger value={key} />,
          missing: entry?.tab.missing,
        },
      ]
    })

    if (!phone()) return panelTabs

    return [
      ...[...mobile.tabs(), ...mobile.menu()].map((entry) => ({
        id: entry.key,
        label: entry.mobile.title,
        icon: entry.mobile.icon,
      })),
      ...panelTabs,
    ]
  }

  return {tabs, views}
}

function PluginTabTrigger(props: {value: string}) {
  const attachment = usePluginAttachment()

  return (
    <Show when={attachment.shownRegion()?.entry(props.value)}>
      {(entry) => (
        <Show when={attachment.current()}>
          {(session) => (
            <PanelTrigger
              value={props.value}
              plugin={entry().plugin}
              tab={entry().tab}
              session={session()}
              active={attachment.shownRegion()?.active() === props.value}
              preview={false}
            />
          )}
        </Show>
      )}
    </Show>
  )
}

type PluginHost = ReturnType<typeof usePluginHost>

const paneProviders = (host: PluginHost) => host.items(Panel).filter((item) => item.value.region === 'pane')

type PaneProvider = ReturnType<typeof paneProviders>[number]

function listed(item: PaneProvider, key: string, view: MountedSession, screen: SessionScreen, log: Log) {
  try {
    return item.value
      .list(panelInput(() => view, screen, {open: [key.slice(item.plugin.length + 1)]}))
      .some((tab) => panelKey(item.plugin, tab.id) === key)
  } catch (cause) {
    log.error({message: 'panel list failed', action: 'plugin', plugin: item.plugin, error: cause})

    return false
  }
}

function renamed(item: PaneProvider, key: string, view: MountedSession, screen: SessionScreen, log: Log) {
  const normalize = item.value.normalize

  if (!normalize) return false
  try {
    return (
      panelKey(item.plugin, normalize(panelInput(() => view, screen, {id: key.slice(item.plugin.length + 1)}))) !== key
    )
  } catch (cause) {
    log.error({message: 'panel normalize failed', action: 'plugin', plugin: item.plugin, error: cause})

    return false
  }
}

function routedKeyStatus(input: {
  providers: readonly PaneProvider[]
  sessionId: string
  key: string
  view: MountedSession | undefined
  screen: SessionScreen | undefined
  phone: boolean
  mobile: MobileViews
  log: Log
}) {
  const owners = input.providers.filter((item) => input.key.startsWith(`${item.plugin}:`))

  if (owners.length === 0) return 'unlisted'
  if (input.phone && input.mobile.find(input.key)) return 'listed'
  const view = input.view
  const screen = input.screen

  if (view?.id !== input.sessionId || !screen) return 'listed'
  const normalizer = owners.find((item) => item.value.normalize)

  if (normalizer && renamed(normalizer, input.key, view, screen, input.log)) return 'listed'

  return owners.some((item) => listed(item, input.key, view, screen, input.log)) ? 'listed' : 'unlisted'
}

export function PluginPanelKeys() {
  const host = usePluginHost()
  const attachment = usePluginAttachment()
  const known = usePluginsKnown()
  const panels = useRouter().options.context.conciv.pluginPanels
  const providers = createMemo(() => paneProviders(host))
  const phone = usePageHost().phone
  const mobile = createMobileViews()
  const log = useLog()

  onCleanup(
    panels.bind(({sessionId, key}) =>
      untrack(() => {
        if (!host.ready() || known() === 'pending') return 'pending'

        return routedKeyStatus({
          providers: providers(),
          sessionId,
          key,
          view: attachment.current(),
          screen: attachment.shownScreen(),
          phone: phone(),
          mobile,
          log,
        })
      }),
    ),
  )

  return null
}

export function PluginOverlay() {
  let trap: HTMLElement | undefined
  const host = usePluginHost()
  const layers = useLayers()
  const layerHost = useContext(LayerHostContext)
  const overlays = createMemo(() =>
    host
      .items(Slot)
      .flatMap((item) => (item.value.at === 'page.overlay' && item.value.hides !== false ? [item.value] : [])),
  )
  const trapped = createMemo(() => overlays().length > 0)
  const layerKeepsFocus = (): Element | null => {
    const layer = layerHost?.()

    return layer instanceof Element ? layer : null
  }
  const takesFocusFirst = (): HTMLElement | undefined =>
    trap?.querySelector<HTMLElement>(AUTOFOCUS) ?? layerKeepsFocus()?.querySelector<HTMLElement>(AUTOFOCUS) ?? undefined

  return (
    <Show when={host.ready()}>
      <For each={overlays()}>
        {() => {
          onCleanup(layers.register(() => true))

          return null
        }}
      </For>
      <FocusTrap
        ref={(element) => (trap = element)}
        class="contents pointer-events-auto"
        disabled={!trapped()}
        initialFocus={takesFocusFirst}
        persistentElements={[layerKeepsFocus]}
      >
        <PluginSlot at="page.overlay" input={{}} />
      </FocusTrap>
    </Show>
  )
}

export function PluginWindowBottom() {
  const host = usePluginHost()

  return (
    <Show when={host.ready()}>
      <PluginSlot at="window.bottom" input={{}} />
    </Show>
  )
}

export function PluginSession(props: {sessionId: string}) {
  createMountedSession({id: () => props.sessionId})

  return null
}

export function PluginRegion(props: {view: Accessor<MountedSession>; screen: SessionScreen; tabs: RouteTabs}) {
  const attachment = usePluginAttachment()
  const region = createRegion({
    region: 'pane',
    view: () => props.view(),
    screen: untrack(() => props.screen),
    tabs: () => props.tabs(),
  })

  onCleanup(attachment.region(region))

  return <MobileViewContent region={region} view={props.view()} screen={props.screen} />
}

export function PluginTabContent() {
  const content: {element?: HTMLDivElement} = {}
  const tabCrash = createTabCrash(() => content.element)
  const params = viewRoute.useParams()
  const attachment = usePluginAttachment()
  const host = usePluginHost()
  const shownRegion = createShownRegion()
  const providers = createMemo(() => paneProviders(host))
  const phone = usePageHost().phone
  const mobile = createMobileViews()
  const widgetOpen = usePanelOpen()
  const log = useLog()

  return (
    <Show when={shownRegion()}>
      {(region) => (
        <Show when={attachment.current()}>
          {(view) => (
            <Show when={attachment.shownScreen()} keyed>
              {(screen) => (
                <Show
                  when={
                    routedKeyStatus({
                      providers: providers(),
                      sessionId: params().sessionId,
                      key: params().view,
                      view: view(),
                      screen,
                      phone: phone(),
                      mobile,
                      log,
                    }) === 'listed'
                  }
                  fallback={<Navigate to="/panel/$sessionId" params={{sessionId: params().sessionId}} replace />}
                >
                  <Show when={!phone() || !mobile.find(params().view)}>
                    <div
                      ref={(element) => {
                        content.element = element
                      }}
                      role="group"
                      aria-label={region().entry(params().view)?.tab.title ?? params().view}
                      tabindex={-1}
                      class="relative flex flex-1 flex-col min-h-0 focus-visible:outline-focus focus-visible:-outline-offset-2"
                    >
                      <RegionContent
                        pane={region().pane}
                        view={view()}
                        screen={screen}
                        crashed={(plugin, retry) => tabCrash(`The ${plugin} plugin crashed`, retry)}
                        frame={{
                          placement: () => 'pane',
                          present: () => true,
                          animate: () => false,
                          shown: widgetOpen,
                        }}
                      />
                    </div>
                  </Show>
                </Show>
              )}
            </Show>
          )}
        </Show>
      )}
    </Show>
  )
}
