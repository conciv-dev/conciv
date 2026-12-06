import {describe} from 'vitest'
import type {HistoryCommand} from '@conciv/protocol/schema/browser-tab'
import {test} from '../utils/engine-test.js'

describe('a widget keeps the navigation of each browser tab in the engine', () => {
  function newTab(parent?: string): string {
    return parent === undefined ? `tab_${crypto.randomUUID()}` : `${parent}.${crypto.randomUUID()}`
  }

  function at(href: string): HistoryCommand[] {
    return [
      {type: 'entry', index: 0, href: '/', state: {key: 'root'}},
      {type: 'entry', index: 1, href, state: {key: href}},
      {type: 'index', index: 1},
    ]
  }

  function moved(index: number): HistoryCommand[] {
    return [{type: 'index', index}]
  }

  test('a tab reads its own log, the last reader appends to it, a tab opened from another starts from a copy of its nearest saved ancestor while a tab with none starts empty, a log never grows past 1,000 commands, a widget keeps its 200 most recently seen rows, each until it goes unseen for the retention, and an append never brings an evicted row back: it answers gone, and the read again makes the row and its writer', async ({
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
    const docs = (tab: string, by: string) => ({widget: 'docs', tab, writer: by})

    expect(await history.read(docs(root, first))).toEqual({commands: []})
    expect(await history.append({...docs(root, first), commands: at('/settings'), truncate: true})).toBe('written')
    expect(await history.read(docs(root, second))).toEqual({commands: at('/settings')})
    expect(await history.read(docs(newTab(), first))).toEqual({commands: []})
    expect(await history.read({widget: 'shop', tab: root, writer: first})).toEqual({commands: []})

    expect(await history.append({...docs(root, second), commands: moved(0), truncate: false})).toBe('written')
    expect(await history.read(docs(root, second))).toEqual({commands: [...at('/settings'), ...moved(0)]})
    expect(await history.append({...docs(root, first), commands: at('/stale'), truncate: true})).toBe('taken')
    expect(await history.read(docs(root, second))).toEqual({commands: [...at('/settings'), ...moved(0)]})
    expect(await history.append({...docs(root, second), commands: at('/chat'), truncate: true})).toBe('written')
    expect(await history.read(docs(root, second))).toEqual({commands: at('/chat')})

    const child = newTab(root)
    expect(await history.read(docs(newTab(child), writer))).toEqual({commands: at('/chat')})
    expect(await history.read(docs(child, writer))).toEqual({commands: at('/chat')})
    expect(await history.append({...docs(child, writer), commands: moved(0), truncate: false})).toBe('written')
    expect(await history.read(docs(root, second))).toEqual({commands: at('/chat')})
    expect(await history.read(docs(newTab(child), writer))).toEqual({commands: [...at('/chat'), ...moved(0)]})

    const long = newTab()
    await history.read(docs(long, writer))
    for (let sent = 0; sent < 1000; sent += 200)
      expect(
        await history.append({
          ...docs(long, writer),
          commands: Array.from({length: 200}, (): HistoryCommand => ({type: 'index', index: 0})),
          truncate: false,
        }),
      ).toBe('written')
    expect(await history.append({...docs(long, writer), commands: moved(1), truncate: false})).toBe('full')
    expect((await history.read(docs(long, writer))).commands).toHaveLength(1000)
    expect(await history.append({...docs(long, writer), commands: at('/rebuilt'), truncate: true})).toBe('written')
    expect(await history.read(docs(long, writer))).toEqual({commands: at('/rebuilt')})

    const crowd = (tab: string, commands: HistoryCommand[]) => ({
      widget: 'crowd',
      tab,
      writer,
      commands,
      truncate: true,
    })
    const revisited = newTab()
    await history.read({widget: 'crowd', tab: revisited, writer})
    await elapse(2)
    const evicted = newTab()
    const kept = newTab()
    await history.read({widget: 'crowd', tab: evicted, writer})
    expect(await history.append(crowd(evicted, at('/early')))).toBe('written')
    for (const tab of [kept, ...Array.from({length: 197}, () => newTab())])
      await history.read({widget: 'crowd', tab, writer})
    await elapse(2)
    await history.read({widget: 'crowd', tab: revisited, writer})
    await history.read({widget: 'crowd', tab: newTab(), writer})
    expect(await history.append(crowd(revisited, at('/kept')))).toBe('written')
    expect(await history.append(crowd(evicted, at('/late')))).toBe('gone')
    expect(await history.append(crowd(kept, at('/kept')))).toBe('written')
    expect(await history.read({widget: 'crowd', tab: evicted, writer})).toEqual({commands: []})
    expect(await history.append(crowd(evicted, at('/late')))).toBe('written')
    expect(await history.read({widget: 'crowd', tab: evicted, writer})).toEqual({commands: at('/late')})

    const aged = newTab()
    const seen = newTab()
    await history.read(docs(aged, writer))
    await history.read(docs(seen, writer))
    expect(await history.append({...docs(aged, writer), commands: at('/aged'), truncate: true})).toBe('written')
    expect(await history.append({...docs(seen, writer), commands: at('/settings'), truncate: true})).toBe('written')
    await elapse(96)
    expect(await history.read(docs(seen, writer))).toEqual({commands: at('/settings')})
    await elapse(24)
    expect(await history.append({...docs(aged, writer), commands: at('/late'), truncate: true})).toBe('gone')
    expect(await history.read(docs(seen, writer))).toEqual({commands: at('/settings')})
    expect(await history.read(docs(aged, writer))).toEqual({commands: []})
    expect(await history.append({...docs(aged, writer), commands: at('/late'), truncate: true})).toBe('written')
  })
})
