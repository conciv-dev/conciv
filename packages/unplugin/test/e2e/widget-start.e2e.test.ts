import {describe, expect} from 'vitest'
import {page} from 'vitest/browser'
import {createHashHistory} from '@tanstack/history'
import {test} from '@conciv/backend-test-utils'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import {startConcivWidget} from '../../src/core/widget-start.js'

describe('a page that is already open signs in from its sign-in link', () => {
  test('the page waits at sign-in on a hash route, is navigated to its sign-in link, which changes only the fragment, and signs in, while its hash router never sees the code and the page stays on its route', async ({
    createEngine,
  }) => {
    const engine = await createEngine()
    history.replaceState(null, '', '#/orders')
    startConcivWidget(Number(new URL(engine.address.apiBase).port))
    const router = createHashHistory()
    const seen: string[] = []
    router.subscribe(({location}) => seen.push(location.href))
    await expect.element(page.getByRole('button', {name: 'Unauthorized. Authorize conciv'})).toBeVisible()

    location.href = magicLinkUrl(location.href, await engine.loginCode())

    await expect.element(page.getByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(location.hash).toBe('#/orders')
    expect(router.location.pathname).toBe('/orders')
    expect(seen).not.toEqual([])
    expect(seen.filter((href) => href.includes('conciv_otp'))).toEqual([])
  })
})
