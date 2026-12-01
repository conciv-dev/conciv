import {describe, expect, test as baseTest} from 'vitest'
import {page} from 'vitest/browser'
import {createConciv, Engine, mountConciv, Panel, type ConcivHandle} from '../../src/mount.js'

describe('the host page drives the widget through its handle', () => {
  const test = baseTest.extend<{element: HTMLElement; handles: ConcivHandle[]}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    handles: async ({task: _task}, use) => {
      const handles: ConcivHandle[] = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
  })

  test('the handle mounts the widget, a panel call made while it starts runs once it is ready, closes and toggles the panel, rebinds it to another engine once it has that engine token, unmounts it, a call after unmount is refused and a call still waiting when it unmounts is refused, and a remount in the same tab reopens its last screen', async ({
    element,
    handles,
  }) => {
    const bound: {token: () => Promise<string>} = {token: () => Promise.resolve(crypto.randomUUID())}
    const handle = createConciv({apiBase: 'http://127.0.0.1:9', engineToken: () => bound.token()})
    handles.push(handle)

    const mounting = handle.mount(element)
    const openedWhileStarting = handle.rpc(Panel).open()
    await mounting
    await openedWhileStarting
    const openPanel = page.getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(openPanel).toBeVisible()
    const panel = openPanel.element()
    const launcher = page.getByRole('button', {name: 'Open conciv chat'})
    await handle.rpc(Panel).close()
    await expect.element(panel).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    await handle.rpc(Panel).toggle()
    await expect.element(panel).toBeVisible()
    await handle.rpc(Panel).toggle()
    await expect.element(panel).not.toBeVisible()

    const asked = Promise.withResolvers<void>()
    const nextToken = Promise.withResolvers<string>()
    bound.token = () => {
      asked.resolve()
      return nextToken.promise
    }
    const rebinding = handle.rpc(Engine).rebind('http://127.0.0.1:10')
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    nextToken.resolve(crypto.randomUUID())
    await rebinding
    await handle.rpc(Panel).open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    handle.unmount()
    await expect.element(launcher).not.toBeInTheDocument()
    await expect(handle.rpc(Panel).open()).rejects.toThrow('the widget is not mounted')
    const abandoned = handle.mount(element)
    const waiting = handle.rpc(Panel).open()
    handle.unmount()
    await expect(waiting).rejects.toThrow('the widget was unmounted')
    await abandoned
    await handle.mount(element)
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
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
