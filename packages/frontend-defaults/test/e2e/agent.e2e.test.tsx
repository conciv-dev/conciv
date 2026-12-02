import {describe, expect} from 'vitest'
import {userEvent} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import {test} from '@conciv/backend-test-utils'
import {Plugin, Slot} from '@conciv/frontend-plugin-api'
import {Button} from '@conciv/ui-kit-system'
import {mountShell, type ShellPlugin} from '../utils/mount-shell.js'

describe('an agent drives the widget through the engine', () => {
  test('a session with no widget says so; each widget answers only for its own session; an agent sets the model of its own widget only; a marked step asks the person and their no comes back; a change the person makes waits for the next turn while the agent hears nothing of its own', async ({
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
    expect(await screen.findAllByRole('textbox', {name: 'Message the conciv agent'})).toHaveLength(2)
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
    const told = await engine.event('session.inbox.enqueued', {
      data: {sessionID: engine.session.id, item: {type: 'synthetic'}},
    })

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
    const {data} = await told.arrived

    expect(data).toEqual(
      expect.objectContaining({
        item: expect.objectContaining({
          delivery: 'queue',
          payload: expect.objectContaining({text: expect.stringContaining('You set Model to')}),
        }),
      }),
    )
    expect(JSON.stringify(data)).not.toContain('Agent set')
    expect(await engine.requests()).toEqual([])
  })
})
