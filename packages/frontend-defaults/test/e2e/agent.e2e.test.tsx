import {z} from 'zod'
import {describe, expect} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {page, userEvent} from 'vitest/browser'
import {mountShell} from '../utils/mount-shell.js'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {cleanup, screen, within} from '@solidjs/testing-library'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {openTab, releaseDesk, shipSentence, showWidget, startEngine} from '../utils/agent-widget.js'

describe('an agent reaches the page it names', () => {
  test('with no page open the call says so; each page answers the agent that names its tab, whatever session it shows, and names the plugin a component comes from; the history never holds a control kept from agents; an agent sets the model of its own widget only; a step with a value outside args comes back as the ui-sdk correction; a marked step asks the person even under a rule that allows it, offers no always, and their no comes back; a closed query reads what the other tabs hold; a step the app rules deny reads as the app refusing it; a launcher moved where the panel would be cramped moves to where the panel keeps its minimum', async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const elsewhere = await engine.newSession('Elsewhere')
    const unwatched = await engine.newSession('Unwatched')

    expect((await unwatched.tool('agent_snapshot').failure({})).message).toContain(engine.root)

    const ownTabId = BrowserTabId.parse('tab_00000000-0000-4000-8000-0000000000a1')
    const elsewhereTabId = BrowserTabId.parse('tab_00000000-0000-4000-8000-0000000000a2')
    const ownTab = await engine.event('tab.opened', {data: {tabId: ownTabId}})
    const elsewhereTab = await engine.event('tab.opened', {data: {tabId: elsewhereTabId}})
    await mountShell({
      engine: {address: engine.address},
      id: 'elsewhere-widget',
      browserTab: elsewhereTabId,
      initialEntries: [`/panel/${elsewhere.id}?open=true`],
    })
    await mountShell({
      engine: {address: engine.address},
      id: 'own-widget',
      browserTab: ownTabId,
      plugins: [releaseDesk()],
      initialEntries: [`/panel/${engine.session.id}?open=true`],
    })
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'}).nth(1)).toBeVisible()
    expect(screen.getAllByRole('textbox', {name: 'Message the conciv agent'})).toHaveLength(2)
    await ownTab.arrived
    await elsewhereTab.arrived

    expect(await engine.session.tool('agent_snapshot').call({tabId: ownTabId})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({label: expect.stringMatching(/^Model/)}),
        expect.objectContaining({label: 'Ship the release', owner: 'release-desk'}),
        expect.objectContaining({component: 'tabs', label: 'Session views'}),
      ]),
    )
    expect(await elsewhere.tool('agent_snapshot').call({tabId: elsewhereTabId})).not.toEqual(
      expect.arrayContaining([expect.objectContaining({label: 'Ship the release'})]),
    )
    expect(await elsewhere.tool('agent_snapshot').call({tabId: ownTabId})).toEqual(
      expect.arrayContaining([expect.objectContaining({label: 'Ship the release', owner: 'release-desk'})]),
    )

    const misshapen = await engine.session
      .tool('agent_act')
      .failure({tabId: ownTabId, steps: [{ref: 'Model', action: 'setValue', value: 'Sonnet 5.5'}]})
    expect(JSON.parse(misshapen.message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          message:
            'steps[0] has "value", which a step doesn\'t take: a step is { "ref": "…", "action": "…", "args": […] }. A value goes in "args", like "args": ["Sonnet 5.5"]. No step ran.',
        }),
      }),
    )

    const ownModel = screen.getAllByRole('button', {name: /^Model: /}).at(-1)
    const acted = await engine.session.tool('agent_act').call({
      tabId: ownTabId,
      steps: [
        {ref: 'Model: Opus 5.5', action: 'press'},
        {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
      ],
    })

    expect(acted).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBe(ownModel)
    expect(screen.getAllByRole('button', {name: /^Model: /})).toHaveLength(2)
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', {name: 'Signing key'}), 'sk-live-7')
    await expect.element(page.getByRole('textbox', {name: 'Signing key'})).toHaveValue('sk-live-7')
    const history = await engine.session.tool('agent_history').call({tabId: ownTabId})
    expect(history).toEqual(
      expect.arrayContaining([expect.objectContaining({source: 'agent', value: expect.anything()})]),
    )
    expect(JSON.stringify(history)).not.toContain('sk-live-7')

    const shipped = engine.session
      .tool('agent_act')
      .call({tabId: ownTabId, steps: [{ref: 'Ship the release', action: 'press'}]})
    const ask = await screen.findByRole('group', {name: 'Permission request'})
    expect(ask).toMatchTextContent(shipSentence)
    expect(within(ask).queryByRole('button', {name: 'Allow always'})).not.toBeInTheDocument()
    await userEvent.click(within(ask).getByRole('button', {name: 'Deny'}))

    expect(await shipped).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({message: `The person said no to "${shipSentence}".`}),
      }),
    )
    await expect.element(page.getByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', {name: 'Model: Sonnet 5.5'}))
    await page.getByRole('dialog', {name: 'Model'}).getByRole('option', {name: 'Opus 5.5'}).click()
    await expect.element(page.getByRole('button', {name: /^Model: /}).last()).toHaveAccessibleName('Model: Opus 5.5')

    expect(await engine.session.tool('agent_query').call({closed: true, tabId: ownTabId})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({label: 'New terminal', offPage: true, section: expect.stringContaining('Terminal')}),
      ]),
    )
    expect(await engine.session.tool('agent_snapshot').call({tabId: ownTabId})).toEqual(
      expect.arrayContaining([expect.objectContaining({label: 'Message the conciv agent'})]),
    )

    expect(
      await engine.session.tool('agent_act').call({tabId: ownTabId, steps: [{ref: 'New terminal', action: 'press'}]}),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({message: expect.stringMatching(/^The app refused press on \w+\.$/)}),
      }),
    )

    await userEvent.click(page.getByRole('button', {name: 'Minimize conciv chat'}).last())
    expect(await engine.session.tool('agent_snapshot').call({tabId: ownTabId})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'conciv launcher',
          actions: expect.arrayContaining(['dock', 'float', 'moveTo', 'pin', 'setOpen', 'setValue', 'reset']),
        }),
      ]),
    )
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId: ownTabId, steps: [{ref: 'conciv launcher', action: 'dock', args: ['left']}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    await expect.element(page.getByRole('button', {name: /^Show conciv launcher/})).toHaveAttribute('data-edge', 'left')
    expect(screen.queryByRole('button', {name: /^Open conciv chat/})).not.toBeInTheDocument()
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId: ownTabId, steps: [{ref: 'conciv launcher', action: 'float'}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: /^Open conciv chat/})).toBeVisible()
    expect(screen.queryByRole('button', {name: /^Show conciv launcher/})).not.toBeInTheDocument()

    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId: ownTabId, steps: [{ref: 'conciv launcher', action: 'dock', args: ['left']}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    await userEvent.click(page.getByRole('button', {name: /^Show conciv launcher/}))
    await expect
      .element(page.getByRole('group', {name: 'own-widget'}).getByRole('group', {name: 'conciv launcher'}))
      .toHaveAttribute('data-edge', 'left')
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId: ownTabId, steps: [{ref: 'conciv launcher', action: 'float'}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    await expect
      .element(page.getByRole('group', {name: 'own-widget'}).getByRole('group', {name: 'conciv launcher'}))
      .not.toHaveAttribute('data-edge')
    expect(screen.getAllByRole('button', {name: /^Minimize conciv chat/}).at(-1)).toBeVisible()
    expect(screen.queryByRole('button', {name: /^Show conciv launcher/})).not.toBeInTheDocument()

    await page.viewport(1000, 800)
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId: ownTabId, steps: [{ref: 'conciv launcher', action: 'moveTo', args: [{x: 50, y: 50}]}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    const panelHeight = async () =>
      z
        .array(z.object({component: z.string(), size: z.object({width: z.number(), height: z.number()}).optional()}))
        .parse(await engine.session.tool('agent_snapshot').call({tabId: ownTabId}))
        .find((listedComponent) => listedComponent.component === 'floating-panel')?.size?.height
    await expect.poll(panelHeight).toBe(360)
  })
})

describe('the chat agent hears what changed and what it ran', () => {
  test('a change the person makes reaches every request of the next turn as page state while the prompt stays the last message, and the chat agent hears nothing of its own; a program the agent ran shows in the trace but neither its code nor its result nor the trace itself reaches the snapshot or a lookup by name; the session options button keeps its ref through a turn, a rename and a refresh, and a press on that ref opens it; while a card waits the agent cannot see its buttons, and Stop sends what the call did to the next turn as cancelled, not as a no, and marks the stopped calls cancelled in the trace', async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const tabId = await showWidget(engine)
    const ownModel = screen.getAllByRole('button', {name: /^Model: /}).at(-1)
    const acted = await engine.session.tool('agent_act').call({
      tabId,
      steps: [
        {ref: 'Model: Opus 5.5', action: 'press'},
        {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
      ],
    })

    expect(acted).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBe(ownModel)
    await userEvent.click(screen.getByRole('button', {name: 'Model: Sonnet 5.5'}))
    await page.getByRole('dialog', {name: 'Model'}).getByRole('option', {name: 'Opus 5.5'}).click()
    await expect.element(page.getByRole('button', {name: /^Model: /}).last()).toHaveAccessibleName('Model: Opus 5.5')

    await engine.reply(
      TestLLM.toolCall('c0', 'execute_typescript', {
        typescriptCode:
          "return await external_agent_act({steps: [{ref: 'Model: Opus 5.5', action: 'press'}, {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']}]})",
      }),
      TestLLM.text('Noted'),
    )
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'What did I change?')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Noted')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBe(ownModel)
    const requests = await engine.requests()

    expect(requests).toHaveLength(2)
    expect(requests.map((request) => request.system.join('\n'))).toEqual([
      expect.stringContaining('You set Model to'),
      expect.stringContaining('You set Model to'),
    ])
    expect(JSON.stringify(requests[0]?.messages.at(-1))).toContain('What did I change?')
    expect(requests[0]?.system.join('\n')).toMatch(/^Agent set Model to engine:sonnet$/m)
    expect(requests.flatMap((request) => request.system).join('\n')).not.toContain('You set Message the conciv agent')

    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {typescriptCode: "return [{crate: 'Model T crate'}]"}),
      TestLLM.text('Crate found'),
    )
    await engine.session.send('Find the crate')
    expect(await screen.findByText('Crate found')).toBeVisible()
    const crateHeard = (await engine.requests())
      .slice(2)
      .flatMap((request) => request.system)
      .join('\n')
    expect(crateHeard).not.toContain('You set Model to')
    expect(crateHeard).not.toMatch(/^Agent set /m)
    expect(JSON.stringify(await engine.session.tool('agent_snapshot').call({tabId}))).not.toContain('Model T crate')
    expect(
      await engine.session.tool('agent_act').call({
        tabId,
        steps: [
          {ref: 'Model: Sonnet 5.5', action: 'press'},
          {ref: 'Model', action: 'setValue', args: ['Opus 5.5']},
        ],
      }),
    ).toEqual(expect.objectContaining({ok: true}))
    await expect.element(page.getByRole('button', {name: /^Model: /}).last()).toHaveAccessibleName('Model: Opus 5.5')
    expect(screen.getAllByRole('button', {name: 'Model: Opus 5.5'})).toContain(ownModel)
    expect(await engine.session.tool('agent_snapshot').call({tabId})).not.toEqual(
      expect.arrayContaining([expect.objectContaining({label: expect.stringMatching(/\bexec\b|trace/i)})]),
    )

    const listed = z.array(z.object({ref: z.string(), component: z.string(), label: z.string().optional()}))
    const sessionOptions = async () =>
      listed
        .parse(await engine.session.tool('agent_snapshot').call({tabId}))
        .find(
          (listedComponent) => listedComponent.component === 'button' && listedComponent.label === 'Session options',
        )
    const before = await sessionOptions()
    expect(before).toEqual(expect.objectContaining({ref: expect.any(String)}))
    await engine.reply(
      TestLLM.toolCall('c2', 'execute_typescript', {typescriptCode: "return [{shelf: 'Second shelf'}]"}),
      TestLLM.text('Shelf found'),
    )
    await engine.session.send('Find the shelf')
    expect(await screen.findByText('Shelf found')).toBeVisible()
    expect(await sessionOptions()).toEqual(before)
    const host = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await host.sessions.rename({sessionId: engine.session.id, title: 'Shelf audit'})
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Shelf audit'})).toBeVisible()
    expect(await sessionOptions()).toEqual({ref: before?.ref, component: 'button', label: 'Session options'})
    await userEvent.click(await screen.findByRole('button', {name: 'Session options', description: 'Shelf audit'}))
    await page
      .getByRole('dialog', {name: 'Session options'})
      .getByRole('button', {
        name: 'Refresh the conversation',
      })
      .click()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Shelf audit'})).toBeVisible()
    expect(await sessionOptions()).toEqual({ref: before?.ref, component: 'button', label: 'Session options'})
    expect(await engine.session.tool('agent_act').call({tabId, steps: [{ref: before?.ref, action: 'press'}]})).toEqual(
      expect.objectContaining({ok: true}),
    )
    expect(await screen.findByRole('dialog', {name: 'Session options'})).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', {name: 'Session options'})).not.toBeInTheDocument()

    await engine.reply(
      TestLLM.toolCall('c3', 'execute_typescript', {
        typescriptCode: "return await external_agent_act({steps: [{ref: 'Ship the release', action: 'press'}]})",
      }),
    )
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'Ship it')
    await userEvent.keyboard('{Enter}')
    const waiting = await screen.findByRole('group', {name: 'Permission request'})
    expect(waiting).toMatchTextContent(shipSentence)
    expect(JSON.stringify(await engine.session.tool('agent_snapshot').call({tabId}))).not.toMatch(
      /Allow once|Allow always|Permission request/,
    )
    await userEvent.click(screen.getByRole('button', {name: 'Stop generating'}))
    await expect.element(page.getByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
    const sent = (await engine.requests()).length
    await engine.reply(TestLLM.text('Told'))
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'What happened?')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Told')).toBeVisible()
    const told = (await engine.requests())[sent]?.system.join('\n')
    expect(told).toContain('A widget call was stopped before it finished.')
    expect(told).toMatch(/agent_act: .*press on \w+ didn't run: the call that asked for it/)
    expect(told).not.toContain('said no')
    const stoppedTrace = (await screen.findAllByRole('button', {name: /1 exec · 1 act/})).at(-1)
    if (stoppedTrace?.getAttribute('aria-expanded') === 'false') await userEvent.click(stoppedTrace)
    expect(await screen.findAllByRole('img', {name: 'cancelled'})).toHaveLength(2)
    expect(screen.queryByText(/All fibers interrupted|Ai\.TOOL_STOPPED/)).not.toBeInTheDocument()

    await engine.reply(
      TestLLM.toolCall('c4', 'execute_typescript', {
        typescriptCode:
          "return await external_agent_act({steps: [{ref: 'Message the conciv agent', action: 'setValue', args: ['Ship the crates']}, {ref: 'Send message', action: 'press'}]})",
      }),
    )
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'Type it for me')
    await userEvent.keyboard('{Enter}')
    const typing = await screen.findByRole('group', {name: 'Permission request'})
    expect(typing).toMatchTextContent('Sends this message as you')
    await userEvent.click(screen.getByRole('button', {name: 'Stop generating'}))
    await expect.element(page.getByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
    const askedTwice = (await engine.requests()).length
    await engine.reply(TestLLM.text('Nothing typed'))
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'And now?')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Nothing typed')).toBeVisible()
    const aboutTyping = (await engine.requests())[askedTwice]?.system.join('\n')
    expect(aboutTyping).toMatch(/agent_act: .*setValue on \w+ didn't run: the call that asked for it/)
    expect(aboutTyping).toContain('ask them to make the change themselves')
    expect(aboutTyping).not.toContain('Send it again')
  })
})

describe('the agent writes in the composer', () => {
  test('a change an MCP caller makes reaches the next turn as another agent change; the composer refuses a value that is not text; every step the agent takes on the composer during its own turn asks the person, a no to its submit comes back, a submit the composer cannot send fails, a submit the person allows shows its prompt row marked sent by the agent while their own send is not, even while a later step waits; an agent-sent first message titles a fresh session; a submit whose send fails after it started fails its step', async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const fresh = await engine.newSession()
    const tabId = await showWidget(engine)

    const outsideAct = await engine
      .outside({client: 'conciv-test', session: SessionId.parse(engine.session.id)})
      .call('agent_act', {
        tabId,
        steps: [
          {ref: 'Model: Opus 5.5', action: 'press'},
          {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
        ],
      })
    expect(outsideAct.isError).toBeUndefined()
    await expect.element(page.getByRole('button', {name: /^Model: /}).last()).toHaveAccessibleName('Model: Sonnet 5.5')

    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId, steps: [{ref: 'Message the conciv agent', action: 'setValue', args: [{draft: 'Ship it'}]}]}),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({message: expect.stringContaining('takes text, not {"draft":"Ship it"}.')}),
      }),
    )

    const beforeShelving = (await engine.requests()).length
    await engine.reply(TestLLM.text('Shelved'))
    const typedThenShip = engine
      .outside({client: 'conciv-test', session: SessionId.parse(engine.session.id)})
      .call('agent_act', {
        tabId,
        steps: [
          {ref: 'Message the conciv agent', action: 'setValue', args: ['Shelve the crates']},
          {ref: 'Ship the release', action: 'press'},
        ],
      })
    const shelveAsk = await screen.findByRole('group', {name: 'Permission request'})
    await userEvent.click(within(shelveAsk).getByRole('button', {name: 'Allow once'}))
    await expect.element(shelveAsk).not.toBeInTheDocument()
    const shipAsk = await screen.findByRole('group', {name: 'Permission request'})
    expect(shipAsk).toMatchTextContent(shipSentence)
    await userEvent.click(page.getByRole('textbox', {name: 'Message the conciv agent'}).last())
    await userEvent.keyboard('{Enter}')
    await userEvent.click(within(shipAsk).getByRole('button', {name: 'Deny'}))
    expect(JSON.stringify(await typedThenShip)).toContain('said no')
    await expect.element(page.getByText('Shelved')).toBeVisible()
    expect(screen.getByRole('article', {name: 'You: Shelve the crates'})).toBeVisible()

    const sendSentence = 'Sends this message as you'
    const emptySubmit = engine.session
      .tool('agent_act')
      .call({tabId, steps: [{ref: 'Message the conciv agent', action: 'submit'}]})
    await userEvent.click(
      await within(await screen.findByRole('group', {name: 'Permission request'})).findByRole('button', {
        name: 'Allow once',
      }),
    )
    expect(await emptySubmit).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({step: 0, message: expect.stringContaining('The message was not sent')}),
      }),
    )
    const sending = engine.session.tool('agent_act').call({
      tabId,
      steps: [
        {ref: 'Message the conciv agent', action: 'setValue', args: ['Ship it now']},
        {ref: 'Message the conciv agent', action: 'submit'},
      ],
    })
    const typeAsk = await screen.findByRole('group', {name: 'Permission request'})
    expect(typeAsk).toMatchTextContent(sendSentence)
    await userEvent.click(within(typeAsk).getByRole('button', {name: 'Allow once'}))
    await expect.element(typeAsk).not.toBeInTheDocument()
    const sendAsk = await screen.findByRole('group', {name: 'Permission request'})
    expect(sendAsk).toMatchTextContent(sendSentence)
    await userEvent.click(within(sendAsk).getByRole('button', {name: 'Deny'}))
    expect(await sending).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({
          step: 1,
          message: expect.stringContaining(`The person said no to "${sendSentence}".`),
        }),
      }),
    )

    await engine.reply(TestLLM.text('Shipping'))
    const submitting = engine.session
      .tool('agent_act')
      .call({tabId, steps: [{ref: 'Message the conciv agent', action: 'submit'}]})
    const submitAsk = await screen.findByRole('group', {name: 'Permission request'})
    await userEvent.click(within(submitAsk).getByRole('button', {name: 'Allow once'}))
    expect(await submitting).toEqual(expect.objectContaining({ok: true}))
    await expect.element(page.getByText('Shipping')).toBeVisible()
    expect((await engine.requests())[beforeShelving]?.system.join('\n')).toMatch(/^Agent set Model to /m)
    const agentSent = screen.getByRole('article', {name: 'Sent by the agent: Ship it now'})
    expect(within(agentSent).getByText('Sent by the agent')).toBeVisible()
    await engine.reply(TestLLM.text('Welcome'))
    await userEvent.hover(
      page.getByRole('article', {name: 'Reply to: Ship it now'}).getByRole('button', {name: 'More message actions'}),
    )
    await expect.element(page.getByRole('tooltip', {name: 'More message actions'})).toBeVisible()
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'Thanks')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Welcome')).toBeVisible()
    expect(screen.getAllByRole('article', {name: /^Sent by the agent/})).toHaveLength(1)
    const ownSent = screen.getByRole('article', {name: 'You: Thanks'})
    expect(within(ownSent).queryByText('Sent by the agent')).not.toBeInTheDocument()

    await userEvent.click(page.getByRole('button', {name: 'Session options'}).last())
    await userEvent.click(await screen.findByRole('button', {name: /^Session: /}))
    await userEvent.click(await screen.findByRole('option', {name: /^New session/}))
    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
    await engine.reply(TestLLM.text('Auditing'))
    const firstSend = fresh.tool('agent_act').call({
      tabId,
      steps: [
        {ref: 'Message the conciv agent', action: 'setValue', args: ['Audit the shelf']},
        {ref: 'Message the conciv agent', action: 'submit'},
      ],
    })
    const typeFirstAsk = await screen.findByRole('group', {name: 'Permission request'})
    await userEvent.click(within(typeFirstAsk).getByRole('button', {name: 'Allow once'}))
    await expect.element(typeFirstAsk).not.toBeInTheDocument()
    await userEvent.click(
      await within(await screen.findByRole('group', {name: 'Permission request'})).findByRole('button', {
        name: 'Allow once',
      }),
    )
    expect(await firstSend).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByText('Auditing')).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Audit the shelf'})).toBeVisible()

    await engine.reply(TestLLM.failAfter(new Error('The model is unavailable')))
    const failedSend = engine.outside({client: 'conciv-test', session: SessionId.parse(fresh.id)}).call('agent_act', {
      tabId,
      steps: [
        {ref: 'Message the conciv agent', action: 'setValue', args: ['Count the crates']},
        {ref: 'Message the conciv agent', action: 'submit'},
      ],
    })
    const countAsk = await screen.findByRole('group', {name: 'Permission request'})
    await userEvent.click(within(countAsk).getByRole('button', {name: 'Allow once'}))
    await expect.element(countAsk).not.toBeInTheDocument()
    await userEvent.click(
      await within(await screen.findByRole('group', {name: 'Permission request'})).findByRole('button', {
        name: 'Allow once',
      }),
    )
    expect(JSON.stringify(await failedSend)).toContain('failed: The message could not be sent')
  })
})

describe('the agent moves to another session on the same widget', () => {
  test('the agent searches the session picker and opens a session from it; another session on the same widget cannot undo the agent changes of this one; the agent presses the Settings link and settings open', async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const unwatched = await engine.newSession('Unwatched')
    const tabId = await showWidget(engine)
    const outsideAct = await engine
      .outside({client: 'conciv-test', session: SessionId.parse(engine.session.id)})
      .call('agent_act', {
        tabId,
        steps: [
          {ref: 'Model: Opus 5.5', action: 'press'},
          {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
        ],
      })
    expect(outsideAct.isError).toBeUndefined()

    const opened = z
      .object({appeared: z.array(z.object({ref: z.string(), component: z.string()}))})
      .parse(await engine.session.tool('agent_act').call({tabId, steps: [{ref: 'Session options', action: 'press'}]}))
    const picker = z.string().parse(opened.appeared.find((component) => component.component === 'combobox')?.ref)
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId, steps: [{ref: picker, action: 'setQuery', args: ['Unwatched']}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(
      await engine.session.tool('agent_act').call({
        tabId,
        steps: [
          {ref: picker, action: 'setOpen', args: [true]},
          {ref: 'Clear search', action: 'press'},
        ],
      }),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(
      await engine.session
        .tool('agent_act')
        .call({tabId, steps: [{ref: picker, action: 'setValue', args: [[unwatched.id]]}]}),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Unwatched'})).toBeVisible()
    const notOwn = await unwatched.tool('agent_history').failure({tabId, op: 'undoSource', source: 'agent'})
    expect(JSON.parse(notOwn.message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          message: expect.stringMatching(
            /^undoSource "agent" would undo (a change|\d+ changes) another session's agent made, so nothing was undone\.$/,
          ),
        }),
      }),
    )
    expect(await unwatched.tool('agent_history').call({tabId})).toEqual(
      expect.arrayContaining([expect.objectContaining({source: 'agent', otherSession: true})]),
    )

    expect(
      await unwatched.tool('agent_act').call({
        tabId,
        steps: [
          {ref: 'Connection', action: 'press'},
          {ref: 'Settings', action: 'press'},
        ],
      }),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
    expect(await unwatched.tool('agent_snapshot').call({tabId})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({component: 'switch', label: 'Open on page load'}),
        expect.objectContaining({component: 'switch', label: 'Close on outside click'}),
      ]),
    )

    const listed = z
      .array(z.object({ref: z.string(), component: z.string(), label: z.string().optional()}))
      .parse(await unwatched.tool('agent_snapshot').call({tabId}))
    const chatPanel = listed.find((component) => component.component === 'floating-panel')
    expect(chatPanel).toEqual(expect.objectContaining({label: 'conciv chat agent'}))
    expect(
      await unwatched.tool('agent_act').call({
        tabId,
        steps: [{ref: chatPanel?.ref ?? 'conciv chat agent', action: 'setSize', args: [{width: 420, height: 380}]}],
      }),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 420}})).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 380}})).toBeVisible()
    cleanup()
    await mountShell({engine: {address: engine.address}, initialEntries: [`/panel/${unwatched.id}?open=true`]})
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 420}})).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 380}})).toBeVisible()
  })
})

describe('a second document of the same named widget', () => {
  test('it claims an id of its own, both pages are listed, the call waiting on the first page is untouched, and that page closing ends it', async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const host = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const first = await engine.event('tab.opened')
    await mountShell({
      engine: {address: engine.address},
      id: 'release-desk',
      plugins: [releaseDesk()],
      initialEntries: [`/panel/${engine.session.id}?open=true`],
    })
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await first.arrived
    const [shownTab] = (await host.tabs.list({})).tabs
    expect(shownTab).toEqual(expect.objectContaining({id: expect.any(String)}))

    const lateShip = engine.session
      .tool('agent_act')
      .failure({tabId: shownTab?.id, steps: [{ref: 'Ship the release', action: 'press'}]})
    await screen.findByRole('group', {name: 'Permission request'})
    const second = await engine.event('tab.opened')
    await mountShell({engine: {address: engine.address}, id: 'release-desk', initialEntries: ['/']})
    await second.arrived

    const listed = (await host.tabs.list({})).tabs
    expect(listed).toHaveLength(2)
    const claimed = listed.map((tab) => tab.id).filter((id) => id !== shownTab?.id)
    expect(claimed).toEqual([expect.stringMatching(new RegExp(`^${shownTab?.id}\\.[0-9a-f-]+$`))])
    await expect.element(page.getByRole('group', {name: 'Permission request'})).toBeInTheDocument()

    cleanup()
    expect(JSON.parse((await lateShip).message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({message: 'The conciv widget on that page closed before it answered.'}),
      }),
    )
  })
})

describe('the agent reaches only the focused quick terminal pane', () => {
  test("two panes show two sessions, and the agent of the focused one lists only its own pane, never the other pane's draft", async ({
    createEngine,
  }) => {
    const engine = await startEngine(createEngine)
    const other = await engine.newSession('Other pane')
    const otherShown = await engine.event('tab.opened')
    await mountShell({
      engine: {address: engine.address},
      initialEntries: [`/quick?panes=${JSON.stringify([other.id, engine.session.id])}&focus=0`],
    })
    await otherShown.arrived
    const tabId = await openTab(engine)
    const [otherComposer, ownComposer] = await screen.findAllByRole('textbox', {name: 'Message the conciv agent'})
    await userEvent.type(otherComposer ?? screen.getByRole('textbox'), 'Draft of the other pane')
    await userEvent.click(ownComposer ?? screen.getByRole('textbox'))

    const listed = z
      .array(z.object({label: z.string().optional()}))
      .parse(await engine.session.tool('agent_snapshot').call({tabId}))
    expect(JSON.stringify(listed)).not.toContain('Draft of the other pane')
    expect(listed.filter((component) => component.label === 'Message the conciv agent')).toHaveLength(1)
    expect(listed.filter((component) => component.label === 'Close pane')).toHaveLength(1)
  })
})
