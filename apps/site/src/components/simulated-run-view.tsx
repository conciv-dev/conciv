import {useCallback, useId, useRef, useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import type {PlaygroundPage} from '@/playground/playground-scripts'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE} from '@/playground/script'
import type {DemoProgress, DemoScript} from '@/demos/demo-script'
import type {StartedDemo} from '@/demos/start-demo'
import {PlaygroundPanes} from './playground-panes'
import type {PlaygroundSpeed} from './playground-speed'

type RunProps = {
  readonly page: PlaygroundPage
  readonly script: DemoScript
  readonly speed: () => PlaygroundSpeed
  readonly onRun: (run: StartedDemo | undefined) => void
  readonly onProgress: (progress: DemoProgress) => void
  readonly onSecond: () => void
}

type Played = 'played'

type Playing = {
  readonly props: RunProps
  readonly host: HTMLElement | null
  readonly signal: AbortSignal
  readonly keep: (demo: StartedDemo) => void
}

async function playDemo({props, host, signal, keep}: Playing): Promise<Played> {
  if (host === null) throw new Error('the demo has no place to show the widget')
  const {startDemo} = await import('@/demos/start-demo')
  const demo = await startDemo({
    script: props.script,
    host,
    speed: props.speed(),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    onProgress: props.onProgress,
    onSecond: props.onSecond,
  })
  if (signal.aborted) {
    demo.stop()
    signal.throwIfAborted()
  }
  keep(demo)
  signal.addEventListener('abort', demo.stop, {once: true})
  await demo.finished
  return 'played'
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default function SimulatedRunView(props: RunProps) {
  const id = useId()
  const [count, setCount] = useState(INITIAL_PAGE.count)
  const host = useRef<HTMLDivElement | null>(null)
  const running = useRef<StartedDemo | undefined>(undefined)
  const {onRun} = props
  const holdHost = useCallback(
    (node: HTMLDivElement | null) => {
      host.current = node
      return () => {
        running.current?.stop()
        running.current = undefined
        onRun(undefined)
      }
    },
    [onRun],
  )
  const played = useQuery({
    queryKey: ['simulated-playground', id],
    queryFn: ({signal}) =>
      playDemo({
        props,
        host: host.current,
        signal,
        keep: (demo) => {
          running.current = demo
          onRun(demo)
        },
      }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return (
    <div className="absolute inset-0">
      <PlaygroundPanes
        page={props.page}
        notes={props.script.notes}
        labels={props.script.labels}
        app={
          <div data-demo-app className="contents">
            <App page={{...INITIAL_PAGE, count}} onCount={() => setCount((current) => current + 1)} />
          </div>
        }
        panel={
          <>
            <div ref={holdHost} className="absolute inset-0 grid" />
            {played.isError && (
              <p role="alert" className="absolute inset-x-3 bottom-3 rounded-md border bg-background p-3 text-sm">
                The demo stopped: {describeFailure(played.error)}
              </p>
            )}
          </>
        }
      />
    </div>
  )
}
