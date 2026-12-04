import {Outlet, createFileRoute, useRouter} from '@tanstack/solid-router'
import {Show, createEffect, createMemo, createSignal, type JSX, type ParentProps} from 'solid-js'
import {useFabAnchor, usePanelWidthCap, useSettings, useSuppressed} from '../app/context.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {createMediaQuery, PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'
import {Contribution} from '@internal/frontend-app-api/plugin/render'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {createPanelResize, PanelEdges} from '../shell/panel-edges.js'
import {PanelFocusTrap} from '../shell/panel-focus-trap.js'
import {PanelNotices} from '../shell/panel-notices.js'
import {panelClass, panelStyle} from '../shell/panel-placement.js'

function PluginServerCover(props: ParentProps) {
  const servers = usePluginServers()

  const covered = createMemo(() => {
    const source = servers.routed()

    if (!source?.entry.cover || source.entry.state === 'ready') return

    return source.key
  })

  return (
    <div class="flex flex-1 flex-col min-h-0 min-w-0 relative">
      <div
        class="flex flex-1 flex-col min-h-0 min-w-0"
        classList={{invisible: !!covered()}}
        inert={!!covered()}
        aria-hidden={covered() ? true : undefined}
      >
        {props.children}
      </div>
      <Show when={covered()} keyed>
        {(key) => {
          const source = servers.entry(key)
          const cover = source?.entry.cover

          if (!source || !cover) return null

          return (
            <div class="inset-0 absolute">
              <Contribution plugin={source.plugin}>{() => cover({tab: undefined})}</Contribution>
            </div>
          )
        }}
      </Show>
    </div>
  )
}

const SESSION_ROUTE_IDS = ['/panel/_authed/$sessionId', '/panel/_authed/$sessionId/_chat'] as const

export const Route = createFileRoute('/panel')({component: PanelLayout})

function PanelLayout(): JSX.Element {
  const router = useRouter()
  for (const id of SESSION_ROUTE_IDS) void router.loadRouteChunk(router.routesById[id])
  const fabAnchor = useFabAnchor()
  const suppressed = useSuppressed()
  const panelChrome = usePanelChrome()
  const open = Route.useSearch({select: (search) => search.open ?? false})
  const phone = createMediaQuery(PHONE_MEDIA_QUERY)
  const docked = useSettings().surface === 'dock'
  const sheet = () => phone() || docked
  const anchor = {
    anchoredBottom: () => fabAnchor().corner.startsWith('bottom'),
    anchoredRight: () => fabAnchor().corner.endsWith('right'),
    widthCap: usePanelWidthCap(),
  }
  const resize = createPanelResize({...anchor, close: () => panelChrome.close()})

  const [mounted, setMounted] = createSignal(false)
  createEffect(() => {
    if (open()) setMounted(true)
  })

  return (
    <Show when={mounted()}>
      <PanelFocusTrap open={open()} docked={docked}>
        <section
          class={panelClass(sheet(), open())}
          data-conciv-panel
          data-conciv-suppressed={suppressed()}
          inert={suppressed() !== undefined}
          aria-hidden={suppressed() === undefined ? undefined : true}
          style={panelStyle(sheet(), fabAnchor(), resize)}
          ref={panelChrome.frame}
          role="dialog"
          tabindex={-1}
          aria-label="conciv chat agent"
          id="conciv-chat-panel"
        >
          <PanelNotices />
          <Show when={!sheet()}>
            <PanelEdges {...anchor} resize={resize} />
          </Show>
          <PluginServerCover>
            <Outlet />
          </PluginServerCover>
        </section>
      </PanelFocusTrap>
    </Show>
  )
}
