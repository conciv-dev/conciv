import {mkdirSync, realpathSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe} from 'vitest'
import type {ViteDevServer} from 'vite'
import conciv from '../../src/vite.js'
import {test} from '../utils/unplugin-test.js'

describe('the solid the widget runs on', () => {
  function writeSolid(dir: string, version: string): string {
    mkdirSync(dir, {recursive: true})
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'solid-js',
        version,
        type: 'module',
        exports: {'.': './index.js', './web': './web.js'},
      }),
    )
    writeFileSync(join(dir, 'index.js'), 'export const render = () => {}\n')
    writeFileSync(join(dir, 'web.js'), "export {render} from 'solid-js'\n")
    return realpathSync(dir)
  }

  function writeWidgetApp(root: string, solidVersion: string): {dist: string; solid: string} {
    const app = join(root, 'node_modules', '@conciv', 'app')
    const dist = join(app, 'dist')
    mkdirSync(dist, {recursive: true})
    writeFileSync(
      join(app, 'package.json'),
      JSON.stringify({name: '@conciv/app', version: '0.0.0', type: 'module', exports: {'.': './dist/mount.js'}}),
    )
    writeFileSync(
      join(dist, 'mount.js'),
      "import {render} from 'solid-js/web'\nexport const mountConciv = () => render\n",
    )
    return {dist, solid: writeSolid(join(app, 'node_modules', 'solid-js'), solidVersion)}
  }

  function writeHostFile(root: string): string {
    const file = join(root, 'src', 'host.js')
    writeFileSync(file, "import {render} from 'solid-js'\nexport const started = render\n")
    return file
  }

  function resolver(server: ViteDevServer): (id: string, importer: string) => Promise<string | undefined> {
    return async (id, importer) => (await server.environments.client.pluginContainer.resolveId(id, importer))?.id
  }

  test("is the copy beside the widget's own bundle when the host's solid-js is not on the 1.x line, for the widget's bundle and for that copy's own files, while the host's files keep the host's solid", async ({
    project,
    serve,
    expect,
  }) => {
    const root = realpathSync(project('app'))
    const host = writeSolid(join(root, 'node_modules', 'solid-js'), '2.0.6')
    const widget = writeWidgetApp(root, '1.9.20')
    const hostFile = writeHostFile(root)
    const server = await serve({root, plugins: [conciv({homeDir: join(root, 'home'), widget: false})]})
    const resolve = resolver(server)

    expect(await resolve('solid-js/web', join(widget.dist, 'mount.js'))).toBe(join(widget.solid, 'web.js'))
    expect(await resolve('solid-js', join(widget.solid, 'web.js'))).toBe(join(widget.solid, 'index.js'))
    expect(await resolve('solid-js', hostFile)).toBe(join(host, 'index.js'))
  })
  test("is the host's own copy when the host's solid-js is on the 1.x line, for the widget's bundle as much as for the host's files", async ({
    project,
    serve,
    expect,
  }) => {
    const root = realpathSync(project('app'))
    const host = writeSolid(join(root, 'node_modules', 'solid-js'), '1.9.20')
    const widget = writeWidgetApp(root, '1.9.20')
    const hostFile = writeHostFile(root)
    const server = await serve({root, plugins: [conciv({homeDir: join(root, 'home'), widget: false})]})
    const resolve = resolver(server)

    expect(await resolve('solid-js/web', join(widget.dist, 'mount.js'))).toBe(join(host, 'web.js'))
    expect(await resolve('solid-js', hostFile)).toBe(join(host, 'index.js'))
  })
})
