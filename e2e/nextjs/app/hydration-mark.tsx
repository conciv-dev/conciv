'use client'

import {useSyncExternalStore} from 'react'

if (typeof document !== 'undefined') {
  document.body.append(
    Object.assign(document.createElement('p'), {
      textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
    }),
  )
}

function subscribe(): () => void {
  return () => {}
}

export function HydrationMark() {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  return <p>{hydrated ? 'Page hydrated' : 'Page served'}</p>
}
