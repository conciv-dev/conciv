export type PageState = {
  readonly heading: string
  readonly button: string
  readonly count: number
}

export const INITIAL_PAGE: PageState = {heading: 'Get started', button: 'Count is', count: 0}

export type PlaygroundLabels = {
  readonly session: string
  readonly model: string
}

export const PLAYGROUND_LABELS: PlaygroundLabels = {session: 'Playground', model: 'Playground script'}

const playgroundPages = {
  'vite-react': {address: 'localhost:5173', name: 'Vite + React'},
} satisfies Record<string, {readonly address: string; readonly name: string}>

export type PlaygroundPage = keyof typeof playgroundPages

export const playgroundHosts: Readonly<Record<PlaygroundPage, {readonly address: string; readonly name: string}>> =
  playgroundPages

export function isPlaygroundPage(page: string): page is PlaygroundPage {
  return Object.hasOwn(playgroundPages, page)
}
