import {z} from 'zod'
import {text, toolCall, type Answer} from '@conciv/simulation/driver'
import {clickByRole, typeInto, type UiClient} from '@conciv/simulation/frontend'
import type {ModelRequest} from '@conciv/protocol/simulation'
import type {Demo, DemoScript} from './demo-script'
import {aborted} from './pace'

const COMPOSER = 'Message the conciv agent'

const SEND = 'Send message'

const ALLOW = 'Allow once'

const UNANSWERED_MS = 1000

export type DemoUiStep = {readonly kind: 'click'; readonly role: string; readonly label: string; readonly step: string}

export type ToolResults = readonly Record<string, unknown>[]

export type DemoReply =
  | {readonly kind: 'thinking'; readonly text: string}
  | {readonly kind: 'text'; readonly text: string | ((results: ToolResults) => string)}
  | {
      readonly kind: 'tool'
      readonly name: string
      readonly input: Record<string, unknown>
      readonly step: string
      readonly asks?: true
    }

export type DemoTurn = {
  readonly before?: readonly DemoUiStep[]
  readonly prompt: string
  readonly queued?: true
  readonly replies: readonly DemoReply[]
  readonly after?: readonly DemoUiStep[]
}

export type TurnsDefinition = Omit<DemoScript, 'turns' | 'tools' | 'stages' | 'asks' | 'play'> & {
  readonly turns: readonly DemoTurn[]
}

type ToolReply = Extract<DemoReply, {readonly kind: 'tool'}>

type ModelCall = {readonly thinking: readonly string[]; readonly end: ToolReply | Extract<DemoReply, {kind: 'text'}>}

const ToolOutput = z.object({success: z.literal(true), result: z.record(z.string(), z.unknown())})

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    return undefined
  }
}

function modelCalls(replies: readonly DemoReply[]): readonly ModelCall[] {
  return replies.reduce<{calls: ModelCall[]; thinking: string[]}>(
    (built, reply) => {
      if (reply.kind === 'thinking') return {calls: built.calls, thinking: [...built.thinking, reply.text]}
      return {calls: [...built.calls, {thinking: built.thinking, end: reply}], thinking: []}
    },
    {calls: [], thinking: []},
  ).calls
}

function currentTurn(request: ModelRequest): {readonly turn: number; readonly results: ToolResults} {
  const lastUser = request.messages.findLastIndex((message) => message.role === 'user')
  const turn = request.messages.filter((message) => message.role === 'user').length - 1
  const results = request.messages.slice(lastUser + 1).flatMap((message) => {
    if (message.role !== 'tool' || typeof message.content !== 'string') return []
    const parsed = ToolOutput.safeParse(parseJson(message.content))
    return parsed.success ? [parsed.data.result] : []
  })
  return {turn, results}
}

function withThinking(answer: Answer, thinking: readonly string[]): Answer {
  if (answer.kind !== 'answer') return answer
  return {
    ...answer,
    items: [...thinking.map((value) => ({type: 'reasoningDelta' as const, text: value})), ...answer.items],
  }
}

type Answering = {
  readonly turns: readonly DemoTurn[]
  readonly mark: (label: string) => void
  readonly replied: (turn: number) => void
}

function answerTurn({turns, mark, replied}: Answering) {
  return (request: ModelRequest): Answer => {
    const {turn, results} = currentTurn(request)
    const call = modelCalls(turns[turn]?.replies ?? []).at(results.length)
    if (call === undefined) return text('')
    if (call.end.kind === 'text') {
      mark('Replies')
      replied(turn)
      const said = call.end.text
      return withThinking(text(typeof said === 'string' ? said : said(results)), call.thinking)
    }
    mark(call.end.step)
    return withThinking(toolCall(`call_${turn}_${results.length}`, call.end.name, call.end.input), call.thinking)
  }
}

function nextFrame(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const frame = requestAnimationFrame(() => resolve())
    signal.addEventListener(
      'abort',
      () => {
        cancelAnimationFrame(frame)
        resolve()
      },
      {once: true},
    )
  })
}

async function shows(ui: UiClient, role: string, label: string, signal: AbortSignal): Promise<boolean> {
  const attempt = AbortSignal.any([signal, AbortSignal.timeout(UNANSWERED_MS)])
  const snapshot = await ui.ui.snapshot(undefined, {signal: attempt}).catch((error: unknown) => {
    if (signal.aborted || !attempt.aborted) throw error
    return undefined
  })
  return snapshot?.nodes.some((node) => node.role === role && node.label === label) === true
}

async function whenShown(ui: UiClient, role: string, label: string, signal: AbortSignal): Promise<void> {
  while (!(await shows(ui, role, label, signal))) {
    signal.throwIfAborted()
    await nextFrame(signal)
  }
}

async function click(demo: Demo, {role, label, step}: DemoUiStep): Promise<void> {
  await whenShown(demo.ui, role, label, demo.signal)
  await demo.step(step)
  await demo.act(() => clickByRole(demo.ui, role, label))
}

async function playTurn(demo: Demo, turn: DemoTurn): Promise<void> {
  for (const step of turn.before ?? []) await click(demo, step)
  await demo.step('You ask')
  await demo.act(async () => {
    await typeInto(demo.ui, 'textbox', COMPOSER, turn.prompt)
    await clickByRole(demo.ui, 'button', SEND)
  })
  for (const reply of turn.replies) {
    if (reply.kind !== 'tool' || reply.asks !== true) continue
    await whenShown(demo.ui, 'button', ALLOW, demo.signal)
    await demo.step('You allow it')
    await demo.act(() => clickByRole(demo.ui, 'button', ALLOW))
  }
}

function stagesFor(turns: readonly DemoTurn[]): readonly string[] {
  return turns.flatMap((turn) => [
    ...(turn.before ?? []).map((step) => step.step),
    'You ask',
    ...turn.replies.flatMap((reply) => {
      if (reply.kind !== 'tool') return []
      return reply.asks === true ? [reply.step, 'You allow it'] : [reply.step]
    }),
    'Replies',
    ...(turn.after ?? []).map((step) => step.step),
  ])
}

export function playTurns(definition: TurnsDefinition): DemoScript {
  const {turns} = definition
  const tools = turns.flatMap((turn) => turn.replies.flatMap((reply) => (reply.kind === 'tool' ? [reply] : [])))
  return {
    ...definition,
    turns: turns.length,
    tools: tools.length,
    stages: [...new Set(stagesFor(turns))],
    asks: [...new Set(tools.flatMap((tool) => (tool.asks === true ? [tool.name] : [])))],
    play: async (demo) => {
      const replies = turns.map(() => Promise.withResolvers<void>())
      const replied = async (index: number): Promise<void> => {
        await Promise.race([replies[index]?.promise, aborted(demo.signal)])
        demo.signal.throwIfAborted()
        await demo.settled()
      }
      demo.driver.serve(answerTurn({turns, mark: demo.mark, replied: (index) => replies[index]?.resolve()}))
      await whenShown(demo.ui, 'textbox', COMPOSER, demo.signal)
      for (const [index, turn] of turns.entries()) {
        if (index > 0 && turn.queued !== true) await replied(index - 1)
        await playTurn(demo, turn)
        if (turn.after === undefined) continue
        await replied(index)
        for (const step of turn.after) await click(demo, step)
      }
      await Promise.all(turns.map((_, index) => replied(index)))
    },
  }
}
