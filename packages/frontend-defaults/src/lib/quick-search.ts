import {linkOptions} from '@tanstack/solid-router'

export function quickSearchFor(paneIds: string[], focus: number): {panes: string[]; focus: number} {
  return {panes: paneIds, focus}
}

export function quickExitOptions(from: string | undefined) {
  if (from) return linkOptions({from: '/quick', href: from})
  return linkOptions({from: '/quick', to: '/', search: {open: undefined}})
}
