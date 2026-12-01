import {Suspense, lazy, useState, useSyncExternalStore} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {cn} from 'cn'
import {INITIAL_PAGE, isPlaygroundPage} from '@/demos/demo-host'
import {App} from '@/demos/vite-react/vite-react-page'
import {readRunStats} from '@/demos/run-stats'
import type {DemoProgress, DemoScript} from '@/demos/demo-script'
import {DemoFrame} from './demo-frame'
import {DemoStats} from './demo-stats'
import {PlaygroundPanes} from './playground-panes'
import {createPlaygroundRuns, type RunsState} from './playground-runs'
import {PlaygroundSpeedButton} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

const SimulatedRunView = lazy(() => import('./simulated-run-view'))

const PANEL_WAIT = 'flex h-full items-center justify-center font-mono text-[11px] text-muted-foreground'

function describeProgress({paused, progress, started}: RunsState<DemoProgress>): string {
  if (!started) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function ignoreCount(): void {}

function startFacts(script: DemoScript): DemoProgress {
  return {
    turn: 1,
    turns: script.turns,
    step: undefined,
    tools: 0,
    toolsTotal: script.tools,
    pageChanges: 0,
    ended: false,
  }
}

export function Playground(props: {page: string; script: DemoScript; className?: string}) {
  if (!isPlaygroundPage(props.page)) throw new Error(`no playground page ${props.page}`)
  const {page, script} = props
  const [runs] = useState(() => createPlaygroundRuns(startFacts(script)))
  const state = useSyncExternalStore(runs.subscribe, runs.read, runs.read)
  const {progress, slot} = state
  return (
    <div className={cn('not-prose my-8', props.className)}>
      <DemoFrame
        title={script.title}
        icon={SquareTerminal}
        status={describeProgress(state)}
        done={progress.ended}
        playing={state.started && !progress.ended && !state.paused}
        observe={runs.observe}
        sequence={{paused: state.paused, started: state.started, toggle: runs.toggle, restart: runs.restart}}
        counter={{label: 'Turn', current: progress.turn, total: progress.turns}}
        actions={<PlaygroundSpeedButton speed={state.speed} onSpeed={runs.setSpeed} />}
        stages={script.stages}
        stage={progress.step === undefined ? 0 : script.stages.indexOf(progress.step) + 1}
        className="my-0"
      >
        <PlaygroundStage>
          <div aria-hidden="true" inert className="absolute inset-0">
            <PlaygroundPanes
              page={page}
              notes={script.notes}
              labels={script.labels}
              app={<App page={INITIAL_PAGE} onCount={ignoreCount} />}
              panel={<p className={PANEL_WAIT}>Starting the panel…</p>}
            />
          </div>
          {slot !== undefined && (
            <div
              className={cn(
                'absolute inset-0 transition-opacity duration-300',
                slot.ready ? 'opacity-100' : 'opacity-0',
              )}
            >
              <ClientOnly>
                <Suspense>
                  <SimulatedRunView
                    key={slot.id}
                    page={page}
                    script={script}
                    id={slot.id}
                    onReady={runs.ready}
                    onProgress={runs.progressed}
                  />
                </Suspense>
              </ClientOnly>
            </div>
          )}
        </PlaygroundStage>
        <DemoStats stats={readRunStats(script.stats, progress, state.seconds)} />
      </DemoFrame>
    </div>
  )
}
