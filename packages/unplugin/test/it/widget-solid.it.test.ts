import {describe} from 'vitest'
import {dirname, join} from 'node:path'
import type {ViteDevServer} from 'vite'
import {test} from '../utils/unplugin-test.js'
import {makeViteHook} from '../../src/core/vite.js'
import {WIDGET_ROUTE} from '../../src/core/widget-module.js'
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs'

describe('the solid the widget runs on', () => {
  function writeSolid(dir: string, version: string): string {
    mkdirSync(dir, {recursive: true})
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'solid-js',
        version,
        type: 'module',
        exports: {'.': './index.js', './web': './web.js', './store': './store.js'},
      }),
    )
    for (const part of ['index', 'web', 'store'])
      writeFileSync(join(dir, `${part}.js`), 'export const render = () => {}\n')
    return realpathSync(dir)
  }

  function writeWidgetBundle(
    parent: string,
    solidVersion: string,
  ): {entry: string; chunk: string; standalone: string; solid: string} {
    const bundle = join(parent, 'widget')
    const dist = join(bundle, 'dist')
    mkdirSync(join(dist, 'standalone'), {recursive: true})
    writeFileSync(join(dist, 'standalone', 'mount.js'), 'export const mountConciv = () => true\n')
    writeFileSync(
      join(dist, 'mount.js'),
      "import {render} from 'solid-js/web'\nimport('./mount-impl-CxlN_Ayc.js')\nexport const mountConciv = () => render\n",
    )
    writeFileSync(
      join(dist, 'mount-impl-CxlN_Ayc.js'),
      "import {getListener} from 'solid-js'\nexport const listening = getListener\n",
    )
    return {
      entry: join(realpathSync(dist), 'mount.js'),
      chunk: join(realpathSync(dist), 'mount-impl-CxlN_Ayc.js'),
      standalone: join(realpathSync(dist), 'standalone', 'mount.js'),
      solid: writeSolid(join(bundle, 'node_modules', 'solid-js'), solidVersion),
    }
  }

  function writePrebundledChunk(root: string): string {
    const deps = join(root, 'node_modules', '.vite', 'deps')
    mkdirSync(deps, {recursive: true})
    writeFileSync(join(deps, 'chunk-B5Fn7eBQ.js'), "import {render} from 'solid-js/web'\nexport const icon = render\n")
    return `${join(realpathSync(deps), 'chunk-B5Fn7eBQ.js')}?v=a85bc360`
  }

  function writeHostFile(root: string): string {
    const file = join(root, 'src', 'host.js')
    writeFileSync(file, "import {render} from 'solid-js'\nexport const started = render\n")
    return file
  }

  function widgetModule(server: ViteDevServer): Promise<string> {
    return server.environments.client.transformRequest(WIDGET_ROUTE).then((result) => result?.code ?? '')
  }

  function resolver(server: ViteDevServer): (id: string, importer: string) => Promise<string | undefined> {
    return async (id, importer) =>
      (await server.environments.client.pluginContainer.resolveId(id, importer))?.id?.split('?')[0]
  }

  test("is the copy beside the widget's own bundle when the host's solid-js is not on the 1.x line, for the bundle's entry and for a chunk it loads, for that copy's own files and for a widget file the host prebundled, while the host's own files keep the host's solid, and the page mounts the standalone bundle that carries that copy; on a 1.x host it is the host's own copy throughout and the page mounts the default bundle", async ({
    project,
    serve,
    expect,
  }) => {
    const mismatched = realpathSync(project('app'))
    const mismatchedHost = writeSolid(join(mismatched, 'node_modules', 'solid-js'), '2.0.6')
    const widget = writeWidgetBundle(dirname(mismatched), '1.9.20')
    const mismatchedChunk = writePrebundledChunk(mismatched)
    const mismatchedFile = writeHostFile(mismatched)
    const twoServer = await serve({
      root: mismatched,
      plugins: [makeViteHook({homeDir: join(mismatched, 'home'), widget: false}, {embedEntry: widget.entry})],
    })
    const onTwo = resolver(twoServer)

    expect(await onTwo('solid-js/web', widget.entry)).toBe(join(widget.solid, 'web.js'))
    expect(await onTwo('solid-js', widget.chunk)).toBe(join(widget.solid, 'index.js'))
    expect(await onTwo('solid-js', join(widget.solid, 'web.js'))).toBe(join(widget.solid, 'index.js'))
    expect(await onTwo('solid-js/web', mismatchedChunk)).toBe(join(widget.solid, 'web.js'))
    expect(await onTwo('solid-js/store', mismatchedChunk)).toBe(join(widget.solid, 'store.js'))
    expect(await onTwo('solid-js', mismatchedFile)).toBe(join(mismatchedHost, 'index.js'))
    expect(await widgetModule(twoServer)).toContain(widget.standalone)

    const shared = realpathSync(project('app'))
    const sharedHost = writeSolid(join(shared, 'node_modules', 'solid-js'), '1.9.20')
    const sharedWidget = writeWidgetBundle(dirname(shared), '1.9.20')
    const sharedChunk = writePrebundledChunk(shared)
    const sharedFile = writeHostFile(shared)
    const oneServer = await serve({
      root: shared,
      plugins: [makeViteHook({homeDir: join(shared, 'home'), widget: false}, {embedEntry: sharedWidget.entry})],
    })
    const onOne = resolver(oneServer)

    expect(await onOne('solid-js/web', sharedWidget.entry)).toBe(join(sharedHost, 'web.js'))
    expect(await onOne('solid-js', sharedWidget.chunk)).toBe(join(sharedHost, 'index.js'))
    expect(await onOne('solid-js/web', sharedChunk)).toBe(join(sharedHost, 'web.js'))
    expect(await onOne('solid-js', sharedFile)).toBe(join(sharedHost, 'index.js'))
    const sharedModule = await widgetModule(oneServer)
    expect(sharedModule).toContain(sharedWidget.entry)
    expect(sharedModule).not.toContain(sharedWidget.standalone)
  })
})
