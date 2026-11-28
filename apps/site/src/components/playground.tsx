'use client'

import {useCallback, useRef, useState, type CSSProperties} from 'react'
import {Play, SquareTerminal} from 'lucide-react'
import {useSound} from '@/lib/sounds'
import {cn} from '@/lib/utils'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  playgroundScripts,
  type PlaygroundPage,
  type PlaygroundScriptId,
} from '@/playground/playground-scripts'
import {playgroundSteps, type PlaygroundProgress, type PlaygroundStep} from '@/playground/script'
import {playgroundCommand, type PlaygroundSpeed} from '@/playground/shell-api'
import {Button} from './ui/button'
import {DemoFrame} from './demo-frame'
import {PlaygroundSpeedSlider} from './playground-speed'
import {followPlayground} from './follow-playground'
import {startInView} from '@/lib/use-timed-sequence'
import {PanelStill} from './playground-still'

const FRAME_HEIGHT = 750

const BAR_HEIGHT = 40

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function PlayButton({onPlay, className}: {onPlay: () => void; className?: string}) {
  const sound = useSound('iidx')
  return (
    <Button
      type="button"
      size="lg"
      className={cn('h-11 gap-2 px-5 text-base', className)}
      onPointerDown={sound}
      onClick={onPlay}
    >
      <Play className="size-4.5 fill-current" aria-hidden="true" />
      Play
    </Button>
  )
}

function Still(props: {
  script: PlaygroundScriptId
  title: string
  height: number
  poster: boolean
  onPlay: () => void
}) {
  const frameHeight: CSSProperties & Record<'--frame-height', string> = {'--frame-height': `${props.height}px`}
  return (
    <div
      className="relative flex flex-col gap-4 bg-fd-background p-4 @md:h-(--frame-height) @md:flex-row @md:items-stretch @md:gap-6 @md:pt-9 @md:pr-5 @md:pb-21 @md:pl-8"
      style={frameHeight}
    >
      <div
        className={cn('flex flex-col gap-2 @md:flex-1 @md:justify-center @md:gap-4', props.poster && '@md:invisible')}
      >
        <p className="text-sm text-fd-muted-foreground">
          A scripted session in the real panel. It plays in your browser, with no server.
        </p>
        <PlayButton onPlay={props.onPlay} className="self-start" />
      </div>
      <PanelStill
        script={props.script}
        className={cn('@md:w-125 @md:max-w-[65%] @md:shrink-0', props.poster && '@md:opacity-60 @md:blur-[2px]')}
      />
      {props.poster ? (
        <div className="absolute inset-0 hidden flex-col items-center justify-center gap-4 @md:flex">
          <p className="rounded-lg bg-fd-background/80 px-3 py-1 text-2xl font-semibold text-fd-foreground">
            {props.title}
          </p>
          <PlayButton onPlay={props.onPlay} className="shadow-lg" />
        </div>
      ) : null}
    </div>
  )
}

type PlaygroundState = {
  readonly live: boolean
  readonly paused: boolean
  readonly progress: PlaygroundProgress | undefined
}

function describeProgress({live, paused, progress}: PlaygroundState): string {
  if (!live || progress === undefined) return 'Starting'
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
    prompt: inTurn[0]?.step.detail ?? '',
  }
}

function readFrame(script: PlaygroundScriptId, state: PlaygroundState) {
  const progress = state.live ? state.progress : undefined
  const stages = turnStages(playgroundSteps(playgroundScripts[script]), progress)
  return {
    status: describeProgress(state),
    done: progress?.ended === true,
    started: progress !== undefined && !progress.ended,
    counter: progress === undefined ? undefined : {label: 'turn', current: progress.turn, total: progress.turns},
    stages,
    caption: stages.prompt === '' ? undefined : `“${stages.prompt}”`,
  }
}

export function Playground(props: {page: string; script: string; caption?: string; look?: 'frame' | 'poster'}) {
  const {page, script} = readPlayground(props.page, props.script)
  const [chosen, setChosen] = useState<'play' | 'stop' | undefined>(undefined)
  const [run, setRun] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState<PlaygroundProgress | undefined>(undefined)
  const [speed, setSpeed] = useState<PlaygroundSpeed>(1)
  const frame = useRef<HTMLIFrameElement | null>(null)
  const chosenSpeed = useRef<PlaygroundSpeed>(1)
  const live = chosen === 'play'
  const view = readFrame(script, {live, paused, progress})
  const reset = (): void => {
    setPaused(false)
    setProgress(undefined)
  }
  const play = (): void => {
    reset()
    setChosen('play')
    setRun((current) => current + 1)
  }
  const observe = useCallback(
    (element: HTMLElement | null) => {
      if (element === null) return
      return startInView(element, () => setChosen((current) => current ?? 'play'))
    },
    [setChosen],
  )
  const claim = useCallback(
    (element: HTMLIFrameElement | null) => {
      if (element === null) return
      frame.current = element
      const stop = followPlayground(element, {
        speed: () => chosenSpeed.current,
        onProgress: setProgress,
        onLoop: () => {
          setPaused(false)
          setProgress(undefined)
          setRun((current) => current + 1)
        },
      })
      return () => {
        stop()
        frame.current = null
      }
    },
    [setPaused, setProgress, setRun],
  )
  const send = (instruction: Parameters<typeof playgroundCommand>[0]): void => {
    frame.current?.contentWindow?.postMessage(playgroundCommand(instruction), location.origin)
  }
  const toggle = (): void => {
    send({command: paused ? 'resume' : 'hold'})
    setPaused(!paused)
  }
  const changeSpeed = (next: PlaygroundSpeed): void => {
    chosenSpeed.current = next
    setSpeed(next)
    send({command: 'speed', speed: next})
  }
  const title = playgroundScripts[script].title
  return (
    <div className="@container not-prose my-6 flex flex-col gap-2 xl:docs-breakout">
      <DemoFrame
        title={title}
        icon={SquareTerminal}
        status={view.status}
        done={view.done}
        observe={observe}
        sequence={{paused, started: view.started, toggle, restart: play}}
        counter={view.counter}
        actions={<PlaygroundSpeedSlider speed={speed} onSpeed={changeSpeed} />}
        stages={view.stages.labels}
        stage={view.stages.reached}
        caption={view.caption}
        className="my-0"
      >
        {live ? (
          <iframe
            key={run}
            ref={claim}
            title={title}
            src={`/playground/${page}/${script}`}
            className="block w-full border-0"
            style={{height: FRAME_HEIGHT - BAR_HEIGHT}}
          />
        ) : (
          <Still
            script={script}
            title={title}
            height={FRAME_HEIGHT - BAR_HEIGHT}
            poster={props.look === 'poster'}
            onPlay={play}
          />
        )}
      </DemoFrame>
      {props.caption === undefined ? null : <p className="text-sm text-muted-foreground">{props.caption}</p>}
    </div>
  )
}
