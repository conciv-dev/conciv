import {describe, expect, test} from 'vitest'
import {render, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {makeEngineRpcClient} from '@conciv/client'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {Plugin as BrowserPlugin} from '@conciv/frontend-plugin-api'
import {Effect} from 'effect'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import page from '../../src/page.js'
import {builtins} from '../../src/builtins.js'

describe('the scripted agent works the page through the page plugin on the fake engine', () => {
  test('the agent reads the draft form the plugin is rooted on, clicks Save draft, the button reads Saved, and the reply says so, while a built-in whose engine and page parts both failed to start shows once in the Plugins settings, with both reasons', async () => {
    const user = userEvent.setup()
    const releaseFeed = Plugin.define({
      id: 'release-feed',
      effect: () => Effect.fail(new Error('the release feed is unreachable')),
    })
    const releaseFeedPanel = {
      id: 'release-feed',
      builtin: true,
      plugin: BrowserPlugin.define({
        setup: () => {
          throw new Error('the release feed panel broke')
        },
      }),
    }
    const engine = useFakeEngine(createFakeEngine({plugins: [releaseFeed, [page, {root: '#draft-form'}]]}))
    engine.reply(
      FakeLLM.execute('c1', 'page_snapshot', {}),
      FakeLLM.execute('c2', 'page_click', {selector: '#save-draft'}),
      FakeLLM.text('Saved your draft.'),
    )
    render(() => (
      <>
        <button type="button">Publish</button>
        <form id="draft-form">
          <button
            type="button"
            id="save-draft"
            onClick={(event) => {
              event.currentTarget.textContent = 'Saved'
            }}
          >
            Save draft
          </button>
        </form>
      </>
    ))
    await renderTestApp({engine, plugins: [...builtins, releaseFeedPanel]})

    await user.click(await screen.findByRole('button', {name: 'Explain this page'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Explain this page'})
    expect(await within(reply).findByText('Saved your draft.')).toBeVisible()
    expect(await within(reply).findByText('Edited the page')).toBeVisible()
    expect(within(reply).getByText('Captured a snapshot')).toBeVisible()
    expect(within(reply).getByText('1 action')).toBeVisible()
    expect(within(reply).getByText('Clicked')).toBeVisible()
    expect(await within(reply).findByText('button “Save draft”')).toBeVisible()
    expect(screen.getByRole('button', {name: 'Saved'})).toBeVisible()

    const [sent] = engine.sent()
    const {messages} = await makeEngineRpcClient(() => engine.connection).chat.hydrate({
      sessionId: sent?.sessionId ?? '',
    })
    const answers = messages.flatMap((message) =>
      message.parts.flatMap((part) => (part.type === 'tool-result' ? [part] : [])),
    )
    expect(answers.map((answer) => answer.state)).toEqual(['complete', 'complete'])
    expect(answers[0]?.content).toContain('Save draft')
    expect(answers[0]?.content).not.toContain('Publish')

    await user.click(screen.getByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Plugins'}))
    expect(await screen.findByText('release-feed')).toBeVisible()
    expect(screen.getByText('Failed')).toBeVisible()
    expect(screen.getByText('failed to load plugin: Error: the release feed is unreachable')).toBeVisible()
    expect(screen.getByText('Error: the release feed panel broke')).toBeVisible()
  })
})
