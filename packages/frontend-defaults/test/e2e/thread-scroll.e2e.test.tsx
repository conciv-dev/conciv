import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp, page, userEvent, type Locator} from 'vitest/browser'
import {waitForElementToBeRemoved} from '@solidjs/testing-library'
import {FakeLLM, type FakeEngine, type FakeReply} from '@internal/test-utils'
import {sendFromElsewhere} from '../utils/engine-client.js'
import {mountShell} from '../utils/mount-shell.js'
import {PANE_SESSION, seededSession, SESSION_ADDRESS} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'

describe('thread scrolling', () => {
  const FINAL_ANSWER = 'All one hundred and twenty steps are done.'
  const BEFORE_EDIT =
    'export function total(items: Item[]): number {\n  let sum = 0\n  for (const item of items) sum += item.price\n  return sum\n}'
  const AFTER_EDIT =
    'export function total(items: readonly Item[]): number {\n  return items.reduce((sum, item) => sum + item.price * item.quantity, 0)\n}'
  const TOOL_PATTERN: readonly ('Bash' | 'Read' | 'Edit')[] = [
    'Bash',
    'Read',
    'Bash',
    'Read',
    'Bash',
    'Edit',
    'Bash',
    'Read',
    'Bash',
    'Read',
    'Edit',
    'Read',
    'Bash',
    'Read',
    'Bash',
    'Edit',
    'Bash',
    'Read',
    'Bash',
    'Read',
  ]
  const TOOL_LINE = /probe step (\d+)(?!\d)|step-(\d+)\.tsx/
  const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

  function toolSteps(): FakeReply[] {
    return Array.from({length: 6}, () => TOOL_PATTERN)
      .flat()
      .map((name, index) => {
        const id = `step-${index}`
        const path = `${id}.tsx`
        if (name === 'Read') return FakeLLM.toolCall(id, name, {filePath: path})
        if (name === 'Edit')
          return FakeLLM.toolCall(id, name, {file_path: path, old_string: BEFORE_EDIT, new_string: AFTER_EDIT})
        return FakeLLM.toolCall(id, name, {command: `probe step ${index}`})
      })
  }

  function gatedTools(engine: FakeEngine, steps: FakeReply[]) {
    const gate = engine.gate()
    engine.reply(...steps)
    return gate
  }

  function latestButton(): Locator {
    return page.getByRole('button', {name: 'Scroll to bottom', includeHidden: true})
  }

  function traceFor(prompt: string): Locator {
    return page.getByRole('article', {name: `Reply to: ${prompt}`}).getByRole('list', {name: 'Execution trace'})
  }

  function toolLine(trace: Locator, index: number): Locator {
    return trace.getByRole('button', {name: new RegExp(`probe step ${index}(?!\\d)|step-${index}\\.tsx`)})
  }

  function composer(): Locator {
    return page.getByRole('textbox', {name: 'Message the conciv agent'})
  }

  async function send(text: string): Promise<void> {
    await composer().fill(text)
    await userEvent.keyboard('{Enter}')
  }

  function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()))
  }

  function frameAfterClick<T>(button: Locator, read: () => T | Promise<T>): Promise<T> {
    return new Promise((resolve) => {
      button.element().addEventListener('click', () => requestAnimationFrame(() => resolve(read())), {once: true})
    })
  }

  function inThread(element: Element | null, log: Element): boolean {
    if (!element) return false
    const row = element.getBoundingClientRect()
    const viewport = log.getBoundingClientRect()
    return row.height > 0 && row.bottom > viewport.top && row.top < viewport.bottom
  }

  function scrollRemaining(log: Element): number {
    return log.scrollHeight - log.clientHeight - log.scrollTop
  }

  async function preferMotion(value: 'reduce' | 'no-preference'): Promise<void> {
    await cdp().send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]})
    await expect.poll(() => matchMedia(MOTION_QUERY).matches).toBe(value === 'reduce')
  }

  async function inspectTrace(trace: Locator, log: Element): Promise<void> {
    const read = new Set<number>()
    const advance = Math.floor(log.clientHeight / 2)
    for (;;) {
      const rows = trace
        .getByRole('listitem')
        .elements()
        .map((row) => row.getBoundingClientRect())
      for (const [index, row] of rows.slice(1).entries()) {
        const previous = rows[index]
        if (previous) expect(previous.bottom).toBeLessThanOrEqual(row.top)
      }
      for (const line of trace.getByRole('button', {name: TOOL_LINE}).elements()) {
        if (!inThread(line, log)) continue
        const match = TOOL_LINE.exec(line.textContent ?? '')
        if (match) read.add(Number(match[1] ?? match[2]))
      }
      const remaining = scrollRemaining(log)
      if (remaining <= 1) break
      const from = log.scrollTop
      await userEvent.keyboard('{PageDown}')
      let previous = log.scrollTop
      let stableFrames = 0
      while (stableFrames < 3) {
        await nextFrame()
        const current = log.scrollTop
        stableFrames = current === previous ? stableFrames + 1 : 0
        previous = current
      }
      expect(log.scrollTop - from).toBeGreaterThanOrEqual(Math.min(advance, remaining) - 1)
    }
    expect([...read]).toEqual(Array.from({length: 120}, (_, index) => index))
  }

  describe('a long reply streams while the reader follows, reads up and comes back', () => {
    test('the reader follows, reads up through a growing trace, interrupts Latest and sees every tool line', async () => {
      await page.viewport(1280, 700)
      onTestFinished(() => preferMotion('reduce'))
      await preferMotion('no-preference')
      const engine = paneEngine()
      const precedingPrompt = 'Show the earlier code'
      const codeLines = Array.from({length: 50}, (_, index) => `const entry${index} = ${index}`)
      const afterCode = Array.from({length: 18}, (_, index) => `Step ${index} explains what the earlier code did.`)
      engine.reply(FakeLLM.text(['```ts', ...codeLines, '```', '', afterCode.join('\n\n')].join('\n')))
      await sendFromElsewhere(engine, precedingPrompt)

      const outputText = 'Probe output line 0'
      const steps = toolSteps()
      steps[40] = FakeLLM.toolCall('step-40', 'Bash', {command: 'probe step 40'}, {stdout: outputText, exitCode: 0})
      const begin = gatedTools(engine, steps.slice(0, 44))
      const whileReading = gatedTools(engine, steps.slice(44, 64))
      const afterInnerWheel = gatedTools(engine, steps.slice(64, 84))
      const afterLatest = gatedTools(engine, steps.slice(84, 104))
      const finish = gatedTools(engine, steps.slice(104))
      engine.reply(FakeLLM.text(FINAL_ANSWER))
      await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

      const log = page.getByRole('log')
      const preceding = log.getByRole('article', {name: `You: ${precedingPrompt}`})
      const latest = latestButton()
      await expect.element(log.getByText(afterCode.at(-1) ?? '')).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      await log.click()
      await userEvent.keyboard('{Home}')
      await expect.element(preceding).toBeInViewport()
      await expect.element(latest).toBeEnabled()

      const prompt = 'Run one hundred and twenty tools'
      const sentMessage = log.getByRole('article', {name: `You: ${prompt}`})
      const trace = traceFor(prompt)
      await send(prompt)
      await begin.started
      await expect.element(sentMessage).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      begin.release()
      await whileReading.started
      await expect.element(toolLine(trace, 43)).toBeInViewport()
      await expect.element(latest).toBeDisabled()

      const viewport = log.element()
      const bashLine = toolLine(trace, 40)
      const bashRow = trace.getByRole('listitem').filter({has: page.getByRole('button', {name: /probe step 40(?!\d)/})})
      const firstLine = bashRow.getByRole('group', {name: 'Output'}).getByText(outputText, {exact: true})
      await expect.element(firstLine).toBeVisible()
      await bashLine.click()
      await expect.element(bashLine).toHaveAttribute('aria-expanded', 'false')
      await expect
        .poll(() =>
          Math.abs(
            bashRow.element().getBoundingClientRect().height - bashLine.element().getBoundingClientRect().height,
          ),
        )
        .toBeLessThanOrEqual(1)
      const firstOutputFrame = frameAfterClick(bashLine, () => inThread(firstLine.query(), viewport))
      await bashLine.click()
      expect(await firstOutputFrame).toBe(true)

      const beforeReading = viewport.scrollTop
      await userEvent.wheel(log, {delta: {y: -(viewport.clientHeight + 200)}})
      await expect.poll(() => viewport.scrollTop).toBeLessThan(beforeReading)
      const toolLines = trace.getByRole('button', {name: TOOL_LINE})
      const readableLine = () => {
        const bounds = viewport.getBoundingClientRect()
        return toolLines.elements().find((line) => {
          const rect = line.getBoundingClientRect()
          return rect.height > 0 && rect.top >= bounds.top && rect.bottom <= bounds.bottom
        })
      }
      await expect.poll(() => readableLine() !== undefined).toBe(true)
      const reading = readableLine()
      if (!reading) throw new Error('Expected a readable tool line after scrolling up')
      const readingTop = reading.getBoundingClientRect().top
      whileReading.release()
      await afterInnerWheel.started
      await expect.element(toolLine(trace, 63)).toBeInTheDocument()
      await expect.poll(() => Math.abs(reading.getBoundingClientRect().top - readingTop)).toBeLessThanOrEqual(1)
      await expect.element(latest).toBeEnabled()

      await sentMessage.click()
      await expect.element(log).toHaveFocus()
      await userEvent.keyboard('{Home}')
      const code = log.getByRole('region', {name: 'ts code'})
      await expect.element(code).toBeInViewport()
      await expect.poll(() => viewport.scrollTop).toBe(0)
      const outerTop = viewport.scrollTop
      const codeTop = code.element().scrollTop
      expect(scrollRemaining(code.element())).toBeGreaterThan(0)
      await userEvent.wheel(code, {delta: {y: scrollRemaining(viewport) + 1}})
      await expect.poll(() => code.element().scrollTop).toBeGreaterThan(codeTop)
      afterInnerWheel.release()
      await afterLatest.started
      await expect.element(toolLine(trace, 83)).toBeInTheDocument()
      expect(viewport.scrollTop).toBeCloseTo(outerTop, 0)
      await expect.element(latest).toBeEnabled()

      await latest.click()
      await expect.element(latest).toBeDisabled()
      afterLatest.release()
      await finish.started
      await expect.element(toolLine(trace, 103)).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      finish.release()
      const last = log.getByText(FINAL_ANSWER, {exact: true})
      await expect.element(last).toBeInViewport()

      await userEvent.wheel(log, {delta: {y: -viewport.clientHeight}})
      await expect.element(latest).toBeEnabled()
      const beforeGlide = viewport.scrollTop
      await latest.click()
      await expect.poll(() => viewport.scrollTop).toBeGreaterThan(beforeGlide)
      await userEvent.wheel(log, {delta: {y: -viewport.clientHeight}})
      await expect.poll(() => viewport.scrollTop).toBeLessThan(beforeGlide)
      const interrupted = viewport.scrollTop
      await nextFrame()
      await nextFrame()
      expect(viewport.scrollTop).toBeLessThanOrEqual(interrupted)
      await expect.element(latest).toBeEnabled()
      await latest.click()
      await expect.element(last).toBeInViewport()
      await expect.element(latest).toBeDisabled()

      await last.click()
      await preferMotion('reduce')
      await userEvent.keyboard('{Home}')
      await expect.element(preceding).toBeInViewport()
      await expect.poll(() => viewport.scrollTop).toBe(0)
      await inspectTrace(trace, viewport)
      await last.click()
      await userEvent.keyboard('{Home}')
      await expect.element(preceding).toBeInViewport()
      await userEvent.keyboard('{End}')
      await expect.element(last).toBeInViewport()
      await expect.element(latest).toBeDisabled()
    })
  })

  describe('older history, Latest and another session', () => {
    test('prepending history keeps the reader in place, and Latest and session switches land at the end', async () => {
      await page.viewport(1280, 700)
      const archive = seededSession(Array.from({length: 85}, (_, index) => index))
      const other = seededSession(Array.from({length: 10}, (_, index) => 100 + index))
      const engine = paneEngine({
        sessions: [
          {...archive, id: PANE_SESSION, title: 'Archived project'},
          {...other, id: 'ses_other', title: 'Another project'},
        ],
      })
      const prompt = 'Review all the changes'
      engine.reply(...toolSteps(), FakeLLM.text(FINAL_ANSWER))
      await sendFromElsewhere(engine, prompt)
      await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

      const log = page.getByRole('log')
      const last = log.getByText(FINAL_ANSWER, {exact: true})
      const first = log.getByRole('article', {name: 'You: seeded exchange 0'})
      const latest = latestButton()
      const sessionMenu = page.getByRole('button', {name: 'Session options'})
      const loading = page.getByRole('status', {name: 'Loading earlier messages'})
      await expect.element(last).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      await expect.element(first).not.toBeInTheDocument()
      const viewport = log.element()

      const firstPage = engine.hold('chat.hydrate')
      await userEvent.wheel(log, {delta: {y: viewport.clientHeight * 1.5 - viewport.scrollTop}})
      await firstPage.started
      await expect.element(loading).toBeInTheDocument()
      expect(viewport.scrollTop).toBeGreaterThan(0)
      const reading = log
        .getByRole('article')
        .elements()
        .find((article) => inThread(article, viewport))
      if (!reading) throw new Error('Expected a visible article while older history loads')
      const top = reading.getBoundingClientRect().top
      firstPage.release()
      await expect.element(loading).not.toBeInTheDocument()
      await expect.poll(() => Math.abs(reading.getBoundingClientRect().top - top)).toBeLessThanOrEqual(1)
      expect(inThread(reading, viewport)).toBe(true)

      const secondPage = engine.hold('chat.hydrate')
      await userEvent.wheel(log, {delta: {y: viewport.clientHeight * 1.5 - viewport.scrollTop}})
      await secondPage.started
      await expect.element(loading).toBeInTheDocument()
      await expect.element(latest).toBeEnabled()
      onTestFinished(() => preferMotion('reduce'))
      await preferMotion('no-preference')
      const landing = waitForElementToBeRemoved(loading.element()).then(async () => {
        await nextFrame()
        return inThread(last.query(), viewport)
      })
      const glideStart = frameAfterClick(latest, () => viewport.scrollTop)
      await latest.click()
      const glideTop = await glideStart
      await expect.poll(() => viewport.scrollTop).toBeGreaterThan(glideTop)
      expect(inThread(last.query(), viewport)).toBe(false)
      secondPage.release()
      expect(await landing).toBe(true)
      await expect.element(latest).toBeDisabled()

      await userEvent.wheel(log, {delta: {y: -viewport.clientHeight * 2}})
      await expect.element(traceFor(prompt)).toBeInViewport()
      await expect.element(last).not.toBeInViewport()
      await expect.element(latest).toBeEnabled()
      await sessionMenu.click()
      await page.getByRole('button', {name: 'Session: Archived project'}).click()
      await page.getByRole('option', {name: /^Another project, Edited/}).click()
      const otherLast = log.getByRole('article', {name: 'Reply to: seeded exchange 109'})
      await expect.element(otherLast).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      await expect.element(log.getByRole('article', {name: `Reply to: ${prompt}`})).not.toBeInTheDocument()

      await sessionMenu.click()
      await page.getByRole('button', {name: 'Session: Another project'}).click()
      await page.getByRole('option', {name: /^Archived project, Edited/}).click()
      await expect.element(last).toBeInViewport()
      await expect.element(latest).toBeDisabled()
      await expect.element(otherLast).not.toBeInTheDocument()
    })
  })

  describe('the view shrinks at the end', () => {
    test('a queued message and a taller composer keep the newest tool in view, and reduced-motion Latest lands immediately', async () => {
      await page.viewport(1280, 700)
      const engine = paneEngine()
      const steps = toolSteps()
      const output = 'Probe review output'
      steps[22] = FakeLLM.toolCall('step-22', 'Bash', {command: 'probe step 22'}, {stdout: output, exitCode: 0})
      const begin = gatedTools(engine, steps.slice(0, 24))
      const finish = gatedTools(engine, steps.slice(24))
      engine.reply(FakeLLM.text(FINAL_ANSWER), FakeLLM.text('The queued review is done.'))
      await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

      const prompt = 'Keep the newest tool in view'
      const log = page.getByRole('log')
      const latest = latestButton()
      const trace = traceFor(prompt)
      const newest = toolLine(trace, 23)
      await send(prompt)
      await begin.started
      begin.release()
      await finish.started
      await expect.element(newest).toBeInViewport()
      await expect.element(latest).toBeDisabled()

      const viewport = log.element()
      const beforeQueue = viewport.clientHeight
      await send('Review the result too')
      await expect.element(page.getByText('1 waiting · runs in order')).toBeVisible()
      await expect.poll(() => viewport.clientHeight).toBeLessThan(beforeQueue)
      await expect.element(newest).toBeInViewport()
      await expect.element(latest).toBeDisabled()

      const beforeDraft = viewport.clientHeight
      await composer().fill('Check the imports\nCheck the tests\nCheck the output\nCheck the notes')
      await expect.poll(() => viewport.clientHeight).toBeLessThan(beforeDraft)
      await expect.element(newest).toBeInViewport()
      await expect.element(latest).toBeDisabled()

      const traceText = trace.getByText(output, {exact: true})
      await expect.element(traceText).toBeInViewport()
      await traceText.click()
      await expect.element(log).toHaveFocus()
      await userEvent.keyboard('{Home}')
      await expect.element(latest).toBeEnabled()
      await expect.element(newest).not.toBeInViewport()
      expect(matchMedia(MOTION_QUERY).matches).toBe(true)
      const landing = frameAfterClick(latest, () => inThread(newest.query(), viewport))
      await latest.click()
      expect(await landing).toBe(true)
      await expect.element(latest).toBeDisabled()

      finish.release()
      const last = log.getByRole('article', {name: 'Reply to: Review the result too'})
      await expect.element(last.getByText('The queued review is done.', {exact: true})).toBeInViewport()
    })
  })
})
