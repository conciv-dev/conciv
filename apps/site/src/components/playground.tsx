'use client'

import {useState, useSyncExternalStore, type ReactNode} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {cn} from '@/lib/utils'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  playgroundScripts,
  type PlaygroundPage,
  type PlaygroundScriptId,
} from '@/playground/playground-scripts'
import {playgroundSteps, type PlaygroundStep} from '@/playground/script'
import {DemoFrame} from './demo-frame'
import {PlaygroundSpeedButton} from './playground-speed'
import {createPlaygroundRuns, type RunsState} from './playground-runs'
import {PlaygroundStage} from './playground-stage'

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function describeProgress({paused, progress}: RunsState): string {
  if (progress === undefined) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

const STAT_LABEL = 'text-[10px] tracking-[0.08em] text-muted-foreground uppercase'

const STAT_VALUE = 'text-xs tabular-nums'

function readStats(steps: readonly PlaygroundStep[], {progress, seconds}: RunsState) {
  const reached = (index: number) => progress !== undefined && (progress.ended || index <= progress.step)
  const tools = steps.flatMap((step, index) => (step.kind === 'tool' ? [index] : []))
  const current = progress === undefined ? undefined : steps[progress.ended ? steps.length - 1 : progress.step]
  return {
    step: current?.label ?? '—',
    toolsCalled: tools.filter(reached).length,
    tools: tools.length,
    pageChanges: progress?.pageChanges ?? 0,
    time: `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
  }
}

function Stat({label, align, children}: {label: string; align: string; children: ReactNode}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', align)}>
      <span className={STAT_LABEL}>{label}</span>
      {children}
    </div>
  )
}

function PlaygroundStats({stats}: {stats: ReturnType<typeof readStats>}) {
  return (
    <footer className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-3 border-t px-4 py-3 font-mono max-sm:grid-cols-2">
      <Stat label="Step" align="items-start">
        <span className={cn(STAT_VALUE, 'truncate text-primary')}>{stats.step}</span>
      </Stat>
      <Stat label="Tools called" align="items-center max-sm:items-end">
        <span className={STAT_VALUE}>
          <span className="text-(--od-run)">{stats.toolsCalled}</span>{' '}
          <span className="text-muted-foreground">/ {stats.tools}</span>
        </span>
      </Stat>
      <Stat label="Page changes" align="items-center max-sm:items-start">
        <span className={cn(STAT_VALUE, 'text-(--od-pass)')}>{stats.pageChanges}</span>
      </Stat>
      <Stat label="Time" align="items-end">
        <span className={STAT_VALUE}>{stats.time}</span>
      </Stat>
    </footer>
  )
}

function readFrame(script: PlaygroundScriptId, state: RunsState) {
  const {progress} = state
  return {
    status: describeProgress(state),
    done: progress?.ended === true,
    playing: progress !== undefined && !progress.ended && !state.paused,
    started: progress !== undefined,
    counter: progress === undefined ? undefined : {label: 'Turn', current: progress.turn, total: progress.turns},
    stats: readStats(playgroundSteps(playgroundScripts[script]), state),
  }
}

function frameClass(index: number, fading: boolean): string {
  if (index === 0) return cn('z-10', fading && 'opacity-0')
  return fading ? 'opacity-100' : 'opacity-0'
}

export function Playground(props: {page: string; script: string}) {
  const {page, script} = readPlayground(props.page, props.script)
  const [runs] = useState(createPlaygroundRuns)
  const state = useSyncExternalStore(runs.subscribe, runs.read, runs.read)
  const view = readFrame(script, state)
  const title = playgroundScripts[script].title
  return (
    <div className="not-prose my-6 xl:docs-breakout">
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
          <ClientOnly>
            {state.frames.map((frame, index) => (
              <iframe
                key={frame.id}
                ref={runs.frameRef(frame.id)}
                title={title}
                src={`/playground/${page}/${script}`}
                loading="lazy"
                aria-hidden={index > 0 && !state.fading ? true : undefined}
                inert={index > 0}
                onTransitionEnd={index === 0 ? runs.fadeEnded : undefined}
                className={cn(
                  'absolute inset-0 block size-full border-0 transition-opacity duration-500',
                  frameClass(index, state.fading),
                )}
              />
            ))}
          </ClientOnly>
        </PlaygroundStage>
        <PlaygroundStats stats={view.stats} />
      </DemoFrame>
    </div>
  )
}
