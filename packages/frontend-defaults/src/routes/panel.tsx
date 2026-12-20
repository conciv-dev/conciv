import {Outlet, createFileRoute, useRouter} from '@tanstack/solid-router'
import {Show, createMemo, type JSX, type ParentProps} from 'solid-js'
import {useSettings} from '../app/preferences-provider.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {usePanelChrome} from '../app/panel-chrome.js'
import {shellScreen} from '../lib/shell-screen.js'
import {leaveOnEscape} from '../lib/escape.js'
import {useSettingsExitLink} from '../lib/view-link.js'
import {Contribution} from '@internal/frontend-app-api/plugin/render'
import {usePluginServers} from '@internal/frontend-app-api/plugin/servers'
import {PanelFocusTrap} from '../shell/panel-focus-trap.js'
import {EngineUnreachableNotice} from '../shell/engine-notice.js'
import {usePanelMotion} from '../shell/panel-motion.js'
import {
  PanelBend,
  PanelClip,
  PanelHandles,
  panelClass,
  panelRulers,
  panelStyle,
  type PanelLook,
} from '../shell/panel/place.js'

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

export const Route = createFileRoute('/panel')({beforeLoad: () => shellScreen('panel'), component: PanelLayout})

function PanelLayout(): JSX.Element {
  const layers = useLayers()
  const panelChrome = usePanelChrome()
  const place = panelChrome.place
  const open = Route.useSearch({select: (search) => search.open ?? false})
  const docked = useSettings().surface === 'dock'
  const look = (): PanelLook => {
    if (docked) return 'fill'
    return place.sheet() ? 'sheet' : 'float'
  }
  usePanelMotion({open, panel: panelChrome.panel, morphing: place.morphing})
  const router = useRouter()
  const exitSettings = useSettingsExitLink()
  const escape = leaveOnEscape(() => {
    if (!open()) return
    const settings = exitSettings()
    if (settings) return void router.navigate(settings)
    panelChrome.close()
  })

  const mounted = createMemo((was: boolean) => was || open(), false)

  return (
    <Show when={mounted()}>
      <PanelFocusTrap open={open()} docked={docked}>
        <section
          class={panelClass({look: look(), open: open(), docked: place.dock.drawer()})}
          data-conciv-panel
          onKeyDown={escape}
          data-conciv-suppressed={layers.anyHiding() ? '' : undefined}
          inert={layers.anyHiding()}
          aria-hidden={layers.anyHiding() || undefined}
          style={panelStyle({place, look: look()})}
          ref={panelChrome.frame}
          role="dialog"
          tabindex={-1}
          aria-label="conciv chat agent"
          id="conciv-chat-panel"
        >
          <Show when={look() !== 'fill'}>
            <PanelHandles
              place={place}
              look={look()}
              open={open()}
              panel={panelChrome.panel}
              close={panelChrome.close}
            />
          </Show>
          <PanelClip rulers={panelRulers({place, look: look()})} lit={place.size.lit}>
            <EngineUnreachableNotice />
            <PluginServerCover>
              <Outlet />
            </PluginServerCover>
          </PanelClip>
          <PanelBend place={place} panel={panelChrome.panel} />
        </section>
      </PanelFocusTrap>
    </Show>
  )
}
