import {useCallback, useRef, useState} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {useInView} from 'motion/react'
import {ConcivWidget} from '@conciv/react'
import {isPlaygroundScriptId, playgroundScripts, type PlaygroundScriptId} from '@/playground/playground-scripts'
import {createPlaygroundRun, type PlaygroundRun} from '@/playground/engine/playground-run'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE, startProgress, type PageState, type PlaygroundProgress} from '@/playground/script'
import type {PlaygroundSpeed} from '@/playground/shell-api'
import {readPlaygroundStats} from '@/playground/stats'
import {DemoFrame} from './demo-frame'
import {DemoStats} from './demo-stats'
import {PlaygroundPanes} from './playground-panes'
import {PlaygroundSpeedButton} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

const SECOND = 1000

type RunProps = {
  readonly script: PlaygroundScriptId
  readonly speed: () => PlaygroundSpeed
  readonly onRun: (run: PlaygroundRun | undefined) => void
  readonly onProgress: (progress: PlaygroundProgress) => void
  readonly onSecond: () => void
}

function readScript(script: string): PlaygroundScriptId {
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return script
}

function describeProgress(paused: boolean, started: boolean, progress: PlaygroundProgress): string {
  if (!started) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function InlineRun({script, speed, onRun, onProgress, onSecond}: RunProps) {
  const [page, setPage] = useState<PageState>(INITIAL_PAGE)
  const [run, setRun] = useState<PlaygroundRun | undefined>(undefined)
  const count = useCallback(() => setPage((current) => ({...current, count: current.count + 1})), [])
  const start = useCallback(
    (host: HTMLDivElement | null) => {
      if (host === null) return
      const started = createPlaygroundRun({
        script,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        page: () => host,
        editPage: (edit) => setPage((current) => ({...current, ...edit})),
        onProgress,
      })
      setRun(started)
      onRun(started)
      const clock = setInterval(onSecond, SECOND)
      started.ready
        .then(() => started.start(speed()))
        .catch((error: unknown) => console.error('[playground] the demo did not start', error))
      return () => {
        clearInterval(clock)
        started.stop()
        onRun(undefined)
      }
    },
    [script, speed, onRun, onProgress, onSecond],
  )
  return (
    <div ref={start} className="absolute inset-0">
      <PlaygroundPanes
        page="vite-react"
        script={script}
        app={<App page={page} onCount={count} />}
        panel={
          run !== undefined && (
            <div className="absolute inset-0 grid">
              <ConcivWidget engine={run.engine} history={run.history} plugins={run.plugins} settings={run.settings} />
            </div>
          )
        }
      />
    </div>
  )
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

export function InlinePlayground(props: {script: string}) {
  const script = readScript(props.script)
  const frame = useRef<HTMLElement | null>(null)
  const inView = useInView(frame, {amount: 0.25})
  const playback = usePlayback()
  const observe = useCallback((element: HTMLElement | null) => {
    frame.current = element
    return undefined
  }, [])
  const view = readView(script, playback.paused, playback.progress, playback.seconds)
  return (
    <div className="not-prose my-8">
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
              <InlineRun
                key={playback.generation}
                script={script}
                speed={playback.readSpeed}
                onRun={playback.follow}
                onProgress={playback.report}
                onSecond={playback.tick}
              />
            )}
          </ClientOnly>
        </PlaygroundStage>
        <DemoStats stats={view.stats} />
      </DemoFrame>
    </div>
  )
}
