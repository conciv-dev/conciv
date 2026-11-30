import {z} from 'zod'
import {text, toolCall, type Answer} from '@conciv/simulation/driver'
import {clickByRole, typeInto, type UiClient} from '@conciv/simulation/frontend'
import type {ModelRequest} from '@conciv/protocol/simulation'
import type {DemoScript} from '../demo-script'

const PROMPT = 'What is on this page, and which file renders it?'

const COMPOSER = 'Message the conciv agent'

const ToolReply = z.object({success: z.literal(true), result: z.record(z.string(), z.unknown())})

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    return undefined
  }
}

function readToolResults(request: ModelRequest): readonly Record<string, unknown>[] {
  return request.messages.flatMap((message) => {
    if (message.role !== 'tool' || typeof message.content !== 'string') return []
    const parsed = ToolReply.safeParse(parseJson(message.content))
    return parsed.success ? [parsed.data.result] : []
  })
}

function answer(request: ModelRequest): Answer {
  const [read, source] = readToolResults(request)
  if (read === undefined) return toolCall('call_text', 'page_text', {selector: 'h1'})
  if (source === undefined) return toolCall('call_attr', 'page_attr', {selector: 'h1', attribute: 'data-tsd-source'})
  const heading = String(read['text'])
  const file = String(source['value']).replace(/^\//, '')
  return text(
    `The page is the Vite + React starter. Its heading reads **${heading}**, and \`${file}\` renders it, so that is the file to edit.`,
  )
}

const SNAPSHOT_WAIT_MS = 1000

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

async function snapshotShows(ui: UiClient, role: string, label: string, signal: AbortSignal): Promise<boolean> {
  const attempt = AbortSignal.any([signal, AbortSignal.timeout(SNAPSHOT_WAIT_MS)])
  const snapshot = await ui.ui.snapshot(undefined, {signal: attempt}).catch((error: unknown) => {
    if (signal.aborted || !attempt.aborted) throw error
    return undefined
  })
  return snapshot?.nodes.some((node) => node.role === role && node.label === label) === true
}

async function whenShown(ui: UiClient, role: string, label: string, signal: AbortSignal): Promise<void> {
  while (!(await snapshotShows(ui, role, label, signal))) await nextFrame(signal)
}

async function whenGone(ui: UiClient, role: string, label: string, signal: AbortSignal): Promise<void> {
  while (!signal.aborted && (await snapshotShows(ui, role, label, signal))) await nextFrame(signal)
}

export default {
  title: 'Ask about the page',
  notes: {
    app: 'the agent reads the heading, the page does not change',
    panel: 'it names the file: src/App.tsx line 19',
  },
  stats: ['step', 'tools', 'pageChanges', 'time'],
  turns: 1,
  tools: 2,
  steps: {page_text: 'Reads the heading', page_attr: 'Finds the source file'},
  asks: ['page_text'],
  play: async ({driver, ui, signal, step}) => {
    driver.serve(answer)
    await whenShown(ui, 'textbox', COMPOSER, signal)
    await step('You ask')
    await typeInto(ui, 'textbox', COMPOSER, PROMPT)
    await step('You ask')
    await clickByRole(ui, 'button', 'Send message')
    await whenShown(ui, 'button', 'Allow once', signal)
    await step('You allow the read')
    await clickByRole(ui, 'button', 'Allow once')
    await whenGone(ui, 'button', 'Stop generating', signal)
  },
} satisfies DemoScript
