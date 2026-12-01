import {useCallback, useState} from 'react'
import {ConcivWidget} from '@conciv/react'
import {playgroundScripts, type PlaygroundPage, type PlaygroundScriptId} from '@/playground/playground-scripts'
import {createPlaygroundRun, type PlaygroundRun} from '@/playground/engine/playground-run'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE, type PageState, type PlaygroundProgress} from '@/playground/script'
import {PlaygroundPanes} from './playground-panes'
import type {RunControls} from './playground-runs'

type RunProps = {
  readonly page: PlaygroundPage
  readonly script: PlaygroundScriptId
  readonly id: number
  readonly onReady: (id: number, controls: RunControls) => void
  readonly onProgress: (id: number, progress: PlaygroundProgress) => void
}

export default function PlaygroundRunView({page, script, id, onReady, onProgress}: RunProps) {
  const [shown, setShown] = useState<PageState>(INITIAL_PAGE)
  const [run, setRun] = useState<PlaygroundRun | undefined>(undefined)
  const count = useCallback(() => setShown((current) => ({...current, count: current.count + 1})), [])
  const start = useCallback(
    (host: HTMLDivElement | null) => {
      if (host === null) return
      const started = createPlaygroundRun({
        script,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        page: () => host,
        editPage: (edit) => setShown((current) => ({...current, ...edit})),
        onProgress: (progress) => onProgress(id, progress),
      })
      setRun(started)
      started.ready
        .then(() => onReady(id, started))
        .catch((error: unknown) => console.error('[playground] the demo did not start', error))
      return () => started.stop()
    },
    [script, id, onReady, onProgress],
  )
  return (
    <div ref={start} className="absolute inset-0">
      <PlaygroundPanes
        page={page}
        notes={playgroundScripts[script].notes}
        labels={playgroundScripts[script].labels}
        app={<App page={shown} onCount={count} />}
        panel={
          run !== undefined && (
            <div className="absolute inset-0 grid">
              <ConcivWidget engine={run.engine} plugins={run.plugins} settings={run.settings} />
            </div>
          )
        }
      />
    </div>
  )
}
