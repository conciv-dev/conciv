import {Suspense, lazy, useState, useSyncExternalStore, type ReactNode} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {cn} from 'cn'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  playgroundScripts,
  type PlaygroundPage,
  type PlaygroundScriptId,
} from '@/playground/playground-scripts'
import {INITIAL_PAGE, playgroundSteps, startProgress, type PlaygroundLabels} from '@/playground/script'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {readPlaygroundStats, readRunStats} from '@/playground/stats'
import type {DemoProgress, DemoScript} from '@/demos/demo-script'
import {DemoFrame} from './demo-frame'
import {DemoStats, type DemoStat} from './demo-stats'
import {PlaygroundPanes} from './playground-panes'
import {createPlaygroundRuns, type RunsState} from './playground-runs'
import {PlaygroundSpeedButton} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

const PlaygroundRunView = lazy(() => import('./playground-run-view'))

const SimulatedRunView = lazy(() => import('./simulated-run-view'))

const PANEL_WAIT = 'flex h-full items-center justify-center font-mono text-[11px] text-muted-foreground'

type Runs<Progress extends {readonly ended: boolean}> = ReturnType<typeof createPlaygroundRuns<Progress>>

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function describeProgress({paused, progress, started}: RunsState<{readonly ended: boolean}>): string {
  if (!started) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function ignoreCount(): void {}

function useRuns<Progress extends {readonly ended: boolean}>(startValues: Progress) {
  const [runs] = useState(() => createPlaygroundRuns(startValues))
  const state = useSyncExternalStore(runs.subscribe, runs.read, runs.read)
  return {runs, state}
}

type FrameProps<Progress extends {readonly ended: boolean}> = {
  readonly title: string
  readonly page: PlaygroundPage
  readonly notes: {readonly app: string; readonly panel: string}
  readonly labels: PlaygroundLabels | undefined
  readonly runs: Runs<Progress>
  readonly state: RunsState<Progress>
  readonly turn: {readonly current: number; readonly total: number}
  readonly stats: readonly DemoStat[]
  readonly stages: readonly string[]
  readonly stage: number
  readonly className: string | undefined
  readonly children: ReactNode
}

function PlaygroundFrame<Progress extends {readonly ended: boolean}>({
  title,
  page,
  notes,
  labels,
  runs,
  state,
  turn,
  stats,
  stages,
  stage,
  className,
  children,
}: FrameProps<Progress>) {
  return (
    <div className={cn('not-prose my-8', className)}>
      <DemoFrame
        title={title}
        icon={SquareTerminal}
        status={describeProgress(state)}
        done={state.progress.ended}
        playing={state.started && !state.progress.ended && !state.paused}
        observe={runs.observe}
        sequence={{paused: state.paused, started: state.started, toggle: runs.toggle, restart: runs.restart}}
        counter={{label: 'Turn', current: turn.current, total: turn.total}}
        actions={<PlaygroundSpeedButton speed={state.speed} onSpeed={runs.setSpeed} />}
        stages={stages}
        stage={stage}
        className="my-0"
      >
        <PlaygroundStage>
          <div aria-hidden="true" inert className="absolute inset-0">
            <PlaygroundPanes
              page={page}
              notes={notes}
              labels={labels}
              app={<App page={INITIAL_PAGE} onCount={ignoreCount} />}
              panel={<p className={PANEL_WAIT}>Starting the panel…</p>}
            />
          </div>
          {state.slot !== undefined && (
            <div
              className={cn(
                'absolute inset-0 transition-opacity duration-300',
                state.slot.ready ? 'opacity-100' : 'opacity-0',
              )}
            >
              <Suspense>{children}</Suspense>
            </div>
          )}
        </PlaygroundStage>
        <DemoStats stats={stats} />
      </DemoFrame>
    </div>
  )
}

function ScriptedPlayground(props: {page: string; script: string; className?: string}) {
  const {page, script} = readPlayground(props.page, props.script)
  const shown = playgroundScripts[script]
  const {runs, state} = useRuns(startProgress(shown))
  const slot = state.slot?.id
  return (
    <PlaygroundFrame
      title={shown.title}
      page={page}
      notes={shown.notes}
      labels={shown.labels}
      runs={runs}
      state={state}
      turn={{current: state.progress.turn, total: state.progress.turns}}
      stats={readPlaygroundStats({script: shown, progress: state.progress, seconds: state.seconds})}
      stages={playgroundSteps(shown).map((step) => step.label)}
      stage={state.progress.step + 1}
      className={props.className}
    >
      <ClientOnly>
        {slot !== undefined && (
          <PlaygroundRunView
            key={slot}
            page={page}
            script={script}
            id={slot}
            onReady={runs.ready}
            onProgress={runs.progressed}
          />
        )}
      </ClientOnly>
    </PlaygroundFrame>
  )
}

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

function SimulatedPlayground(props: {page: string; script: DemoScript; className?: string}) {
  if (!isPlaygroundPage(props.page)) throw new Error(`no playground page ${props.page}`)
  const {page, script} = props
  const {runs, state} = useRuns(startFacts(script))
  const {progress} = state
  const slot = state.slot?.id
  return (
    <PlaygroundFrame
      title={script.title}
      page={page}
      notes={script.notes}
      labels={script.labels}
      runs={runs}
      state={state}
      turn={{current: progress.turn, total: progress.turns}}
      stats={readRunStats(script.stats, progress, state.seconds)}
      stages={script.stages}
      stage={progress.step === undefined ? 0 : script.stages.indexOf(progress.step) + 1}
      className={props.className}
    >
      <ClientOnly>
        {slot !== undefined && (
          <SimulatedRunView
            key={slot}
            page={page}
            script={script}
            id={slot}
            onReady={runs.ready}
            onProgress={runs.progressed}
          />
        )}
      </ClientOnly>
    </PlaygroundFrame>
  )
}

export function Playground(props: {page: string; script: string | DemoScript; className?: string}) {
  const {script} = props
  if (typeof script === 'string')
    return <ScriptedPlayground page={props.page} script={script} className={props.className} />
  return <SimulatedPlayground page={props.page} script={script} className={props.className} />
}
