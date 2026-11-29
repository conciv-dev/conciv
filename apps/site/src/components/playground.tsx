'use client'

import {useState, useSyncExternalStore} from 'react'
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
import {readPlaygroundStats, type StatTone, type StatValue} from '@/playground/stats'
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

const STAT_TONE: Record<StatTone, string> = {
  step: 'truncate text-primary',
  count: 'text-(--od-run)',
  pass: 'text-(--od-pass)',
  plain: '',
}

function Stat({label, value, className}: {label: string; value: StatValue; className?: string}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className={STAT_LABEL}>{label}</span>
      <span className={cn(STAT_VALUE, value.total === undefined && STAT_TONE[value.tone])}>
        {value.total === undefined ? (
          value.text
        ) : (
          <>
            <span className={STAT_TONE[value.tone]}>{value.text}</span>{' '}
            <span className="text-muted-foreground">/ {value.total}</span>
          </>
        )}
      </span>
    </div>
  )
}

function PlaygroundStats({stats}: {stats: ReturnType<typeof readPlaygroundStats>}) {
  if (stats.length === 0) return null
  return (
    <footer className="@container border-t px-4 py-3 font-mono">
      <div className="grid grid-cols-2 gap-3 @sm:grid-cols-4">
        {stats.map((stat, index) => (
          <Stat
            key={stat.label}
            label={stat.label}
            value={stat.value}
            className={index === stats.length - 1 ? 'text-right @sm:text-left' : undefined}
          />
        ))}
      </div>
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
    stats: readPlaygroundStats({script: playgroundScripts[script], progress, seconds: state.seconds}),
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
