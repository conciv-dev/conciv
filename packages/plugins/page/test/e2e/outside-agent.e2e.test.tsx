import {describe, expect} from 'vitest'
import {render, screen} from '@solidjs/testing-library'
import {test} from '@conciv/backend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'

describe('an outside agent acts on the page', () => {
  test("the agent's mask shows while the outside call clicks and goes once the call has answered", async ({
    createEngine,
  }) => {
    const engine = await createEngine({}, {plugins: ['@internal/plugin-page']})
    const served = await engine.event('rpc.experimental.page.permissions.synced', {
      data: {sessionId: engine.session.id, allow: true},
    })
    await renderTestApp({engine, plugins: [pageTestPlugin]})
    await served.arrived
    render(() => (
      <button type="button" id="buy">
        Buy the fern
      </button>
    ))

    const masked = screen.findByRole('status', {name: 'Agent is using this page'})
    const answer = await engine.outside({tab: engine.session.id}).call('page_click', {selector: '#buy'})
    const mask = await masked

    expect(answer.isError).not.toBe(true)
    await expect.element(mask).not.toBeInTheDocument()
  })
})
