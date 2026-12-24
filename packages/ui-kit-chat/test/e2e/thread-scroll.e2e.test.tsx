import {onMount, untrack, type JSX} from 'solid-js'
import {render} from '@solidjs/testing-library'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {createChat, type ConnectConnectionAdapter} from '@conciv/client/chat'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {createReasoningChunks, createTextChunks, createToolCallChunks, storyConnection} from '@internal/test-utils'
import {SCROLL_END_THRESHOLD_PX} from '../../src/behaviors/scroll-end.js'
import {ChatProvider} from '../../src/store/chat-context.js'
import {Composer} from '../../src/styled/composer.js'
import {Thread} from '../../src/styled/thread.js'
import {watchThreadRows, type ThreadRowWatch} from '../utils/thread-row-watch.js'
import '../fixtures/code-block-viewport.css'

describe('a reader who reaches the end of the thread', () => {
  type RowSize = {index: number; rendered: number; accounted: number}

  type ThreadGeometry = {
    scrollHeight: number
    clientHeight: number
    scrollTop: number
    spacerHeight: number
    padding: number
    contentBottom: number
    distanceFromEnd: number
    rows: RowSize[]
  }

  const SHORT_PANE = '320px'
  const TALL_PANE = '800px'
  const PANEL_WIDTH = '420px'
  const FENCE_LINES = 34
  const TOOL_OUTPUT_LINES = 40
  const REASONING_LINES = 24
  const TALL_TRACE_PX = 200
  const FRAME_EXAMPLES = 3
  const NO_BLIND_FRAMES = 0
  const BLIND_FRAMES_WHILE_JUMPING = 2
  const CODE_STEPS = 5
  const EVICTION_STEPS = 16

  function ThreadPane(props: {
    connection: ConnectConnectionAdapter
    messages: ChatMessage[]
    height: string
    width: string
  }): JSX.Element {
    const chat = createChat({threadId: 'thread', connection: untrack(() => props.connection)})
    onMount(() => chat.setMessages(props.messages))
    return (
      <div style={{height: props.height, width: props.width}}>
        <ChatProvider chat={chat}>
          <Thread>
            <Thread.Viewport>
              <Thread.Messages />
            </Thread.Viewport>
            <Thread.Composer>
              <Composer />
            </Thread.Composer>
          </Thread>
        </ChatProvider>
      </div>
    )
  }

  function fencedReply(step: number): string {
    const lines = Array.from(
      {length: FENCE_LINES},
      (_, line) => `const step${step}line${line} = resolve(input.steps[${line}], {retries: ${line % 4}})`,
    )
    return [`Here is step ${step}.`, '', '```ts', ...lines, '```', '', `That is all of step ${step}.`].join('\n')
  }

  function prompt(step: number): ChatMessage {
    return {id: `u${step}`, role: 'user', parts: [{type: 'text', content: `show me step ${step}`}]}
  }

  function reply(step: number, content: string): ChatMessage {
    return {id: `a${step}`, role: 'assistant', parts: [{type: 'text', content}]}
  }

  function tracedReply(step: number, content: string): ChatMessage {
    return {
      id: `a${step}`,
      role: 'assistant',
      parts: [
        {type: 'tool-call', id: `c${step}`, name: 'shell', arguments: '{}', input: {}, state: 'input-complete'},
        {type: 'tool-result', toolCallId: `c${step}`, content: '{}', state: 'complete'},
        {type: 'text', content},
      ],
    }
  }

  function fencedThread(steps: number): ChatMessage[] {
    return Array.from({length: steps}, (_, step) => step).flatMap((step) => [
      prompt(step),
      step === steps - 1
        ? tracedReply(step, `Step ${step} is done.`)
        : reply(step, step < CODE_STEPS ? fencedReply(step) : `Step ${step} is done.`),
    ])
  }

  function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()))
  }

  async function settled(): Promise<void> {
    await document.fonts.ready
    await nextFrame()
    await nextFrame()
    await nextFrame()
  }

  function readThreadGeometry(viewport: Element, lastIndex: number): ThreadGeometry {
    const origin = viewport.getBoundingClientRect().top - viewport.scrollTop
    const style = getComputedStyle(viewport)
    const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
    const spacer = viewport.querySelector<HTMLElement>('[data-thread-list]')
    const spacerHeight = spacer?.offsetHeight ?? 0
    const spacerBottom = (spacer?.getBoundingClientRect().top ?? origin) - origin + spacerHeight
    const boxes = Array.from(viewport.querySelectorAll<HTMLElement>('[data-thread-list] > [data-index]'))
      .map((row) => {
        const box = row.getBoundingClientRect()
        return {
          index: Number(row.dataset.index),
          top: box.top - origin,
          bottom: box.bottom - origin,
          height: box.height,
        }
      })
      .toSorted((left, right) => left.index - right.index)
    const rows = boxes.flatMap((row, position): RowSize[] => {
      const next = boxes[position + 1]
      if (next) return [{index: row.index, rendered: row.height, accounted: next.top - row.top}]
      if (row.index !== lastIndex) return []
      return [{index: row.index, rendered: row.height, accounted: spacerBottom - row.top}]
    })
    return {
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
      scrollTop: viewport.scrollTop,
      spacerHeight,
      padding,
      contentBottom: Math.max(0, ...boxes.map((row) => row.bottom)),
      distanceFromEnd: viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight,
      rows,
    }
  }

  function longReasoning(topic: string): string {
    return Array.from(
      {length: REASONING_LINES},
      (_, line) => `${topic} step ${line}: reading packages/app/src/generated/step-${line}.ts for the symbol`,
    ).join('\n')
  }

  function traceHeight(viewport: Element): number {
    const trace = viewport.querySelector<HTMLElement>('[data-thread-list] [data-trace]')
    return trace?.getBoundingClientRect().height ?? 0
  }

  function expectTheTraceRenderedTall(written: string, open: number): void {
    expect(open, written).toBeGreaterThan(TALL_TRACE_PX)
  }

  function expectTheFoldShrankTheRow(written: string, shrink: number): void {
    expect(shrink, written).toBeGreaterThan(TALL_TRACE_PX)
  }

  function lastRenderedIndex(viewport: Element): number {
    const indexes = Array.from(viewport.querySelectorAll<HTMLElement>('[data-thread-list] > [data-index]')).map((row) =>
      Number(row.dataset.index),
    )
    return Math.max(-1, ...indexes)
  }

  function describeGeometry(label: string, geometry: ThreadGeometry): string {
    const head = [
      `scrollHeight ${Math.round(geometry.scrollHeight)}`,
      `clientHeight ${Math.round(geometry.clientHeight)}`,
      `scrollTop ${Math.round(geometry.scrollTop)}`,
      `spacer ${Math.round(geometry.spacerHeight)}`,
      `contentBottom ${Math.round(geometry.contentBottom)}`,
      `padding ${Math.round(geometry.padding)}`,
      `void ${Math.round(geometry.scrollHeight - geometry.contentBottom - geometry.padding)}`,
      `distanceFromEnd ${Math.round(geometry.distanceFromEnd)}`,
    ].join(' ')
    const rows = geometry.rows
      .map((row) => `  turn ${row.index}: rendered ${Math.round(row.rendered)} accounted ${Math.round(row.accounted)}`)
      .join('\n')
    return `${label}\n${head}\n${rows}`
  }

  function describeFrames(label: string, watch: ThreadRowWatch): string {
    const blind = watch.framesWithNothingInView()
    const examples = blind
      .slice(0, FRAME_EXAMPLES)
      .map(
        (frame) =>
          `  at ${Math.round(frame.at)}ms: ${frame.rowsKnown} rows known, none in view, spacer ${Math.round(frame.spacerHeight)}`,
      )
      .join('\n')
    const resting = watch.frames().at(-1)?.rowsInView ?? 0
    return [
      label,
      `frames ${watch.frames().length}, frames with no row in view ${blind.length}`,
      `longest stretch with no row in view ${watch.longestStretchWithNothingInView()}, rows in view at rest ${resting}`,
      examples,
    ].join('\n')
  }

  function reportFrames(label: string, watch: ThreadRowWatch): string {
    const written = describeFrames(label, watch)
    console.info(written)
    return written
  }

  function expectRowsStayedInView(written: string, bound: {watch: ThreadRowWatch; blindStretch: number}): void {
    expect(bound.watch.longestStretchWithNothingInView(), written).toBeLessThanOrEqual(bound.blindStretch)
    expect(bound.watch.frames().at(-1)?.rowsInView ?? 0, written).toBeGreaterThan(0)
  }

  function reportGeometry(label: string, geometry: ThreadGeometry): string {
    const written = describeGeometry(label, geometry)
    console.info(written)
    return written
  }

  function expectLandedOnTheEnd(written: string, geometry: ThreadGeometry): void {
    expect(geometry.distanceFromEnd, written).toBeLessThanOrEqual(SCROLL_END_THRESHOLD_PX)
  }

  function expectNoVoidBelowTheReply(written: string, geometry: ThreadGeometry): void {
    expect(geometry.contentBottom, written).toBeGreaterThan(0)
    expect(geometry.spacerHeight, written).toBeGreaterThan(0)
    expect(geometry.scrollHeight, written).toBeLessThanOrEqual(
      Math.max(geometry.clientHeight, geometry.contentBottom + geometry.padding) + 1,
    )
  }

  test('a thread whose evicted turns carry long fenced code blocks ends on its newest reply, from the end, from the top, and back', async () => {
    const turns = fencedThread(EVICTION_STEPS)
    render(() => <ThreadPane connection={storyConnection()} messages={turns} height={SHORT_PANE} width={PANEL_WIDTH} />)
    const viewport = page.getByRole('log')
    const watch = watchThreadRows(viewport.element())
    const newest = page.getByText(`Step ${EVICTION_STEPS - 1} is done.`, {exact: true})
    const latest = page.getByRole('button', {name: 'Scroll to bottom'})
    await expect.element(newest).toBeVisible()
    await settled()

    expectRowsStayedInView(reportFrames('arriving at the end, before anything was read', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })

    const atEnd = readThreadGeometry(viewport.element(), turns.length - 1)
    const atEndWritten = reportGeometry(`arrived at the end of a ${turns.length}-turn thread`, atEnd)
    expectNoVoidBelowTheReply(atEndWritten, atEnd)
    await expect.element(latest).toBeDisabled()

    await userEvent.hover(page.getByRole('button', {name: /Hide trace/}))
    await userEvent.hover(page.getByRole('textbox', {name: 'Message'}))
    await userEvent.click(newest)
    await userEvent.keyboard('{Home}')
    await expect.element(page.getByRole('article', {name: 'You: show me step 0'})).toBeVisible()
    await settled()

    const atStart = readThreadGeometry(viewport.element(), turns.length - 1)
    const atStartWritten = reportGeometry('read from the top, with the formerly evicted turns in view', atStart)
    expect(atStart.contentBottom, atStartWritten).toBeGreaterThan(0)

    await userEvent.click(latest)
    await expect.element(newest).toBeVisible()
    await settled()

    const backAtEnd = readThreadGeometry(viewport.element(), turns.length - 1)
    const backWritten = reportGeometry('pressed Latest after reading from the top', backAtEnd)
    expectNoVoidBelowTheReply(backWritten, backAtEnd)
    await expect.element(latest).toBeDisabled()

    watch.stop()
    expectRowsStayedInView(reportFrames('the whole 32-turn run, end to top and back', watch), {
      watch,
      blindStretch: BLIND_FRAMES_WHILE_JUMPING,
    })
  })

  test('a reply whose tool trace the reader collapses when the run has finished ends on its newest line', async () => {
    const connection = storyConnection({
      chunks: [
        ...createReasoningChunks(longReasoning('Searching'), 'story-reasoning-a'),
        ...createReasoningChunks(longReasoning('Confirming'), 'story-reasoning-b'),
        ...createToolCallChunks('shell', {command: 'grep -rn "resolveEveryStep" packages/'}, {result: 'no matches'}),
        ...createTextChunks('No matches: the symbol is unused and safe to delete.'),
      ],
      chunkDelay: 2,
    })
    render(() => <ThreadPane connection={connection} messages={[]} height={SHORT_PANE} width={PANEL_WIDTH} />)
    const replyTurnIndex = 1
    const viewport = page.getByRole('log')
    const watch = watchThreadRows(viewport.element())
    const latest = page.getByRole('button', {name: 'Scroll to bottom'})
    const answer = page.getByText('No matches: the symbol is unused and safe to delete.', {exact: true})
    await page.getByRole('textbox', {name: 'Message'}).fill('search for the symbol')
    await userEvent.keyboard('{Enter}')

    await expect.element(answer).toBeVisible()
    await expect.element(page.getByRole('button', {name: /Hide trace/})).toBeVisible()
    await settled()

    expectRowsStayedInView(reportFrames('the run, before anything was read', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })

    const openTrace = traceHeight(viewport.element())
    const expanded = readThreadGeometry(viewport.element(), replyTurnIndex)
    const expandedWritten = reportGeometry(`a finished run, trace open at ${Math.round(openTrace)}px`, expanded)
    expectTheTraceRenderedTall(expandedWritten, openTrace)
    expectNoVoidBelowTheReply(expandedWritten, expanded)

    await userEvent.click(page.getByRole('button', {name: /Hide trace/}))
    await expect.element(page.getByRole('button', {name: /Show trace/})).toBeVisible()
    await settled()

    const foldedTrace = traceHeight(viewport.element())
    const collapsed = readThreadGeometry(viewport.element(), replyTurnIndex)
    const collapsedWritten = reportGeometry(
      `the reader collapsed it, trace now ${Math.round(foldedTrace)}px, shrank ${Math.round(openTrace - foldedTrace)}px`,
      collapsed,
    )
    expectTheFoldShrankTheRow(collapsedWritten, openTrace - foldedTrace)
    expectNoVoidBelowTheReply(collapsedWritten, collapsed)
    await expect.element(latest).toBeDisabled()

    watch.stop()
    expectRowsStayedInView(reportFrames('the whole run and the reader collapse', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })
  })

  test('a reply with a long fenced code block ends on the line a reader last wrote', async () => {
    const turns = [prompt(0), reply(0, fencedReply(0)), prompt(1), reply(1, 'Step 1 is done.')]
    render(() => <ThreadPane connection={storyConnection()} messages={turns} height={SHORT_PANE} width={PANEL_WIDTH} />)
    const viewport = page.getByRole('log')
    const watch = watchThreadRows(viewport.element())
    const latest = page.getByRole('button', {name: 'Scroll to bottom'})
    await expect.element(page.getByText('Step 1 is done.', {exact: true})).toBeVisible()
    await settled()

    watch.stop()
    expectRowsStayedInView(reportFrames('the fence arriving, before anything was read', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })

    const geometry = readThreadGeometry(viewport.element(), turns.length - 1)
    const written = reportGeometry('a 34-line fence in the turn before the newest reply', geometry)
    expectNoVoidBelowTheReply(written, geometry)
    await expect.element(latest).toBeDisabled()
  })

  test('a short thread in a tall pane gives its reader nothing to scroll', async () => {
    const turns = [prompt(0), reply(0, 'Step 0 is done.'), prompt(1)]
    render(() => <ThreadPane connection={storyConnection()} messages={turns} height={TALL_PANE} width={PANEL_WIDTH} />)
    const viewport = page.getByRole('log')
    const watch = watchThreadRows(viewport.element())
    const latest = page.getByRole('button', {name: 'Scroll to bottom'})
    await expect.element(page.getByRole('article', {name: 'You: show me step 1'})).toBeVisible()
    await settled()

    watch.stop()
    expectRowsStayedInView(reportFrames('three turns arriving, before anything was read', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })

    const geometry = readThreadGeometry(viewport.element(), turns.length - 1)
    const written = reportGeometry('three turns in a pane several times their height', geometry)
    expect(geometry.contentBottom, written).toBeGreaterThan(0)
    expect(geometry.scrollHeight, written).toBeLessThanOrEqual(geometry.clientHeight + 1)
    await expect.element(latest).toBeDisabled()
  })

  test('a reader who scrolls up while the pane is made narrower comes back to the newest reply', async () => {
    const turns = fencedThread(EVICTION_STEPS)
    render(() => <ThreadPane connection={storyConnection()} messages={turns} height={SHORT_PANE} width="100%" />)
    const viewport = page.getByRole('log')
    const newest = page.getByText(`Step ${EVICTION_STEPS - 1} is done.`, {exact: true})
    const latest = page.getByRole('button', {name: 'Scroll to bottom'})
    await expect.element(newest).toBeVisible()
    await settled()

    await userEvent.click(newest)
    await userEvent.keyboard('{PageUp}')
    await page.viewport(760, 800)
    await userEvent.keyboard('{PageUp}')
    await expect.element(latest).toBeEnabled()

    await userEvent.click(latest)
    await expect.element(newest).toBeVisible()
    await settled()

    const geometry = readThreadGeometry(viewport.element(), turns.length - 1)
    const written = reportGeometry('pressed Latest after the pane was made narrower mid-scroll', geometry)
    expectNoVoidBelowTheReply(written, geometry)
    expectLandedOnTheEnd(written, geometry)
  })

  test('a reply with long tool output, left to finish on its own, ends flush when its trace folds away unasked', async () => {
    const output = Array.from(
      {length: TOOL_OUTPUT_LINES},
      (_, line) => `packages/app/src/generated/step-${line}.ts:${line}:  resolveEveryStep(input)`,
    ).join('\n')
    const connection = storyConnection({
      chunks: [
        ...createReasoningChunks(longReasoning('Searching'), 'story-reasoning-a'),
        ...createReasoningChunks(longReasoning('Confirming'), 'story-reasoning-b'),
        ...createToolCallChunks('shell', {command: 'grep -rn "resolveEveryStep" packages/'}, {result: output}),
        ...createTextChunks(`${TOOL_OUTPUT_LINES} call sites, all in generated steps.`),
      ],
      chunkDelay: 2,
    })
    render(() => <ThreadPane connection={connection} messages={[]} height={SHORT_PANE} width={PANEL_WIDTH} />)
    const viewport = page.getByRole('log')
    const watch = watchThreadRows(viewport.element())
    const composer = page.getByRole('textbox', {name: 'Message'})
    const running = page.getByRole('button', {name: 'Stop generating'})
    await composer.fill('search for the symbol')
    await userEvent.keyboard('{Enter}')

    await expect.element(page.getByText(`${TOOL_OUTPUT_LINES} call sites, all in generated steps.`)).toBeVisible()
    await expect.element(running).not.toBeInTheDocument()
    await settled()

    expectRowsStayedInView(reportFrames('the run, before anything was read', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })

    const openTrace = traceHeight(viewport.element())
    const finished = readThreadGeometry(viewport.element(), lastRenderedIndex(viewport.element()))
    const finishedWritten = reportGeometry(
      `the run finished on its own, trace open at ${Math.round(openTrace)}px on the newest turn`,
      finished,
    )
    expectTheTraceRenderedTall(finishedWritten, openTrace)
    expectLandedOnTheEnd(finishedWritten, finished)
    expectNoVoidBelowTheReply(finishedWritten, finished)

    await composer.fill('and the handwritten ones?')
    await userEvent.keyboard('{Enter}')
    await expect.element(page.getByRole('button', {name: /Show trace/})).toBeVisible()
    await expect.element(page.getByRole('button', {name: /Confirming step 0/}).first()).not.toBeVisible()
    await expect.element(running).not.toBeInTheDocument()
    await settled()

    const foldedTrace = traceHeight(viewport.element())
    const folded = readThreadGeometry(viewport.element(), lastRenderedIndex(viewport.element()))
    const foldedWritten = reportGeometry(
      `it folded away unasked, trace now ${Math.round(foldedTrace)}px, shrank ${Math.round(openTrace - foldedTrace)}px`,
      folded,
    )
    expectTheFoldShrankTheRow(foldedWritten, openTrace - foldedTrace)
    expectLandedOnTheEnd(foldedWritten, folded)
    expectNoVoidBelowTheReply(foldedWritten, folded)

    watch.stop()
    expectRowsStayedInView(reportFrames('the whole run and the second turn', watch), {
      watch,
      blindStretch: NO_BLIND_FRAMES,
    })
  })
})
