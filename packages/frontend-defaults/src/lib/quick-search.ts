import {linkOptions} from '@tanstack/solid-router'
import {isSessionId} from '@conciv/types/chat-types'

type QuickPanes = {panes: string; focus: number}

export function quickPaneIds(search: QuickPanes): string[] {
  return search.panes.split(',').filter(isSessionId)
}

export function quickSearchFor(paneIds: string[], focus: number): QuickPanes {
  return {panes: paneIds.join(','), focus}
}

export function quickExitOptions(from: string | undefined) {
  if (from) return linkOptions({from: '/quick', href: from})
  return linkOptions({from: '/quick', to: '/', search: {open: undefined}})
}
