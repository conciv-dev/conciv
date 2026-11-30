import {Suspense, lazy, useCallback, useRef, useState} from 'react'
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
import type {PlaygroundRun} from '@/playground/engine/playground-run'
import {startProgress, type PlaygroundProgress} from '@/playground/script'
import {readPlaygroundStats} from '@/playground/stats'
import {DemoFrame} from './demo-frame'
import {DemoStats} from './demo-stats'
import {PlaygroundSpeedButton, type PlaygroundSpeed} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

const PlaygroundRunView = lazy(() => import('./playground-run-view'))

function readPlayground(page: string, script: string): {page: PlaygroundPage; script: PlaygroundScriptId} {
  if (!isPlaygroundPage(page)) throw new Error(`no playground page ${page}`)
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return {page, script}
}

function describeProgress(paused: boolean, started: boolean, progress: PlaygroundProgress): string {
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

function usePlayback() {
  const latestSpeed = useRef<PlaygroundSpeed>(1)
  const counting = useRef(true)
  const [speed, setSpeed] = useState<PlaygroundSpeed>(1)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState<PlaygroundProgress | undefined>(undefined)
  const [seconds, setSeconds] = useState(0)
  const [run, setRun] = useState<PlaygroundRun | undefined>(undefined)
  const [generation, setGeneration] = useState(0)
  const readSpeed = useCallback(() => latestSpeed.current, [])
  const follow = useCallback(
    (next: PlaygroundRun | undefined) => {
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
    (next: PlaygroundProgress) => {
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

export function Playground(props: {page: string; script: string; className?: string}) {
  const {page, script} = readPlayground(props.page, props.script)
  const frame = useRef<HTMLElement | null>(null)
  const inView = useInView(frame, {amount: 0.25})
  const playback = usePlayback()
  const observe = useCallback((element: HTMLElement | null) => {
    frame.current = element
    return undefined
  }, [])
  const view = readView(script, playback.paused, playback.progress, playback.seconds)
  return (
    <div className={cn('not-prose my-8', props.className)}>
      <DemoFrame
        title={playgroundScripts[script].title}
        icon={SquareTerminal}
        status={view.status}
        done={view.shown.ended}
        playing={view.playing}
        observe={observe}
        sequence={{
          paused: playback.paused,
          started: view.started,
          toggle: playback.toggle,
          restart: playback.restart,
        }}
        counter={{label: 'Turn', current: view.shown.turn, total: view.shown.turns}}
        actions={<PlaygroundSpeedButton speed={playback.speed} onSpeed={playback.changeSpeed} />}
        className="my-0"
      >
        <PlaygroundStage>
          <ClientOnly>
            {inView && (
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
        </PlaygroundStage>
        <DemoStats stats={view.stats} />
      </DemoFrame>
    </div>
  )
}
