import {useCallback, useRef, useState} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {useInView} from 'motion/react'
import {ConcivWidget} from '@conciv/react'
import {isPlaygroundScriptId, playgroundScripts, type PlaygroundScriptId} from '@/playground/playground-scripts'
import {createPlaygroundRun, type PlaygroundRun} from '@/playground/engine/playground-run'
import {ViteReactPage} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE, playgroundSteps, type PageState, type PlaygroundProgress} from '@/playground/script'
import type {PlaygroundSpeed} from '@/playground/shell-api'
import {DemoFrame} from './demo-frame'
import {PlaygroundSpeedButton} from './playground-speed'
import {PlaygroundStage} from './playground-stage'

type RunProps = {
  readonly script: PlaygroundScriptId
  readonly speed: () => PlaygroundSpeed
  readonly onRun: (run: PlaygroundRun | undefined) => void
  readonly onProgress: (progress: PlaygroundProgress) => void
}

function readScript(script: string): PlaygroundScriptId {
  if (!isPlaygroundScriptId(script)) throw new Error(`no playground script ${script}`)
  return script
}

function describeProgress(paused: boolean, progress: PlaygroundProgress | undefined): string {
  if (progress === undefined) return 'Ready'
  if (progress.ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function readStages(script: PlaygroundScriptId, progress: PlaygroundProgress | undefined) {
  const turn = (progress?.turn ?? 1) - 1
  const inTurn = playgroundSteps(playgroundScripts[script]).flatMap((step, index) =>
    step.turn === turn ? [{step, index}] : [],
  )
  const reached =
    progress === undefined
      ? 0
      : progress.ended
        ? inTurn.length
        : inTurn.filter(({index}) => index <= progress.step).length
  return {labels: inTurn.map(({step}) => step.label), reached}
}

function InlineRun({script, speed, onRun, onProgress}: RunProps) {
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
      started.ready
        .then(() => started.start(speed()))
        .catch((error: unknown) => console.error('[playground] the demo did not start', error))
      return () => {
        started.stop()
        onRun(undefined)
      }
    },
    [script, speed, onRun, onProgress],
  )
  return (
    <div ref={start} className="relative size-full overflow-hidden">
      <ViteReactPage page={page} onCount={count} />
      {run !== undefined && (
        <div className="absolute inset-y-0 right-0 grid w-134">
          <ConcivWidget engine={run.engine} history={run.history} plugins={run.plugins} settings={{surface: 'dock'}} />
        </div>
      )}
    </div>
  )
}

export function InlinePlayground(props: {script: string}) {
  const script = readScript(props.script)
  const frame = useRef<HTMLElement | null>(null)
  const inView = useInView(frame, {amount: 0.25})
  const latestSpeed = useRef<PlaygroundSpeed>(1)
  const [speed, setSpeed] = useState<PlaygroundSpeed>(1)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState<PlaygroundProgress | undefined>(undefined)
  const [run, setRun] = useState<PlaygroundRun | undefined>(undefined)
  const [generation, setGeneration] = useState(0)
  const observe = useCallback((element: HTMLElement | null) => {
    frame.current = element
    return undefined
  }, [])
  const readSpeed = useCallback(() => latestSpeed.current, [])
  const follow = useCallback(
    (next: PlaygroundRun | undefined) => {
      setRun(next)
      if (next !== undefined) return
      setPaused(false)
      setProgress(undefined)
    },
    [setRun, setPaused, setProgress],
  )
  const toggle = () => {
    if (paused) run?.resume()
    else run?.hold()
    setPaused(!paused)
  }
  const restart = () => setGeneration((current) => current + 1)
  const changeSpeed = (next: PlaygroundSpeed) => {
    latestSpeed.current = next
    setSpeed(next)
    run?.setSpeed(next)
  }
  const stages = readStages(script, progress)
  const title = playgroundScripts[script].title
  return (
    <div className="not-prose my-6 xl:docs-breakout">
      <DemoFrame
        title={title}
        icon={SquareTerminal}
        status={describeProgress(paused, progress)}
        done={progress?.ended === true}
        observe={observe}
        sequence={{paused, started: progress !== undefined, toggle, restart}}
        counter={progress === undefined ? undefined : {label: 'Turn', current: progress.turn, total: progress.turns}}
        actions={<PlaygroundSpeedButton speed={speed} onSpeed={changeSpeed} />}
        stages={stages.labels}
        stage={stages.reached}
        caption={playgroundScripts[script].caption}
        className="my-0"
      >
        <PlaygroundStage>
          <ClientOnly>
            {inView ? (
              <InlineRun key={generation} script={script} speed={readSpeed} onRun={follow} onProgress={setProgress} />
            ) : null}
          </ClientOnly>
        </PlaygroundStage>
      </DemoFrame>
    </div>
  )
}
