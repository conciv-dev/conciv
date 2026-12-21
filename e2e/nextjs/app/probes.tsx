'use client'

import {useSyncExternalStore} from 'react'
import {readPhoneQuery, subscribeToPhoneQuery} from './viewport-probe'
import {readHookAtLoad} from './react-probe'

function subscribeToNothing(): () => void {
  return () => {}
}

function served(): string {
  return 'served'
}

function Plant({name}: {name: string}) {
  return <h2>Featured plant: {name}</h2>
}

export function Probes() {
  const phone = useSyncExternalStore(subscribeToPhoneQuery, readPhoneQuery, served)
  const hook = useSyncExternalStore(subscribeToNothing, readHookAtLoad, served)

  return (
    <section id="center">
      <p>Page media query: {phone}</p>
      <p>React devtools hook at load: {hook}</p>
      <Plant name="Fern" />
    </section>
  )
}
