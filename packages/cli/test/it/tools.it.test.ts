import {describe, expect} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {prepareHome, recordHubConnection, withHomeDb} from '@conciv/home'
import {test as it} from '@conciv/backend-test-utils'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {cli} from '../utils/cli.js'

describe('tools', () => {
  it("the plugin's group is listed, its verb runs with flags spelled from its schema, a mistyped verb gets a fix, a call from the session's own agent runs as that agent while one from outside runs as another agent, one run inside Codex runs as Codex in its own session, one with --session reaches that session after its page closed, and a plugin rpc method runs through plugin call", async ({
    createEngine,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/plant-shelf']})

    const help = await cli(['tools', '--help'], {engine})
    expect(help.exitCode).toBe(0)
    expect(help.stdout).toMatch(/^ {2}shelf +the shelf tools the running dev server serves/m)

    const groupHelp = await cli(['tools', 'shelf', '--help'], {engine})
    expect(groupHelp.stdout).toMatch(/^ {2}label +Print a label for a plant on the shelf/m)
    expect(groupHelp.stdout).toMatch(/^ {2}restock +Restock a plant on the shelf/m)

    const plain = await cli(['tools', 'shelf', 'label', 'fern'], {engine})
    expect(plain.exitCode).toBe(0)
    expect(JSON.parse(plain.stdout)).toEqual({ok: true, data: {plant: 'fern'}})

    const flagged = await cli(['tools', 'shelf', 'label', 'fern', '--pots', '2', '--sunny', '--pot-color', 'red'], {
      engine,
    })
    expect(JSON.parse(flagged.stdout)).toEqual({ok: true, data: {plant: 'fern', pots: 2, sunny: true, potColor: 'red'}})

    const camel = await cli(['tools', 'shelf', 'label', 'fern', '--potColor', 'blue'], {engine})
    expect(JSON.parse(camel.stdout)).toEqual({ok: true, data: {plant: 'fern', potColor: 'blue'}})

    const mistyped = await cli(['tools', 'shelf', 'lable', 'fern'], {engine})
    expect(mistyped.exitCode).toBe(1)
    expect(JSON.parse(mistyped.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: "Unknown command 'lable' for conciv tools shelf. Did you mean 'label'?",
        hint: 'run conciv tools shelf --help to list its commands',
      },
    })

    const own = await cli(['tools', 'shelf', 'caller'], {engine, env: {CONCIV_SESSION_ID: engine.session.id}})
    expect(JSON.parse(own.stdout)).toEqual({ok: true, data: {origin: 'chat'}})
    const outside = await cli(['tools', 'shelf', 'caller'], {engine})
    expect(JSON.parse(outside.stdout)).toEqual({ok: true, data: {origin: 'mcp'}})

    const codexThread = '019b2c3d-4e5f-7a6b-8c9d-0e1f2a3b4c5d'
    withHomeDb(await prepareHome(engine.home), (db) => recordHubConnection(db, 'codex', Date.now()))
    const inCodex = await cli(['tools', 'shelf', 'caller'], {engine, env: {CODEX_THREAD_ID: codexThread}})
    expect(JSON.parse(inCodex.stdout)).toEqual({ok: true, data: {origin: 'hub'}})
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    expect((await widget.sessions.list({includeHidden: true})).sessions).toContainEqual(
      expect.objectContaining({native: expect.objectContaining({nativeId: codexThread})}),
    )

    const {sessionId: closedPage} = await widget.sessions.create()
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const page = new AbortController()
    const held = widget.tabs
      .open(
        {
          sessionIds: [closedPage],
          connectionId: 'widget-1',
          tab: {
            id: createBrowserTabId(),
            url: 'http://localhost:5173/shelf',
            title: 'Shelf',
            focused: true,
            visible: true,
          },
        },
        {signal: page.signal},
      )
      .catch((error: unknown) => error)
    await changes.next()
    page.abort()
    expect(await held).toBeInstanceOf(Error)
    await changes.next()
    await changes.return?.()
    const afterClose = await cli(['tools', 'shelf', 'label', 'fern', '--session', closedPage], {engine})
    expect(JSON.parse(afterClose.stdout)).toEqual({ok: true, data: {plant: 'fern'}})

    const counted = await engine.rpc.call('plant-shelf', 'count', {plant: 'fern'})
    const called = await cli(['plugin', 'call', 'plant-shelf', 'count', '--data', '{"plant": "fern"}'], {engine})
    expect(called.exitCode).toBe(0)
    expect(JSON.parse(called.stdout)).toEqual({ok: true, data: counted})
  })
})
