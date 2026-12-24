import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {createFakeEngine, FakeLLM, type FakeReply, type FakeSession} from '@internal/test-utils'
import {watchCalm} from '../fixtures/calm-watch.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {returningUser} from '../utils/returning-user.js'
import {seededSession, textMessage} from '../utils/sample-data.js'

describe('the thread ends where its last message ends', () => {
  const SEEDED_ADDRESS = '/panel/ses_seeded?open=true'
  const COMPOSER = 'Message the conciv agent'
  const LATEST = 'Scroll to bottom'
  const ACTIONS = 'Message actions'
  const STOP = 'Stop generating'
  const TALL_PANE = {width: 600, height: 720}
  const FENCE_LINES = 60
  const FENCE_EVERY = 4
  const EVICTING_EXCHANGES = 20
  const SCROLLED_EXCHANGES = 20
  const TRACE_STEPS = 12
  const SCAN_LINES = 80
  const MIN_FOLD_DROP = 200
  const MAX_ESTIMATE_DRIFT = 0.2

  type ChatLocator = ReturnType<typeof page.getByRole>

  type RowGeometry = {
    readonly index: number
    readonly measured: number
    readonly accounted: number
    readonly bottom: number
  }

  type ThreadGeometry = {
    readonly scrollHeight: number
    readonly clientHeight: number
    readonly scrollTop: number
    readonly spacerHeight: number
    readonly contentBottom: number
    readonly paddingBottom: number
    readonly rows: readonly RowGeometry[]
  }

  type ThreadCheck = {
    readonly label: string
    readonly geometry: ThreadGeometry
    readonly latest: ChatLocator
  }

  type EmptyFrame = {
    readonly at: number
    readonly rows: number
    readonly viewportHeight: number
    readonly spacerHeight: number
    readonly nearestRowOffset: number
  }

  type FrameWatch = {
    readonly stop: () => EmptyFrame[]
  }

  function threadViewport(): HTMLElement {
    const viewport = document.querySelector<HTMLElement>('[role="log"][aria-live="off"]')
    if (!viewport) throw new Error('the thread viewport is not in the document')
    return viewport
  }

  function threadSpacer(viewport: HTMLElement): HTMLElement {
    const spacer = viewport.querySelector<HTMLElement>('[data-thread-list]')
    if (!spacer) throw new Error('the thread has no list spacer in the document')
    return spacer
  }

  function placedRows(viewport: HTMLElement, spacer: HTMLElement): RowGeometry[] {
    const contentTop = viewport.getBoundingClientRect().top - viewport.scrollTop
    const spacerBottom = spacer.getBoundingClientRect().top + spacer.offsetHeight
    const placed = [...spacer.querySelectorAll<HTMLElement>(':scope > [data-index]')]
      .map((row) => ({index: Number(row.dataset.index), box: row.getBoundingClientRect()}))
      .toSorted((left, right) => left.box.top - right.box.top)
    return placed.map((row, position) => ({
      index: row.index,
      measured: row.box.height,
      accounted: (placed[position + 1]?.box.top ?? spacerBottom) - row.box.top,
      bottom: row.box.bottom - contentTop,
    }))
  }

  function readThreadGeometry(): ThreadGeometry {
    const viewport = threadViewport()
    const spacer = threadSpacer(viewport)
    const rows = placedRows(viewport, spacer)
    if (rows.length === 0) throw new Error('the thread rendered no turn rows to measure')
    return {
      scrollHeight: viewport.scrollHeight,
      clientHeight: viewport.clientHeight,
      scrollTop: viewport.scrollTop,
      spacerHeight: spacer.offsetHeight,
      contentBottom: Math.max(...rows.map((row) => row.bottom)),
      paddingBottom: Number.parseFloat(getComputedStyle(viewport).paddingBottom),
      rows,
    }
  }

  function describeThread(label: string, geometry: ThreadGeometry): string {
    const viewport = `scrollHeight ${Math.round(geometry.scrollHeight)}, clientHeight ${Math.round(
      geometry.clientHeight,
    )}, scrollTop ${Math.round(geometry.scrollTop)}`
    const content = `spacer ${Math.round(geometry.spacerHeight)}, last rendered row bottom ${Math.round(
      geometry.contentBottom,
    )}, viewport padding-bottom ${geometry.paddingBottom}`
    const rows = geometry.rows.map(
      (row) => `  turn ${row.index}: renders ${Math.round(row.measured)}, spacer accounts ${Math.round(row.accounted)}`,
    )
    return [label, `  ${viewport}`, `  ${content}`, ...rows].join('\n')
  }

  function watchEmptyFrames(viewport: HTMLElement): FrameWatch {
    const spacer = threadSpacer(viewport)
    const shown = new Map<Element, boolean>()
    const offsets = new Map<Element, number>()
    const attached = new Set<Element>()
    const empty: EmptyFrame[] = []
    const spacerBox = {height: 0}
    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) spacerBox.height = entry.contentRect.height
    })
    const rows = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          shown.set(entry.target, entry.isIntersecting)
          offsets.set(entry.target, entry.boundingClientRect.top - (entry.rootBounds?.top ?? 0))
        }
        if (shown.size === 0 || spacer.childElementCount === 0) return
        if ([...shown.values()].some(Boolean)) return
        const distances = [...offsets.values()].map((offset) => Math.abs(offset))
        empty.push({
          at: Math.round(entries[0]?.time ?? 0),
          rows: spacer.childElementCount,
          viewportHeight: entries[0]?.rootBounds?.height ?? 0,
          spacerHeight: spacerBox.height,
          nearestRowOffset: distances.length === 0 ? 0 : Math.round(Math.min(...distances)),
        })
      },
      {root: viewport, threshold: 0},
    )
    const follow = (): void => {
      for (const row of Array.from(spacer.children)) {
        if (attached.has(row)) continue
        attached.add(row)
        rows.observe(row)
      }
      for (const row of Array.from(attached)) {
        if (row.isConnected) continue
        rows.unobserve(row)
        attached.delete(row)
        shown.delete(row)
        offsets.delete(row)
      }
    }
    const children = new MutationObserver(follow)
    children.observe(spacer, {childList: true})
    resize.observe(spacer)
    follow()
    return {
      stop: () => {
        children.disconnect()
        rows.disconnect()
        resize.disconnect()
        return empty
      },
    }
  }

  function describeEmptyFrames(frames: readonly EmptyFrame[]): string {
    if (frames.length === 0) return 'no observed frame left the thread viewport empty while rows existed'
    return frames
      .map(
        (frame) =>
          `  at ${frame.at}ms: ${frame.rows} rows, none intersecting, viewport ${Math.round(
            frame.viewportHeight,
          )}, spacer ${Math.round(frame.spacerHeight)}, nearest row ${frame.nearestRowOffset}px from the viewport top`,
      )
      .join('\n')
  }

  function lastRow(geometry: ThreadGeometry): RowGeometry {
    const row = geometry.rows.at(-1)
    if (!row) throw new Error('the thread rendered no newest turn to compare')
    return row
  }

  function scanOutput(step: number): string {
    return Array.from({length: SCAN_LINES}, (_, line) => `src/module-${step}-${line}/index.ts: ${line} matches`).join(
      '\n',
    )
  }

  function scanSteps(steps: number): FakeReply[] {
    return Array.from({length: steps}, (_, step) =>
      FakeLLM.toolCall(
        `scan-${step}`,
        'Bash',
        {command: `scan the tree, pass ${step}`},
        {stdout: scanOutput(step), exitCode: 0},
      ),
    )
  }

  function allowedScrollHeight(geometry: ThreadGeometry): number {
    return Math.max(geometry.clientHeight, geometry.contentBottom + geometry.paddingBottom) + 1
  }

  function expectEndOfThread(check: ThreadCheck): void {
    const report = describeThread(check.label, check.geometry)
    console.info(report)
    expect(check.geometry.scrollHeight, report).toBeLessThanOrEqual(allowedScrollHeight(check.geometry))
    expect(check.latest.element(), report).toBeDisabled()
  }

  function fencedAnswer(index: number): string {
    const lines = Array.from(
      {length: FENCE_LINES},
      (_, line) => `  const step${line} = await resolve(input.steps[${line}], {retries: ${line % 4}})`,
    )
    return [
      `Pass ${index} rewrites the pipeline.`,
      '',
      '```ts',
      `export async function pass${index}(input: PipelineInput): Promise<StepResult[]> {`,
      ...lines,
      '  return [step0]',
      '}',
      '```',
      '',
      `That is pass ${index}.`,
    ].join('\n')
  }

  function fencedSession(exchanges: number): FakeSession {
    return {
      id: 'ses_seeded',
      title: 'Seeded thread',
      messages: Array.from({length: exchanges}, (_, index) => index).flatMap((index) => [
        textMessage(`seeded-question-${index}`, 'user', `seeded exchange ${index}`),
        textMessage(
          `seeded-answer-${index}`,
          'assistant',
          index % FENCE_EVERY === 0 ? fencedAnswer(index) : `seeded answer ${index}`,
        ),
      ]),
    }
  }

  function latestControl(): ChatLocator {
    return page.getByRole('button', {name: LATEST, includeHidden: true})
  }

  function askedBy(prompt: string): ChatLocator {
    return page.getByRole('article', {name: `You: ${prompt}`})
  }

  function actionBar(): ChatLocator {
    return page.getByRole('toolbar', {name: ACTIONS}).last()
  }

  test('a long thread whose evicted turns carry code fences stops at its newest reply', async ({task}) => {
    const lastAnswer = `seeded answer ${EVICTING_EXCHANGES - 1}`
    await mountShell({
      engine: returningUser(
        {'panel-size': TALL_PANE},
        createFakeEngine({sessions: [fencedSession(EVICTING_EXCHANGES)]}),
      ),
      initialEntries: [SEEDED_ADDRESS],
    })
    const latest = latestControl()
    const lastPrompt = askedBy(`seeded exchange ${EVICTING_EXCHANGES - 1}`)
    await expect.element(page.getByText(lastAnswer, {exact: true})).toBeInTheDocument()
    const frames = watchEmptyFrames(threadViewport())
    const watch = watchCalm(task.name)
    await watch.checkpoint()
    await watch.endWhenDrawn(lastAnswer)
    const emptyFrames = frames.stop()

    expect(emptyFrames.length, describeEmptyFrames(emptyFrames)).toBe(0)
    await expect.element(actionBar()).toBeVisible()
    const evicted = readThreadGeometry()
    expectEndOfThread({label: `${task.name}: at the end, early turns evicted`, geometry: evicted, latest})

    await userEvent.click(lastPrompt)
    await userEvent.keyboard('{Home}')
    await expect.element(askedBy('seeded exchange 0')).toBeVisible()
    await watch.checkpoint()
    console.info(describeThread(`${task.name}: at the start, the early turns rendered`, readThreadGeometry()))

    await latest.click()
    await expect.element(lastPrompt).toBeInViewport()
    await watch.checkpoint()
    await watch.endWhenDrawn(lastAnswer)

    const measured = readThreadGeometry()
    expectEndOfThread({label: `${task.name}: back at the end, early turns measured`, geometry: measured, latest})
    expect(
      Math.abs(evicted.spacerHeight - measured.spacerHeight),
      [
        describeThread(`${task.name}: at the end, early turns evicted`, evicted),
        describeThread(`${task.name}: back at the end, early turns measured`, measured),
      ].join('\n'),
    ).toBeLessThanOrEqual(measured.spacerHeight * MAX_ESTIMATE_DRIFT)
  })

  test('a reply whose tool trace the reader folds stops at its last line', async ({task}) => {
    const answer = 'The scan found every match.'
    const second = 'The second scan found every match too.'
    const third = 'Nothing left to scan.'
    const engine = shellEngine(createFakeEngine({tokensPerSecond: 200}))
    engine.reply(...scanSteps(TRACE_STEPS), FakeLLM.text(answer))
    engine.reply(...scanSteps(TRACE_STEPS), FakeLLM.text(second))
    engine.reply(FakeLLM.text(third))
    await mountShell({engine})
    const latest = latestControl()
    const input = page.getByRole('textbox', {name: COMPOSER})

    await input.fill('scan the tree and report')
    await userEvent.keyboard('{Enter}')
    await expect.element(askedBy('scan the tree and report')).toBeInTheDocument()
    const frames = watchEmptyFrames(threadViewport())
    const watch = watchCalm(task.name)
    await watch.endWhenDrawn(answer)
    await watch.checkpoint()
    const emptyFrames = frames.stop()

    expect(emptyFrames.length, describeEmptyFrames(emptyFrames)).toBe(0)
    const openTrace = page.getByRole('button', {name: /Hide trace$/})
    await expect.element(openTrace).toBeVisible()
    await expect.element(actionBar()).toBeVisible()
    const open = readThreadGeometry()
    expectEndOfThread({label: `${task.name}: the trace still open`, geometry: open, latest})

    await openTrace.click()
    await expect.element(page.getByRole('button', {name: /Show trace$/})).toBeVisible()
    await watch.checkpoint()
    await watch.endWhenDrawn(answer)

    const folded = readThreadGeometry()
    expectEndOfThread({label: `${task.name}: the reader folded the trace`, geometry: folded, latest})
    expect(
      lastRow(open).measured - lastRow(folded).measured,
      [
        describeThread(`${task.name}: the trace still open`, open),
        describeThread(`${task.name}: the reader folded the trace`, folded),
      ].join('\n'),
    ).toBeGreaterThan(MIN_FOLD_DROP)

    await input.fill('scan the tree once more')
    await userEvent.keyboard('{Enter}')
    await expect.element(askedBy('scan the tree once more')).toBeInTheDocument()
    await watch.endWhenDrawn(second)
    await watch.checkpoint()

    const newestTraceHeader = page.getByRole('button', {name: /Hide trace$/}).last()
    await expect.element(newestTraceHeader).toBeVisible()
    await userEvent.hover(newestTraceHeader)
    await userEvent.hover(input)

    await input.fill('that is enough scanning')
    await userEvent.keyboard('{Enter}')
    await expect.element(askedBy('that is enough scanning')).toBeInTheDocument()
    const strandedFrames = watchEmptyFrames(threadViewport())
    await watch.endWhenDrawn(third)
    await watch.checkpoint()
    const strandedEmpty = strandedFrames.stop()

    expect(strandedEmpty.length, describeEmptyFrames(strandedEmpty)).toBe(0)
    await expect.element(actionBar()).toBeVisible()
    expectEndOfThread({
      label: `${task.name}: a hovered row moved under the glide`,
      geometry: readThreadGeometry(),
      latest,
    })
  })

  test('a short session in a tall pane stops at its newest reply', async ({task}) => {
    const answer = 'The short thread is done.'
    const engine = returningUser(
      {'panel-size': TALL_PANE},
      createFakeEngine({sessions: [seededSession([0, 1])], tokensPerSecond: 200}),
    )
    engine.reply(FakeLLM.text(answer))
    await mountShell({engine, initialEntries: [SEEDED_ADDRESS]})
    const latest = latestControl()
    const input = page.getByRole('textbox', {name: COMPOSER})
    await expect.element(askedBy('seeded exchange 1')).toBeVisible()

    await input.fill('one more short turn')
    await userEvent.keyboard('{Enter}')
    await expect.element(askedBy('one more short turn')).toBeInTheDocument()
    const frames = watchEmptyFrames(threadViewport())
    const watch = watchCalm(task.name)
    await watch.endWhenDrawn(answer)
    await watch.checkpoint()
    const emptyFrames = frames.stop()

    expect(emptyFrames.length, describeEmptyFrames(emptyFrames)).toBe(0)
    await expect.element(actionBar()).toBeVisible()

    const geometry = readThreadGeometry()
    expect(geometry.contentBottom, describeThread(`${task.name}: the pane`, geometry)).toBeLessThan(
      geometry.clientHeight,
    )
    expectEndOfThread({label: `${task.name}: three turns in a tall pane`, geometry, latest})
  })

  test('a reader who scrolls back while a reply streams lands at its end on Latest', async ({task}) => {
    const answer = 'The reader came back to the end.'
    const engine = returningUser(
      {'panel-size': TALL_PANE},
      createFakeEngine({sessions: [seededSession(Array.from({length: SCROLLED_EXCHANGES}, (_, index) => index))]}),
    )
    const held = engine.gate()
    engine.reply(
      FakeLLM.toolCall('reread', 'Read', {filePath: 'thread.tsx'}, 'the thread is long'),
      FakeLLM.text(answer),
    )
    await mountShell({engine, initialEntries: [SEEDED_ADDRESS]})
    const latest = latestControl()
    const input = page.getByRole('textbox', {name: COMPOSER})
    await expect.element(askedBy(`seeded exchange ${SCROLLED_EXCHANGES - 1}`)).toBeVisible()

    await input.fill('read the thread again')
    await userEvent.keyboard('{Enter}')
    const prompt = askedBy('read the thread again')
    await expect.element(prompt).toBeVisible()
    await held.started
    await userEvent.click(prompt)
    await userEvent.keyboard('{Home}')
    await expect.element(askedBy('seeded exchange 0')).toBeVisible()
    const frames = watchEmptyFrames(threadViewport())
    held.release()
    await expect.element(page.getByRole('button', {name: STOP})).not.toBeInTheDocument()
    const emptyFrames = frames.stop()

    expect(emptyFrames.length, describeEmptyFrames(emptyFrames)).toBe(0)
    await expect.element(latest).toBeEnabled()

    await latest.click()
    await expect.element(page.getByText(answer, {exact: true})).toBeInViewport()
    await expect.element(actionBar()).toBeVisible()
    const watch = watchCalm(task.name)
    await watch.checkpoint()
    await watch.endWhenDrawn(answer)

    expectEndOfThread({label: `${task.name}: back at the end after reading up`, geometry: readThreadGeometry(), latest})
  })
})
