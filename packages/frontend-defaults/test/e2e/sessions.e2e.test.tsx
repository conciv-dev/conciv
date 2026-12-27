import {describe, expect, onTestFinished, test, vi} from 'vitest'
import {page, userEvent as browserInput} from 'vitest/browser'
import {cleanup, render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {resolveModifier} from '@tanstack/hotkeys'
import {ORPCError} from '@orpc/client'
import {createMemoryHistory} from '@tanstack/solid-router'
import {createFakeEngine, FakeLLM, type FakeSession} from '@internal/test-utils'
import {pastSessions} from '../fixtures/past-sessions.js'
import {
  addSession,
  browserPagesVersion,
  browserTabsOnceCounted,
  renameFromElsewhere,
  startSessionElsewhere,
  titleSentSession,
} from '../utils/engine-client.js'
import {forgetQuickHeight, mountShell, shellEngine} from '../utils/mount-shell.js'
import {centreOn, expectWaitingLabel, launcherGroup, letGo, pointAway, pressAndMove} from '../utils/launcher-place.js'
import {returningUser} from '../utils/returning-user.js'
import {harness, MODEL, textMessage} from '../utils/sample-data.js'
import {startNewSessionInPopOut} from '../utils/pop-out.js'
import {deployWatchPlugin, sessionBadgePlugin} from '../utils/sample-plugins.js'

describe('find and switch sessions', () => {
  test('the user searches the sessions, switches to one and starts a new one, the open widget stays one browser page across the switch, and a header a plugin draws without a framework follows the session', async () => {
    const user = userEvent.setup({delay: null})
    const engine = shellEngine()
    const alpha = await addSession(engine, 'Alpha')
    const beta = await addSession(engine, 'Beta')
    await mountShell({engine, plugins: [sessionBadgePlugin], initialEntries: [`/panel/${beta}?open=true`]})
    expect(await screen.findByText(`On session ${beta}`)).toBeVisible()

    const shown = await browserTabsOnceCounted(engine, 1)
    expect(shown.tabs.map((tab) => tab.title)).toEqual([document.title])
    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'Beta'}))
    const pagesBefore = await browserPagesVersion(engine)
    await user.click(await screen.findByRole('button', {name: 'Session: Beta'}))
    expect(await screen.findByText('Today')).toBeVisible()
    expect(await screen.findByRole('option', {name: /^Alpha, Edited/})).toBeVisible()

    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    await user.type(search, 'zzz')
    expect(await screen.findByText('No sessions match')).toBeVisible()
    await user.tripleClick(search)
    await user.keyboard('Alp')
    expect(await screen.findByRole('option', {name: /^Alpha, Edited/})).toBeVisible()
    await expect.element(page.getByRole('option', {name: /^Beta, Edited/})).not.toBeInTheDocument()
    await user.tripleClick(search)
    await user.keyboard('New')
    expect(await screen.findByText('No sessions match')).toBeVisible()
    await startSessionElsewhere(engine)
    expect(await screen.findByRole('option', {name: /^New session, Edited/})).toBeVisible()

    await user.tripleClick(search)
    await user.keyboard('x'.repeat(201))
    expect(await screen.findByText("Couldn't load sessions")).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Clear search'}))
    await expect.element(search).toHaveValue('')
    await expect.element(search).toHaveFocus()
    expect(await screen.findByRole('option', {name: /^Beta, Edited/})).toBeVisible()
    expect(screen.queryByText("Couldn't load sessions")).not.toBeInTheDocument()

    await user.click(await screen.findByRole('option', {name: /^Alpha, Edited/}))
    expect(await screen.findByText('Switched to Alpha')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Alpha'})).toBeVisible()
    expect(await screen.findByText(`On session ${alpha}`)).toBeVisible()
    await expect.element(page.getByText(`On session ${beta}`)).not.toBeInTheDocument()
    const stayed = await browserTabsOnceCounted(engine, 1)
    expect(stayed.tabs.map((tab) => tab.id)).toEqual(shown.tabs.map((tab) => tab.id))
    expect(await browserPagesVersion(engine)).toBe(pagesBefore)

    await user.click(screen.getByRole('button', {name: 'Session options', description: 'Alpha'}))
    await user.click(await screen.findByRole('button', {name: 'Session: Alpha'}))
    await user.click(
      within(await screen.findByRole('dialog', {name: 'Session options'})).getByRole('button', {name: 'New session'}),
    )
    expect(await screen.findByText('Started a new session')).toBeVisible()

    await addSession(engine, 'Gamma')
    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    expect(await screen.findByRole('option', {name: /^Gamma, Edited/})).toBeVisible()

    await user.click(screen.getByRole('switch', {name: 'All projects', checked: false}))
    expect(await screen.findByRole('switch', {name: 'All projects', checked: true})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Back'}))
    expect(await screen.findByRole('dialog', {name: 'Session options'})).toBeVisible()
    expect(await screen.findByRole('switch', {name: 'All projects', checked: false})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Back'}))
    await expect.element(page.getByRole('dialog', {name: 'Session options', exact: true})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
  })
})

describe('a run in the list', () => {
  test('the picker marks the running session and names each harness, the user starts a new session, previews the running one, and hears the reply finish as the row stops running', async () => {
    const user = userEvent.setup({delay: null})
    const engine = shellEngine(
      createFakeEngine({harnesses: [harness('fake', 'alpha', MODEL), harness('beta', 'beta', MODEL)]}),
    )
    const gate = engine.gate()
    engine.reply(FakeLLM.text('Done'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Keep going')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await gate.started

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    expect(await screen.findByRole('option', {name: /, Edited .* · alpha, running$/})).toBeVisible()
    await user.click(
      within(await screen.findByRole('dialog', {name: 'Session options'})).getByRole('button', {name: 'New session'}),
    )
    expect(await screen.findByText('Started a new session')).toBeVisible()
    await titleSentSession(engine, 'Keep going')
    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    expect(await screen.findByRole('option', {name: /^Keep going, Edited .* · alpha, running$/})).toBeVisible()
    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    await user.click(search)
    expect(search).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const preview = await screen.findByRole('dialog', {name: 'Preview of Keep going'})
    expect(await within(await within(preview).findByRole('log')).findByText('Keep going')).toBeVisible()

    await user.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', {name: 'Preview of Keep going', exact: true})).not.toBeInTheDocument()
    gate.release()
    expect(await screen.findByText('conciv replied.')).toBeVisible()
    expect(await screen.findByRole('option', {name: /^Keep going, Edited .* · alpha$/})).toBeVisible()
  })
})

describe('paging the list', () => {
  test('the user moves past the first page of sessions and the next page loads', async () => {
    const user = userEvent.setup({delay: null})
    const rows: FakeSession[] = [
      {id: 'ses_pagednew'},
      ...Array.from({length: 31}, (_, offset) => ({id: `ses_paged${31 - offset}`, title: `Session ${31 - offset}`})),
    ]
    const engine = shellEngine(createFakeEngine({sessions: rows}))
    await mountShell({engine, initialEntries: ['/panel/ses_pagednew?open=true']})

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    expect(await screen.findByRole('option', {name: /^Session 31, Edited/})).toBeVisible()

    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    await user.click(search)
    const current = screen.getByRole('option', {name: /^New session, Edited/})
    await expect.element(search).toHaveAttribute('aria-activedescendant', current.id)
    await user.keyboard('{ArrowDown>29/}')
    expect(await screen.findByRole('option', {name: /^Session 1, Edited/})).toBeVisible()
  })
})

describe('swap a quick pane’s session', () => {
  test('the user picks another session from a quick pane’s pill, a pane added on another session shows the title it was renamed to elsewhere, a pane whose session the user closed stays gone when the user comes back to it through history, and coming back to a layout whose panes were all closed opens a new pane in its place', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    await addSession(engine, 'Alpha')
    const betaId = await addSession(engine, 'Beta')
    const history = createMemoryHistory({initialEntries: [`/quick?panes=${JSON.stringify([betaId])}&focus=0`]})
    await mountShell({engine, history})

    const terminal = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    await user.click(await within(terminal).findByRole('button', {name: 'Session: Beta'}))
    await user.click(await screen.findByRole('option', {name: /^Alpha, Edited/}))

    expect(await screen.findByText('Switched to Alpha')).toBeVisible()
    expect(await within(terminal).findByRole('button', {name: 'Session: Alpha'})).toBeVisible()

    await user.click(within(terminal).getByRole('button', {name: 'Split pane'}))
    const fresh = await screen.findByRole('region', {name: 'Session: New session'})
    await user.click(within(fresh).getByRole('button', {name: 'Session: New session'}))
    await user.click(await screen.findByRole('option', {name: /^Beta, Edited/}))
    expect(await screen.findByRole('region', {name: 'Session: Beta'})).toBeVisible()
    await renameFromElsewhere(engine, 'Beta', 'Beta notes')
    const beta = await screen.findByRole('region', {name: 'Session: Beta notes'})
    await user.click(within(beta).getByRole('button', {name: 'Close pane'}))
    await expect.element(page.getByRole('region', {name: 'Session: Beta notes', exact: true})).not.toBeInTheDocument()

    history.back()
    history.back()
    expect(await screen.findByRole('region', {name: 'Session: New session'})).toBeVisible()
    history.forward()
    await expect.element(page.getByRole('region', {name: 'Session: New session', exact: true})).not.toBeInTheDocument()
    expect(within(terminal).getAllByRole('button', {name: 'Close pane'})).toHaveLength(1)
    expect(screen.queryByText('This session was deleted')).not.toBeInTheDocument()
    expect(screen.getByRole('region', {name: 'Session: Alpha'})).toBeVisible()

    history.go(-3)
    expect(await within(terminal).findByRole('region', {name: 'Session: New session'})).toBeVisible()
    expect(within(terminal).getAllByRole('button', {name: 'Close pane'})).toHaveLength(1)
    history.forward()
    expect(await within(terminal).findByRole('region', {name: 'Session: Alpha'})).toBeVisible()
    await expect.element(page.getByRole('region', {name: 'Session: New session', exact: true})).not.toBeInTheDocument()
  })
})

describe('preview a session', () => {
  test('the user highlights an earlier session, reads its thread in the preview, moves between the thread and the search with the Alt arrows and closes it with Escape', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    engine.reply(FakeLLM.text('The plan has three steps'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Show me the plan')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('conciv replied.')).toBeVisible()
    await titleSentSession(engine, 'Show me the plan')

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'Show me the plan'}))
    await user.click(await screen.findByRole('button', {name: 'Session: Show me the plan'}))
    await user.click(
      within(await screen.findByRole('dialog', {name: 'Session options'})).getByRole('button', {name: 'New session'}),
    )
    expect(await screen.findByText('Started a new session')).toBeVisible()

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    await user.click(await screen.findByRole('combobox', {name: 'Search sessions'}))
    await user.keyboard('{ArrowDown}')
    const preview = await screen.findByRole('dialog', {name: 'Preview of Show me the plan'})
    expect(await within(preview).findByText('The plan has three steps')).toBeVisible()
    expect(within(preview).getAllByText('Show me the plan')).toHaveLength(2)

    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    expect(search).toHaveFocus()
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}')
    await expect.element(within(preview).getByRole('log')).toHaveFocus()
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}')
    await expect.element(search).toHaveFocus()
    expect(screen.getByRole('dialog', {name: 'Preview of Show me the plan'})).toBeVisible()

    await user.keyboard('{Escape}')
    await expect
      .element(page.getByRole('dialog', {name: 'Preview of Show me the plan', exact: true}))
      .not.toBeInTheDocument()
    expect(screen.getByRole('combobox', {name: 'Search sessions'})).toBeVisible()
  })
})

describe('preview a session that has no messages', () => {
  test('the user highlights a session nobody wrote in and the preview says it has no messages yet, then highlights one the engine can’t read and gets a Retry', async () => {
    const user = userEvent.setup()
    const unreadable = new Set<string>()
    const engine = shellEngine(
      createFakeEngine({
        handlers: {
          sessions: {
            preview: (input) => {
              if ('sessionId' in input && unreadable.has(input.sessionId))
                throw new ORPCError('NOT_FOUND', {message: 'session not found'})
              return {messages: [], earlier: null}
            },
          },
        },
      }),
    )
    unreadable.add(await addSession(engine, 'Gone'))
    await addSession(engine, 'Alpha')
    const beta = await addSession(engine, 'Beta')
    await mountShell({engine, initialEntries: [`/panel/${beta}?open=true`]})

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'Beta'}))
    await user.click(await screen.findByRole('button', {name: 'Session: Beta'}))
    expect(await screen.findByRole('option', {name: /^Alpha, Edited/})).toBeVisible()
    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    await user.click(search)
    expect(search).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const empty = await screen.findByRole('dialog', {name: 'Preview of Alpha'})
    expect(await within(empty).findByText('No messages yet')).toBeVisible()
    expect(within(empty).queryByRole('alert')).not.toBeInTheDocument()

    await user.keyboard('{ArrowDown}')
    const gone = await screen.findByRole('dialog', {name: 'Preview of Gone'})
    const failed = await within(gone).findByRole('alert')
    expect(within(failed).getByText('Couldn’t load this session.')).toBeVisible()
    expect(within(failed).getByRole('button', {name: 'Retry'})).toBeVisible()
  })
})

describe('past sessions the CLI started', () => {
  test('the picker opens on the search and All projects from the address, copies another project’s resume command, and with All projects off and the search cleared files the sessions under Yesterday and Earlier and finds one by a word of its transcript', async () => {
    const user = userEvent.setup()
    const dayBefore = new Date()
    dayBefore.setDate(dayBefore.getDate() - 1)
    vi.setSystemTime(dayBefore)
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const engine = shellEngine(createFakeEngine(pastSessions()))
    await mountShell({
      engine,
      initialEntries: ['/panel/ses_pastalpha?open=true&sessionSearch=checkout&allProjects=true'],
    })

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'Alpha'}))
    await user.click(await screen.findByRole('button', {name: 'Session: Alpha'}))
    expect(await screen.findByRole('combobox', {name: 'Search sessions'})).toHaveValue('checkout')
    expect(await screen.findByRole('switch', {name: 'All projects', checked: true})).toBeVisible()
    expect(screen.queryByRole('switch', {name: 'All projects', checked: false})).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Session: Alpha'}))
    await expect.element(page.getByRole('combobox', {name: 'Search sessions', exact: true})).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', {name: 'Session: Alpha'}))
    const search = await screen.findByRole('combobox', {name: 'Search sessions'})
    expect(search).toHaveValue('checkout')
    expect(screen.getByRole('switch', {name: 'All projects', checked: true})).toBeVisible()
    expect(
      await screen.findByRole('option', {
        name: /^Ship the checkout page, Edited .* · started externally, in storefront, select to copy the command that opens it there$/,
      }),
    ).toBeVisible()

    await user.click(search)
    expect(search).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const preview = await screen.findByRole('dialog', {name: 'Preview of Ship the checkout page'})
    expect(await within(preview).findByText('In the cart page')).toBeVisible()
    expect(within(preview).getByText('storefront')).toBeVisible()

    const copy = within(preview).getByRole('button', {name: 'Copy resume command'})
    await user.click(copy)
    expect(await within(preview).findByRole('button', {name: 'Copied'})).toBeVisible()
    expect(await within(screen.getByRole('status', {name: 'conciv announcements'})).findByText('Copied')).toBeVisible()
    expect(copy).toHaveFocus()
    await user.keyboard('{Escape}')
    await expect
      .element(page.getByRole('dialog', {name: 'Preview of Ship the checkout page', exact: true}))
      .not.toBeInTheDocument()

    await user.click(screen.getByRole('option', {name: /^Ship the checkout page, Edited/}))
    expect(await screen.findByRole('tooltip', {name: 'Copied'})).toBeVisible()
    expect(screen.getByRole('option', {name: /^Ship the checkout page, Edited/})).toBeVisible()

    await user.click(screen.getByRole('switch', {name: 'All projects', checked: true}))
    expect(await screen.findByText('No sessions match')).toBeVisible()
    expect(screen.queryByRole('option', {name: /^Ship the checkout page/})).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Clear search'}))
    await expect.element(search).toHaveValue('')
    expect(await screen.findByRole('option', {name: /^Alpha, Edited .* · started in conciv$/})).toBeVisible()
    expect(
      await screen.findByRole('option', {name: /^Fix the login form, Edited .* · started externally$/}),
    ).toBeVisible()
    expect(await screen.findByRole('option', {name: /^Tidy the footer, Edited .* · started externally$/})).toBeVisible()
    expect(screen.queryByRole('option', {name: /^Ship the checkout page/})).not.toBeInTheDocument()
    expect(screen.getByText('Today')).toBeVisible()
    expect(screen.getByText('Yesterday')).toBeVisible()
    expect(screen.getByText('Earlier')).toBeVisible()

    await user.type(search, 'cookie')
    expect(
      await screen.findByRole('option', {
        name: /^Fix the login form, Edited/,
        description: /The session cookie expires too early/,
      }),
    ).toBeVisible()
    await expect
      .element(page.getByRole('option', {name: /^Fix the login form, Edited/}).getByRole('mark'))
      .toHaveTextContent('cookie')
    expect(screen.getByText('Yesterday')).toBeVisible()
    await expect.element(page.getByText('Today', {exact: true})).not.toBeInTheDocument()
    await expect.element(page.getByText('Earlier', {exact: true})).not.toBeInTheDocument()
    await expect.element(page.getByRole('option', {name: /^Tidy the footer/})).not.toBeInTheDocument()

    await user.tripleClick(search)
    await user.keyboard('links')
    expect(await screen.findByRole('option', {name: /^Tidy the footer, Edited/})).toBeVisible()
    await expect
      .element(page.getByRole('option', {name: /^Tidy the footer, Edited/}).getByText('display', {exact: true}))
      .toBeVisible()
    expect(screen.getByText('Earlier')).toBeVisible()
    await expect.element(page.getByText('Yesterday', {exact: true})).not.toBeInTheDocument()
  })
})

describe('a long past session in the preview', () => {
  test('the user previews the newest page, moves into the thread with Alt+ArrowRight, goes to its start and the earlier messages load', async () => {
    const user = userEvent.setup()
    const messages = Array.from({length: 25}, (_, index) => index + 1).flatMap((number) => [
      textMessage(`question-${number}`, 'user', `Question ${number}`),
      textMessage(`answer-${number}`, 'assistant', `Answer ${number}`),
    ])
    const engine = shellEngine(
      createFakeEngine({
        sessions: [{id: 'ses_migrationnew'}, {id: 'ses_pastmigration', title: 'Plan the migration', messages}],
      }),
    )
    await mountShell({engine, initialEntries: ['/panel/ses_migrationnew?open=true']})

    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    await user.click(await screen.findByRole('button', {name: 'Session: New session'}))
    expect(await screen.findByRole('option', {name: /^Plan the migration, Edited/})).toBeVisible()
    const search = screen.getByRole('combobox', {name: 'Search sessions'})
    await user.click(search)
    expect(search).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    const preview = await screen.findByRole('dialog', {name: 'Preview of Plan the migration'})
    expect(await within(preview).findByRole('article', {name: 'Reply to: Question 25'})).toBeVisible()
    expect(within(preview).queryByRole('article', {name: 'You: Question 1'})).not.toBeInTheDocument()

    await user.keyboard('{Alt>}{ArrowRight}{/Alt}')
    await expect.element(within(preview).getByRole('log')).toHaveFocus()
    await browserInput.keyboard('{Home}')
    expect(await within(preview).findByRole('article', {name: 'Reply to: Question 1'})).toHaveTextContent('Answer 1')
    expect(within(preview).getByRole('log')).toHaveFocus()
    await browserInput.keyboard('{Home}')
    expect(await within(preview).findByRole('article', {name: 'You: Question 1'})).toBeVisible()
    expect(within(preview).getByRole('article', {name: 'Reply to: Question 1'})).toBeVisible()
  })
})

describe('open the chat', () => {
  test('the launcher opens a new chat, not the newest session, and after the first send the header shows the session’s title while the composer keeps its focus', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    await addSession(engine, 'Older')
    await addSession(engine, 'Newest')
    engine.reply(FakeLLM.text('On it'))
    await mountShell({engine, initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))

    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
    const composer = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.click(composer)
    await user.keyboard('Ship the header fix{Enter}')
    expect(await screen.findByText('On it')).toBeVisible()
    expect(
      await screen.findByRole('button', {name: 'Session options', description: 'Ship the header fix'}),
    ).toBeVisible()
    await expect.element(composer).toHaveFocus()
  })
})

describe('the launcher while a run works', () => {
  test('the launcher says it is busy until the reply finishes, and docked and closed its edge tab names the reply waiting and the next run working', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    const gate = engine.gate()
    engine.reply(FakeLLM.text('Finished'))
    await mountShell({engine, initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat', busy: false}))
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Run something long')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await gate.started
    await user.click(await screen.findByRole('button', {name: 'Close chat'}))

    expect(await screen.findByRole('button', {name: 'Open conciv chat', busy: true})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Open conciv chat', busy: false})).not.toBeInTheDocument()

    gate.release()
    const finished = await screen.findByRole('button', {
      name: 'Open conciv chat, conciv finished its reply',
      busy: false,
    })
    expect(finished).toBeVisible()
    expect(screen.queryByRole('button', {name: /^Open conciv chat/, busy: true})).not.toBeInTheDocument()

    await browserInput.pointer([
      {target: finished, keys: '[MouseLeft>]'},
      {coords: {x: 20, y: 400}},
      {keys: '[/MouseLeft]'},
    ])
    await browserInput.click(await screen.findByRole('button', {name: 'Show conciv launcher, 1 waiting'}))
    const again = engine.gate()
    engine.reply(FakeLLM.text('Finished again'))
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Run it again')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await again.started
    await user.click(await screen.findByRole('button', {name: 'Minimize conciv chat'}))
    expect(await screen.findByRole('button', {name: 'Show conciv launcher, working'})).toBeVisible()
    again.release()
    const sideTab = await screen.findByRole('button', {name: 'Show conciv launcher, 1 waiting'})
    expect(sideTab).toBeVisible()
    await expectWaitingLabel(sideTab)
    await browserInput.pointer([
      {target: sideTab, keys: '[MouseLeft>]'},
      {coords: {x: 300, y: 300}},
      {coords: {x: 400, y: 0}},
      {keys: '[/MouseLeft]'},
    ])
    await screen.findByRole('button', {name: 'Show conciv launcher, 1 waiting'})
    const topTab = (): HTMLElement => screen.getByRole('button', {name: 'Show conciv launcher, 1 waiting'})
    await expect
      .element(page.getByRole('button', {name: 'Show conciv launcher, 1 waiting'}))
      .toHaveAttribute('data-edge', 'top')
    await expectWaitingLabel(topTab())
  })
})

describe('the launcher while something waits for the user', () => {
  test('an ask that arrives with the panel closed shows on the launcher and opens the panel on it, and a plugin raises its own notice and takes it back while the launcher keeps its outer edge, also through a drag up and down the window', async () => {
    const user = userEvent.setup()
    const engine = returningUser(
      {
        'launcher-spot': {
          kind: 'floating',
          spot: {kind: 'point', x: 52, y: 100},
          side: {vertical: 'above', horizontal: 'right'},
        },
      },
      createFakeEngine({tools: {release_ship: {ask: {title: 'release_ship main', always: true}}}}),
    )
    const gate = engine.gate()
    engine.reply(FakeLLM.toolCall('c1', 'release_ship', {branch: 'main'}, {shipped: true}), FakeLLM.text('Done'))
    await mountShell({engine, initialEntries: ['/'], plugins: [deployWatchPlugin]})

    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await user.click(launcher)
    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Ship main')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await gate.started
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    gate.release()

    const waiting = await screen.findByRole('button', {
      name: 'Open conciv chat, release_ship main needs your permission',
    })
    expect(within(waiting).getByText('1')).toBeVisible()
    await user.click(waiting)
    const ask = await screen.findByRole('group', {name: 'Permission request'})
    await user.click(within(ask).getByRole('button', {name: 'Allow once'}))
    expect(await screen.findByText('conciv replied.')).toBeVisible()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), '/deployed')
    await user.click(await screen.findByRole('option', {name: '/deployed'}))
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(screen.getByRole('status', {name: 'conciv announcements'})).toHaveTextContent('conciv: The deploy finished')
    const labelled = await screen.findByRole('button', {name: 'Open conciv chat, The deploy finished'})
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await pointAway()
    await pressAndMove(labelled, {x: centreOn(labelled).x, y: centreOn(labelled).y - 120})
    await expect.element(launcherGroup()).toHaveAttribute('data-drag-from', 'launcher')
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await letGo()
    await pointAway()
    await expect.element(launcherGroup()).not.toHaveAttribute('data-drag-from')
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await expect.element(launcherGroup()).toHaveAttribute('data-quadrant', 'bottom-right')
    await pressAndMove(labelled, {x: centreOn(labelled).x, y: centreOn(labelled).y + 120})
    await letGo()
    await pointAway()
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await expect.element(launcherGroup()).toHaveAttribute('data-quadrant', 'bottom-right')
    await user.click(labelled)

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), '/deployed')
    await user.click(await screen.findByRole('option', {name: '/deployed'}))
    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), '/deploy-seen')
    await user.click(await screen.findByRole('option', {name: '/deploy-seen'}))
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    const unlabelled = await screen.findByRole('button', {name: 'Open conciv chat'})
    expect(unlabelled).toBeVisible()
    await expect.element(launcherGroup()).toHaveAttribute('data-label', 'left')
    await user.click(unlabelled)
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(panel).toBeVisible()
    await expect.element(launcherGroup()).toHaveAttribute('data-panel-side', 'above-right')
  })
})

describe('a run fails with a message queued', () => {
  test('the queued message goes back to the composer when the reply fails', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    const gate = engine.gate()
    engine.reply(FakeLLM.failAfter(new Error('The model is unavailable')))
    await mountShell({engine})

    const input = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.type(input, 'First task')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    await gate.started
    await user.type(input, 'Second task')
    expect(input).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('1 waiting · runs in order')).toBeVisible()

    gate.release()
    expect(await screen.findByRole('alert', {name: 'The model is unavailable'})).toBeVisible()
    expect(await within(input).findByText('Second task')).toBeVisible()
    expect(screen.queryByText('1 waiting · runs in order')).not.toBeInTheDocument()
  })
})

describe('quick terminal', () => {
  test('the user opens the quick terminal on a new pane with the hotkey, splits it with Mod+D, closes one of the two panes, closes it with the hotkey, reopens it on a new pane to split it, goes back through its panes to where it was opened and forward again to close it with the button, opened from the panel it closes back to the panel, and the panel opened from the quick terminal goes Back to it', async () => {
    const mod = resolveModifier('Mod')
    const user = userEvent.setup()
    const engine = shellEngine()
    const history = createMemoryHistory({initialEntries: ['/']})
    await mountShell({engine, history})

    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    const terminal = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    expect(terminal).toBeVisible()
    expect(await within(terminal).findByRole('button', {name: 'Session: New session'})).toBeVisible()

    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}d{/${mod}}`)
    const second = page.getByRole('region', {name: 'Session: New session'}).nth(1)
    await expect.element(second).toBeVisible()
    await second.getByRole('button', {name: 'Close pane'}).click()
    await expect.element(second).not.toBeInTheDocument()
    expect(within(terminal).getAllByRole('button', {name: /^Session: /})).toHaveLength(1)

    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()

    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    const reopened = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    expect(await within(reopened).findByRole('button', {name: 'Session: New session'})).toBeVisible()
    expect(within(reopened).getAllByRole('button', {name: /^Session: /})).toHaveLength(1)

    await user.click(within(reopened).getByRole('button', {name: 'Split pane'}))
    const split = page.getByRole('region', {name: 'Session: New session'}).nth(1)
    await expect.element(split).toBeVisible()
    expect(within(reopened).getAllByRole('button', {name: /^Session: /})).toHaveLength(2)

    history.back()
    await expect.element(split).not.toBeInTheDocument()
    expect(within(reopened).getAllByRole('button', {name: /^Session: /})).toHaveLength(1)

    history.back()
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()
    history.forward()
    const returned = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    expect(await within(returned).findByRole('button', {name: 'Session: New session'})).toBeVisible()

    await user.click(within(returned).getByRole('link', {name: 'Close quick terminal'}))
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    const composer = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    await user.click(composer)
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    expect(await screen.findByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    await expect.element(document.body).toHaveFocus()
    expect(screen.getByRole('button', {name: 'Open conciv chat'})).not.toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()

    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    const again = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    await user.click(within(again).getByRole('link', {name: 'Close quick terminal'}))
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()

    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    expect(await screen.findByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    await user.keyboard(`{${mod}>}.{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal', exact: true})).not.toBeInTheDocument()
    const chat = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await user.click(within(chat).getByRole('button', {name: 'Back'}))
    const terminalAgain = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    await expect.element(terminalAgain).toBeVisible()

    render(() => <input aria-label="A host field" />)
    const hostField = screen.getByRole('textbox', {name: 'A host field'})
    hostField.focus()
    await user.keyboard(`{${mod}>}.{/${mod}}`)
    const panelAgain = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(panelAgain).toBeVisible()
    await user.click(within(panelAgain).getByRole('textbox', {name: 'Message the conciv agent'}))
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await user.keyboard(`{${mod}>}.{/${mod}}`)
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    await expect.element(hostField).toHaveFocus()
    cleanup()

    const stale = createMemoryHistory({
      initialEntries: [`/quick?panes=${JSON.stringify(['ses_stale'])}&focus=0&open=true`, '/panel?open=true'],
      initialIndex: 1,
    })
    await mountShell({engine: shellEngine(createFakeEngine({sessions: [{id: 'ses_stale'}]})), history: stale})

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    stale.back()
    expect(await screen.findByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
  })
})

describe('quick terminal height', () => {
  test('the user resizes the quick terminal from the keyboard down to its floor', async () => {
    const user = userEvent.setup()
    forgetQuickHeight()
    await mountShell({engine: shellEngine(), initialEntries: ['/quick']})

    const handle = await screen.findByRole('separator', {name: 'Resize quick terminal height', value: {now: 416}})
    expect(handle).toBeVisible()
    expect(
      screen.queryByRole('separator', {name: 'Resize quick terminal height', value: {now: 440}}),
    ).not.toBeInTheDocument()

    await user.click(screen.getByText('quick terminal'))
    await user.tab({shift: true})
    await user.tab({shift: true})
    expect(handle).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(
      await screen.findByRole('separator', {name: 'Resize quick terminal height', value: {now: 440}}),
    ).toBeVisible()
    await user.keyboard('{ArrowUp}')
    expect(
      await screen.findByRole('separator', {name: 'Resize quick terminal height', value: {now: 416}}),
    ).toBeVisible()
    await user.keyboard('{ArrowUp>10/}')
    expect(
      await screen.findByRole('separator', {name: 'Resize quick terminal height', value: {now: 200}}),
    ).toBeVisible()
    expect(
      screen.queryByRole('separator', {name: 'Resize quick terminal height', value: {now: 176}}),
    ).not.toBeInTheDocument()
  })

  test('the quick terminal opens at the height the user left it', async () => {
    forgetQuickHeight('300')
    await mountShell({engine: shellEngine(), initialEntries: ['/quick']})

    expect(
      await screen.findByRole('separator', {name: 'Resize quick terminal height', value: {now: 300}}),
    ).toBeVisible()
    expect(
      screen.queryByRole('separator', {name: 'Resize quick terminal height', value: {now: 416}}),
    ).not.toBeInTheDocument()
  })
})

describe('the host turns the quick terminal off', () => {
  const mod = resolveModifier('Mod')

  test('the quick terminal route and hotkey do nothing', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/quick'], settings: {quickTerminal: false}})

    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    expect(launcher).toBeVisible()
    await user.hover(launcher)
    expect(await screen.findByRole('tooltip', {name: 'Open conciv chat'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'conciv quick terminal'})).not.toBeInTheDocument()

    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await user.unhover(launcher)
    await expect.element(page.getByRole('tooltip', {name: 'Open conciv chat'})).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', {name: 'conciv quick terminal'})).not.toBeInTheDocument()
  })

  test('the host moves the quick terminal to its own hotkey', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/'], settings: {quickTerminal: {hotkey: 'Mod+K'}}})

    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}k{/${mod}}`)
    const terminal = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    expect(terminal).toBeVisible()

    expect(document.body).toHaveFocus()
    await user.keyboard(`{${mod}>}\`{/${mod}}`)
    await user.hover(within(terminal).getByRole('button', {name: 'Split pane'}))
    expect(await screen.findByRole('tooltip', {name: /^Split pane/})).toBeVisible()
    expect(screen.getByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
  })
})

describe('quick pane context usage', () => {
  test('after a reply the quick pane shows how much of the model context the session used', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    engine.reply(FakeLLM.usage({inputTokens: 1200, outputTokens: 5}), FakeLLM.text('Here is the summary'))
    await mountShell({engine, initialEntries: ['/quick']})

    const terminal = await screen.findByRole('dialog', {name: 'conciv quick terminal'})
    const input = await within(terminal).findByRole('textbox', {name: 'Message the conciv agent'})
    expect(within(terminal).queryByRole('button', {name: 'Model context usage'})).not.toBeInTheDocument()
    await user.type(input, 'Summarise the work')
    await user.click(within(terminal).getByRole('button', {name: 'Send message'}))
    expect(await within(terminal).findByText('Here is the summary')).toBeVisible()

    const usage = await within(terminal).findByRole('button', {name: 'Model context usage'})
    await user.hover(usage)
    const card = await within(terminal).findByRole('group', {name: 'Model context usage'})
    expect(within(card).getByText('Input')).toBeVisible()
    expect(within(card).getByText('Output')).toBeVisible()
    expect(within(usage).getByText(/^\d+(\.\d)?K$/)).toBeVisible()
    expect(within(card).getByText(/^\d+(\.\d)?K$/)).toBeVisible()
    expect(within(card).getByText('5')).toBeVisible()
  })
})

describe('rename a session', () => {
  test('the user retries a session that did not load, cancels a rename from the connection card with Escape and the panel stays open, hears a rename fail, then renames the session, and a rename made in another browser shows in the open rail while a half-typed draft stays in the composer with its focus', async () => {
    const user = userEvent.setup()
    const startRename = async (): Promise<HTMLElement> => {
      await user.click(screen.getByRole('button', {name: 'Connection'}))
      const card = await screen.findByRole('dialog', {name: 'Connection'})
      await user.click(within(card).getByRole('button', {name: 'Rename session'}))
      return screen.findByRole('textbox', {name: 'Session title'})
    }
    const unreadable: {get?: (() => never) | undefined} = {
      get: () => {
        throw new ORPCError('INTERNAL_SERVER_ERROR', {message: 'the session could not be read'})
      },
    }
    const engine = shellEngine(createFakeEngine({sessions: [{id: 'ses_unread'}], handlers: {sessions: unreadable}}))
    await mountShell({engine, initialEntries: ['/panel/ses_unread?open=true']})

    expect(await screen.findByText("This session couldn't load")).toBeVisible()
    expect(screen.getByText('the session could not be read')).toBeVisible()
    expect(screen.getByRole('link', {name: 'New session'})).toBeVisible()
    unreadable.get = undefined
    await user.click(screen.getByRole('button', {name: 'Retry'}))
    await expect.element(page.getByText('the session could not be read')).not.toBeInTheDocument()

    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
    const draftField = await startRename()
    expect(draftField).toHaveValue('New session')
    await expect.element(draftField).toHaveFocus()
    await expect.element(page.getByRole('dialog', {name: 'Connection'})).not.toBeInTheDocument()
    await browserInput.keyboard('Draft{Escape}')
    await expect.element(page.getByRole('textbox', {name: 'Session title'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()

    const titleField = await startRename()
    expect(titleField).toHaveValue('New session')
    await expect.element(titleField).toHaveFocus()
    await user.clear(titleField)
    await user.type(titleField, `${'a'.repeat(121)}{Enter}`)

    expect(await screen.findByText('Rename failed')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()

    const retryField = await startRename()
    expect(retryField).toHaveValue('New session')
    await expect.element(retryField).toHaveFocus()
    await user.clear(retryField)
    await user.type(retryField, 'Release notes{Enter}')

    expect(await screen.findByText('Renamed to Release notes')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Release notes'})).toBeVisible()

    const composer = screen.getByRole('textbox', {name: 'Message the conciv agent'})
    await user.click(composer)
    await user.keyboard('Half a thou')
    await renameFromElsewhere(engine, 'Release notes', 'Renamed in the other browser')
    expect(
      await screen.findByRole('button', {name: 'Session options', description: 'Renamed in the other browser'}),
    ).toBeVisible()
    expect(composer).toHaveTextContent('Half a thou')
    await expect.element(composer).toHaveFocus()
  })
})

describe('an address no route matches', () => {
  test('the panel does not claim to be open behind the not-found screen, and its New session link opens a chat with its composer on a shown panel', async () => {
    const user = userEvent.setup()
    const history = createMemoryHistory({initialEntries: ['/a-retired-address?open=true']})
    await mountShell({engine: shellEngine(), history})

    expect(await screen.findByText("This session doesn't exist")).toBeVisible()
    expect(history.location.href).toBe('/a-retired-address?open=true')
    expect(screen.queryByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', {name: 'New session'}))
    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.getByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(history.location.pathname).toMatch(/^\/panel\//)
    expect(new URLSearchParams(history.location.search).get('open')).toBe('true')
  })
})

describe('pop out', () => {
  test('the user is told the pop-out window could not be reopened, and after Back to another session whose pop-out was refused, Pop out again pops out the session on screen, and starting a new session from the popped-out window brings the panel back showing', async () => {
    const history = createMemoryHistory({
      initialEntries: ['/panel/ses_earlier?open=true&popOut=lost', '/panel/ses_popout?open=true&popOut=lost'],
      initialIndex: 1,
    })
    await mountShell({
      engine: shellEngine(createFakeEngine({sessions: [{id: 'ses_earlier'}, {id: 'ses_popout'}]})),
      history,
    })

    await expect.element(page.getByText('The pop-out window could not be reopened.', {exact: true})).toBeVisible()
    await expect.element(page.getByRole('link', {name: 'Pop out again'})).toHaveAttribute('href', '/pip/ses_popout')

    history.back()
    await expect.element(page.getByRole('link', {name: 'Pop out again'})).toHaveAttribute('href', '/pip/ses_earlier')

    const user = userEvent.setup()
    render(() => <p>The host page</p>)
    render(() => <input aria-label="A host field" />)
    render(() => <input aria-label="Another host field" />)
    const popped = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await user.click(await screen.findByRole('button', {name: 'Minimize conciv chat'}))
    await expect.element(popped).not.toBeVisible()
    const hostField = screen.getByRole('textbox', {name: 'A host field'})
    hostField.focus()
    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    await expect.element(popped).toBeVisible()
    const otherField = screen.getByRole('textbox', {name: 'Another host field'})
    otherField.focus()

    await user.click(await screen.findByRole('link', {name: 'Pop out again'}))
    await expect.element(popped).not.toBeInTheDocument()
    await expect.element(otherField).toHaveFocus()
    expect(screen.getByRole('button', {name: 'Open conciv chat'})).not.toHaveFocus()
    expect(hostField).not.toHaveFocus()
    await user.click(screen.getByText('The host page'))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()

    await startNewSessionInPopOut(user)
    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(history.location.pathname).toMatch(/^\/panel\//)
  })
})
