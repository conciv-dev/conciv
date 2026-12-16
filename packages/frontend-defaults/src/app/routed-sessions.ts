import {createMemo} from 'solid-js'
import {isEqual} from 'es-toolkit'
import {useParams, useSearch} from '@tanstack/solid-router'

export function useRoutedSessions() {
  const params = useParams({strict: false})
  const search = useSearch({strict: false})

  return createMemo(
    () => {
      const id = params().sessionId

      if (id !== undefined) return {shown: [id], routed: id, view: params().view, quick: false}
      const shown: string[] | undefined = search().panes

      if (shown === undefined) return {shown: [], routed: undefined, view: undefined, quick: false}

      return {shown, routed: shown[Math.min(search().focus ?? 0, shown.length - 1)], view: undefined, quick: true}
    },
    undefined,
    {equals: isEqual},
  )
}
