import {useCallback, useState} from 'react'
import {useMutation} from '@tanstack/react-query'
import type {PlaygroundPage} from '@/playground/playground-scripts'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE} from '@/playground/script'
import type {DemoProgress, DemoScript} from '@/demos/demo-script'
import {PlaygroundPanes} from './playground-panes'
import type {RunControls} from './playground-runs'

type RunProps = {
  readonly page: PlaygroundPage
  readonly script: DemoScript
  readonly id: number
  readonly onReady: (id: number, controls: RunControls) => void
  readonly onProgress: (id: number, progress: DemoProgress) => void
}

type Playing = {
  readonly props: RunProps
  readonly host: HTMLElement
  readonly signal: AbortSignal
}

async function playDemo({props, host, signal}: Playing): Promise<void> {
  const {startDemo} = await import('@/demos/start-demo')
  const demo = await startDemo({
    script: props.script,
    host,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    signal,
    onProgress: (progress) => props.onProgress(props.id, progress),
  })
  props.onReady(props.id, demo)
  await demo.finished
}

export default function SimulatedRunView(props: RunProps) {
  const [count, setCount] = useState(INITIAL_PAGE.count)
  const played = useMutation({mutationFn: playDemo})
  const {mutate} = played
  const {page, script, id, onReady, onProgress} = props
  const start = useCallback(
    (host: HTMLDivElement | null) => {
      if (host === null) return
      const leaving = new AbortController()
      mutate({props: {page, script, id, onReady, onProgress}, host, signal: leaving.signal})
      return () => leaving.abort()
    },
    [mutate, page, script, id, onReady, onProgress],
  )
  return (
    <div className="absolute inset-0">
      <PlaygroundPanes
        page={page}
        notes={script.notes}
        labels={script.labels}
        app={
          <div data-demo-app className="contents">
            <App page={{...INITIAL_PAGE, count}} onCount={() => setCount((current) => current + 1)} />
          </div>
        }
        panel={
          <>
            <div ref={start} className="absolute inset-0 grid" />
            {played.isError && (
              <p role="alert" className="absolute inset-x-3 bottom-3 rounded-md border bg-background p-3 text-sm">
                The demo stopped: {played.error.message}
              </p>
            )}
          </>
        }
      />
    </div>
  )
}
