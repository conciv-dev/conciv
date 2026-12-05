import {readFile, utimes} from 'node:fs/promises'
import {join} from 'node:path'
import type {WebSocket} from '@playwright/test'
import {expect, test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

function historyCommitted(socket: WebSocket, href: string): Promise<void> {
  const written = {sent: false}
  return new Promise((resolve) => {
    socket.on('framesent', (frame) => {
      if (String(frame.payload).includes(href)) written.sent = true
    })
    socket.on('framereceived', (frame) => {
      if (written.sent && /applied\\?":true/.test(String(frame.payload))) resolve()
    })
  })
}

test.describe('a reload', () => {
  test.use({signedIn: false})

  test('after one reload the panel reopens on the settings section the user left once the engine has stored it, the typed draft is still in the composer, and the quick terminal opens at the height the user left it, and after the dev server restarts in process for a config change the page stays logged in to the engine on the same port', async ({
    page,
  }) => {
    const rpcSocket = page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/rpc-ws')
    const failures = collectFailures(page)
    await loginWidget(page)
    const socket = await rpcSocket
    const launcher = page.getByRole('button', {name: /conciv chat$/})
    if ((await launcher.getAttribute('aria-expanded')) !== 'true') await launcher.click()
    await page.getByRole('button', {name: 'Session options', exact: true}).click()
    await page.getByRole('button', {name: /^Session: /}).click()
    await page.getByRole('button', {name: 'New session', exact: true}).click()
    await expect(page.getByText('Started a new session')).toBeVisible()
    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})
    await composer.click()
    await expect(composer).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Backquote')
    const separator = page.getByRole('separator', {name: 'Resize quick terminal height'})
    await expect(page.getByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    const opened = Number(await separator.getAttribute('aria-valuenow'))
    await separator.press('ArrowUp')
    await expect(separator).toHaveAttribute('aria-valuenow', String(opened - 24))
    await expect(separator).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Backquote')
    await expect(page.getByRole('dialog', {name: 'conciv quick terminal'})).not.toBeVisible()

    await expectWidgetBoots(page, failures)
    await composer.fill('a draft that outlives the reload')
    await page.getByRole('button', {name: 'Settings', exact: true}).click()
    const committed = historyCommitted(socket, 'settings/shortcuts')
    await page.getByRole('tab', {name: 'Shortcuts'}).click()
    await expect(page.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await committed

    await page.reload()

    await expect(page.getByRole('heading', {name: 'Settings'})).toBeVisible()
    await expect(page.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await page.getByRole('button', {name: 'Settings', exact: true, pressed: true}).click()
    await expect(composer).toHaveText('a draft that outlives the reload')
    await composer.click()
    await expect(composer).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Backquote')
    await expect(separator).toHaveAttribute('aria-valuenow', String(opened - 24))
    await separator.press('ControlOrMeta+Backquote')
    await expect(page.getByRole('dialog', {name: 'conciv quick terminal'})).not.toBeVisible()
    await expect(composer).toBeVisible()

    const app = join(import.meta.dirname, '..')
    const enginePort = async () =>
      /"port":\s*(\d+)/.exec(await readFile(join(app, '.conciv', 'server.json'), 'utf8'))?.[1]
    const before = await enginePort()
    expect(before).toMatch(/^\d+$/)
    const restarted = page.waitForEvent('load')
    const now = new Date()
    await utimes(join(app, 'vite.config.ts'), now, now)
    await restarted

    await expect(composer).toBeVisible()
    await expect(page.getByText('Log in to use conciv on this page.')).not.toBeVisible()
    await expect(page.getByText('this connection is not trusted')).not.toBeVisible()
    expect(await enginePort()).toBe(before)
    await expectWidgetBoots(page, failures)
  })
})

test.describe('a draft typed in another browser', () => {
  test.use({signedIn: false})

  test('the draft the engine saved from another browser replaces the copy this browser kept, after a reload', async ({
    page,
    secondPage,
  }) => {
    const failures = collectFailures(page)
    await loginWidget(page)
    await expectWidgetBoots(page, failures)
    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})
    await composer.fill('the copy this browser kept')

    const otherFailures = collectFailures(secondPage)
    await loginWidget(secondPage)
    await expectWidgetBoots(secondPage, otherFailures)
    const otherComposer = secondPage.getByRole('textbox', {name: 'Message the conciv agent'})
    await expect(otherComposer).toHaveText('the copy this browser kept')
    await otherComposer.fill('the draft typed in the other browser')

    await page.reload()

    await expect(composer).toHaveText('the draft typed in the other browser')
  })
})
