import {Navigate} from '@tanstack/solid-router'
import {Show, type JSX} from 'solid-js'
import {useConnected} from '../app/context.js'
import {Route} from '../routes/index.js'

export function Closed(): JSX.Element {
  const search = Route.useSearch()
  const connected = useConnected()
  return (
    <Show when={search().open === true && connected()}>
      <Navigate to="/panel/latest" search={{open: true}} replace />
    </Show>
  )
}
