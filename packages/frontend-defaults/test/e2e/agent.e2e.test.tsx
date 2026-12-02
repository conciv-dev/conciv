import {describe, expect} from 'vitest'
import {z} from 'zod'
import {page, userEvent} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import personInput from '@testing-library/user-event'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {Panel, Plugin, Slot} from '@conciv/frontend-plugin-api'
import {Button} from '@conciv/ui-kit-system'
import {mountShell, type ShellPlugin} from '../utils/mount-shell.js'

describe('an agent drives the widget through the engine', () => {
  test('a session with no widget says so; each widget answers only for its own session; an agent sets the model of its own widget only; a marked step asks the person and their no comes back; a change the person makes waits for the next turn while the agent hears nothing of its own; a program the agent ran shows in the trace but neither its code nor its result nor the trace itself reaches the snapshot or a lookup by name; the agent presses the Settings link and settings open', async ({
    createEngine,
  }) => {
    const shipSentence = 'Ships the release to every customer'
    const releaseDeskPlugin: ShellPlugin = {
      id: 'release-desk',
      plugin: Plugin.define({
        setup(ctx) {
          ctx.add(Slot, {
            at: 'session.header',
            render: () => (
              <div data-agent-confirm={shipSentence}>
                <Button>Ship the release</Button>
              </div>
            ),
          })
          ctx.add(Panel, {
            id: 'terminal',
            region: 'pane',
            list: () => [{id: 'terminal', title: 'Terminal', pinned: true}],
            render: () => (
              <ctx.ui.Tooltip value="New terminal">
                <ctx.ui.IconButton icon="plus" label="New terminal" variant="ghost" size="small" />
              </ctx.ui.Tooltip>
            ),
          })
        },
      }),
    }
    const engine = await createEngine()
    const elsewhere = await engine.newSession('Elsewhere')
    const unwatched = await engine.newSession('Unwatched')

    expect((await unwatched.tool('agent_snapshot').failure({})).message).toContain(
      'No conciv widget shows this session. Open the widget on this session, then call again.',
    )

    const ownTab = await engine.event('tab.opened', {data: {sessionID: engine.session.id}})
    const elsewhereTab = await engine.event('tab.opened', {data: {sessionID: elsewhere.id}})
    await mountShell({engine: {address: engine.address}, initialEntries: [`/panel/${elsewhere.id}?open=true`]})
    await mountShell({
      engine: {address: engine.address},
      plugins: [releaseDeskPlugin],
      initialEntries: [`/panel/${engine.session.id}?open=true`],
    })
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'}).nth(1)).toBeVisible()
    expect(screen.getAllByRole('textbox', {name: 'Message the conciv agent'})).toHaveLength(2)
    await ownTab.arrived
    await elsewhereTab.arrived

    expect(await engine.session.tool('agent_snapshot').call({})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({label: expect.stringMatching(/^Model/)}),
        expect.objectContaining({label: 'Ship the release'}),
      ]),
    )
    expect(await elsewhere.tool('agent_snapshot').call({})).not.toEqual(
      expect.arrayContaining([expect.objectContaining({label: 'Ship the release'})]),
    )

    const ownModel = screen.getAllByRole('button', {name: /^Model: /}).at(-1)
    const acted = await engine.session.tool('agent_act').call({
      steps: [
        {ref: 'Model: Opus 5.5', action: 'press'},
        {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
      ],
    })

    expect(acted).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBe(ownModel)
    expect(screen.getAllByRole('button', {name: /^Model: /})).toHaveLength(2)
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()
    expect(await engine.session.tool('agent_history').call({})).toEqual(
      expect.arrayContaining([expect.objectContaining({source: 'agent', value: expect.anything()})]),
    )

    const shipped = engine.session.tool('agent_act').call({steps: [{ref: 'Ship the release', action: 'press'}]})
    const ask = await screen.findByRole('group', {name: 'Permission request'})
    expect(ask).toMatchTextContent(shipSentence)
    await userEvent.click(within(ask).getByRole('button', {name: 'Deny'}))

    expect(await shipped).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({message: `The person said no to "${shipSentence}".`}),
      }),
    )
    expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', {name: 'Model: Sonnet 5.5'}))
    await userEvent.click(
      within(await screen.findByRole('dialog', {name: 'Model'})).getByRole('option', {name: 'Opus 5.5'}),
    )
    await expect.element(page.getByRole('button', {name: /^Model: /}).last()).toHaveAccessibleName('Model: Opus 5.5')
    expect(await engine.requests()).toEqual([])

    await engine.reply(TestLLM.text('Noted'))
    await userEvent.type(page.getByRole('textbox', {name: 'Message the conciv agent'}).last(), 'What did I change?')
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Noted')).toBeVisible()
    const requests = await engine.requests()

    expect(requests).toHaveLength(1)
    expect(JSON.stringify(requests[0]?.messages)).toContain('You set Model to')
    expect(JSON.stringify(requests[0]?.messages)).not.toContain('Agent set')
    expect(JSON.stringify(requests[0]?.messages)).not.toContain('You set Message the conciv agent')

    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {typescriptCode: "return [{crate: 'Model T crate'}]"}),
      TestLLM.text('Crate found'),
    )
    await engine.session.send('Find the crate')
    expect(await screen.findByText('Crate found')).toBeVisible()
    expect(JSON.stringify(await engine.session.tool('agent_snapshot').call({}))).not.toContain('Model T crate')
    expect(
      await engine.session.tool('agent_act').call({
        steps: [
          {ref: 'Model: Opus 5.5', action: 'press'},
          {ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']},
        ],
      }),
    ).toEqual(expect.objectContaining({ok: true}))
    expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBe(ownModel)
    expect(await engine.session.tool('agent_snapshot').call({})).not.toEqual(
      expect.arrayContaining([expect.objectContaining({label: expect.stringMatching(/\bexec\b|trace/i)})]),
    )

    expect(await engine.session.tool('agent_query').call({closed: true})).toEqual(
      expect.arrayContaining([
        expect.objectContaining({label: 'New terminal', offPage: true, section: expect.stringContaining('Terminal')}),
      ]),
    )
    expect(await engine.session.tool('agent_snapshot').call({})).toEqual(
      expect.arrayContaining([expect.objectContaining({label: 'Message the conciv agent'})]),
    )

    const listed = z.array(z.object({ref: z.string(), component: z.string(), label: z.string().optional()}))
    const sessionOptions = async () =>
      listed
        .parse(await elsewhere.tool('agent_snapshot').call({}))
        .find(
          (listedComponent) => listedComponent.component === 'button' && listedComponent.label === 'Session options',
        )
    const before = await sessionOptions()
    expect(before).toEqual(expect.objectContaining({ref: expect.any(String)}))
    await engine.reply(
      TestLLM.toolCall('c2', 'execute_typescript', {typescriptCode: "return [{shelf: 'Second shelf'}]"}),
      TestLLM.text('Shelf found'),
    )
    await elsewhere.send('Find the shelf')
    expect(await screen.findByText('Shelf found')).toBeVisible()
    expect(await sessionOptions()).toEqual(before)
    const person = personInput.setup()
    await person.click(page.getByRole('textbox', {name: 'Message the conciv agent'}).first().element())
    await person.click(page.getByRole('button', {name: 'Rename session'}).first().element())
    const titleField = await screen.findByRole('textbox', {name: 'Session title'})
    await person.clear(titleField)
    await person.type(titleField, 'Shelf audit{Enter}')
    await person.click(await screen.findByRole('button', {name: 'Session options', description: 'Shelf audit'}))
    await person.click(
      within(await screen.findByRole('dialog', {name: 'Session options'})).getByRole('button', {
        name: 'Refresh the conversation',
      }),
    )
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Shelf audit'})).toBeVisible()
    expect(await sessionOptions()).toEqual({
      ref: before?.ref,
      component: 'button',
      label: 'Session options',
    })
    expect(await elsewhere.tool('agent_act').call({steps: [{ref: before?.ref, action: 'press'}]})).toEqual(
      expect.objectContaining({ok: true}),
    )
    expect(await screen.findByRole('dialog', {name: 'Session options'})).toBeVisible()
    await person.keyboard('{Escape}')
    await expect.element(page.getByRole('dialog', {name: 'Session options'})).not.toBeInTheDocument()

    expect(await engine.session.tool('agent_act').call({steps: [{ref: 'Settings', action: 'press'}]})).toEqual(
      expect.objectContaining({ok: true}),
    )
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
  })
})
