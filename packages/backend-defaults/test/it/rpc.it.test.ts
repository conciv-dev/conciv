import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {Conciv, makeRpcClient} from '@conciv/client'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {Pictures, pixel} from '../fixtures/plugins/pictures/server.js'

describe('plugin rpc', () => {
  test('an outside client calls a registered method and each call sees the state the last one left', async ({
    createEngine,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/notes-rpc']})

    expect(await engine.rpc.call('notes', 'add', {text: 'Buy milk'})).toEqual({count: 1})
    expect(await engine.rpc.call('notes', 'add', {text: 'Call Ada'})).toEqual({count: 2})
  })

  test('a plugin serves its own files and an open stream finishes when the plugin is replaced', async ({launch}) => {
    const {engine, client} = await launch({plugins: ['./test/fixtures/plugins/documents']}, {fs: {filewatcher: true}})
    const {apiBase, token} = engine.address
    const load = async (fixture: string) => {
      const source = new URL(`../fixtures/plugins/${fixture}/server.ts`, import.meta.url)
      const updated = await engine.event('plugin.updated')
      await engine.write('conciv/plugins/active.ts', `export {default} from '${source.href}'\n`)
      await updated.arrived
    }
    const get = (address: string) => {
      const url = new URL(address, apiBase)
      url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
      return fetch(url)
    }
    const gallery = Conciv.make(client, {server: () => apiBase}).rpc(Pictures)
    const input = {id: 'a b', variant: 'small'}
    const url = await gallery.read.url(input)
    expect(url).toBe(`${apiBase}/plugins/gallery/assets/a%20b?variant=small`)
    await expect(gallery.read.url({id: '..'})).rejects.toThrow()
    await load('pictures')
    expect((await fetch(url)).status).toBe(401)
    expect(await gallery.count({})).toBe(0)
    const file = await gallery.read(input)
    expect(file).toBeInstanceOf(File)
    expect(file.name).toBe('pixel.svg')
    expect(file.type).toBe('image/svg+xml')
    const bytes = new TextEncoder().encode(pixel)
    expect(await file.bytes()).toEqual(bytes)
    const response = await get(url)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(file.type)
    expect(response.headers.get('content-length')).toBe(String(bytes.length))
    expect(response.headers.get('cache-control')).toContain('private')
    expect(await response.bytes()).toEqual(bytes)
    expect(await engine.rpc.call('gallery', 'count', {})).toBe(2)
    const http = Conciv.make(makeRpcClient(apiBase, {token}), {server: () => apiBase}).rpc(Pictures)
    expect(await (await http.read(input)).bytes()).toEqual(bytes)
    expect((await get(`${url}&unexpected=value`)).status).toBe(400)
    expect(await (await get('/plugins/files/assets/a%20b')).text()).toBe('a b')
    expect((await get('/plugins/unknown/assets/a')).status).toBe(404)
    expect((await get('/plugins/gallery/missing')).status).toBe(404)
    expect((await get('/plugins/gallery/assets/missing')).status).toBe(404)
    expect((await get('/rpc/plugin/list')).status).toBe(404)

    const streamUrl = await gallery.stream.url({})
    const stream = await get(streamUrl)
    expect(stream.status).toBe(200)
    await load('notes-rpc')
    expect((await get(streamUrl)).status).toBe(404)
    expect((await get(url)).status).toBe(404)
    expect(await stream.text()).toBe('beforeafter')
    await load('pictures')
    expect(await (await get(url)).bytes()).toEqual(bytes)
    expect(await gallery.count({})).toBe(1)
  })

  test.for([
    {method: 'POST', path: '/assets/{key}', message: /GET/},
    {path: 'assets/{key}', message: /path/},
    {path: '/assets/{key}.png', message: /\{key\}\.png/},
    {path: '/assets/{typo}', message: /typo/},
    {path: '/assets/{key}', message: /original\.read.*original\.preview/},
    {path: '/other/{key}', message: /Duplicate routed RPC id: original/},
    {path: '/assets//item', message: /assets\/\/item/},
    {path: '/assets/./item', message: /assets\/\.\/item/},
    {path: '/assets/../item', message: /assets\/\.\.\/item/},
  ])('registration rejects $path and identifies the problem', async ({method = 'GET', path, message}, {launch}) => {
    const {client} = await launch({plugins: [['./test/fixtures/plugins/invalid-route', {method, path}]]})
    const plugins = await client.plugin.list()
    expect(plugins.data.find((plugin) => plugin.id === 'invalid-route')?.state).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(message),
    })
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
