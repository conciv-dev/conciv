import {describe} from 'vitest'
import {test} from '../utils/engine-test.js'

describe('a widget keeps the navigation of each browser tab in the engine', () => {
  const EMPTY = JSON.stringify({entries: [{href: '/'}], index: 0})

  function newTab(parent?: string): string {
    return parent === undefined ? `tab_${crypto.randomUUID()}` : `${parent}.${crypto.randomUUID()}`
  }

  function at(href: string): string {
    return JSON.stringify({entries: [{href: '/'}, {href}], index: 1})
  }

  test('a tab reads its own row, the last reader writes it, a tab opened from another starts from its nearest saved ancestor while a tab with none starts fresh, a widget keeps its 200 most recently seen rows, each until it goes unseen for the retention, and the last reader of an evicted row writes it back', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({historyRetention: '1m'}, {clock: 'test'})
    const {history} = connect(engine)
    const elapse = async (seconds: number): Promise<void> => {
      for (let passed = 0; passed < seconds; passed += 2) await engine.clock.drain()
    }
    const writer = crypto.randomUUID()
    const root = newTab()
    const first = crypto.randomUUID()
    const second = crypto.randomUUID()

    expect(await history.read({widget: 'docs', tab: root, writer: first})).toEqual({value: EMPTY, created: true})
    expect(await history.write({widget: 'docs', tab: root, writer: first, value: at('/settings')})).toEqual({
      applied: true,
    })
    expect(await history.read({widget: 'docs', tab: root, writer: second})).toEqual({
      value: at('/settings'),
      created: false,
    })
    expect(await history.read({widget: 'docs', tab: newTab(), writer: first})).toEqual({value: EMPTY, created: true})
    expect(await history.read({widget: 'shop', tab: root, writer: first})).toEqual({value: EMPTY, created: true})

    expect(await history.write({widget: 'docs', tab: root, writer: first, value: at('/stale')})).toEqual({
      applied: false,
    })
    expect(await history.read({widget: 'docs', tab: root, writer: second})).toEqual({
      value: at('/settings'),
      created: false,
    })

    const grandchild = newTab(newTab(root))
    expect(await history.read({widget: 'docs', tab: grandchild, writer: crypto.randomUUID()})).toEqual({
      value: at('/settings'),
      created: false,
    })
    expect(await history.write({widget: 'docs', tab: root, writer: second, value: at('/chat')})).toEqual({
      applied: true,
    })
    expect(await history.read({widget: 'docs', tab: grandchild, writer: crypto.randomUUID()})).toEqual({
      value: at('/settings'),
      created: false,
    })

    const revisited = newTab()
    await history.read({widget: 'crowd', tab: revisited, writer})
    await elapse(2)
    const evicted = newTab()
    const kept = newTab()
    for (const tab of [evicted, kept, ...Array.from({length: 197}, () => newTab())])
      await history.read({widget: 'crowd', tab, writer})
    await elapse(2)
    await history.read({widget: 'crowd', tab: revisited, writer})
    await history.read({widget: 'crowd', tab: newTab(), writer})
    expect(await history.write({widget: 'crowd', tab: revisited, writer, value: at('/kept')})).toEqual({applied: true})
    expect(await history.write({widget: 'crowd', tab: kept, writer, value: at('/kept')})).toEqual({applied: true})
    expect(await history.read({widget: 'crowd', tab: evicted, writer: crypto.randomUUID()})).toEqual({
      value: EMPTY,
      created: true,
    })

    const aged = newTab()
    const seen = newTab()
    const open = newTab()
    await history.read({widget: 'docs', tab: aged, writer})
    await history.read({widget: 'docs', tab: seen, writer})
    await history.read({widget: 'docs', tab: open, writer})
    expect(await history.write({widget: 'docs', tab: seen, writer, value: at('/settings')})).toEqual({applied: true})
    await elapse(96)
    expect(await history.read({widget: 'docs', tab: seen, writer})).toEqual({value: at('/settings'), created: false})
    await elapse(24)
    expect(await history.read({widget: 'docs', tab: seen, writer})).toEqual({value: at('/settings'), created: false})
    expect(await history.read({widget: 'docs', tab: aged, writer})).toEqual({value: EMPTY, created: true})
    expect(await history.write({widget: 'docs', tab: open, writer, value: at('/late')})).toEqual({applied: true})
    expect(await history.write({widget: 'docs', tab: open, writer: second, value: at('/stale')})).toEqual({
      applied: false,
    })
    expect(await history.read({widget: 'docs', tab: open, writer: second})).toEqual({
      value: at('/late'),
      created: false,
    })
  })
})
