import {useLocation, useRouter} from '@tanstack/solid-router'
import type {PanelPlace} from '../shell/panel/place.js'
import {createSimpleContext} from './simple-context.js'

export type ShellScreen = 'closed' | 'panel' | 'quick' | 'login' | 'pip'

type ShellState = {screen: () => ShellScreen; open: () => boolean}

export function createShellState(): ShellState {
  const router = useRouter()
  const shell = useLocation({
    select: (location) => {
      const matches = router.matchRoutes(location.pathname, location.search)
      const screen = matches.findLast((match) => match.staticData.shell)?.staticData.shell ?? 'closed'
      return {screen, open: screen === 'panel' && location.search.open === true}
    },
  })
  return {screen: () => shell().screen, open: () => shell().open}
}

type PanelChromeParts = {
  shell: ShellState
  close: () => void
  frame: (element: HTMLElement) => void
  panel: () => HTMLElement | undefined
  widget: () => HTMLElement | undefined
  place: PanelPlace
}

export const {use: usePanelChrome, provider: PanelChromeProvider} = createSimpleContext({
  name: 'PanelChrome',
  gate: false,
  init: (parts: PanelChromeParts) => ({
    close: parts.close,
    frame: parts.frame,
    panel: parts.panel,
    widget: parts.widget,
    place: parts.place,
    screen: parts.shell.screen,
    open: parts.shell.open,
  }),
})
