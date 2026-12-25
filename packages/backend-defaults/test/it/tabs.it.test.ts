import {describe} from 'vitest'
import {BrowserTabId} from '@conciv/types/chat-types'
import {browserClient, type BrowserClient} from '@internal/engine-kit'
import {test} from '../utils/engine-test.js'
import {devServerBridge} from '../utils/bundler-bridge.js'

describe.concurrent('a tool asks for the page it acts in', () => {
  const TOOLBOX = './test/fixtures/plugins/toolbox'
  const FIRST = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000011')
  const SECOND = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000012')

  test('it acts in the page it names, the page is listed as acted on while the call runs, a page that closed is named as not open, and a page this engine no longer holds is neither listed nor acted in', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({plugins: [TOOLBOX]})
    const widget = connect(engine)
    const opened = await engine.event('tab.opened', {data: {tabId: FIRST}})
    const page = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => ({id: FIRST, url: 'http://localhost:5173/shelf', title: 'Plant shelf', focused: true, visible: true}),
    })
    await opened.arrived

    const reading = new AbortController()
    const acting = (await widget.tabs.acting({tabId: FIRST}, {signal: reading.signal}))[Symbol.asyncIterator]()
    expect((await acting.next()).value).toEqual([])
    expect(await engine.session.tool('measure_in_tab').call({length: 2, tabId: FIRST})).toEqual({
      tab: FIRST,
      input: {length: 2},
    })
    expect((await acting.next()).value).toEqual([{sessionId: engine.session.id, client: null}])
    expect((await acting.next()).value).toEqual([])
    reading.abort()

    const closed = await engine.event('tab.closed', {data: {tabId: FIRST}})
    page.close()
    await closed.arrived

    const gone = await engine.session.tool('measure_in_tab_direct').failure({length: 2, tabId: FIRST})
    expect(gone.message).toContain(`tab ${FIRST} is not open on the conciv dev server of ${engine.root}`)

    const reopened = await engine.event('tab.opened', {data: {tabId: SECOND}})
    const second = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => ({
        id: SECOND,
        url: 'http://localhost:5173/shelf',
        title: 'Plant shelf',
        focused: true,
        visible: true,
      }),
    })
    await reopened.arrived
    await engine.restart()

    expect(await engine.session.tool('browser_tabs_list').call({})).toMatchObject({tabs: []})
    const unheld = await engine.session.tool('measure_in_tab_direct').failure({length: 2, tabId: SECOND})
    expect(unheld.message).toContain(`tab ${SECOND} is not open on the conciv dev server of ${engine.root}`)
    second.close()
  })

  test('a page that closed is named as not open on the dev server that was asked, and with no page named it says which fact is missing: the pages it could name, the page waiting to be authorized, or the dev server with no page at all', async ({
    createEngine,
    untrusted,
    expect,
  }) => {
    const engine = await createEngine({plugins: [TOOLBOX]})
    const sockets: BrowserClient[] = []
    const open = async (id: BrowserTabId) => {
      const opened = await engine.event('tab.opened', {data: {tabId: id}})
      sockets.push(
        browserClient(engine.address.apiBase, {
          token: engine.address.token,
          page: () => ({id, url: `http://localhost:5173/${id}`, title: 'Plant shelf', focused: true, visible: true}),
        }),
      )
      await opened.arrived
    }
    await open(FIRST)
    await open(SECOND)

    const unnamed = await engine.session.tool('measure_in_tab_direct').failure({length: 2})
    expect(unnamed.message).toContain(FIRST)
    expect(unnamed.message).toContain(SECOND)
    expect(unnamed.message).toContain('Name one of the pages open on this dev server')
    for (const socket of sockets) socket.close()

    const waiting = await createEngine({plugins: [TOOLBOX]})
    const browser = untrusted(waiting, {
      id: BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000013'),
      url: 'http://localhost:5173/waiting',
      title: 'Plant shelf',
      focused: true,
      visible: true,
    })
    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')

    const unauthorized = await waiting.session.tool('measure_in_tab_direct').failure({length: 2})
    expect(unauthorized.message).toContain('http://localhost:5173/waiting')
    expect(unauthorized.message).toContain('conciv auth link <that page url> --json')
    expect(unauthorized.message).toContain('6-digit code printed in the terminal running the dev server')

    const served = await createEngine(
      {plugins: [TOOLBOX]},
      {devServer: devServerBridge({local: ['http://localhost:3000/'], network: []})},
    )

    const noPage = await served.session.tool('measure_in_tab_direct').failure({length: 2})
    expect(noPage.message).toContain(served.root)
    expect(noPage.message).toContain('Open the app at http://localhost:3000/')
    expect(noPage.message).toContain('conciv auth link <address> --json')
    expect(noPage.message).toContain('A tool that needs no page runs in this call already')

    const bare = await createEngine({plugins: [TOOLBOX]})

    const noBundler = await bare.session.tool('measure_in_tab_direct').failure({length: 2})
    expect(noBundler.message).toContain(bare.root)
    expect(noBundler.message).toContain('It cannot name an address to open the app at.')
  })
})
