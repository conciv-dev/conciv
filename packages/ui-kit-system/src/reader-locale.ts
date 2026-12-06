import {type Accessor, sharedConfig} from 'solid-js'
import {isServer} from 'solid-js/web'
import {createIsMounted} from '@solid-primitives/lifecycle'

const serverLocale = 'en-US'

export function createReaderLocale(): Accessor<string> {
  if (isServer) {
    return () => serverLocale
  }
  if (!sharedConfig.context) {
    return () => navigator.language
  }
  const isMounted = createIsMounted()
  return () => (isMounted() ? navigator.language : serverLocale)
}
