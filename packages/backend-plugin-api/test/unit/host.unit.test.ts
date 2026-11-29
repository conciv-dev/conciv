import {join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {describe, expect, it} from 'vitest'
import {resolve} from '../../src/host.js'

describe('resolving a plugin', () => {
  it.each([
    ['package-with-exports', 'path', {server: 'server.js', rpc: 'rpc.js', experimental: 'plugin-experimental.js'}],
    ['folder-of-files', 'path', {server: 'server.js', experimental: 'plugin-experimental.js'}],
    ['folder-of-sources', 'path', {server: 'server.js', experimental: 'plugin-experimental.tsx'}],
    ['index-only', 'path', {server: 'index.js'}],
    ['unbuilt-browser-part', 'path', {server: 'server.js', experimental: 'plugin-experimental.tsx'}],
    ['unbuilt-browser-part', 'package name', {server: 'server.js'}],
  ])('a plugin laid out as %s, found by its %s, has its entries found', async (layout, by, files) => {
    const directory = fileURLToPath(new URL(`../fixtures/host/${layout}`, import.meta.url))

    expect(await resolve(by === 'path' ? {directory} : {directory, name: `fixture-${layout}`})).toEqual(
      Object.fromEntries(
        Object.entries(files).map(([entry, file]) => [entry, pathToFileURL(join(directory, file)).href]),
      ),
    )
  })
})
