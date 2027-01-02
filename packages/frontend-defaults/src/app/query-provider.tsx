import {usePlatform} from './platform.js'
import {type JSX, onCleanup, type ParentProps} from 'solid-js'
import {QueryClient, QueryClientProvider} from '@conciv/client/solid'

export function QueryProvider(props: ParentProps): JSX.Element {
  const retryDelay = usePlatform().timings?.queryRetryDelayMs
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        refetchOnWindowFocus: 'always',
        ...(retryDelay === undefined ? {} : {retryDelay}),
      },
    },
  })
  onCleanup(
    () =>
      void client.cancelQueries(undefined, {silent: true}).then(() => {
        for (const mutation of client.getMutationCache().getAll()) mutation.destroy()
        client.clear()
      }),
  )
  return <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
}
