import {createMemo, For, type JSX} from 'solid-js'
import {createIntervalCounter} from '@solid-primitives/timer'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {codeModeActivity, codeModeRowId, type CodeModeCall, type CodeModeProgram} from '@conciv/types/chat-event-types'
import {foldCodeModeRows} from '@conciv/types/code-mode-rows'
import type {ChatMessage, ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {INERT_ADD_RESULT, INERT_TOOL_CTX, Trace, ToolTraceRow} from '@conciv/ui-kit-chat/tools'
import {CodeRunCard, codeRunTool} from './code-run-card.js'

const meta: Meta = {title: 'core/cards/CodeRunCard'}
export default meta
type Story = StoryObj

const CODE = `const drawn = await external_canvas_draw({elements})\nconsole.log('committed', drawn.ids)\nreturn drawn.ids`

function part(state: ToolCallPart['state'] = 'complete'): ToolCallPart {
  return {
    type: 'tool-call',
    id: 'c1',
    name: 'execute_typescript',
    arguments: JSON.stringify({typescriptCode: CODE}),
    state,
  }
}

function result(payload: object): ToolResultPart {
  return {type: 'tool-result', toolCallId: 'c1', content: JSON.stringify(payload), state: 'complete'}
}

const okResult = result({success: true, result: ['el_9f2'], logs: ['committed ["el_9f2"]']})
const failResult = result({
  success: false,
  error: {message: "Unexpected token '.'", name: 'SyntaxError', line: 2},
})

function transportFailResult(message: string): ToolResultPart {
  return {type: 'tool-result', toolCallId: 'c1', content: '{not json', state: 'error', error: message}
}

const garbageFailResult = transportFailResult('sandbox process crashed')

function frame(child: JSX.Element): JSX.Element {
  return <div class="font-sans p-4 bg-secondary w-[34rem]">{child}</div>
}

async function codeText(root: HTMLElement): Promise<string> {
  return Array.from(root.querySelectorAll('diffs-container'))
    .map((host) => host.shadowRoot?.textContent ?? '')
    .join('\n')
}

export const Running: Story = {
  render: () =>
    frame(
      <CodeRunCard
        part={part('input-complete')}
        result={undefined}
        ctx={INERT_TOOL_CTX}
        addResult={INERT_ADD_RESULT}
      />,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('exec')).toBeVisible()
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('external_canvas_draw'))
    await expect(await codeText(canvasElement)).toContain('drawn')
    await expect(c.queryByText('console')).toBeNull()
    await expect(c.queryByText(/SyntaxError/)).toBeNull()
    await expect(c.getByLabelText('running')).toBeInTheDocument()
  },
}

export const Success: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={okResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('committed ["el_9f2"]'), {timeout: 5000})
    await waitFor(() => expect(c.getByText('result')).toBeVisible())
    await waitFor(() => expect(c.getAllByText(/el_9f2/).length).toBeGreaterThan(0))
    await expect(c.queryByText(/SyntaxError/)).toBeNull()
    await expect(c.queryByLabelText('error')).toBeNull()
    await expect(c.getByLabelText('complete')).toBeInTheDocument()
  },
}

export const Failure: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={failResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(() => expect(c.getByText(/SyntaxError/)).toBeVisible())
    await expect(c.getByText(/line 2/)).toBeVisible()
    await expect(c.queryByText('result')).toBeNull()
    await expect(c.queryByText('console')).toBeNull()
    await expect(c.getByLabelText('error')).toBeInTheDocument()
  },
}

export const TransportFailure: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={garbageFailResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(() => expect(c.getByText('sandbox process crashed')).toBeVisible())
    await expect(c.queryByText('result')).toBeNull()
    await expect(c.getByLabelText('error')).toBeInTheDocument()
  },
}

const objectResult = result({
  success: true,
  logs: ['audited 3 lanes'],
  result: {status: 'ok', lanes: [{id: 'el_9f2', title: 'Widget shell', open: 2}], checkedAt: '2026-08-23T09:12:00Z'},
})

const stringResult = result({success: true, result: 'the "quoted" bay is clear, all 3 lanes reported in'})

export const ObjectResult: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={objectResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(() => expect(c.getAllByText('status').length).toBeGreaterThan(0))
    await expect(c.getAllByText('lanes').length).toBeGreaterThan(0)
    await expect(canvasElement.textContent).not.toContain('{"status":"ok"')
  },
}

export const StringResult: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={stringResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole('button'))
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('the "quoted" bay is clear'))
    await expect(canvasElement.textContent).not.toContain('\\"quoted\\"')
    await expect(c.queryByText('console')).toBeNull()
  },
}

export const Themed: Story = {
  render: () =>
    frame(<CodeRunCard part={part()} result={okResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />),
}

function traceGallery(summary: string, callPart: ToolCallPart, callResult: ToolResultPart | undefined): JSX.Element {
  return (
    <div class="font-sans p-4 bg-base w-[28rem]">
      <Trace
        summary={summary}
        compactLine={summary}
        defaultOpen
        items={[
          {
            key: callPart.id,
            render: (branch) => (
              <ToolTraceRow
                part={callPart}
                result={callResult}
                ctx={INERT_TOOL_CTX}
                tools={() => [codeRunTool]}
                ring={branch.ring}
              />
            ),
          },
        ]}
      />
    </div>
  )
}

export const EmbeddedSuccess: Story = {
  render: () => traceGallery('1 exec', part(), okResult),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('exec')).toBeVisible()
    await expect(c.getByText('ok')).toBeVisible()
    await expect(c.getByText('const drawn = await external_canvas_draw({elements})')).toBeVisible()
    await expect(c.getByRole('button', {name: /external_canvas_draw/})).toBeVisible()
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('committed'))
  },
}

const voidResult = result({success: true, logs: []})

export const EmbeddedVoidResult: Story = {
  render: () => traceGallery('1 exec', part(), voidResult),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('exec')).toBeVisible()
    await expect(c.getByText('ok')).toBeVisible()
    await expect(c.getByRole('button', {name: /external_canvas_draw/})).toHaveAttribute('aria-expanded', 'false')
    await expect(c.queryByRole('group', {name: 'Output'})).toBeNull()
    await expect(c.queryByText('result')).toBeNull()
  },
}

export const EmbeddedFailure: Story = {
  render: () => traceGallery('1 failed', part(), failResult),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText('failed')).toBeVisible()
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('Unexpected token'))
  },
}

const WAIT_CODE = `await external_page_wait({ms: 500})`

const outsideFailResult: ToolResultPart = {
  type: 'tool-result',
  toolCallId: 'c1',
  content: JSON.stringify({error: {message: '[page.invalid-args] wait requires a selector, text or a url'}}),
  state: 'error',
  error: 'Tool execution failed',
}

export const EmbeddedOutsideFailure: Story = {
  render: () =>
    traceGallery('1 failed', {...part(), arguments: JSON.stringify({typescriptCode: WAIT_CODE})}, outsideFailResult),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const row = c.getByRole('button', {name: /external_page_wait/})
    await expect(within(row).getByText('exec')).toBeVisible()
    await expect(within(row).getByRole('img', {name: 'failed'})).toBeVisible()
    await expect(within(row).getByText('failed')).toBeVisible()
    await expect(c.queryByText(/Tool execution failed/)).toBeNull()
    await expect(c.getByText(/\[page\.invalid-args\] wait requires a selector/)).toBeVisible()
    await expect(c.getByRole('group', {name: 'run.ts'})).toBeVisible()
  },
}

type ConsoleLine = CodeModeProgram['console'][number]

const RUN_START = Date.UTC(2026, 7, 23, 9, 12, 0)

function at(seconds: number): number {
  return RUN_START + seconds * 1000
}

function logLine(seconds: number, message: string): ConsoleLine {
  return {level: 'log', message, at: at(seconds)}
}

function warnLine(seconds: number, message: string): ConsoleLine {
  return {level: 'warn', message, at: at(seconds)}
}

function errorLine(seconds: number, message: string): ConsoleLine {
  return {level: 'error', message, at: at(seconds)}
}

function externalCall(fields: {
  id: string
  name: string
  start: number
  end?: number
  status: CodeModeCall['status']
  error?: string
}): CodeModeCall {
  return {
    id: fields.id,
    name: fields.name,
    args: {},
    status: fields.status,
    ...(fields.error === undefined ? {} : {error: fields.error}),
    time: {start: at(fields.start), ...(fields.end === undefined ? {} : {end: at(fields.end)})},
  }
}

function program(fields: Partial<CodeModeProgram>): CodeModeProgram {
  return {job: 'cm_1', toolCallId: 'c1', origin: 'chat', status: 'running', calls: [], console: [], ...fields}
}

function runPart(run: CodeModeProgram, state: ToolCallPart['state'] = 'input-complete'): ToolCallPart {
  const executed: ToolCallPart = {
    type: 'tool-call',
    id: 'c1',
    name: 'execute_typescript',
    arguments: JSON.stringify({typescriptCode: CODE}),
    state,
  }
  const messages: ChatMessage[] = [
    {id: 'a1', role: 'assistant', parts: [executed]},
    {
      id: codeModeRowId(run.job),
      role: 'activity',
      parts: [{type: 'activity', activityType: codeModeActivity.activityType, content: run}],
    },
  ]
  const [folded] = foldCodeModeRows(messages).flatMap((message) =>
    message.parts.flatMap((candidate) => (candidate.type === 'tool-call' && candidate.id === 'c1' ? [candidate] : [])),
  )
  return folded ?? executed
}

function runCard(runPartForCard: ToolCallPart, runResult?: ToolResultPart): JSX.Element {
  return frame(
    <CodeRunCard part={runPartForCard} result={runResult} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />,
  )
}

const STAMP = /\d\d:\d\d:\d\d/

export const TranscriptEmpty: Story = {
  render: () => runCard(runPart(program({}))),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByRole('group', {name: 'Transcript'})).toBeVisible()
    await expect(c.getByRole('button', {name: /0 lines · 0 calls/})).toBeVisible()
    await expect(c.getByText('Waiting for output…')).toBeVisible()
    const [reserved] = c.getAllByText(STAMP)
    await expect(reserved).not.toBeVisible()
    await expect(c.getByLabelText('running')).toBeInTheDocument()
    await expect(c.queryByText(/failed/)).toBeNull()
  },
}

export const TranscriptRunning: Story = {
  render: () =>
    runCard(
      runPart(
        program({
          console: [logLine(0, 'reading the canvas'), logLine(2, 'committed 3 elements')],
          calls: [
            externalCall({id: 'k1', name: 'external_canvas_read', start: 0, end: 1, status: 'succeeded'}),
            externalCall({id: 'k2', name: 'external_canvas_draw', start: 2, status: 'running'}),
          ],
        }),
      ),
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(c.getByRole('button', {name: /2 lines · 2 calls/})).toBeVisible()
    await expect(transcript.getByText('reading the canvas')).toBeVisible()
    await expect(transcript.getByText('committed 3 elements')).toBeVisible()
    await expect(transcript.getByText('external_canvas_draw')).toBeVisible()
    await expect(transcript.queryAllByRole('img').length).toBe(0)
    await expect(transcript.getAllByText('running').length).toBe(1)
    await expect(transcript.getByText('succeeded · 1.0s')).toBeVisible()
    await expect(transcript.getAllByText(STAMP).length).toBe(4)
    await expect(transcript.getAllByRole('listitem').length).toBe(4)
    await expect(transcript.getAllByText('reading the canvas').length).toBe(1)
  },
}

export const TranscriptLinesOnly: Story = {
  render: () => runCard(runPart(program({console: [logLine(0, 'warming up'), warnLine(1, 'slow response')]}))),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(c.getByRole('button', {name: /2 lines · 0 calls/})).toBeVisible()
    await expect(transcript.getByText('slow response')).toBeVisible()
    await expect(transcript.queryByText('running')).toBeNull()
  },
}

export const TranscriptCallOnly: Story = {
  render: () =>
    runCard(
      runPart(program({calls: [externalCall({id: 'k1', name: 'external_page_wait', start: 0, status: 'running'})]})),
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(c.getByRole('button', {name: /0 lines · 1 call/})).toBeVisible()
    await expect(transcript.getByText('external_page_wait')).toBeVisible()
    await expect(transcript.getByText('running')).toBeVisible()
    await expect(transcript.queryByText('Waiting for output…')).toBeNull()
  },
}

export const TranscriptRunFailure: Story = {
  render: () =>
    runCard(
      runPart(
        program({
          status: 'failed',
          console: [logLine(0, 'reading the canvas'), errorLine(1, 'cannot read ids of undefined')],
        }),
        'complete',
      ),
      failResult,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByLabelText('error')).toBeInTheDocument()
    await userEvent.click(c.getByRole('button', {name: /exec/}))
    await userEvent.click(c.getByRole('button', {name: /2 lines · 0 calls/}))
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(transcript.getByText('cannot read ids of undefined')).toBeVisible()
    await expect(c.getByText(/SyntaxError/)).toBeVisible()
    await expect(c.getByText(/line 2/)).toBeVisible()
  },
}

export const TranscriptCallFailure: Story = {
  render: () =>
    runCard(
      runPart(
        program({
          console: [logLine(0, 'retrying the draw')],
          calls: [
            externalCall({
              id: 'k1',
              name: 'external_canvas_draw',
              start: 0,
              end: 1,
              status: 'failed',
              error: 'rejected',
            }),
            externalCall({id: 'k2', name: 'external_canvas_read', start: 2, status: 'running'}),
          ],
        }),
      ),
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(within(c.getByRole('button', {name: /exec/})).getByText('1 failed')).toBeVisible()
    const summary = c.getByRole('button', {name: /1 line · 2 calls/})
    await expect(within(summary).getByText('1 failed')).toBeVisible()
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(transcript.getByText('failed · 1.0s')).toBeVisible()
    await expect(transcript.getByText('external_canvas_draw')).toBeVisible()
  },
}

export const TranscriptCancelled: Story = {
  render: () =>
    runCard(
      runPart(
        program({
          status: 'cancelled',
          console: [logLine(0, 'drawing the first lane')],
          calls: [externalCall({id: 'k1', name: 'external_canvas_draw', start: 0, status: 'running'})],
        }),
      ),
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByLabelText('cancelled')).toBeInTheDocument()
    await expect(within(c.getByRole('button', {name: /exec/})).getByText('cancelled')).toBeVisible()
    await expect(c.queryByLabelText('running')).toBeNull()
    await userEvent.click(c.getByRole('button', {name: /exec/}))
    await userEvent.click(c.getByRole('button', {name: /1 line · 1 call/}))
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(transcript.getByText('cancelled')).toBeVisible()
    await expect(transcript.queryByText('running')).toBeNull()
  },
}

export const TranscriptLostProgram: Story = {
  render: () => runCard(part('input-complete')),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.queryByRole('group', {name: 'Transcript'})).toBeNull()
    await expect(c.getByLabelText('running')).toBeInTheDocument()
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('external_canvas_draw'))
  },
}

export const TranscriptSettled: Story = {
  render: () =>
    runCard(
      runPart(
        program({
          status: 'succeeded',
          console: [logLine(0, 'committed ["el_9f2"]')],
          calls: [externalCall({id: 'k1', name: 'external_canvas_draw', start: 0, end: 2, status: 'succeeded'})],
        }),
        'complete',
      ),
      okResult,
    ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByLabelText('complete')).toBeInTheDocument()
    await userEvent.click(c.getByRole('button', {name: /exec/}))
    await expect(c.queryByRole('group', {name: 'console'})).toBeNull()
    await expect(c.getByText('result')).toBeVisible()
    const script = c.getByRole('button', {name: /run\.ts/})
    await expect(script).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(c.getByRole('button', {name: /1 line · 1 call/}))
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(transcript.getAllByText('committed ["el_9f2"]').length).toBe(1)
    await userEvent.click(script)
    await waitFor(async () => expect(await codeText(canvasElement)).toContain('external_canvas_draw'))
  },
}

const LONG_RUN = program({
  console: Array.from({length: 200}, (_, index) => logLine(index, `step ${index + 1} of the long run`)),
  calls: [externalCall({id: 'k1', name: 'external_canvas_draw', start: 0, status: 'running'})],
})

export const TranscriptLongRun: Story = {
  render: () => runCard(runPart(LONG_RUN)),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByRole('button', {name: /200 lines · 1 call/})).toBeVisible()
    const transcript = within(c.getByRole('group', {name: 'Transcript'}))
    await expect(transcript.getByText('step 1 of the long run')).toBeInTheDocument()
    await expect(transcript.getByText('step 200 of the long run')).toBeInTheDocument()
  },
}

const STREAM_LINES = Array.from({length: 14}, (_, index) => logLine(index, `step ${index + 1} of the stream`))

function StreamingRun(): JSX.Element {
  const ticks = createIntervalCounter(150)
  const shown = createMemo(() => Math.min(ticks(), STREAM_LINES.length))
  const run = createMemo(() => program({console: STREAM_LINES.slice(0, shown())}))
  return frame(
    <CodeRunCard part={runPart(run())} result={undefined} ctx={INERT_TOOL_CTX} addResult={INERT_ADD_RESULT} />,
  )
}

export const TranscriptStreaming: Story = {
  render: () => <StreamingRun />,
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await waitFor(() => expect(c.queryByText('Waiting for output…')).toBeNull())
    await waitFor(() => expect(c.getByText('step 3 of the stream')).toBeVisible())
    await expect(c.getByText('step 1 of the stream')).toBeVisible()
  },
}

const SIZE_SAMPLE = program({
  console: [logLine(0, 'reading the canvas'), logLine(2, 'committed 3 elements'), warnLine(3, 'retrying once')],
  calls: [
    externalCall({id: 'k1', name: 'external_canvas_read', start: 0, end: 1, status: 'succeeded'}),
    externalCall({id: 'k2', name: 'external_canvas_draw', start: 2, status: 'running'}),
  ],
})

const SIZE_OPTIONS: Array<{label: string; class: string}> = [
  {label: 'A — current: text-xs rows, flush', class: ''},
  {
    label: 'B — larger type: text-sm rows, same density',
    class: '[&_[data-transcript-viewport]_pre]:text-sm [&_[data-transcript-viewport]_span]:text-sm',
  },
  {label: 'C — looser density: same type, py-1 per row', class: '[&_[data-transcript-viewport]_li]:py-1'},
]

export const TranscriptSizeOptionsThrowaway: Story = {
  name: 'Transcript size options (throwaway comparison)',
  render: () => (
    <div class="font-sans p-4 bg-secondary flex flex-col gap-4 w-[34rem]">
      <For each={SIZE_OPTIONS}>
        {(option) => (
          <div class="flex flex-col gap-1.5 min-w-0">
            <span class="text-xs color-faint font-mono">{option.label}</span>
            <div class={option.class}>
              <CodeRunCard
                part={runPart(SIZE_SAMPLE)}
                result={undefined}
                ctx={INERT_TOOL_CTX}
                addResult={INERT_ADD_RESULT}
              />
            </div>
          </div>
        )}
      </For>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await expect(c.getByText(/A — current/)).toBeVisible()
    await expect(c.getByText(/B — larger type/)).toBeVisible()
    await expect(c.getByText(/C — looser density/)).toBeVisible()
    await expect(c.getAllByRole('group', {name: 'Transcript'}).length).toBe(3)
  },
}

const LAYOUT_PROGRAM = program({
  console: [
    logLine(0, 'reading the canvas'),
    logLine(1, 'found 3 lanes'),
    logLine(2, 'committed ["el_9f2"]'),
    warnLine(3, 'one lane was already open'),
  ],
  calls: [
    externalCall({id: 'k1', name: 'external_canvas_read', start: 0, end: 1, status: 'succeeded'}),
    externalCall({id: 'k2', name: 'external_canvas_draw', start: 2, end: 3, status: 'succeeded'}),
  ],
})

const LAYOUT_RUNNING = program({
  console: [logLine(0, 'reading the canvas'), logLine(1, 'found 3 lanes')],
  calls: [
    externalCall({id: 'k1', name: 'external_canvas_read', start: 0, end: 1, status: 'succeeded'}),
    externalCall({id: 'k2', name: 'external_canvas_draw', start: 2, status: 'running'}),
  ],
})

const LAYOUT_WIDTHS: Array<{label: string; class: string}> = [
  {label: 'narrow — one column, script folded at settle', class: 'w-md'},
  {label: 'wide — two columns, both panes open', class: 'w-5xl'},
]

function LayoutRow(props: {width: {label: string; class: string}}): JSX.Element {
  return (
    <div class="flex flex-col gap-1.5 min-w-0">
      <span class="text-xs color-faint font-mono">{props.width.label}</span>
      <div class={props.width.class}>
        <CodeRunCard
          part={runPart(LAYOUT_PROGRAM, 'complete')}
          result={okResult}
          ctx={INERT_TOOL_CTX}
          addResult={INERT_ADD_RESULT}
        />
      </div>
      <span class="text-xs color-faint font-mono">{`${props.width.label} · still running`}</span>
      <div class={props.width.class}>
        <CodeRunCard
          part={runPart(LAYOUT_RUNNING)}
          result={undefined}
          ctx={INERT_TOOL_CTX}
          addResult={INERT_ADD_RESULT}
        />
      </div>
    </div>
  )
}

export const LayoutByCardWidth: Story = {
  name: 'Layout by card width (narrow vs wide)',
  parameters: {layout: 'fullscreen'},
  render: () => (
    <div class="font-sans p-4 bg-secondary flex flex-col gap-6">
      <For each={LAYOUT_WIDTHS}>{(width) => <LayoutRow width={width} />}</For>
    </div>
  ),
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    for (const card of c.getAllByRole('button', {name: /exec/})) {
      if (card.getAttribute('aria-expanded') === 'false') await userEvent.click(card)
    }
    await expect(c.getAllByRole('group', {name: 'Transcript'}).length).toBe(4)
    await expect(c.getAllByRole('group', {name: 'run.ts'}).length).toBe(4)
    await expect(c.getAllByText('result').length).toBe(2)
    await expect(c.getAllByText('committed ["el_9f2"]').length).toBeGreaterThan(0)
  },
}
