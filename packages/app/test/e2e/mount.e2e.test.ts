import {describe, expect, test as baseTest} from 'vitest'
import {page} from 'vitest/browser'
import {widgetErrors} from '@conciv/errors'
import {Engine, Panel, createConciv, mountConciv, type ConcivHandle} from '../../src/mount.js'

describe('the host page drives the widget through its handle', () => {
  const test = baseTest.extend<{element: HTMLElement; otherElement: HTMLElement; handles: ConcivHandle[]}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    otherElement: async ({task: _task}, use) => {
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

  test('a call before mount fails NOT_MOUNTED, an open sent while the widget mounts opens it once it is ready, the panel closes and toggles, a second widget on the page, bound to no engine, stays closed and rejects a rebind with NO_ENGINE_TO_REBIND, a rebind waits for the other engine token, a call waiting at unmount fails UNMOUNTED, and a remount in the same tab reopens its last screen', async ({
    element,
    otherElement,
    handles,
  }) => {
    const bound: {token: () => Promise<string>} = {token: () => Promise.resolve(crypto.randomUUID())}
    const handle = createConciv({apiBase: 'http://127.0.0.1:9', engineToken: () => bound.token()})
    handles.push(handle)
    const panel = handle.rpc(Panel)

    await expect(panel.open()).rejects.toMatchObject({code: 'widget.NOT_MOUNTED'})

    const mounting = handle.mount(element)
    const opening = panel.open()
    await mounting
    await opening
    const openPanel = page.getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(openPanel).toBeVisible()
    const dialog = openPanel.element()
    const launcher = page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'})
    await panel.close()
    await expect.element(dialog).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    await panel.toggle()
    await expect.element(dialog).toBeVisible()
    await panel.toggle()
    await expect.element(dialog).not.toBeVisible()

    const other = createConciv({plugins: [[{id: 'servers-mode-host'}, {}]]})
    handles.push(other)
    await other.mount(otherElement)
    await expect(other.rpc(Engine).rebind({apiBase: 'http://127.0.0.1:10'})).rejects.toMatchObject({
      name: 'EvlogError',
      code: 'widget.NO_ENGINE_TO_REBIND',
      message: widgetErrors.NO_ENGINE_TO_REBIND().message,
    })
    await panel.open()
    await expect.element(dialog).toBeVisible()
    await expect
      .element(page.elementLocator(otherElement).getByRole('button', {name: 'Open conciv chat'}))
      .toBeVisible()
    await expect.element(page.elementLocator(otherElement).getByRole('dialog')).not.toBeInTheDocument()
    other.unmount()
    await panel.close()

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
    await panel.open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    handle.unmount()
    await expect.element(launcher).not.toBeInTheDocument()
    const remounting = handle.mount(element)
    const waiting = panel.toggle()
    handle.unmount()
    await expect(waiting).rejects.toMatchObject({code: 'widget.UNMOUNTED'})
    await remounting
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
