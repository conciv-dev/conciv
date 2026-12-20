import {useMatchRoute, useRouter, useRouterState} from '@tanstack/solid-router'
import {createHotkeys} from '@tanstack/solid-hotkeys'
import type {PanelDefinition} from '@conciv/protocol/widget'
import {usePreferences, useSettings} from '../app/preferences-provider.js'
import {toRawHotkey} from '../lib/hotkey.js'
import {latestQuickExitOptions} from '../lib/quick-search.js'
import type {Placement} from './placement.js'

export function createShellShortcuts(input: {
  verbs: PanelDefinition
  placement: Placement
  revealDock: () => boolean
}): void {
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
    const revealed = settings.surface === 'dock' && input.revealDock()
    if (onQuick()) {
      if (!revealed) leaveQuick()
      return
    }
    void router.navigate({to: '/quick', search: {panes: [], focus: 0, from: router.latestLocation.href}})
  }
  createHotkeys(() => [
    ...preferences
      .shortcut('togglePanel')
      .map((binding) => ({hotkey: toRawHotkey(binding), callback: () => void input.verbs.toggle()})),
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
