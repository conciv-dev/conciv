import {describe, expect, test} from 'vitest'
import {userEvent} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import type {FakeEngine} from '@internal/test-utils'
import {test as engineTest} from '@conciv/backend-test-utils'
import {Plugin, Slot} from '@conciv/frontend-plugin-api'
import {Button} from '@conciv/ui-kit-system'
import {mountShell, type ShellPlugin} from '../utils/mount-shell.js'
import {composerEngine} from '../utils/sample-engines.js'

describe('an agent drives the widget through the engine', () => {
  test('the widget answers a snapshot for its own tab, leaves a call for another tab unanswered, and tells the engine about a change the person made', async () => {
    const engine = composerEngine({sessions: [{id: 'ses_agent', title: 'Agent session'}]})
    const nextChangeTo = async ({label, key}: {label: string; key: string}): ReturnType<FakeEngine['agentChange']> => {
      const sent = await engine.agentChange()
      return sent.change.label === label && sent.change.key === key ? sent : nextChangeTo({label, key})
    }
    await mountShell({engine, initialEntries: ['/panel/ses_agent?open=true']})
    expect(await screen.findByRole('button', {name: 'Model: Opus 5.5'})).toBeVisible()
    const tabId = await engine.browserTab('ses_agent')
    const elsewhere = `tab_${crypto.randomUUID()}`

    void engine.agentCall({tabId: elsewhere, request: {type: 'snapshot'}})
    const outcome = await engine.agentCall({tabId, request: {type: 'snapshot'}})

    expect(outcome).toEqual({
      type: 'success',
      value: expect.arrayContaining([expect.objectContaining({label: expect.stringMatching(/^Model/)})]),
    })
    expect(engine.agentResults().map((result) => result.tabId)).toEqual([tabId])

    await userEvent.click(screen.getByRole('link', {name: 'Settings'}))
    await userEvent.click(await screen.findByRole('combobox', {name: 'Launcher'}))
    await userEvent.click(await screen.findByRole('option', {name: 'Hidden'}))
    const sent = await nextChangeTo({label: 'Launcher', key: 'value'})

    expect(sent).toEqual({tabId, change: expect.objectContaining({label: 'Launcher', key: 'value', source: 'mouse'})})
    expect(sent).not.toHaveProperty('callId')
  })

  engineTest(
    'an agent sets the model of its own widget only, a marked step asks the person and their no comes back, and a change the person makes waits for the next turn while the agent hears nothing of its own',
    async ({createEngine}) => {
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
      await mountShell({
        engine: {address: engine.address},
        plugins: [releaseDeskPlugin],
        initialEntries: [`/panel/${engine.session.id}?open=true`],
      })
      await mountShell({engine: {address: engine.address}, initialEntries: [`/panel/${elsewhere.id}?open=true`]})
      expect(await screen.findAllByRole('button', {name: 'Model: Opus 5.5'})).toHaveLength(2)
      const told = await engine.event('session.inbox.enqueued', {
        data: {sessionID: engine.session.id, item: {type: 'synthetic'}},
      })

      const acted = await engine.session
        .tool('agent_act')
        .call({steps: [{ref: 'Model', action: 'setValue', args: ['Sonnet 5.5']}]})

      expect(acted).toEqual(expect.objectContaining({ok: true}))
      expect(await screen.findByRole('button', {name: 'Model: Sonnet 5.5'})).toBeVisible()
      expect(screen.getAllByRole('button', {name: 'Model: Opus 5.5'})).toHaveLength(1)
      expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()

      const shipped = engine.session.tool('agent_act').call({steps: [{ref: 'Ship the release', action: 'press'}]})
      const ask = await screen.findByRole('group', {name: 'Permission request'})
      expect(ask).toMatchTextContent(shipSentence)
      await userEvent.click(within(ask).getByRole('button', {name: 'Deny'}))

      expect(await shipped).toEqual(
        expect.objectContaining({ok: false, error: `The person said no to "${shipSentence}".`}),
      )
      expect(screen.queryByRole('group', {name: 'Permission request'})).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', {name: 'Model: Sonnet 5.5'}))
      await userEvent.click(
        within(await screen.findByRole('dialog', {name: 'Model'})).getByRole('option', {name: 'Opus 4.7'}),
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
    },
  )
})
