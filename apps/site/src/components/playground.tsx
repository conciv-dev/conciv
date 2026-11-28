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
import {playgroundSteps, type PlaygroundProgress, type PlaygroundStep} from '@/playground/script'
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

function countReached(inTurn: readonly {index: number}[], progress: PlaygroundProgress | undefined): number {
  if (progress === undefined) return 0
  if (progress.ended) return inTurn.length
  return inTurn.filter(({index}) => index <= progress.step).length
}

function turnStages(steps: readonly PlaygroundStep[], progress: PlaygroundProgress | undefined) {
  const turn = (progress?.turn ?? 1) - 1
  const inTurn = steps.flatMap((step, index) => (step.turn === turn ? [{step, index}] : []))
  return {
    labels: inTurn.map(({step}) => step.label),
    reached: countReached(inTurn, progress),
  }
}

function readFrame(script: PlaygroundScriptId, state: RunsState) {
  const {progress} = state
  const stages = turnStages(playgroundSteps(playgroundScripts[script]), progress)
  return {
    status: describeProgress(state),
    done: progress?.ended === true,
    started: progress !== undefined,
    counter: progress === undefined ? undefined : {label: 'Turn', current: progress.turn, total: progress.turns},
    stages,
    caption: playgroundScripts[script].caption,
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
        observe={runs.observe}
        sequence={{paused: state.paused, started: view.started, toggle: runs.toggle, restart: runs.restart}}
        counter={view.counter}
        actions={<PlaygroundSpeedButton speed={state.speed} onSpeed={runs.setSpeed} />}
        stages={view.stages.labels}
        stage={view.stages.reached}
        caption={view.caption}
        className="my-0"
      >
        <PlaygroundStage>
          <ClientOnly>
            {state.frames.map((frame, index) => (
              // oxlint-disable-next-line react/iframe-missing-sandbox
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
      </DemoFrame>
    </div>
  )
}
