import {Suspense, lazy, useCallback, useRef, useState, type ReactNode} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {useInView} from 'motion/react'
import {cn} from 'cn'
import {
  isPlaygroundPage,
  isPlaygroundScriptId,
  playgroundScripts,
  type PlaygroundPage,
  type PlaygroundScriptId,
} from '@/playground/playground-scripts'
import {playgroundSteps, startProgress, type PlaygroundProgress} from '@/playground/script'
import {readPlaygroundStats, readRunStats} from '@/playground/stats'
import type {DemoProgress, DemoScript} from '@/demos/demo-script'
import {DemoFrame} from './demo-frame'
import {DemoStats, type DemoStat} from './demo-stats'
import {PlaygroundSpeedButton, type PlaygroundSpeed} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

const PlaygroundRunView = lazy(() => import('./playground-run-view'))

const SimulatedRunView = lazy(() => import('./simulated-run-view'))

type Controls = {
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: PlaygroundSpeed) => void
}

type Ended = {readonly ended: boolean}

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function describeProgress(paused: boolean, started: boolean, progress: Ended): string {
  if (!started) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function readView(
  script: PlaygroundScriptId,
  paused: boolean,
  progress: PlaygroundProgress | undefined,
  seconds: number,
) {
  const shown = progress ?? startProgress(playgroundScripts[script])
  const started = progress !== undefined
  return {
    shown,
    started,
    status: describeProgress(paused, started, shown),
    playing: started && !shown.ended && !paused,
    stats: readPlaygroundStats({script: playgroundScripts[script], progress: shown, seconds}),
  }
}

function usePlayback<Progress extends Ended>() {
  const latestSpeed = useRef<PlaygroundSpeed>(1)
  const counting = useRef(true)
  const [speed, setSpeed] = useState<PlaygroundSpeed>(1)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState<Progress | undefined>(undefined)
  const [seconds, setSeconds] = useState(0)
  const [run, setRun] = useState<Controls | undefined>(undefined)
  const [generation, setGeneration] = useState(0)
  const readSpeed = useCallback(() => latestSpeed.current, [])
  const follow = useCallback(
    (next: Controls | undefined) => {
      setRun(next)
      counting.current = true
      setPaused(false)
      setProgress(undefined)
      setSeconds(0)
    },
    [setRun, setPaused, setProgress, setSeconds],
  )
  const tick = useCallback(() => {
    if (counting.current) setSeconds((current) => current + 1)
  }, [setSeconds])
  const report = useCallback(
    (next: Progress) => {
      counting.current = !next.ended
      setProgress(next)
    },
    [setProgress],
  )
  const toggle = () => {
    if (paused) run?.resume()
    else run?.hold()
    counting.current = paused
    setPaused(!paused)
  }
  const changeSpeed = (next: PlaygroundSpeed) => {
    latestSpeed.current = next
    setSpeed(next)
    run?.setSpeed(next)
  }
  return {
    speed,
    paused,
    progress,
    seconds,
    generation,
    readSpeed,
    follow,
    tick,
    report,
    toggle,
    changeSpeed,
    restart: () => setGeneration((current) => current + 1),
  }
}

function useFrameInView() {
  const frame = useRef<HTMLElement | null>(null)
  const inView = useInView(frame, {amount: 0.25})
  const observe = useCallback((element: HTMLElement | null): undefined => {
    frame.current = element
    return undefined
  }, [])
  return {inView, observe}
}

type FrameProps = {
  readonly title: string
  readonly status: string
  readonly done: boolean
  readonly playing: boolean
  readonly started: boolean
  readonly turn: {readonly current: number; readonly total: number}
  readonly stats: readonly DemoStat[]
  readonly stages: readonly string[]
  readonly stage: number
  readonly caption: string | undefined
  readonly playback: Pick<ReturnType<typeof usePlayback>, 'paused' | 'toggle' | 'restart' | 'speed' | 'changeSpeed'>
  readonly className?: string
  readonly observe: (element: HTMLElement | null) => undefined
  readonly children: ReactNode
}

function PlaygroundFrame({
  title,
  status,
  done,
  playing,
  started,
  turn,
  stats,
  stages,
  stage,
  caption,
  playback,
  className,
  observe,
  children,
}: FrameProps) {
  return (
    <div className={cn('not-prose my-8', className)}>
      <DemoFrame
        title={title}
        icon={SquareTerminal}
        status={status}
        done={done}
        playing={playing}
        observe={observe}
        sequence={{
          paused: playback.paused,
          started,
          toggle: playback.toggle,
          restart: playback.restart,
        }}
        counter={{label: 'Turn', current: turn.current, total: turn.total}}
        actions={<PlaygroundSpeedButton speed={playback.speed} onSpeed={playback.changeSpeed} />}
        stages={stages}
        stage={stage}
        caption={caption}
        className="my-0"
      >
        <PlaygroundStage>{children}</PlaygroundStage>
        <DemoStats stats={stats} />
      </DemoFrame>
    </div>
  )
}

function ScriptedPlayground(props: {page: string; script: string; className?: string}) {
  const {page, script} = readPlayground(props.page, props.script)
  const playback = usePlayback<PlaygroundProgress>()
  const seen = useFrameInView()
  const view = readView(script, playback.paused, playback.progress, playback.seconds)
  return (
    <PlaygroundFrame
      title={playgroundScripts[script].title}
      status={view.status}
      done={view.shown.ended}
      playing={view.playing}
      started={view.started}
      turn={{current: view.shown.turn, total: view.shown.turns}}
      stats={view.stats}
      stages={playgroundSteps(playgroundScripts[script]).map((step) => step.label)}
      stage={view.shown.step + 1}
      caption={playgroundScripts[script].caption}
      playback={playback}
      observe={seen.observe}
      className={props.className}
    >
      <ClientOnly>
        {seen.inView && (
          <Suspense>
            <PlaygroundRunView
              key={playback.generation}
              page={page}
              script={script}
              speed={playback.readSpeed}
              onRun={playback.follow}
              onProgress={playback.report}
              onSecond={playback.tick}
            />
          </Suspense>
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
  const page = props.page
  const playback = usePlayback<DemoProgress>()
  const seen = useFrameInView()
  const started = playback.progress !== undefined
  const shown = playback.progress ?? startFacts(props.script)
  return (
    <PlaygroundFrame
      title={props.script.title}
      status={describeProgress(playback.paused, started, shown)}
      done={shown.ended}
      playing={started && !shown.ended && !playback.paused}
      started={started}
      turn={{current: shown.turn, total: shown.turns}}
      stats={readRunStats(props.script.stats, shown, playback.seconds)}
      stages={props.script.stages}
      stage={shown.step === undefined ? 0 : props.script.stages.indexOf(shown.step) + 1}
      caption={props.script.caption}
      playback={playback}
      observe={seen.observe}
      className={props.className}
    >
      <ClientOnly>
        {seen.inView && (
          <Suspense>
            <SimulatedRunView
              key={playback.generation}
              page={page}
              script={props.script}
              speed={playback.readSpeed}
              onRun={playback.follow}
              onProgress={playback.report}
              onSecond={playback.tick}
            />
          </Suspense>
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
