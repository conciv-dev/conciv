import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {it, makeMethods} from '@effect/vitest'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Effect, Layer} from 'effect'
import {describe, expect} from 'vitest'
import {makeSymbolicator} from '../../src/symbolicate.js'

describe('locate names the source file and line that rendered an element', () => {
  const project = fileURLToPath(new URL('../fixtures/locate', import.meta.url))
  const otherProject = fileURLToPath(new URL('../../src', import.meta.url))
  const checkout = new URL('../fixtures/locate/assets/checkout.js', import.meta.url).href
  const vendor = new URL('../fixtures/locate/assets/vendor.js', import.meta.url).href
  const inline = new URL('../fixtures/locate/assets/inline.js', import.meta.url).href
  const brokenInline = new URL('../fixtures/locate/assets/broken-inline.js', import.meta.url).href
  const app = {file: 'src/checkout.tsx', line: 12, column: 4}
  const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)
  it.live.each([
    {name: 'the app chunk', frames: [checkout], root: project, source: app},
    {name: 'a library frame above the app frame', frames: [vendor, checkout], root: project, source: app},
    {name: 'only a library frame', frames: [vendor], root: project, source: null},
    {name: 'a chunk outside the project', frames: [checkout], root: otherProject, source: null},
    {
      name: 'a chunk whose source map is inline names the same file and line',
      frames: [inline],
      root: project,
      source: app,
    },
    {
      name: 'a chunk whose inline source map is broken names no source',
      frames: [brokenInline],
      root: project,
      source: null,
    },
    {
      name: 'a chunk with a broken inline source map above the app frame',
      frames: [brokenInline, checkout],
      root: project,
      source: app,
    },
  ])('$name', ({frames, root, source}) =>
    Effect.flatMap(makeSymbolicator({root}), (symbolicator) =>
      symbolicator.frames(frames.map((fileName) => ({fileName, line: 1, column: 1}))),
    ).pipe(
      Effect.map((located) => expect(located).toEqual(source)),
      Effect.provide(platform),
    ),
  )

  const withAssets = makeMethods(
    it.extend<{assets: {origin: string; fetched: string[]; missingOnce: string[]}}>({
      assets: async ({task: _task}, use) => {
        const fetched: string[] = []
        const missingOnce: string[] = []
        const server = createServer((request, response) => {
          const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
          fetched.push(path)
          const missing = missingOnce.indexOf(path)
          if (missing !== -1) {
            missingOnce.splice(missing, 1)
            return void response.writeHead(404).end('Not Found')
          }
          readFile(`${project}${path}`, 'utf8').then(
            (body) => response.end(body),
            () => response.writeHead(404).end(),
          )
        })
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        const address = server.address()
        const port = typeof address === 'object' && address !== null ? address.port : 0
        try {
          await use({origin: `http://127.0.0.1:${port}`, fetched, missingOnce})
        } finally {
          await new Promise((resolve) => server.close(resolve))
        }
      },
    }),
  )

  withAssets.live('a chunk located twice is fetched and its map parsed once', ({assets}) =>
    Effect.gen(function* () {
      const frame = {fileName: `${assets.origin}/assets/checkout.js?t=1`, line: 1, column: 1}
      const symbolicator = yield* makeSymbolicator({root: project})
      expect(yield* Effect.all([symbolicator.frames([frame]), symbolicator.frames([frame, frame])])).toEqual([app, app])
      expect(assets.fetched).toEqual(['/assets/checkout.js', '/assets/checkout.js.map'])
    }).pipe(Effect.provide(platform)),
  )

  withAssets.live('a map the dev server could not serve yet is fetched again on the next locate', ({assets}) =>
    Effect.gen(function* () {
      assets.missingOnce.push('/assets/checkout.js.map')
      const frame = {fileName: `${assets.origin}/assets/checkout.js?t=1`, line: 1, column: 1}
      const symbolicator = yield* makeSymbolicator({root: project})
      expect(yield* Effect.all([symbolicator.frames([frame]), symbolicator.frames([frame])])).toEqual([null, app])
    }).pipe(Effect.provide(platform)),
  )
})
