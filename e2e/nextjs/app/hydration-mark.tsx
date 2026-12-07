'use client'

import {useSyncExternalStore} from 'react'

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
