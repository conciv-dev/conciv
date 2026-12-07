import {useState, useSyncExternalStore} from 'react'
import {SquareTerminal} from 'lucide-react'
import {ClientOnly} from '@tanstack/react-router'
import {App} from '@/playground/pages/vite-react/vite-react-page'
import {INITIAL_PAGE} from '@/playground/script'
import type {StatValue} from '@/playground/stats'
import {simulatedPlaygrounds, type SimulatedPlaygroundId} from '@/simulated-playground/simulated-playgrounds'
import {createSimulatedRuns, SIMULATED_START, type SimulatedRunsState} from '@/simulated-playground/simulated-runs'
import {DemoFrame} from './demo-frame'
import {DemoStats, type DemoStat} from './demo-stats'
import {PlaygroundFailure} from './playground-failure'
import {PlaygroundPanes} from './playground-panes'
import {PlaygroundSpeedButton} from './playground-speed'
import {PlaygroundCard, PlaygroundStage} from './playground-stage'

const FASTER_SPEEDS = [1, 2] as const

function describeStatus({ready, started, paused, ended, failure}: SimulatedRunsState): string {
  if (failure !== undefined) return 'Failed'
  if (!started) return ready ? 'Ready' : 'Loading'
  if (ended) return 'Done'
  return paused ? 'Paused' : 'Playing'
}

function clockText(seconds: number): string {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function readStats(state: SimulatedRunsState): readonly DemoStat[] {
  const reached = state.steps.slice(0, state.step + 1)
  const step: StatValue = {text: reached.at(-1)?.label ?? '—', tone: 'step'}
  const tools: StatValue = {
    text: String(reached.filter((candidate) => candidate.tool).length),
    tone: 'count',
    total: state.steps.filter((candidate) => candidate.tool).length,
  }
  return [
    {label: 'Step', value: step},
    {label: 'Tools called', value: tools},
    {label: 'Page changes', value: {text: String(state.pageChanges), tone: 'pass'}},
    {label: 'Time', value: {text: clockText(state.seconds), tone: 'plain'}},
  ]
}

export function SimulatedPlayground({id}: {id: SimulatedPlaygroundId}) {
  const playground = simulatedPlaygrounds[id]
  const [{subscribe, read, observe, mountPanel, toggle, restart, setSpeed, count}] = useState(() =>
    createSimulatedRuns(playground),
  )
  const state = useSyncExternalStore(subscribe, read, () => SIMULATED_START)
  return (
    <PlaygroundCard>
      <DemoFrame
        title={playground.title}
        icon={SquareTerminal}
        status={describeStatus(state)}
        done={state.ended}
        playing={state.started && !state.ended && !state.paused}
        observe={observe}
        sequence={{paused: state.paused, started: state.started, ended: state.ended, toggle, restart}}
        counter={{label: 'Turn', current: 1, total: 1}}
        actions={<PlaygroundSpeedButton speed={state.speed} speeds={FASTER_SPEEDS} onSpeed={setSpeed} />}
        className="my-0"
      >
        <PlaygroundStage>
          <PlaygroundPanes
            page="vite-react"
            notes={playground.notes}
            session={playground.session}
            app={
              <div data-demo-app={playground.demoApp} className="h-full">
                <App page={{...INITIAL_PAGE, count: state.count}} onCount={count} />
              </div>
            }
            panel={
              <ClientOnly>
                {state.failure === undefined ? (
                  <div ref={mountPanel} className="absolute inset-0" />
                ) : (
                  <PlaygroundFailure
                    failure={state.failure}
                    className="absolute inset-0 flex items-center justify-center p-4"
                  />
                )}
              </ClientOnly>
            }
          />
        </PlaygroundStage>
        <DemoStats stats={readStats(state)} />
      </DemoFrame>
    </PlaygroundCard>
  )
}
