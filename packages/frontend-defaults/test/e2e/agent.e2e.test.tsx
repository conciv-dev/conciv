import {describe, expect, test} from 'vitest'
import {userEvent} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import type {FakeEngine} from '@internal/test-utils'
import {mountShell} from '../utils/mount-shell.js'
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
})
