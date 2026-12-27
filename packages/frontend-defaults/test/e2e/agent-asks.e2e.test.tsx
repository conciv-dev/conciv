import {describe, expect, test} from 'vitest'
import {page, userEvent as browserInput} from 'vitest/browser'
import {cleanup, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {FakeLLM} from '@internal/test-utils'
import {approveFromElsewhere, sendFromElsewhere, uiAnswers} from '../utils/engine-client.js'
import {PANE_SESSION, SESSION_ADDRESS} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {mountShell} from '../utils/mount-shell.js'

describe('the agent asks for permission', () => {
  test('the ask is announced and listed with its target, the run waits, Allow once lets the tool run, and the answered card leaves the list', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(FakeLLM.execute('c1', 'release_ship', {branch: 'main'}), FakeLLM.text('Main is shipped'))
    await mountShell({engine})
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Ship main')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const list = await screen.findByRole('list', {name: 'Permission requests'})
    const ask = await within(list).findByRole('group', {name: 'Permission request'})
    expect(ask).toMatchTextContent('release_ship main')
    expect(await within(ask).findByRole('button', {name: 'Allow always'})).toBeVisible()
    expect(await within(ask).findByRole('button', {name: 'Deny'})).toBeVisible()
    expect(await screen.findByText('conciv is asking for permission.')).toBeVisible()
    const bar = screen.getByRole('toolbar', {name: 'Session status'})
    expect(within(bar).getByRole('status')).toHaveTextContent('WAITING')
    expect(screen.queryByRole('status', {name: 'Agent activity'})).not.toBeInTheDocument()
    await page.getByRole('group', {name: 'Permission request'}).getByRole('button', {name: 'Allow once'}).click()
    expect(await screen.findByText('Main is shipped')).toBeVisible()
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
  })

  test('a panel opened while a reply waits on its ask shows the reply so far, and an ask answered from another window leaves it without its buttons and the whole reply once', async () => {
    const engine = paneEngine()
    engine.reply(FakeLLM.execute('c1', 'release_ship', {branch: 'main'}), FakeLLM.text('Main is shipped'))
    const replied = sendFromElsewhere(engine, 'Ship main')
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    const reply = await screen.findByRole('article', {name: 'Reply to: Ship main'})
    expect(await within(reply).findByRole('img', {name: 'running'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Allow once'})).toBeVisible()

    await approveFromElsewhere(engine)
    await replied

    expect(await screen.findByText('Main is shipped')).toBeVisible()
    expect(screen.getAllByText('Main is shipped')).toHaveLength(1)
    expect(screen.getAllByRole('article', {name: 'Reply to: Ship main'})).toHaveLength(1)
    expect(screen.queryByRole('button', {name: 'Allow once'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Deny'})).not.toBeInTheDocument()
  })

  test('Deny refuses an ask and the tool reads denied, then on the focused card Escape denies the next ask and Ctrl+Enter allows the one after, whose call reads allowed with no Allow left, also after the panel opens again', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.execute('c1', 'release_ship', {branch: 'main'}),
      FakeLLM.execute('c2', 'release_ship', {branch: 'next'}),
      FakeLLM.execute('c3', 'release_ship', {branch: 'beta'}),
      FakeLLM.text('Beta is shipped'),
    )
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Ship a branch')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const denied = await screen.findByRole('group', {name: 'Permission request'})
    expect(denied).toMatchTextContent('release_ship main')
    await user.click(await within(denied).findByRole('button', {name: 'Deny'}))

    await expect.element(page.getByRole('group', {name: 'Permission request'})).toMatchTextContent('release_ship next')
    expect((await screen.findAllByRole('img', {name: 'denied'})).at(-1)).toBeVisible()
    const first = page.getByRole('group', {name: 'Permission request'})
    await first.click()
    await expect.element(first).toHaveFocus()
    await user.keyboard('{Escape}')

    await expect.element(page.getByRole('group', {name: 'Permission request'})).toMatchTextContent('release_ship beta')
    const second = page.getByRole('group', {name: 'Permission request'})
    await second.click()
    await expect.element(second).toHaveFocus()
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(await screen.findByText('Beta is shipped')).toBeVisible()
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
    const beta = page
      .getByRole('article', {name: 'Reply to: Ship a branch'})
      .getByRole('button', {name: /Called release_ship.*branch=beta/})
    await expect.element(beta.getByText('allowed', {exact: true})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Allow once'})).not.toBeInTheDocument()

    cleanup()
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    await expect.element(beta.getByText('allowed', {exact: true})).toBeVisible()
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
  })

  test('asks that cannot be saved offer no Allow always, and several waiting at once keep the composer in view while a card reached by keyboard scrolls into view; answering one leaves the others waiting, also after the panel opens again', async () => {
    await page.viewport(1280, 600)
    const engine = paneEngine({tools: {release_rollback: {ask: {always: false}}}})
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    const outside = engine.outside({client: 'conciv-test', session: PANE_SESSION})
    const replies = ['main', 'next', 'beta', 'rc'].map((branch) => outside.call('release_rollback', {branch}))
    const asks = page.getByRole('list', {name: 'Permission requests'}).getByRole('group', {name: 'Permission request'})
    await expect.element(asks.nth(3)).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Allow always'})).not.toBeInTheDocument()
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeInViewport()
    await browserInput.click(asks.first())
    await browserInput.keyboard('{Tab}'.repeat(9))
    await expect.element(asks.nth(3)).toBeInViewport({ratio: 1})
    await browserInput.keyboard('{Control>}{Enter}{/Control}')
    await expect(replies[3]).resolves.toEqual({content: [{type: 'text', text: '{}'}]})
    const announcements = page.getByRole('status', {name: 'conciv announcements'})
    await expect.element(announcements).toHaveTextContent('Allowed the request')
    await expect.poll(() => asks.elements()).toHaveLength(3)
    await expect.element(asks.first()).toMatchTextContent('release_rollback main')
    await browserInput.click(asks.first())
    await browserInput.keyboard('{Escape}')
    await expect.element(announcements).toHaveTextContent('Denied the request')
    await expect.poll(() => asks.elements()).toHaveLength(2)
    await expect.element(asks.first()).toMatchTextContent('release_rollback next')

    cleanup()
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    await expect.poll(() => asks.elements()).toHaveLength(2)
    await expect.element(asks.first()).toMatchTextContent('release_rollback next')
  })

  test('Stop while the card is open takes the ask away', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(FakeLLM.execute('c1', 'release_ship', {branch: 'main'}))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Ship main')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByRole('group', {name: 'Permission request'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Stop generating'}))
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Allow once'})).not.toBeInTheDocument()
  })
})

describe('the agent asks a choice', () => {
  test('the user picks one of the offered answers and the agent goes on with it', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.execute('c1', 'conciv_ui', {kind: 'choices', question: 'Which color?', options: ['Red', 'Blue']}),
      FakeLLM.text('Blue it is'),
    )
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Pick a color with me')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('Which color?')).toBeVisible()
    expect(screen.getByText('Rendered choices')).toBeVisible()
    expect(screen.getByRole('status', {name: 'Agent activity'})).toMatchTextContent('conciv_ui')
    expect(screen.getAllByRole('img', {name: 'running'}).at(-1)).toBeVisible()
    expect(screen.queryByRole('img', {name: 'complete'})).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', {name: 'Blue'}))

    expect(await screen.findByText('Blue it is')).toBeVisible()
    expect(screen.queryByRole('status', {name: 'Agent activity'})).not.toBeInTheDocument()
    expect(screen.queryByRole('img', {name: 'running'})).not.toBeInTheDocument()
    expect(screen.getAllByRole('img', {name: 'complete'}).at(-1)).toBeVisible()
    const reply = screen.getByRole('article', {name: 'Reply to: Pick a color with me'})
    expect(within(reply).getByText('Blue')).toBeVisible()
    expect(within(reply).queryByRole('button', {name: 'Red'})).not.toBeInTheDocument()
    expect(await uiAnswers(engine)).toEqual(['Blue'])
  })
})

describe('the user stops while the agent asks', () => {
  test('the open question ends as interrupted at once and stays so after the next reply, and Escape with its trace open closes the panel', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.execute('c1', 'conciv_ui', {kind: 'choices', question: 'Which color?', options: ['Red', 'Blue']}),
      FakeLLM.text('Here it is'),
    )
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Pick a color with me')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByRole('button', {name: 'Red'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Stop generating'}))

    expect(await screen.findByRole('separator', {name: 'Stopped'})).toBeVisible()
    expect(await screen.findByText('Tool execution interrupted')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Red'})).not.toBeInTheDocument()
    expect(screen.queryByRole('img', {name: 'running'})).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Never mind')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('Here it is')).toBeVisible()
    await user.click(screen.getByRole('button', {name: /Show trace/}))
    await expect.element(page.getByText('Tool execution interrupted', {exact: true})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Red'})).not.toBeInTheDocument()
    expect(screen.queryByRole('img', {name: 'running'})).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
  })
})

describe('the agent asks other kinds of question', () => {
  test('a multi-select question submits the pressed options and a typed other, and Submit waits for a choice', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.execute('c1', 'conciv_ui', {
        kind: 'choices',
        question: 'Which toppings?',
        options: ['Olives', 'Basil', 'Garlic'],
        multiSelect: true,
        allowOther: true,
      }),
      FakeLLM.text('Pizza ordered'),
    )
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Order a pizza')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('Which toppings?')).toBeVisible()
    expect(screen.getByRole('button', {name: 'Submit'})).toBeDisabled()
    await user.click(screen.getByRole('button', {name: 'Olives'}))
    await user.click(screen.getByRole('button', {name: 'Basil'}))
    await user.click(screen.getByRole('button', {name: 'Olives'}))
    expect(await screen.findByRole('button', {name: 'Basil', pressed: true})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Olives', pressed: false})).toBeVisible()
    await user.type(screen.getByRole('textbox', {name: 'Other'}), 'Chili')
    await user.click(screen.getByRole('button', {name: 'Submit'}))

    expect(await screen.findByText('Pizza ordered')).toBeVisible()
    expect(await uiAnswers(engine)).toEqual([['Basil', 'Chili']])
  })

  test.each([
    {
      kind: 'confirm',
      input: {kind: 'confirm', question: 'Delete the build folder?', detail: 'rm -r dist'},
      prompt: 'Clean the build',
      question: 'Delete the build folder?',
      detail: 'rm -r dist',
      other: 'Deny',
      button: 'Approve',
      reply: 'Build folder deleted',
      value: 'yes',
    },
    {
      kind: 'diff',
      input: {
        kind: 'diff',
        question: 'Apply this change?',
        file: 'src/title.ts',
        before: 'export const title = 1',
        after: 'export const title = 2',
      },
      prompt: 'Bump the title',
      question: 'Apply this change?',
      detail: 'src/title.ts',
      other: 'Apply',
      button: 'Reject',
      reply: 'Change dropped',
      value: 'reject',
    },
  ])(
    'a $kind question shows its detail, offers $other, and $button sends its answer',
    async ({input, prompt, question, detail, other, button, reply, value}) => {
      const user = userEvent.setup()
      const engine = paneEngine()
      engine.reply(FakeLLM.execute('c1', 'conciv_ui', input), FakeLLM.text(reply))
      await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

      await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), prompt)
      await user.click(screen.getByRole('button', {name: 'Send message'}))
      expect(await screen.findByText(question)).toBeVisible()
      await expect.element(page.getByText(detail)).toBeVisible()
      expect(screen.getByRole('button', {name: other})).toBeVisible()
      await user.click(screen.getByRole('button', {name: button}))

      expect(await screen.findByText(reply)).toBeVisible()
      expect(await uiAnswers(engine)).toEqual([value])
    },
  )

  test('a form question sends the typed text and the first select option by default, and shows the answers', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.execute('c1', 'conciv_ui', {
        kind: 'form',
        title: 'New page',
        fields: [
          {name: 'path', label: 'Path', type: 'text'},
          {name: 'layout', label: 'Layout', type: 'select', options: ['Wide', 'Narrow']},
        ],
      }),
      FakeLLM.text('Page created'),
    )
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Make a page')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const path = await screen.findByRole('textbox', {name: 'Path'})
    await user.type(path, '/pricing')
    expect(screen.getByRole('textbox', {name: 'Path'})).toBe(path)
    expect(path).toHaveFocus()
    expect(screen.getByRole('combobox', {name: 'Layout'})).toMatchTextContent('Wide')
    await user.click(screen.getByRole('button', {name: 'Submit'}))

    expect(await screen.findByText('Page created')).toBeVisible()
    expect(await uiAnswers(engine)).toEqual([{path: '/pricing', layout: 'Wide'}])
    const reply = screen.getByRole('article', {name: 'Reply to: Make a page'})
    expect(within(reply).getByText('/pricing')).toBeVisible()
  })
})
