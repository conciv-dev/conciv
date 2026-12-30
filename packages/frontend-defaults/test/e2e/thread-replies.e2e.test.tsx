import {describe, expect, test} from 'vitest'
import userEvent from '@testing-library/user-event'
import {paneEngine} from '../utils/sample-engines.js'
import {screen, within} from '@solidjs/testing-library'
import {SESSION_ADDRESS} from '../utils/sample-data.js'
import {sendFromElsewhere} from '../utils/engine-client.js'
import {reviewNotesPlugin} from '../utils/sample-plugins.js'
import {userEvent as browserInput, page} from 'vitest/browser'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {mountShell, shellEngine} from '../utils/mount-shell.js'

describe('a saved session that failed', () => {
  test('the run failure shows again when the user comes back to the session, with its Retry', async () => {
    const engine = paneEngine()
    engine.reply(FakeLLM.failAfter(new Error('The model is unavailable')))
    await sendFromElsewhere(engine, 'Are you there')
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    expect(await screen.findByRole('article', {name: 'You: Are you there'})).toBeVisible()
    const alert = await screen.findByRole('alert', {name: 'The model is unavailable'})
    expect(within(alert).getByRole('button', {name: 'Retry'})).toBeVisible()
  })
})

describe('a reply with a diagram', () => {
  test('the user reads a drawn diagram, a code block as code, and a diagram that fails to draw as its source in a code block', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(
      FakeLLM.partialText(
        '```mermaid\nthis is not a diagram\n```\n\n```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n\n```foo\nplain words\n```\n\n```js\nlet draft = 1\n``',
      ),
    )
    const streaming = engine.gate()
    engine.reply(FakeLLM.partialText('`\n\n'))
    const fenceClosed = engine.gate()
    engine.reply(FakeLLM.text('```ts\nconst total = 1 + 1\n```\n\nOne of them draws.'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Draw both')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await streaming.started
    const reply = await screen.findByRole('article', {name: 'Reply to: Draw both'})
    expect(await within(reply).findByRole('graphics-document')).toBeVisible()
    expect(screen.getByText('Responding…')).toBeVisible()
    const streamedReply = page.getByRole('article', {name: 'Reply to: Draw both'})
    const unknownLanguage = streamedReply.getByRole('group', {name: 'foo', exact: true})
    await expect.element(unknownLanguage.getByText('foo', {exact: true})).toBeVisible()
    await expect.element(unknownLanguage.getByText('plain words')).toBeVisible()
    const rewritten = streamedReply.getByRole('group', {name: 'js', exact: true})
    await expect.element(rewritten.getByText('let draft = 1')).toBeVisible()
    await expect.element(rewritten.getByText('``', {exact: true})).toBeVisible()
    streaming.release()
    await fenceClosed.started
    await expect.element(rewritten.getByText('``', {exact: true})).not.toBeInTheDocument()
    await expect.element(rewritten.getByText('let draft = 1')).toBeVisible()
    expect(screen.getByText('Responding…')).toBeVisible()
    fenceClosed.release()
    expect(await within(reply).findByText('One of them draws.')).toBeVisible()
    await expect.element(page.getByText('Responding…')).not.toBeInTheDocument()
    expect(await within(reply).findByRole('graphics-document')).toBeVisible()
    expect(within(reply).getByText('Start')).toBeVisible()
    expect(within(reply).getByText('Done')).toBeVisible()
    expect(within(reply).getAllByRole('graphics-document')).toHaveLength(1)
    const failedDiagram = streamedReply.getByRole('group', {name: 'mermaid', exact: true})
    await expect.element(failedDiagram.getByText('this is not a diagram')).toBeVisible()
    await expect.element(unknownLanguage.getByText('plain words')).toBeVisible()
    const code = streamedReply.getByRole('group', {name: 'ts', exact: true})
    await expect.element(code.getByText('ts', {exact: true})).toBeVisible()
    await expect.element(code.getByText('const total = 1 + 1')).toBeVisible()
    await expect.element(code.getByText('const', {exact: true})).toBeVisible()
  })
})

describe('a long saved session', () => {
  test('the user scrolls to the start, earlier messages load in order, and Latest brings the end back', async () => {
    await page.viewport(1280, 500)
    const engine = paneEngine()
    for (const index of Array.from({length: 26}, (_, offset) => offset + 1)) {
      engine.reply(
        FakeLLM.text(
          `Answer ${index}\n\nThe migration moves each table in its own step, checks the row counts on both sides, and keeps the old table readable until the new one has served a full day of traffic without a single error.`,
        ),
      )
      await sendFromElsewhere(engine, `Question ${index}`)
    }
    engine.reply(FakeLLM.text('A reply that lands below the reader.'))
    const slowPass = Promise.withResolvers<string>()
    engine.reply(
      ...Array.from({length: 10}, (_, step) =>
        FakeLLM.toolCall(`scan-${step}`, 'Bash', {command: `scan pass ${step}`}, {stdout: 'ok'}),
      ),
      FakeLLM.toolCall('slow', 'Bash', {command: 'the slow pass'}, () => slowPass.promise),
      FakeLLM.text('Every pass is done.'),
    )
    engine.reply(FakeLLM.text('Nothing left.'))
    engine.reply(FakeLLM.text('And nothing after that.'))
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    const last = await screen.findByRole('article', {name: 'Reply to: Question 26'})
    expect(await within(last).findByText('Answer 26')).toBeVisible()
    expect(screen.queryByRole('article', {name: 'Reply to: Question 1'})).not.toBeInTheDocument()
    const latest = page.getByRole('button', {name: 'Scroll to bottom', includeHidden: true})
    await expect.element(latest).toBeDisabled()

    await browserInput.click(last)
    expect(screen.getByRole('log')).toHaveFocus()
    await browserInput.keyboard('{Home}')
    expect(await screen.findByRole('article', {name: 'Reply to: Question 1'})).toBeVisible()
    await expect.element(latest).toBeEnabled()
    await expect.element(latest).toBeVisible()
    await expect.element(latest).toHaveTextContent('Latest')
    expect(screen.getByRole('log')).toHaveFocus()
    await browserInput.keyboard('{Home}')
    await expect.element(page.getByRole('article', {name: 'You: Question 1'})).toBeInViewport()
    const rows = screen.getAllByRole('article')
    expect(rows[0]).toHaveAccessibleName('You: Question 1')
    expect(rows[1]).toHaveAccessibleName('Reply to: Question 1')
    expect(rows[2]).toHaveAccessibleName('You: Question 2')
    expect(rows[3]).toHaveAccessibleName('Reply to: Question 2')

    const thread = screen.getByRole('log')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- a reader who does not move is the subject
    const restingAt = thread.scrollTop
    await sendFromElsewhere(engine, 'A question from elsewhere')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the arriving row is below the window
    expect(thread.scrollTop, 'a reply below the reader leaves them where they were').toBe(restingAt)

    await latest.click()
    expect(await screen.findByText('Answer 26')).toBeVisible()
    await expect.element(latest).toBeDisabled()

    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})
    await composer.fill('scan everything')
    await browserInput.keyboard('{Enter}')
    await expect.element(page.getByText('the slow pass', {exact: true})).toBeVisible()
    slowPass.resolve('done')
    await expect.element(page.getByText('Every pass is done.', {exact: true})).toBeVisible()
    await browserInput.hover(page.getByRole('button', {name: /scan pass 9/}))
    await browserInput.hover(composer)
    await composer.fill('that is all')
    await browserInput.keyboard('{Enter}')
    const settled = page.getByText('Nothing left.', {exact: true})
    await expect.element(settled).toBeVisible()
    await expect.element(settled).toBeInViewport()
    await expect.element(latest).toBeDisabled()

    await composer.fill('anything else')
    await browserInput.keyboard('{Enter}')
    await expect.element(page.getByText('And nothing after that.', {exact: true})).toBeInViewport()
  })
})

describe('a fresh session', () => {
  test('the user starts a conversation from a starter', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(FakeLLM.text('This page is a demo shop'))
    await mountShell({engine})

    expect(await screen.findByText('How can I help you today?')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Explain this page'}))

    expect(await screen.findByRole('article', {name: 'You: Explain this page'})).toBeVisible()
    const reply = await screen.findByRole('article', {name: 'Reply to: Explain this page'})
    expect(await within(reply).findByText('This page is a demo shop')).toBeVisible()
    expect(screen.queryByText('How can I help you today?')).not.toBeInTheDocument()
    expect(screen.getByRole('separator', {name: 'New session'})).toBeVisible()
  })
})

describe('a markdown reply', () => {
  test('the user reads a reply with a heading, a list and inline code', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(FakeLLM.text('## Plan\n\n- Read the page\n- Change the color\n\nRun `pnpm test` after.'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Make a plan')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    expect(await screen.findByRole('article', {name: 'You: Make a plan'})).toBeVisible()
    const reply = await screen.findByRole('article', {name: 'Reply to: Make a plan'})
    expect(await within(reply).findByText(/after\./)).toBeVisible()
    expect(within(reply).getByRole('heading', {name: 'Plan'})).toBeVisible()
    const list = within(reply).getByRole('list')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchTextContent('Read the page')
    expect(items[1]).toMatchTextContent('Change the color')
    expect(within(reply).getByRole('code')).toMatchTextContent('pnpm test')
  })
})

describe('a reply that thinks before it answers', () => {
  test('the user reads the plan row with its first line, the whole plan below it, and the trace summed up as reasoning', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.thinking('Read the cart first\nThen check the price'),
      FakeLLM.text('The fern costs ten euros'),
    )
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'What does the fern cost')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: What does the fern cost'})
    expect(await within(reply).findByText('The fern costs ten euros')).toBeVisible()
    expect(within(reply).getByRole('button', {name: /Hide trace/})).toMatchTextContent('reasoning')
    const trace = within(reply).getByRole('list', {name: 'Execution trace'})
    expect(within(trace).getByText('plan')).toBeVisible()
    expect(within(trace).getByText('Read the cart first')).toBeVisible()
    expect(within(trace).getByText(/Then check the price/)).toBeVisible()
  })
})

describe('a message with no words', () => {
  test('a note sent alone reads as a note', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(FakeLLM.text('The header is sticky now'))
    await mountShell({engine, plugins: [reviewNotesPlugin]})

    await user.click(await screen.findByRole('button', {name: 'Review'}))
    expect(await screen.findByRole('list', {name: 'Notes'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('The header is sticky now')).toBeVisible()
    const sent = screen.getByRole('article', {name: 'You: 1 note'})
    expect(within(sent).getByRole('list', {name: 'Notes on this message'})).toBeVisible()
  })
})

describe('stopping and sending again', () => {
  test('the user stops a streaming reply, keeps its text marked stopped, and sends again', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    const thinking = engine.gate()
    engine.reply(
      FakeLLM.partialText('Halfway there.\n\n```ts\nconst total = 1\n```\n\n'),
      FakeLLM.hang(),
      FakeLLM.text('Short answer'),
    )
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Take your time')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await thinking.started
    expect(await screen.findByText('Thinking…')).toBeVisible()
    thinking.release()
    const stopped = await screen.findByRole('article', {name: 'Reply to: Take your time'})
    expect(await within(stopped).findByText(/there\./)).toBeVisible()
    expect(screen.getByText('Responding…')).toBeVisible()
    const streamedCode = page
      .getByRole('article', {name: 'Reply to: Take your time'})
      .getByRole('group', {name: 'ts', exact: true})
    await expect.element(streamedCode.getByText('const total = 1')).toBeVisible()
    await expect.element(streamedCode.getByText('const', {exact: true})).toBeVisible()
    await expect.element(streamedCode.getByRole('button', {name: 'Copy'})).toBeVisible()
    expect(screen.getByText('Responding…')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Stop generating'}))

    expect(await screen.findByRole('separator', {name: 'Stopped'})).toBeVisible()
    await expect.element(streamedCode.getByText('const total = 1')).toBeVisible()
    const kept = screen.getByRole('article', {name: 'Reply to: Take your time'})
    expect(kept).toMatchTextContent('Halfway there.')
    expect(kept).not.toMatchTextContent('The very last words')
    expect(screen.getByRole('button', {name: 'Send message'})).toBeVisible()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Be quick')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Be quick'})
    expect(await within(reply).findByText('Short answer')).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Stopped'})).toBeVisible()
    expect(screen.getByRole('article', {name: 'Reply to: Take your time'})).toMatchTextContent('Halfway there.')
  })

  test('a Stop before the first word reads STOPPED as it is pressed, and the next turn leaves no reply for the stopped one', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    const gate = engine.gate()
    engine.reply(FakeLLM.text('Here it is'))
    await mountShell({engine})

    const bar = await screen.findByRole('toolbar', {name: 'Session status'})
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Wait for it')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await gate.started
    await user.click(await screen.findByRole('button', {name: 'Stop generating'}))

    expect(await within(bar).findByText('STOPPED')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Stopping the run'})).not.toBeInTheDocument()
    expect(screen.getByRole('separator', {name: 'Stopped'})).toBeVisible()
    expect(screen.getByRole('button', {name: 'Send message'})).toBeVisible()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Try again')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Try again'})
    expect(await within(reply).findByText('Here it is')).toBeVisible()
    expect(screen.queryByRole('article', {name: 'Reply to: Wait for it'})).not.toBeInTheDocument()
  })
})

describe('the actions under a reply', () => {
  test('the user copies a reply and hears it, then asks for the reply again and reads the new answer', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    engine.reply(FakeLLM.text('The first answer'), FakeLLM.text('The second answer'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Answer me')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const reply = await screen.findByRole('article', {name: 'Reply to: Answer me'})
    expect(await within(reply).findByText('The first answer')).toBeVisible()
    const actions = await screen.findByRole('toolbar', {name: 'Message actions'})
    await user.click(within(actions).getByRole('button', {name: 'Copy'}))
    expect(await screen.findByText('Copied the message')).toBeVisible()

    await user.click(within(actions).getByRole('button', {name: 'Refresh'}))
    expect(await screen.findByText('The second answer')).toBeVisible()
    expect(screen.queryByText('The first answer')).not.toBeInTheDocument()

    const streaming = engine.gate()
    engine.reply(FakeLLM.text('The third answer'))
    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Keep going')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await streaming.started

    const settled = page.getByRole('article', {name: 'Reply to: Answer me'})
    await browserInput.hover(settled)
    await expect.element(settled.getByRole('toolbar', {name: 'Message actions'})).toBeVisible()
    streaming.release()
    expect(await screen.findByText('The third answer')).toBeVisible()
  })
})
