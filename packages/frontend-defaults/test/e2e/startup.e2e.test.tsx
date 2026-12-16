import {describe, expect, test} from 'vitest'
import {screen, within} from '@solidjs/testing-library'
import {createORPCClient} from '@orpc/client'
import {createFakeEngine} from '@internal/test-utils'
import {BrowserTabId} from '@conciv/types/chat-types'
import type {EngineClient} from '@conciv/client'
import {memoryDrafts, mountShell, shellEngine} from '../utils/mount-shell.js'
import {heldHistory, keptDraft} from '../utils/stored-history.js'

describe('the widget opens where its history left it', () => {
  test('nothing is drawn until the restored location arrives, that session is the first screen with the draft this browser kept for it, and the sweep forgets only the draft of a session that is off screen', async () => {
    const drafts = memoryDrafts()
    await drafts.setDocument('ses_plan', keptDraft('Ship the release'))
    await drafts.setDocument('ses_old', keptDraft('Left behind'))
    const history = heldHistory('/panel/ses_plan?open=true')
    const engine = shellEngine(
      createFakeEngine({
        sessions: [
          {id: 'ses_plan', title: 'Plan the release'},
          {id: 'ses_old', title: 'Older work'},
        ],
        handlers: {history: {read: history.read}},
      }),
    )
    await createORPCClient<EngineClient>(engine.connect().link).sessions.delete({sessionId: 'ses_old'})
    await engine.connection.trust.requestTrust()

    const mounted = mountShell({
      engine,
      drafts,
      browserTab: BrowserTabId.parse('tab_00000000-0000-4000-8000-0000000000a1'),
      id: 'docs',
    })
    await history.asked
    expect(screen.queryByRole('button', {name: /conciv chat$/})).not.toBeInTheDocument()
    history.release()
    await mounted

    expect(await screen.findByRole('button', {name: 'Session options', description: 'Plan the release'})).toBeVisible()
    const composer = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    expect(await within(composer).findByText('Ship the release')).toBeVisible()
    await expect.poll(() => drafts.keys()).toEqual(['ses_plan'])
  })
})
