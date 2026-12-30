import {cn} from 'cn'
import {DemoStats} from './demo-stats'
import {DemoFrame} from './demo-frame'
import {Button} from '@/components/ui/button'
import {INITIAL_PAGE} from '@/playground/script'
import {ClientOnly} from '@tanstack/react-router'
import {PlaygroundPanes} from './playground-panes'
import {PlaygroundStage} from './playground-stage'
import {useState, useSyncExternalStore} from 'react'
import {RotateCcw, SquareTerminal} from 'lucide-react'
import {readPlaygroundStats} from '@/playground/stats'
import {PlaygroundSpeedButton} from './playground-speed'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {createPlaygroundRuns, type RunsState} from './playground-runs'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  type PlaygroundPage,
  type PlaygroundScriptId,
  playgroundScripts,
} from '@/playground/playground-scripts'

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function describeProgress({failure, frame, paused, progress, started}: RunsState): string {
  if (failure !== undefined) return 'Failed'
  if (frame === undefined) return 'Waiting'
  if (!started) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function readFrame(script: PlaygroundScriptId, state: RunsState) {
  const {progress} = state
  return {
    status: describeProgress(state),
    done: progress.ended,
    playing: state.started && !progress.ended && !state.paused,
    started: state.started,
    counter: {label: 'Turn', current: progress.turn, total: progress.turns},
    stats: readPlaygroundStats({script: playgroundScripts[script], progress, seconds: state.seconds}),
  }
}

const PANEL_WAIT = 'flex h-full items-center justify-center font-mono text-[11px] text-muted-foreground'

const PANEL_START = 'Starting the panel…'

function ignoreCount(): void {}

export function Playground(props: {page: string; script: string}) {
  const {page, script} = readPlayground(props.page, props.script)
  const [runs] = useState(() => createPlaygroundRuns(playgroundScripts[script]))
  const state = useSyncExternalStore(runs.subscribe, runs.read, runs.read)
  const view = readFrame(script, state)
  const title = playgroundScripts[script].title
  return (
    <div className="not-prose my-8">
      <DemoFrame
        title={title}
        icon={SquareTerminal}
        status={view.status}
        done={view.done}
        playing={view.playing}
        observe={runs.observe}
        sequence={{paused: state.paused, started: view.started, toggle: runs.toggle, restart: runs.restart}}
        counter={view.counter}
        actions={<PlaygroundSpeedButton speed={state.speed} onSpeed={runs.setSpeed} />}
        className="my-0"
      >
        <PlaygroundStage>
          <div aria-hidden="true" inert className="absolute inset-0">
            <PlaygroundPanes
              page={page}
              script={script}
              app={<App page={INITIAL_PAGE} onCount={ignoreCount} />}
              panel={state.failure === undefined && <p className={PANEL_WAIT}>{PANEL_START}</p>}
            />
          </div>
          <ClientOnly>
            {state.frame !== undefined && (
              // oxlint-disable-next-line react/iframe-missing-sandbox
              <iframe
                key={state.frame.id}
                ref={runs.frameRef(state.frame.id)}
                title={title}
                src={`/playground/${page}/${script}`}
                className={cn(
                  'absolute inset-0 block size-full border-0 transition-opacity duration-300',
                  state.frame.ready ? 'opacity-100' : 'opacity-0',
                )}
              />
            )}
          </ClientOnly>
        </PlaygroundStage>
        {state.failure !== undefined && (
          <div role="alert" className="flex flex-col items-start gap-3 border-t bg-fd-card p-4 text-sm">
            <p className="font-medium text-fd-foreground">
              {state.played ? 'The playground stopped partway through this demo.' : 'The playground did not start.'}
            </p>
            <p className="text-fd-muted-foreground">{state.failure}</p>
            <Button type="button" variant="outline" onClick={runs.retry}>
              <RotateCcw aria-hidden="true" />
              Try again
            </Button>
          </div>
        )}
        <DemoStats stats={view.stats} />
      </DemoFrame>
    </div>
  )
}
