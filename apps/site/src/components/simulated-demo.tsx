import {useCallback, useId, useRef, useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {ClientOnly} from '@tanstack/react-router'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE} from '@/playground/script'
import type {DemoScript} from '@/demos/demo-script'

const PANE = 'relative h-112 min-w-0 overflow-hidden rounded-lg border bg-card'

const LABEL = 'px-1 pb-1.5 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase'

type Played = 'played'

async function playDemo(
  script: DemoScript,
  host: HTMLElement | null,
  signal: AbortSignal,
  keep: (stop: () => void) => void,
): Promise<Played> {
  if (host === null) throw new Error('the demo has no place to show the widget')
  const {startDemo} = await import('@/demos/start-demo')
  const demo = await startDemo(script, host)
  if (signal.aborted) {
    demo.stop()
    signal.throwIfAborted()
  }
  keep(demo.stop)
  signal.addEventListener('abort', demo.stop, {once: true})
  await demo.finished
  return 'played'
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function DemoPanes({script}: {script: DemoScript}) {
  const id = useId()
  const [count, setCount] = useState(0)
  const widget = useRef<HTMLDivElement | null>(null)
  const stop = useRef<(() => void) | undefined>(undefined)
  const holdWidget = useCallback((node: HTMLDivElement | null) => {
    widget.current = node
    return () => stop.current?.()
  }, [])
  const played = useQuery({
    queryKey: ['simulated-demo', id],
    queryFn: ({signal}) =>
      playDemo(script, widget.current, signal, (stopDemo) => {
        stop.current = stopDemo
      }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  return (
    <div className="grid gap-3 @2xl:grid-cols-2">
      <section aria-label="Demo app">
        <p className={LABEL}>Your app</p>
        <div data-demo-app className={PANE}>
          <App page={{...INITIAL_PAGE, count}} onCount={() => setCount((current) => current + 1)} />
        </div>
      </section>
      <section aria-label="conciv panel">
        <p className={LABEL}>conciv panel</p>
        <div className={PANE}>
          <div ref={holdWidget} className="absolute inset-0" />
          {played.isError && (
            <p role="alert" className="absolute inset-x-3 bottom-3 rounded-md border bg-background p-3 text-sm">
              The demo stopped: {describeFailure(played.error)}
            </p>
          )}
        </div>
      </section>
    </div>
  )
}

export function SimulatedDemo({script}: {script: DemoScript}) {
  return (
    <figure className="not-prose my-8 @container" aria-label={script.title}>
      <ClientOnly>
        <DemoPanes script={script} />
      </ClientOnly>
    </figure>
  )
}
