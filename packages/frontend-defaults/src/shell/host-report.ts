import {createEffect, onCleanup} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {PANEL_TOGGLED_EVENT, type WidgetPanelToggledDetail} from '@conciv/types/event-bus'
import {hostEvents, usePlatform} from '../app/platform.js'
import {useConnected} from '../app/engine-provider.js'
import {usePreferences} from '../app/preferences-provider.js'
import {usePanel, usePanelOpen} from '../lib/panel-address.js'
import {usePlacement} from './placement.js'

export function createHostReport(): void {
  const platform = usePlatform()
  const connected = useConnected()
  const preferences = usePreferences()
  const panelOpen = usePanelOpen()
  const panel = usePanel()
  const placement = usePlacement()
  const events = hostEvents(platform.host)
  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    const fab = panel.fab()
    if (preferences.launcher() !== 'mascot' || (fab && getComputedStyle(fab).visibility === 'hidden')) return null
    const rect = fab?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const report = () => {
    const open = panelOpen()
    events.dispatchEvent(
      new CustomEvent(PANEL_TOGGLED_EVENT, {
        detail: {
          widget: platform.id,
          open,
          connected: connected(),
          mascotRect: open ? null : mascotRect(),
        } satisfies WidgetPanelToggledDetail,
        bubbles: true,
        composed: true,
      }),
    )
  }
  createEffect(() => {
    panelOpen()
    connected()
    placement.launcherShown()
    placement.boxes()
    let lastKey = ''
    let stableFrames = 0
    let frame = 0
    const tick = () => {
      const rect = mascotRect()
      const key = panelOpen() ? 'open' : rect ? [rect.x, rect.y, rect.width, rect.height].join(':') : 'none'
      if (key === lastKey) {
        stableFrames += 1
      }
      if (key !== lastKey) {
        lastKey = key
        stableFrames = 0
        report()
      }
      if (stableFrames < 6) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    onCleanup(() => cancelAnimationFrame(frame))
  })
  makeEventListener(window, 'resize', report)
}
