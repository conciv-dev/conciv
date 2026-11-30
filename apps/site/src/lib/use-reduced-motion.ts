import {useSyncExternalStore} from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void) {
  const query = matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const readReducedMotion = () => matchMedia(REDUCED_MOTION_QUERY).matches
const readServerReducedMotion = () => false

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, readReducedMotion, readServerReducedMotion)
}
