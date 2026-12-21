import {Outlet, createFileRoute} from '@tanstack/solid-router'
import {Show, createMemo, onCleanup, type JSX, type ParentProps} from 'solid-js'
import {useSettings} from '../app/preferences-provider.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {usePanel} from '../lib/panel.js'
import {usePlacement} from '../shell/placement.js'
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
import {useWidgetAddress} from '../lib/navigate.js'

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

export const Route = createFileRoute('/panel')({component: PanelLayout, staticData: {shell: 'panel'}})

function PanelLayout(): JSX.Element {
  const layers = useLayers()
  const panel = usePanel()
  const place = usePlacement()
  const open = Route.useSearch({select: (search) => search.open})
  const docked = useSettings().surface === 'dock'
  const look = (): PanelLook => {
    if (docked) return 'fill'
    return place.sheet() ? 'sheet' : 'float'
  }
  usePanelMotion({open, panel: place.element, morphing: place.morphing})
  const {navigate} = useWidgetAddress('panel-escape')
  const exitSettings = useSettingsExitLink()
  const escape = leaveOnEscape(() => {
    if (!open()) return
    const settings = exitSettings()
    if (settings) return navigate(settings)
    void panel.verbs.close()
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
          ref={(element) => {
            place.frame(element)
            onCleanup(() => place.frame(undefined))
          }}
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
              panel={place.element}
              close={() => void panel.verbs.close()}
            />
          </Show>
          <PanelClip rulers={panelRulers({place, look: look()})} lit={place.size.lit}>
            <EngineUnreachableNotice />
            <PluginServerCover>
              <Outlet />
            </PluginServerCover>
          </PanelClip>
          <PanelBend place={place} panel={place.element} />
        </section>
      </PanelFocusTrap>
    </Show>
  )
}
