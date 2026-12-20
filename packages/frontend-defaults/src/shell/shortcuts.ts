import {useMatchRoute, useRouter, useRouterState} from '@tanstack/solid-router'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import {revealDock, usePlatform} from '../app/platform.js'
import {usePanel} from '../lib/panel-address.js'
import {usePreferences, useSettings} from '../app/preferences-provider.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import type {Placement} from './placement.js'

export function createShellShortcuts(input: {placement: Placement}): void {
  const panel = usePanel()
  const platform = usePlatform()
  const router = useRouter()
  const settings = useSettings()
  const preferences = usePreferences()
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const quickPending = matchRoute({to: '/quick', pending: true})
  const quickSettled = matchRoute({to: '/quick'})
  const onQuick = () => Boolean(routerPending() ? quickPending() : quickSettled())
  const leaveQuick = () => void router.navigate(latestQuickExitOptions(router))
  const switchQuick = () => {
    const revealed = settings.surface === 'dock' && revealDock(platform)
    if (onQuick()) {
      if (!revealed) leaveQuick()
      return
    }
    void router.navigate({to: '/quick', search: {panes: [], focus: 0, from: router.latestLocation.href}})
  }
  createHotkeys(() => [
    ...preferences
      .shortcut('togglePanel')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => void panel.verbs.toggle()})),
    ...(settings.quickTerminal.enabled
      ? preferences.shortcut('quickTerminal').map((binding) => ({hotkey: toRawHotkey(binding), callback: switchQuick}))
      : []),
    ...(input.placement.launcherShown()
      ? preferences.shortcut('toggleMagnetic').map((binding) => ({
          hotkey: toRawHotkey(binding),
          callback: input.placement.toggleMagnetic,
          options: {ignoreInputs: true},
        }))
      : []),
  ])
}
