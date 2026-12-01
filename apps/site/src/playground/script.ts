export type PageState = {
  readonly heading: string
  readonly button: string
  readonly count: number
}

export type PageEdit = Partial<PageState>

export type PermissionAnswer = 'Allow once' | 'Allow always' | 'Deny'

export type Ask = {
  readonly title: string
  readonly always?: boolean
  readonly answer: PermissionAnswer
}

export type PluginEvent = {
  readonly type: `rpc.${string}`
  readonly data: Readonly<Record<string, unknown>>
}

export type ToolReply = {
  readonly kind: 'tool'
  readonly name: string
  readonly step: string
  readonly input: Readonly<Record<string, unknown>>
  readonly result: unknown
  readonly mode?: 'direct' | 'code'
  readonly failed?: boolean
  readonly ask?: Ask
  readonly page?: PageEdit
  readonly events?: readonly PluginEvent[]
}

export type TextReply = {readonly kind: 'text'; readonly text: string}

export type Reply = TextReply | {readonly kind: 'thinking'; readonly text: string} | ToolReply

export type UiStep =
  | {readonly kind: 'click'; readonly role: string; readonly label: string; readonly step: string}
  | {readonly kind: 'point'; readonly role: string; readonly label: string; readonly step: string}

export type UiPlace = 'before' | 'after'

export type Turn = {
  readonly prompt: string
  readonly queued?: boolean
  readonly before?: readonly UiStep[]
  readonly replies: readonly [...Reply[], TextReply]
  readonly after?: readonly UiStep[]
}

export type PlaygroundProgress = {
  readonly turn: number
  readonly turns: number
  readonly step: number
  readonly steps: number
  readonly pageChanges: number
  readonly count: number
  readonly queued: number
  readonly ended: boolean
}

export type PlaygroundStep = {
  readonly kind: 'prompt' | 'tool' | 'reply' | 'ui'
  readonly turn: number
  readonly reply?: number
  readonly ui?: {readonly place: UiPlace; readonly index: number}
  readonly label: string
}

export type PlaygroundStatId =
  | 'turn'
  | 'step'
  | 'tools'
  | 'pageChanges'
  | 'time'
  | 'pointedAt'
  | 'queued'
  | 'asked'
  | 'allowedOnce'
  | 'pluginTools'
  | 'tabsOpened'
  | 'directCalls'
  | 'codeModeCalls'
  | 'commands'
  | 'counter'
  | 'passed'
  | 'failed'
  | 'errorsFound'

export type PlaygroundPluginId = 'test-runner' | 'project-version' | 'shelf'

export type PlaygroundLabels = {
  readonly session: string
  readonly model: string
}

export const PLAYGROUND_LABELS: PlaygroundLabels = {session: 'Playground', model: 'Playground script'}

export type PlaygroundScript = {
  readonly title: string
  readonly notes: {readonly app: string; readonly panel: string}
  readonly labels?: PlaygroundLabels
  readonly screen: 'launcher' | 'panel' | 'quick'
  readonly plugins: readonly PlaygroundPluginId[]
  readonly turns: readonly Turn[]
  readonly stats?: readonly [PlaygroundStatId, PlaygroundStatId, PlaygroundStatId, PlaygroundStatId]
  readonly caption?: string
}

export const INITIAL_PAGE: PageState = {heading: 'Get started', button: 'Count is', count: 0}

function replySteps(turn: Turn, index: number): PlaygroundStep[] {
  return turn.replies.flatMap((reply, position): PlaygroundStep[] => {
    if (reply.kind === 'tool') return [{kind: 'tool', turn: index, reply: position, label: reply.step}]
    if (position !== turn.replies.length - 1) return []
    return [{kind: 'reply', turn: index, reply: position, label: 'Replies'}]
  })
}

export function startProgress(script: PlaygroundScript): PlaygroundProgress {
  return {
    turn: 1,
    turns: script.turns.length,
    step: -1,
    steps: playgroundSteps(script).length,
    pageChanges: 0,
    count: INITIAL_PAGE.count,
    queued: 0,
    ended: false,
  }
}

function uiSteps(turn: Turn, index: number, place: UiPlace): PlaygroundStep[] {
  return (turn[place] ?? []).map((ui, position) => ({
    kind: 'ui',
    turn: index,
    ui: {place, index: position},
    label: ui.step,
  }))
}

export function playgroundSteps(script: PlaygroundScript): readonly PlaygroundStep[] {
  return script.turns.flatMap((turn, index): PlaygroundStep[] => [
    ...uiSteps(turn, index, 'before'),
    {kind: 'prompt', turn: index, label: 'You ask'},
    ...replySteps(turn, index),
    ...uiSteps(turn, index, 'after'),
  ])
}
