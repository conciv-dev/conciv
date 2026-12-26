import {mkdirSync, renameSync, symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, vi} from 'vitest'
import {sign} from '@orpc/server/helpers'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {Conciv, makeRpcClient} from '@conciv/client'
import {Pictures, image} from '../fixtures/plugins/pictures/server.js'
import {Documents} from '../fixtures/plugins/documents/server.js'
import {test} from '../utils/engine-test.js'

describe('plugin rpc', () => {
  test('an outside client calls a registered method and each call sees the state the last one left', async ({
    createEngine,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/notes-rpc']})

    expect(await engine.rpc.call('notes', 'add', {text: 'Buy milk'})).toEqual({count: 1})
    expect(await engine.rpc.call('notes', 'add', {text: 'Call Ada'})).toEqual({count: 2})
  })

  test('the same plugin client calls ordinary methods, formats scoped URLs and fetches files', async ({launch}) => {
    const {engine, client} = await launch({
      plugins: ['./test/fixtures/plugins/pictures', './test/fixtures/plugins/documents'],
    })
    const {apiBase} = engine.address
    const browser = Conciv.make(client, {server: () => apiBase})
    const pictures = browser.rpc(Pictures)
    const input = {id: 'small circle'}
    const url = new URL(await pictures.read.url(input))
    expect(url.pathname).toBe('/plugins/pictures/files/small%20circle')
    expect([...url.searchParams.keys()]).toEqual(['grant'])
    expect(await pictures.calls({})).toBe(0)
    const response = await fetch(url)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/svg+xml')
    expect(response.headers.get('content-length')).toBe(String(image.length))
    expect(response.headers.get('cache-control')).toMatch(/^private, max-age=\d+$/)
    expect(await response.text()).toBe(image)
    const file = await pictures.read(input)
    expect(file).toBeInstanceOf(File)
    expect(file.name).toBe('circle.svg')
    expect(file.type).toBe('image/svg+xml')
    expect(await file.text()).toBe(image)
    expect(await engine.rpc.call('gallery', 'calls', {})).toBe(2)
    const document = await browser.rpc(Documents).read(input)
    expect(await document.text()).toBe(input.id)
    expect((await fetch(await pictures.read.url({id: 'unknown'}))).status).toBe(404)
  })

  test('a grant works only for its URL and lifetime, and RPC still requires trust and rejects GET', async ({
    launch,
    fakeTimers,
  }) => {
    const {engine, client} = await launch({
      plugins: ['./test/fixtures/plugins/pictures', './test/fixtures/plugins/documents'],
    })
    const {apiBase, token} = engine.address
    const pictures = Conciv.make(client, {server: () => apiBase}).rpc(Pictures)
    const input = {id: 'small circle'}
    await expect(makeRpcClient(apiBase).plugin.grant({rpcId: 'gallery', method: 'read', input})).rejects.toMatchObject({
      response: {status: 401},
    })
    const rpc = new URL('/rpc/plugin/invoke', apiBase)
    rpc.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
    expect((await fetch(rpc)).status).toBe(404)
    const url = new URL(await pictures.read.url(input))
    const grant = url.searchParams.get('grant') ?? ''
    const body = grant.slice(0, grant.indexOf('.'))
    const wrong = await sign(body, crypto.randomUUID())
    for (const search of [
      '',
      '?grant=bad',
      `?grant=${wrong}`,
      `?grant=x${grant}`,
      `${url.search}&id=other`,
      `${url.search}&grant=bad`,
    ]) {
      expect((await fetch(apiBase + url.pathname + search)).status).toBe(404)
    }
    for (const path of [
      '/plugins/documents/files/small%20circle',
      '/plugins/missing/files/small%20circle',
      '/plugins/pictures/files/other',
      '/plugins/pictures/no-such-route',
    ]) {
      expect((await fetch(apiBase + path + url.search)).status).toBe(404)
    }
    expect((await fetch(url)).status).toBe(200)
    fakeTimers({toFake: ['Date']})
    vi.setSystemTime(Date.now() + 120_000)
    expect((await fetch(url)).status).toBe(404)
    expect(await pictures.calls({})).toBe(1)
  })

  test.for(['{id}.png', 'typo'])('registration names the invalid route parameter %s', async (parameter, {launch}) => {
    const {client} = await launch({plugins: [['./test/fixtures/plugins/invalid-route', {typo: parameter === 'typo'}]]})
    expect((await client.plugin.list()).data).toContainEqual(
      expect.objectContaining({
        id: 'invalid-route',
        state: expect.objectContaining({status: 'failed', error: expect.stringContaining(parameter)}),
      }),
    )
  })

  test('removing a plugin closes its routes while an accepted call and a streaming body finish, and restoring it remounts them', async ({
    launch,
  }) => {
    const directory = tempDir('conciv-routes-')
    const folder = join(directory, 'conciv/plugins')
    mkdirSync(folder, {recursive: true})
    const active = join(folder, 'pictures')
    const inactive = join(directory, 'pictures')
    symlinkSync(join(import.meta.dirname, '../fixtures/plugins/pictures'), active)
    const {client, engine} = await launch({}, {directory, fs: {filewatcher: true}})
    const pictures = Conciv.make(client, {server: () => engine.address.apiBase}).rpc(Pictures)
    const url = await pictures.read.url({id: 'small circle'})
    const stream = await fetch(await pictures.stream.url({id: 'started'}))
    expect(stream.status).toBe(200)
    const reader = stream.body?.getReader()
    expect((await reader?.read())?.value).toEqual(new TextEncoder().encode('started'))
    const pending = pictures.read({id: 'pending'})
    await expect.poll(() => pictures.calls({})).toBe(1)
    renameSync(active, inactive)
    await expect.poll(async () => (await fetch(url)).status).toBe(404)
    expect(await (await pending).text()).toBe(image)
    expect((await reader?.read())?.value).toEqual(new TextEncoder().encode(' finished'))
    expect((await reader?.read())?.done).toBe(true)
    renameSync(inactive, active)
    await expect.poll(async () => (await fetch(url)).status).toBe(200)
  })

  test.for([
    {
      case: 'a declared error carries its type, message and data',
      rpc: 'notes',
      method: 'add',
      input: {text: 'a note far longer than twenty characters'},
      failure: {type: 'too_long', message: 'A note holds at most 20 characters', data: {limit: 20}},
    },
    {
      case: 'input the method schema refuses',
      rpc: 'notes',
      method: 'add',
      input: {text: 5},
      failure: {type: 'rpc.invalid_input', message: expect.any(String)},
    },
    {
      case: 'a method the rpc does not have',
      rpc: 'notes',
      method: 'remove',
      input: {},
      failure: {type: 'rpc.method_not_found', message: 'Unknown RPC method: notes.remove'},
    },
    {
      case: 'an rpc no plugin registered',
      rpc: 'nowhere',
      method: 'add',
      input: {},
      failure: {type: 'rpc.unavailable', message: 'RPC is unavailable: nowhere'},
    },
    {
      case: 'a handler that throws',
      rpc: 'notes',
      method: 'crash',
      input: {},
      failure: {type: 'rpc.internal', message: 'RPC call failed'},
    },
  ])('$case fails with that error', async ({rpc, method, input, failure}, {createEngine}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/notes-rpc']})

    expect(await engine.rpc.failure(rpc, method, input)).toEqual(failure)
  })
})
