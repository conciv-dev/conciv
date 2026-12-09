import {describe, expect, test} from 'vitest'
import {commands, page, userEvent} from 'vitest/browser'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {watchCalm} from '../fixtures/calm-watch.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {seededSession} from '../utils/sample-data.js'

describe('the calm chat plane', () => {
  test('a multi-tool run streams without dropped frames', async ({task}) => {
    const diffBefore =
      'export function total(items: Item[]): number {\n  let sum = 0\n  for (const item of items) sum += item.price\n  return sum\n}'
    const diffAfter =
      'export function total(items: readonly Item[]): number {\n  return items.reduce((sum, item) => sum + item.price * item.quantity, 0)\n}'
    const inputs = {
      Bash: (index: number) => ({command: `probe step ${index}`}),
      Read: (index: number) => ({filePath: `step-${index}.tsx`}),
      Edit: (index: number) => ({file_path: `step-${index}.tsx`, old_string: diffBefore, new_string: diffAfter}),
    }
    const twenty: Array<keyof typeof inputs> = [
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
    const steps = [...twenty, ...twenty, ...twenty]
    const engine = shellEngine()
    const held = engine.gate()
    engine.reply(
      ...steps.map((name, index) => FakeLLM.toolCall(`step-${index}`, name, inputs[name](index))),
      FakeLLM.text('All sixty steps are done.'),
    )
    await mountShell({engine})
    const input = page.getByRole('textbox', {name: 'Message the conciv agent'})

    await input.fill('run sixty tools then answer')
    await userEvent.keyboard('{Enter}')
    await expect.element(page.getByRole('article', {name: 'You: run sixty tools then answer'})).toBeVisible()
    await held.started
    const watch = watchCalm(task.name)
    await watch.checkpoint()
    const end = watch.endWhenDrawn('All sixty steps are done.')
    held.release()
    await end
    await expect.element(page.getByText('All sixty steps are done.', {exact: true})).toBeVisible()

    watch.expectSmooth()
  })

  test('a long thread at the virtualization boundary streams a run without dropped frames', async ({task}) => {
    const engine = shellEngine(createFakeEngine({sessions: [seededSession([0, 1, 2, 3, 4])], tokensPerSecond: 20}))
    const held = engine.gate()
    engine.reply(
      FakeLLM.toolCall('fill', 'Edit', {file_path: 'form.tsx', old_string: 'name', new_string: 'Ada'}),
      FakeLLM.toolCall('save', 'Bash', {command: 'save the form'}),
      FakeLLM.text('The long thread is done.'),
    )
    await mountShell({engine, initialEntries: ['/panel/ses_seeded?open=true']})
    await expect.element(page.getByRole('article', {name: 'You: seeded exchange 4'})).toBeVisible()
    await expect.element(page.getByRole('article', {name: 'You: seeded exchange 0'})).toBeInTheDocument()
    const input = page.getByRole('textbox', {name: 'Message the conciv agent'})

    await input.fill('fill and save the form')
    await userEvent.keyboard('{Enter}')
    await expect.element(page.getByRole('article', {name: 'You: fill and save the form'})).toBeVisible()
    await held.started
    const watch = watchCalm(task.name)
    await watch.checkpoint()
    const end = watch.endWhenDrawn('The long thread is done.')
    held.release()
    await end
    await expect.element(page.getByText('The long thread is done.', {exact: true})).toBeVisible()

    watch.expectSmooth()
  })

  test('a streamed code block streams without dropped frames', async ({task}) => {
    const codeLines = Array.from(
      {length: 40},
      (_, index) => `  const step${index} = await resolve(input.steps[${index}], {retries: ${index % 4}})`,
    )
    const engine = shellEngine(createFakeEngine({tokensPerSecond: 100}))
    const held = engine.gate()
    engine.reply(
      FakeLLM.text(
        [
          'Here is the helper you asked for.',
          '',
          '```ts',
          'export async function resolveEveryStep(input: PipelineInput): Promise<StepResult[]> {',
          ...codeLines,
          '  return [step0]',
          '}',
          '```',
          '',
          'That is the whole helper.',
        ].join('\n'),
      ),
    )
    await mountShell({engine})
    const input = page.getByRole('textbox', {name: 'Message the conciv agent'})

    await input.fill('write the helper that resolves every step')
    await userEvent.keyboard('{Enter}')
    await expect
      .element(page.getByRole('article', {name: 'You: write the helper that resolves every step'}))
      .toBeVisible()
    await held.started
    const watch = watchCalm(task.name)
    await watch.checkpoint()
    const end = watch.endWhenDrawn('That is the whole helper.')
    held.release()
    await end
    await expect.element(page.getByText('That is the whole helper.', {exact: true})).toBeVisible()
    const code = page.getByRole('region', {name: 'ts code'})
    const lastLine = code.getByText('return [step0]')
    await expect.element(lastLine).not.toBeInViewport()
    await expect.element(page.getByRole('button', {name: /^\d+ more lines?$/})).not.toBeInTheDocument()
    await code.click()
    await userEvent.keyboard('{End}')
    await expect.element(lastLine).toBeInViewport()

    watch.expectSmooth()
  })

  test('scrolling a 300-row reply from end to start drops no frames', async ({task}) => {
    const rows = Array.from({length: 300}, (_, offset) => {
      const index = offset + 1
      const stdout = index % 6 === 0 ? 'The indexed build artifact is available for the next verification step.' : ''
      return FakeLLM.toolCall(`step-${index}`, 'Bash', {command: `probe step ${index}`}, {stdout, exitCode: 0})
    })
    const engine = shellEngine()
    engine.reply(...rows, FakeLLM.text('All 300 probes are done.'))
    await mountShell({engine})
    const input = page.getByRole('textbox', {name: 'Message the conciv agent'})

    await input.fill('run the numbered probes')
    await userEvent.keyboard('{Enter}')
    const log = page.getByRole('log')
    await expect.element(log.getByText('All 300 probes are done.', {exact: true})).toBeInViewport()
    const viewport = log.element()
    expect(viewport.scrollTop).toBeGreaterThan(viewport.clientHeight * 5)
    const box = viewport.getBoundingClientRect()
    const centre = {x: box.left + box.width / 2, y: box.top + box.height / 2}

    const watch = watchCalm(task.name)
    await watch.checkpoint()
    const end = watch.endWhenScrolledToStart()
    for (let step = 0; step < 200 && viewport.scrollTop > 0; step += 1) {
      await commands.concivMouseWheel(centre.x, centre.y, -viewport.clientHeight)
    }
    await end
    expect(viewport.scrollTop).toBe(0)
    await expect.element(page.getByRole('article', {name: 'You: run the numbered probes'})).toBeInViewport()

    watch.expectSmooth()
  })

  test('resizing the panel over a long chat drops no frames', async ({task}) => {
    const turns = Array.from({length: 10}, (_, index) => index + 1)
    const engine = shellEngine()
    engine.reply(
      ...turns.flatMap((turn) => [
        ...Array.from({length: 62}, (_, offset) =>
          FakeLLM.toolCall(
            `turn-${turn}-step-${offset + 1}`,
            'Bash',
            {command: `probe ${turn}.${offset + 1}`},
            {stdout: '', exitCode: 0},
          ),
        ),
        FakeLLM.text(`Batch ${turn} probes are done.`),
      ]),
    )
    await mountShell({engine})
    const input = page.getByRole('textbox', {name: 'Message the conciv agent'})
    for (const turn of turns) {
      await input.fill(`run probe batch ${turn}`)
      await userEvent.keyboard('{Enter}')
      await expect.element(page.getByText(`Batch ${turn} probes are done.`, {exact: true})).toBeInViewport()
    }
    const widthHandle = page.getByRole('separator', {name: 'Resize chat width'})
    await expect.element(widthHandle).toHaveAttribute('aria-valuenow', '500')
    const box = widthHandle.element().getBoundingClientRect()
    const grip = {x: box.left + box.width / 2, y: box.top + box.height / 2}
    const stepPx = 4
    const stepsOut = 75
    const path = Array.from({length: stepsOut * 2 + 1}, (_, step) => ({
      x: grip.x - (stepsOut - Math.abs(step - stepsOut)) * stepPx,
      y: grip.y,
    }))

    const watch = watchCalm(task.name)
    await watch.checkpoint()
    await watch.endAfter(commands.concivMouseDrag(path))
    await expect.element(widthHandle).toHaveAttribute('aria-valuenow', '500')
    await expect.element(page.getByText('Batch 10 probes are done.', {exact: true})).toBeInViewport()

    watch.expectSmooth()
  })

  test('Latest from far up in a long chat glides to the end without dropped frames', async ({task}) => {
    const exchanges = Array.from({length: 25}, (_, index) => index)
    await mountShell({
      engine: shellEngine(createFakeEngine({sessions: [seededSession(exchanges)]})),
      initialEntries: ['/panel/ses_seeded?open=true'],
    })
    const last = page.getByRole('article', {name: 'You: seeded exchange 24'})
    const latest = page.getByRole('button', {name: 'Scroll to bottom', includeHidden: true})
    await expect.element(last).toBeVisible()
    await userEvent.click(last)
    await userEvent.keyboard('{Home}')
    await expect.element(page.getByRole('article', {name: 'You: seeded exchange 0'})).toBeVisible()
    await expect.element(latest).toBeEnabled()

    const watch = watchCalm(task.name)
    await watch.checkpoint()
    const end = watch.endWhenScrolledToEnd()
    await latest.click()
    await end
    await expect.element(last).toBeInViewport()
    await expect.element(latest).toBeDisabled()

    watch.expectSmooth()
  })
})
