import {usePanel} from '../lib/panel.js'
import {usePlacement} from './placement.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {useRouter} from '@tanstack/solid-router'
import {useWidgetAddress} from '../lib/navigate.js'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {revealDock, usePlatform} from '../app/platform.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import {usePreferences, useSettings} from '../app/preferences-provider.js'

export function createShellShortcuts(): void {
  const panel = usePanel()
  const placement = usePlacement()
  const platform = usePlatform()
  const router = useRouter()
  const {navigate} = useWidgetAddress('shortcuts')
  const settings = useSettings()
  const preferences = usePreferences()
  const onQuick = () => router.latestLocation.pathname === '/quick'
  const leaveQuick = () => navigate(latestQuickExitOptions(router))
  const switchQuick = () => {
    const revealed = settings.surface === 'dock' && revealDock(platform)
    if (onQuick()) {
      if (!revealed) leaveQuick()
      return
    }
    navigate({to: '/quick', search: {panes: [], focus: 0, open: false, from: router.latestLocation.href}})
  }
  createHotkeys(() => [
    ...preferences
      .shortcut('togglePanel')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => void panel.verbs.toggle()})),
    ...(settings.quickTerminal.enabled
      ? preferences.shortcut('quickTerminal').map((binding) => ({hotkey: toRawHotkey(binding), callback: switchQuick}))
      : []),
    ...(placement.launcherShown()
      ? preferences.shortcut('toggleMagnetic').map((binding) => ({
          hotkey: toRawHotkey(binding),
          callback: placement.toggleMagnetic,
          options: {ignoreInputs: true},
        }))
      : []),
  ])
}
