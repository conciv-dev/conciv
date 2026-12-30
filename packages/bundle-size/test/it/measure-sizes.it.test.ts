import {gzipSync} from 'node:zlib'
import {dirname, join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {mkdirSync, writeFileSync} from 'node:fs'
import {measureSizes} from '../../src/measure.ts'
import {tempDir} from '@internal/vitest-config/temp-dir'

describe('the bundle size report a pull request reads', () => {
  type DistFile = {readonly path: string; readonly code: string}

  const loaderPath = 'packages/app/dist/conciv-widget.global.js'
  const chunkPath = 'packages/app/dist/widget'

  const manifest: DistFile = {
    path: 'packages/app/package.json',
    code: '{"name": "@conciv/app", "version": "0.0.0"}\n',
  }

  const loader: DistFile = {
    path: loaderPath,
    code: 'export const mount = () => import("widget/entry-aaaaaaaa.js")\n',
  }

  const entry: DistFile = {
    path: `${chunkPath}/entry-aaaaaaaa.js`,
    code: 'import "./shared-bbbbbbbb.js"\nexport const mount = () => import("./mount-impl-cccccccc.js")\n',
  }

  const shared: DistFile = {
    path: `${chunkPath}/shared-bbbbbbbb.js`,
    code: 'export const shared = "the loader and every chunk share this one"\n',
  }

  const mountImplementation: DistFile = {
    path: `${chunkPath}/mount-impl-cccccccc.js`,
    code: 'import "./shared-bbbbbbbb.js"\nexport const panel = () => import("./panel-dddddddd.js")\n',
  }

  const panel: DistFile = {
    path: `${chunkPath}/panel-dddddddd.js`,
    code: 'export const panel = "a panel the reader opens later, on its own request"\n',
  }

  const stale: DistFile = {
    path: `${chunkPath}/stale-eeeeeeee.js`,
    code: 'export const stale = "a hashed chunk from an older build that no entry reaches"\n',
  }

  const sumSizes = (files: readonly DistFile[]): {raw: number; gzip: number; files: number} => {
    const contents = files.map((file) => Buffer.from(file.code))

    return {
      raw: contents.reduce((total, content) => total + content.byteLength, 0),
      gzip: contents.reduce((total, content) => total + gzipSync(content).byteLength, 0),
      files: files.length,
    }
  }

  const writeTree = (root: string, files: readonly DistFile[]): void => {
    for (const file of files) {
      mkdirSync(join(root, dirname(file.path)), {recursive: true})
      writeFileSync(join(root, file.path), file.code)
    }
  }

  test('it reports the widget first load, the lazy chunks and the package dist, and a hashed chunk no entry reaches moves none of those numbers', () => {
    const root = tempDir('reachable-')
    writeTree(root, [manifest, loader, entry, shared, mountImplementation, panel])

    const reported = measureSizes(root)

    expect(reported).toEqual([
      {name: `widget first load (${loaderPath})`, ...sumSizes([loader, entry, shared, mountImplementation])},
      {name: `widget lazy chunks (${chunkPath})`, ...sumSizes([panel])},
      {name: '@conciv/app', ...sumSizes([loader, entry, shared, mountImplementation, panel])},
    ])

    writeTree(root, [stale])

    expect(measureSizes(root)).toEqual(reported)
  })

  test('a widget loader that names no chunk the build emitted stops the report instead of publishing a number nobody can trust', () => {
    const root = tempDir('unbuilt-')
    writeTree(root, [manifest, {path: loaderPath, code: 'import("widget/entry-ffffffff.js")\n'}, shared])

    expect(() => measureSizes(root)).toThrow('names the widget entry chunk entry-ffffffff.js')

    writeTree(root, [{path: loaderPath, code: 'export const mount = () => undefined\n'}])

    expect(() => measureSizes(root)).toThrow('names the widget entry chunk none')
  })
})
