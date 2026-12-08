import {Outlet, createFileRoute} from '@tanstack/solid-router'
import {Show, createMemo, type JSX, type ParentProps} from 'solid-js'
import {useSettings, useSuppressed} from '../app/context.js'
import {usePanelChrome} from '../app/panel-chrome.js'
import {Contribution} from '@internal/frontend-app-api/plugin/render'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {PanelFocusTrap} from '../shell/panel-focus-trap.js'
import {PanelNotices} from '../shell/panel-notices.js'
import {usePanelMotion} from '../shell/panel-motion.js'
import {PanelClip, PanelHandles, panelClass, panelStyle, type PanelLook} from '../shell/panel/place.js'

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

export const Route = createFileRoute('/panel')({component: PanelLayout})

function PanelLayout(): JSX.Element {
  const suppressed = useSuppressed()
  const panelChrome = usePanelChrome()
  const place = panelChrome.place
  const open = Route.useSearch({select: (search) => search.open ?? false})
  const docked = useSettings().surface === 'dock'
  const look = (): PanelLook => {
    if (docked) return 'fill'
    return place.sheet() ? 'sheet' : 'float'
  }
  usePanelMotion({open, panel: panelChrome.panel, still: () => place.dock.drawer() !== null})

  const mounted = createMemo((was: boolean) => was || open(), false)

  return (
    <Show when={mounted()}>
      <PanelFocusTrap open={open()} docked={docked}>
        <section
          class={panelClass({look: look(), open: open(), docked: place.dock.drawer()})}
          data-conciv-panel
          data-conciv-suppressed={suppressed()}
          inert={suppressed() !== undefined}
          aria-hidden={suppressed() === undefined ? undefined : true}
          style={panelStyle({place, look: look()})}
          ref={(element) => {
            place.refs.place = element
            panelChrome.frame(element)
            place.layout.setPanel({
              element,
              watch: () => {
                panelStyle({place, look: look()})
                open()
              },
              fills: () => look() !== 'float' || place.dock.drawer() !== null,
            })
          }}
          role="dialog"
          tabindex={-1}
          aria-label="conciv chat agent"
          id="conciv-chat-panel"
        >
          <Show when={look() !== 'fill'}>
            <PanelHandles place={place} look={look()} open={open()} panel={panelChrome.panel} />
          </Show>
          <PanelClip look={look()}>
            <PanelNotices />
            <PluginServerCover>
              <Outlet />
            </PluginServerCover>
          </PanelClip>
        </section>
      </PanelFocusTrap>
    </Show>
  )
}
