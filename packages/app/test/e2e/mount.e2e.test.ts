import {describe, expect, test as baseTest} from 'vitest'
import {page} from 'vitest/browser'
import {createConciv, Engine, mountConciv, Panel, type ConcivHandle} from '../../src/mount.js'

describe('the host page drives the widget through its handle', () => {
  const test = baseTest.extend<{element: HTMLElement; other: HTMLElement; handles: ConcivHandle[]}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    other: async ({task: _task}, use) => {
      const other = document.createElement('div')
      document.body.append(other)
      await use(other)
      other.remove()
    },
    handles: async ({task: _task}, use) => {
      const handles: ConcivHandle[] = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
  })

  test('the handle refuses a call before mount, opens the panel on a call made while it mounts, closes and toggles it, a second handle on the page opens only its own panel, it rebinds to another engine once it has that engine token, a rebind still waiting for a token fails when the widget unmounts, refuses a call after unmount, and a remount in the same tab reopens its last screen', async ({
    element,
    other,
    handles,
  }) => {
    const bound: {token: () => Promise<string>} = {token: () => Promise.resolve(crypto.randomUUID())}
    const handle = createConciv({apiBase: 'http://127.0.0.1:9', engineToken: () => bound.token()})
    handles.push(handle)
    await expect(handle.rpc(Panel).open()).rejects.toMatchObject({code: 'NOT_MOUNTED'})

    const mounting = handle.mount(element)
    await handle.rpc(Panel).open()
    await mounting
    const widget = page.elementLocator(element)
    const openPanel = widget.getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(openPanel).toBeVisible()
    const panel = openPanel.element()
    const launcher = widget.getByRole('button', {name: 'Open conciv chat'})
    await handle.rpc(Panel).close()
    await expect.element(panel).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    await handle.rpc(Panel).toggle()
    await expect.element(panel).toBeVisible()
    await handle.rpc(Panel).toggle()
    await expect.element(panel).not.toBeVisible()

    const second = createConciv({apiBase: 'http://127.0.0.1:9', engineToken: () => bound.token()})
    handles.push(second)
    await second.mount(other)
    await second.rpc(Panel).open()
    await expect.element(page.elementLocator(other).getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    second.unmount()

    const asked = Promise.withResolvers<void>()
    const nextToken = Promise.withResolvers<string>()
    bound.token = () => {
      asked.resolve()
      return nextToken.promise
    }
    const rebinding = handle.rpc(Engine).rebind({apiBase: 'http://127.0.0.1:10'})
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    nextToken.resolve(crypto.randomUUID())
    await rebinding
    await handle.rpc(Panel).open()
    await expect.element(widget.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    const stuckAsked = Promise.withResolvers<void>()
    bound.token = () => {
      stuckAsked.resolve()
      return Promise.withResolvers<string>().promise
    }
    const stuck = handle.rpc(Engine).rebind({apiBase: 'http://127.0.0.1:11'})
    await stuckAsked.promise
    handle.unmount()
    await expect(stuck).rejects.toMatchObject({code: 'UNMOUNTED'})
    await expect.element(launcher).not.toBeInTheDocument()
    await expect(handle.rpc(Panel).close()).rejects.toMatchObject({code: 'UNMOUNTED'})
    await handle.mount(element)
    await expect.element(widget.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
  })
})

describe('the script tag mounts one widget', () => {
  const test = baseTest.extend<{apiBaseTag: HTMLMetaElement}>({
    apiBaseTag: async ({task: _task}, use) => {
      const tag = Object.assign(document.createElement('meta'), {name: 'conciv-api-base'})
      document.head.append(tag)
      await use(tag)
      tag.remove()
      for (const root of document.querySelectorAll('[data-conciv-script-root]')) root.remove()
    },
  })

  test('a second mountConciv call keeps the one widget the first call mounted', async ({apiBaseTag}) => {
    apiBaseTag.content = 'http://127.0.0.1:9'

    await mountConciv()
    await mountConciv()

    await expect.element(page.getByRole('button', {name: 'Open conciv chat'})).toBeVisible()
  })
})
