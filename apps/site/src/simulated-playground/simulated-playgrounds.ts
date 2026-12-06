import type {SimulatedScript} from './start-simulated-playground'

export type SimulatedPlayground = {
  readonly title: string
  readonly notes: {readonly app: string; readonly panel: string}
  readonly session: string
  readonly demoApp: string
  readonly load: () => Promise<{readonly default: SimulatedScript}>
}

const playgrounds = {
  'getting-started/ask-about-page': {
    title: 'Ask about the page',
    notes: {app: 'the agent clicks the button once', panel: 'it reads the button before and after the click'},
    session: 'Playground',
    demoApp: 'ask-about-page',
    load: () => import('./scripts/ask-about-page'),
  },
} satisfies Record<string, SimulatedPlayground>

export type SimulatedPlaygroundId = keyof typeof playgrounds

export const simulatedPlaygrounds: Readonly<Record<SimulatedPlaygroundId, SimulatedPlayground>> = playgrounds

export function isSimulatedPlaygroundId(id: string): id is SimulatedPlaygroundId {
  return Object.hasOwn(playgrounds, id)
}

export function demoAppSelector(playground: SimulatedPlayground): string {
  return `[data-demo-app="${playground.demoApp}"]`
}
