import {Match, Suspense, Switch, type JSX} from 'solid-js'
import {useQuery, type UseQueryResult} from '@conciv/client'
import {RecorderErrorNotice} from './notices.js'
import {Style, minDelay, usePlugin} from '@conciv/frontend-plugin-api'
import {loadPlayerKit, type PlayerKit} from './player.js'

export function usePlayerKit(): UseQueryResult<PlayerKit> {
  const ctx = usePlugin()
  return useQuery(() => ({
    queryKey: ['plugin', 'recorder', 'player-kit'],
    queryFn: () =>
      minDelay(loadPlayerKit()).then((kit) => {
        ctx.add(Style, kit.css)
        return kit
      }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  }))
}

export function PlayerKitSwitch(props: {
  kit: UseQueryResult<PlayerKit>
  children: (kit: PlayerKit) => JSX.Element
}): JSX.Element {
  const ctx = usePlugin()
  return (
    <Suspense fallback={<ctx.ui.Loading title="Loading player…" />}>
      <Switch>
        <Match when={props.kit.isError}>
          <RecorderErrorNotice retry={() => location.reload()} text="Could not load the player." />
        </Match>
        <Match keyed when={props.kit.data}>
          {(kit) => props.children(kit)}
        </Match>
      </Switch>
    </Suspense>
  )
}
