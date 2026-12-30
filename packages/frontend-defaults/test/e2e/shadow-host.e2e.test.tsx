import {describe, expect, test} from 'vitest'
import {addSession} from '../utils/engine-client.js'
import {userEvent as browserInput, page} from 'vitest/browser'
import {mountShell, shellEngine} from '../utils/mount-shell.js'

describe('the widget mounted in a host page element, which gives it a shadow root', () => {
  test('the keyboard walks the items of the open session menu, and the item it reaches runs and closes the menu', async () => {
    const engine = shellEngine()
    const beta = await addSession(engine, 'Beta')
    await mountShell({engine, host: 'element', initialEntries: [`/panel/${beta}?open=true`]})

    const options = page.getByRole('button', {name: 'Session options'})
    await expect.element(options).toBeVisible()
    await browserInput.click(options)
    const picker = page.getByRole('button', {name: 'Session: Beta'})
    await expect.element(picker).toBeVisible()

    await browserInput.keyboard('{Tab}{Enter}')
    await expect.element(picker).not.toBeInTheDocument()
    await expect.element(options).toBeVisible()
  })
})
