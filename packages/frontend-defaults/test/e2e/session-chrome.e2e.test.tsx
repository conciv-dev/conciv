import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {paneEngine} from '../utils/sample-engines.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'

describe('refreshing the conversation', () => {
  test('the session menu refuses a refresh while a reply runs, shows the reply token counts, then refreshes and says so', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    const answer = engine.gate()
    engine.reply(FakeLLM.usage({inputTokens: 1200, outputTokens: 300}), FakeLLM.text('Here is the page'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Read the page')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await answer.started
    await user.click(await screen.findByRole('button', {name: 'Session options'}))
    const options = await screen.findByRole('dialog', {name: 'Session options'})
    const refresh = await within(options).findByRole('button', {name: 'Refresh the conversation'})
    expect(refresh).toBeDisabled()

    answer.release()
    expect(await screen.findByText('Here is the page')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
    expect(refresh).toBeEnabled()
    expect(await within(options).findByText('Input')).toBeVisible()
    expect(await within(options).findByText('Output')).toBeVisible()
    await user.click(refresh)

    expect(await screen.findByText('Conversation refreshed.')).toBeVisible()
    expect(screen.getByText('Here is the page')).toBeVisible()
  })
})

describe('how full the model context is', () => {
  test('after a reply the session menu shows the share of the context window used and a bar filled to it', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.usage({contextTokens: 24_000, contextWindow: 200_000, inputTokens: 24_000}),
      FakeLLM.text('Counted'),
    )
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Count the tokens')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('Counted')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Session options'}))

    const options = await screen.findByRole('dialog', {name: 'Session options'})
    expect(await within(options).findByText('12%')).toBeVisible()
    expect(await within(options).findByText('24K / 200K')).toBeVisible()
    expect(
      await within(options).findByRole('progressbar', {name: 'Model context usage', value: {now: 12}}),
    ).toBeVisible()
  })
})

describe('a conversation too long for the model', () => {
  test('the user compacts from the overflow row, watches it compact, and goes on after the Context compacted mark', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(FakeLLM.failAfter(Object.assign(new Error('prompt is too long'), {code: 'context_overflow'})))
    const compaction = engine.gate()
    engine.reply(FakeLLM.text('A summary of the talk so far'), FakeLLM.text('Back to work'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Keep going')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const overflow = await screen.findByRole('alert', {
      name: 'This conversation is too long for the model. Compact it to keep going.',
    })
    await user.click(await within(overflow).findByRole('button', {name: 'Compact conversation'}))
    await compaction.started

    expect(await screen.findByRole('separator', {name: 'Compacting…'})).toBeVisible()
    expect(screen.getByRole('status', {name: 'Compacting context…'})).toBeVisible()
    compaction.release()
    expect(await screen.findByRole('separator', {name: 'Context compacted'})).toBeVisible()
    expect(
      screen.queryByRole('alert', {name: 'This conversation is too long for the model. Compact it to keep going.'}),
    ).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Go on')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const reply = await screen.findByRole('article', {name: 'Reply to: Go on'})
    expect(await within(reply).findByText('Back to work')).toBeVisible()
  })
})

describe('the session status chip', () => {
  test('a fresh session shows no chip, a run shows RUNNING and RUNNING 1/2 with a queued message, then DONE, and a failed run shows FAILED with its reason', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    const gate = engine.gate()
    engine.reply(
      FakeLLM.text('First answer'),
      FakeLLM.text('Second answer'),
      FakeLLM.failAfter(new Error('The model is unavailable')),
    )
    await mountShell({engine})

    const bar = await screen.findByRole('toolbar', {name: 'Session status'})
    expect(await within(bar).findByRole('status')).not.toBeInTheDocument()
    expect(await within(bar).findByText('--')).toBeVisible()

    const input = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.type(input, 'First task')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    await gate.started
    expect(await within(bar).findByRole('status')).toHaveTextContent('RUNNING')

    await user.type(input, 'Second task')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await within(bar).findByText('RUNNING 1/2')).toBeVisible()

    gate.release()
    const second = await screen.findByRole('article', {name: 'Reply to: Second task'})
    expect(await within(second).findByText('Second answer')).toBeVisible()
    expect(await within(bar).findByText('DONE')).toBeVisible()
    expect(await within(bar).findByText(/^\d{2}:\d{2}$/)).toBeVisible()
    expect(await within(bar).findByText('--')).not.toBeInTheDocument()

    await user.type(input, 'Third task')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert', {name: 'The model is unavailable'})).toBeVisible()
    const failed = page.getByRole('toolbar', {name: 'Session status', exact: true}).getByRole('status')
    await expect.element(failed).toHaveTextContent('FAILED')
    await expect.element(failed).toHaveAccessibleDescription('The model is unavailable')
    await user.hover(await within(bar).findByRole('status'))
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('The model is unavailable')
  })

  test('an edit that failed changed no file, so the status bar counts no files or lines', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(
      FakeLLM.toolError(
        'c1',
        'Edit',
        {file_path: 'src/app.ts', old_string: 'one', new_string: 'two\nthree'},
        'File does not exist.',
      ),
      FakeLLM.text('The edit did not go through'),
    )
    await mountShell({engine})

    const bar = await screen.findByRole('toolbar', {name: 'Session status'})
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Change the app')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('The edit did not go through')).toBeVisible()
    expect(await within(bar).findByText('DONE')).toBeVisible()

    expect(await within(bar).findByText('1 file')).not.toBeInTheDocument()
    expect(await within(bar).findByText('+2')).not.toBeInTheDocument()
    expect(await within(bar).findByText('−1')).not.toBeInTheDocument()
  })
})
