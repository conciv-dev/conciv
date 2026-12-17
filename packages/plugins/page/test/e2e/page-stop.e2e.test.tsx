import {describe, expect} from 'vitest'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {z} from 'zod'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {widgetClient} from '../utils/page-attachment.js'
import {openPage} from '../utils/widget-page.js'

describe('the user stops the agents acting on this page from the notice', () => {
  test("Stop on the notice ends every call acting on this page from that chat, and that chat's own reply goes on", async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    const engine = await openPage(createEngine)
    const listed = await engine.outside().tabs()
    const [shown] = z
      .object({browserTabs: z.array(z.object({id: BrowserTabId}))})
      .parse(listed.find((row) => row.session === engine.session.id)).browserTabs
    const tab = BrowserTabId.parse(shown?.id)
    const other = await engine.newSession('Other chat')
    const agent = engine.outside({client: 'Claude Code', tab, session: SessionId.parse(other.id)})
    const waitOnPage = `await external_page_wait({selector: '#never', state: 'visible', timeout: 30000})`
    const reply = await engine.gate()
    await engine.reply(TestLLM.text('The other chat still replies'))
    const replied = other.send('Keep going')
    await reply.started

    const acting = await engine.event('tab.acting', {data: {sessionID: other.id, phase: 'started'}})
    const first = agent.execute(waitOnPage)
    await acting.arrived
    const actingAgain = await engine.event('tab.acting', {data: {sessionID: other.id, phase: 'started'}})
    const second = agent.execute(waitOnPage)
    await actingAgain.arrived
    const notice = await screen.findByRole('status', {name: 'Claude Code is acting on this page'})
    await user.click(within(notice).getByRole('button', {name: 'Stop'}))

    expect(JSON.stringify(await first)).toContain('was stopped before it finished')
    expect(JSON.stringify(await second)).toContain('was stopped before it finished')
    await reply.release()
    await replied
    const history = await widgetClient(engine).chat.hydrate({sessionId: other.id})
    expect(history.messages.flatMap((message) => message.parts)).toEqual(
      expect.arrayContaining([expect.objectContaining({type: 'text', content: 'The other chat still replies'})]),
    )
  })
})
