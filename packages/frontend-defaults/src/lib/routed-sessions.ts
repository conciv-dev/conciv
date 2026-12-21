import {useMatch, useParams} from '@tanstack/solid-router'
import {createMemo} from 'solid-js'

export function useRoutedSessions() {
  const params = useParams({strict: false})
  const terminal = useMatch({
    from: '/quick',
    shouldThrow: false,
    select: (match): {panes: string[]; focus: number} => ({
      panes: match.context.panes ?? match.search.panes,
      focus: match.search.focus,
    }),
  })

  return createMemo(() => {
    const id = params().sessionId

    if (id !== undefined) return {shown: [id], routed: id, view: params().view, quick: false}
    const quick = terminal()

    if (quick === undefined) return {shown: [], routed: undefined, view: undefined, quick: false}

    const shown = quick.panes

    return {shown, routed: shown[Math.min(quick.focus, Math.max(0, shown.length - 1))], view: undefined, quick: true}
  })
}
