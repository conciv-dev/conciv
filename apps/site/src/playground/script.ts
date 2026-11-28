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
  | {readonly kind: 'click'; readonly role: string; readonly label: string}
  | {readonly kind: 'point'; readonly role: string; readonly label: string}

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
  readonly ended: boolean
}

export type PlaygroundStep = {
  readonly kind: 'prompt' | 'tool' | 'reply'
  readonly turn: number
  readonly reply?: number
  readonly label: string
  readonly detail: string
}

export type PlaygroundPluginId = 'test-runner' | 'project-version' | 'shelf'

export type PlaygroundLabels = {
  readonly session: string
  readonly model: string
}

export const PLAYGROUND_LABELS: PlaygroundLabels = {session: 'Playground', model: 'Playground script'}

export type PlaygroundScript = {
  readonly title: string
  readonly labels?: PlaygroundLabels
  readonly screen: 'launcher' | 'panel' | 'quick'
  readonly plugins: readonly PlaygroundPluginId[]
  readonly turns: readonly Turn[]
}

export const INITIAL_PAGE: PageState = {heading: 'Get started', button: 'Count is', count: 0}

const DETAIL_LENGTH = 72

function shortDetail(text: string): string {
  const line = text.replaceAll(/\s+/g, ' ').trim()
  return line.length > DETAIL_LENGTH ? `${line.slice(0, DETAIL_LENGTH - 1)}…` : line
}

function replySteps(turn: Turn, index: number): PlaygroundStep[] {
  return turn.replies.flatMap((reply, position): PlaygroundStep[] => {
    if (reply.kind === 'tool')
      return [{kind: 'tool', turn: index, reply: position, label: reply.step, detail: reply.ask?.title ?? ''}]
    if (position !== turn.replies.length - 1) return []
    return [{kind: 'reply', turn: index, reply: position, label: 'Replies', detail: shortDetail(reply.text)}]
  })
}

export function playgroundSteps(script: PlaygroundScript): readonly PlaygroundStep[] {
  return script.turns.flatMap((turn, index): PlaygroundStep[] => [
    {kind: 'prompt', turn: index, label: 'You ask', detail: shortDetail(turn.prompt)},
    ...replySteps(turn, index),
  ])
}
