import {describe, expect, onTestFinished} from 'vitest'
import {page} from 'vitest/browser'
import {test} from '@conciv/backend-test-utils'
import {engineTokenStorageKey, makeRpcClient} from '@conciv/client'
import {mountShell} from '../utils/mount-shell.js'

describe('a scripted browser the engine granted a token', () => {
  test('a browser holding nothing but a granted token under the key the grant names opens the widget signed in, with no authorize dialog and no code to type, and loses it the moment the engine revokes that grant', async ({
    createEngine,
  }) => {
    const engine = await createEngine()
    const granted = await makeRpcClient(engine.address.apiBase, {token: engine.address.token}).auth.grantBrowser({
      label: 'a Playwright context',
      origin: location.origin,
    })
    const key = engineTokenStorageKey(engine.address.apiBase)
    onTestFinished(() => localStorage.removeItem(key))
    localStorage.setItem(key, granted.token)

    await mountShell({
      engine: {address: {apiBase: engine.address.apiBase}},
      initialEntries: [`/panel/${engine.session.id}?open=true`],
    })

    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await expect.element(page.getByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()

    await engine.revokeBrowsers()

    await expect
      .element(
        page.getByRole('group', {name: 'Status'}).getByRole('button', {name: /no longer authorized to use conciv/}),
      )
      .toBeVisible()
  })
})
