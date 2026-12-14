import {readFile, utimes} from 'node:fs/promises'
import {join} from 'node:path'
import type {Page, WebSocket} from '@playwright/test'
import {expect, test} from '@internal/e2e-utils/fixtures'
import {collectFailures, expectWidgetBoots, loginWidget} from '@internal/e2e-utils/widget'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function appendedCommands(node: unknown): unknown[] | undefined {
  if (!isRecord(node)) return undefined
  if (Array.isArray(node.commands) && typeof node.truncate === 'boolean') return node.commands
  return Object.values(node)
    .map(appendedCommands)
    .find((found) => found !== undefined)
}

function currentHref(commands: unknown[]): string | undefined {
  const index = commands.findLast((command) => isRecord(command) && command.type === 'index')
  if (!isRecord(index)) return undefined
  const entry = commands.find(
    (command) => isRecord(command) && command.type === 'entry' && command.index === index.index,
  )
  return isRecord(entry) && typeof entry.href === 'string' ? entry.href : undefined
}

function historyWrites(socket: WebSocket): (current: (href: string) => boolean) => Promise<void> {
  const last: {id: unknown; href: string | undefined; written: boolean} = {
    id: undefined,
    href: undefined,
    written: false,
  }
  const waiting = new Set<() => void>()
  const changed = () => {
    for (const check of waiting) check()
  }
  socket.on('framesent', (frame) => {
    const message = parseJson(String(frame.payload))
    const commands = appendedCommands(message)
    if (!isRecord(message) || commands === undefined) return
    Object.assign(last, {id: message.id, href: currentHref(commands), written: false})
    changed()
  })
  socket.on('framereceived', (frame) => {
    const message = parseJson(String(frame.payload))
    if (!isRecord(message) || message.id !== last.id || !/\\?"written\\?"/.test(String(frame.payload))) return
    last.written = true
    changed()
  })
  return (current) =>
    new Promise((resolve) => {
      const check = () => {
        if (last.written && last.href !== undefined && current(last.href)) resolve()
      }
      waiting.add(check)
      check()
    })
}

function draftPushed(socket: WebSocket, text: string): Promise<void> {
  const sent = new Set<unknown>()
  const {promise, resolve} = Promise.withResolvers<void>()
  socket.on('framesent', (frame) => {
    const payload = String(frame.payload)
    const message = parseJson(payload)
    if (isRecord(message) && payload.includes('drafts/set') && payload.includes(text)) sent.add(message.id)
  })
  socket.on('framereceived', (frame) => {
    const message = parseJson(String(frame.payload))
    if (isRecord(message) && message.kind === 'response' && sent.has(message.id)) resolve()
  })
  return promise
}

function rpcSocketOf(page: Page): Promise<WebSocket> {
  return page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/rpc-ws')
}

test.describe('a reload', () => {
  test.use({signedIn: false})

  test('after one reload the panel reopens on the settings section the user left once the engine has stored it, the typed draft is still in the composer, and the quick terminal opens at the height the user left it, and after the dev server restarts in process for a config change the page stays logged in to the engine on the same port', async ({
    page,
  }) => {
    const rpcSocket = page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/rpc-ws')
    const failures = collectFailures(page)
    await loginWidget(page)
    const committed = historyWrites(await rpcSocket)
    const launcher = page.getByRole('button', {name: /conciv chat$/})
    if ((await launcher.getAttribute('aria-expanded')) !== 'true') await launcher.click()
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
    const connection = page.getByRole('dialog', {name: 'Connection', exact: true})
    await page.getByRole('button', {name: 'Connection', exact: true}).click()
    await connection.getByRole('link', {name: 'Settings', exact: true}).click()
    await page.getByRole('tab', {name: 'Shortcuts'}).click()
    await expect(page.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await committed((href) => href.includes('/settings/shortcuts'))

    const reloadedSocket = page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/rpc-ws')
    await page.reload()
    const committedAfterReload = historyWrites(await reloadedSocket)

    await expect(page.getByRole('heading', {name: 'Settings'})).toBeVisible()
    await expect(page.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await page.getByRole('button', {name: 'Connection', exact: true}).click()
    await expect(connection.getByRole('link', {name: 'Settings', exact: true})).toHaveAttribute('aria-current', 'page')
    await connection.getByRole('link', {name: 'Settings', exact: true}).click()
    await expect(composer).toHaveText('a draft that outlives the reload')
    await composer.click()
    await expect(composer).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Backquote')
    await expect(separator).toHaveAttribute('aria-valuenow', String(opened - 24))
    await separator.press('ControlOrMeta+Backquote')
    await expect(page.getByRole('dialog', {name: 'conciv quick terminal'})).not.toBeVisible()
    await expect(composer).toBeVisible()
    await committedAfterReload((href) => href.includes('/panel/') && !href.includes('/settings'))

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
    await composer.click()
    await expect(composer).toBeFocused()
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
    await page.keyboard.type(' and the words typed right before the next reload')
    await page.reload()
    await expect(composer).toHaveText(
      'a draft that outlives the reload and the words typed right before the next reload',
    )
  })
})

test.describe('a draft in two browsers', () => {
  test.use({signedIn: false})

  test('a browser with no local copy shows the draft the engine holds, and a browser that kept its own copy keeps it after a reload while the engine holds another', async ({
    page,
    secondPage,
    browser,
  }) => {
    const failures = collectFailures(page)
    const socket = rpcSocketOf(page)
    await loginWidget(page)
    const kept = draftPushed(await socket, 'the copy this browser kept')
    await expectWidgetBoots(page, failures)
    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})
    await composer.fill('the copy this browser kept')
    await kept

    const otherFailures = collectFailures(secondPage)
    const otherSocket = rpcSocketOf(secondPage)
    await loginWidget(secondPage)
    const typed = draftPushed(await otherSocket, 'the draft typed in the other browser')
    await expectWidgetBoots(secondPage, otherFailures)
    const otherComposer = secondPage.getByRole('textbox', {name: 'Message the conciv agent'})
    await expect(otherComposer).toHaveText('the copy this browser kept')
    await otherComposer.fill('the draft typed in the other browser')
    await typed

    const freshPage = await browser.newPage()
    const freshFailures = collectFailures(freshPage)
    await loginWidget(freshPage)
    await expectWidgetBoots(freshPage, freshFailures)
    await expect(freshPage.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveText(
      'the draft typed in the other browser',
    )
    await freshPage.close()

    await page.reload()

    await expect(composer).toHaveText('the copy this browser kept')
  })
})
