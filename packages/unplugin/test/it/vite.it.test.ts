import {z} from 'zod'
import {describe} from 'vitest'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import conciv from '../../src/vite.js'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import {text} from 'node:stream/consumers'
import {createInterface} from 'node:readline'
import {dirname, join, relative} from 'node:path'
import {makeViteHook} from '../../src/core/vite.js'
import {concivStateDir} from '@conciv/home/state-dir'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {ChatEventType} from '@conciv/types/chat-event-types'
import {type InlineConfig, optimizeDeps, resolveConfig} from 'vite'
import {cpSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {AnyMap, encodedMappings, originalPositionFor, type SourceMapSegment, TraceMap} from '@jridgewell/trace-mapping'
import {
  adapterFiles,
  agentStarted,
  childEnv,
  fakeClaude,
  readyLine,
  runEnded,
  running,
  test,
} from '../utils/unplugin-test.js'

describe.concurrent('the vite dev server', () => {
  test("stops the engine on Ctrl+C mid-run: no adapter file stays in the project, no agent CLI outlives it, with logLevel debug the engine's logs are stored in its database and its debug lines are printed to the terminal, with Redact logs saved for all projects the dev server's own line about a conciv command it cannot link is masked from the first line, the engine's rpc rows keep the engine's service, and the dev server's own line after the engine started is stored with the dev server's service", async ({
    started,
    browser: openBrowser,
    expect,
  }) => {
    const RecordedEngineSchema = z.object({port: z.number().int(), token: z.string().min(1)})
    const viteBin = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js')
    const pluginEntry = pathToFileURL(join(import.meta.dirname, '..', '..', 'dist', 'vite.js')).href
    const root = tempDir('ctrl-c-')
    const project = join(root, 'ada@example.com')
    const home = join(root, 'home')
    const bin = join(root, 'bin')
    for (const folder of [project, home, bin]) mkdirSync(folder)
    mkdirSync(join(home, 'settings'))
    writeFileSync(join(home, 'settings', 'conciv.json'), JSON.stringify({logRedact: true}))
    mkdirSync(concivStateDir(project))
    writeFileSync(join(concivStateDir(project), 'bin'), '')
    mkdirSync(join(project, 'package.json'))
    const pidFile = join(root, 'agent.pid')
    fakeClaude(bin, pidFile)
    writeFileSync(
      join(project, 'vite.config.mjs'),
      `import conciv from ${JSON.stringify(pluginEntry)}\nexport default {server: {host: '127.0.0.1'}, plugins: [conciv({homeDir: ${JSON.stringify(home)}, logLevel: 'debug'})]}\n`,
    )
    const server = spawn(process.execPath, [viteBin], {
      cwd: project,
      env: {...childEnv(bin, home), CONCIV_DISABLE_FILEWATCHER: 'false'},
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    if (server.pid !== undefined) started.push(server.pid)
    const exited = once(server, 'exit')
    const printedErrors = text(server.stderr)
    const lines = createInterface({input: server.stdout})
    const beforeReady: string[] = []
    const ready = await readyLine(lines[Symbol.asyncIterator](), beforeReady)
    const engine = RecordedEngineSchema.parse(
      JSON.parse(readFileSync(join(concivStateDir(project), 'server.json'), 'utf8')),
    )
    const browser = openBrowser(`http://127.0.0.1:${engine.port}`, engine.token)
    const {sessionId} = await browser.rpc.sessions.create()
    await expect
      .poll(
        async () =>
          (await browser.rpc.logs.query({where: 'data.rpc.method == "sessions.create"', limit: 1})).events[0]?.service,
      )
      .toBe('conciv')
    await fetch(z.url().parse(/https?:\/\/\S+/.exec(ready)?.[0]))
    expect((await browser.rpc.logs.query({where: 'service == "conciv-unplugin"', limit: 10})).events).toContainEqual(
      expect.objectContaining({level: 'error', message: "could not read the project's packages a plugin claims"}),
    )
    await browser.rpc.logs.cleanup()
    const runId = randomUUID()
    const events = await browser.rpc.chat.send({
      sessionId,
      runId,
      messages: [{id: `${runId}-user`, role: 'user', content: 'Hi'}],
    })
    await agentStarted(events[Symbol.asyncIterator]())
    const agent = Number(readFileSync(pidFile, 'utf8'))
    started.push(agent)
    expect(adapterFiles(project)).toHaveLength(3)
    const stored = (query: string) => browser.rpc.logs.query({text: query, where: 'source == "engine"', limit: 10})
    await expect
      .poll(async () => (await stored('watcher started')).events)
      .toContainEqual(expect.objectContaining({level: 'info', message: 'watcher started'}))
    expect((await stored('the engine started')).events).toContainEqual(
      expect.objectContaining({
        message: 'engine.start',
        data: expect.objectContaining({
          requestLogs: expect.arrayContaining([
            expect.objectContaining({level: 'info', message: 'conciv: the engine started'}),
          ]),
        }),
      }),
    )

    server.kill('SIGINT')
    await exited

    expect(adapterFiles(project)).toEqual([])
    expect(running(agent)).toBe(false)
    const printed = [await printedErrors, ...beforeReady]
    for await (const line of lines) printed.push(line)
    const output = printed.join('\n').split('\n')
    expect(output.join('\n')).toContain('[logs] cleanup deleted the logs older than the retention')
    const unlinkedAt = output.findIndex((line) => line.includes('could not link the conciv command'))
    const unlinked = output.slice(unlinkedAt, unlinkedAt + 3).join('\n')
    expect(unlinkedAt).toBeGreaterThanOrEqual(0)
    expect(unlinked).toContain('[REDACTED]')
    expect(unlinked).not.toContain('ada@example.com')
  })

  test("a dev server whose engine port is taken still boots, with its engine on another port, a dev server started with CONCIV_SIMULATE runs its engine in simulation, and that server's plugin bundler part transforms a served module after the source stamp, serves a virtual module, and swaps its transform when its file is rewritten, while the server with widget false stamps no source, and the widget module the first server serves carries the redaction saved for its project after a change", async ({
    project,
    viteDev,
    holdPort,
    browser: openBrowser,
    expect,
  }) => {
    const plugin = (name: string) => join(import.meta.dirname, '..', 'fixtures', 'plugins', name)
    const root = realpathSync(project('app'))
    const stamper = join(root, 'stamper')
    cpSync(plugin('stamper'), stamper, {recursive: true})
    writeFileSync(join(root, 'src', 'virtual.js'), "export {virtualGreeting} from 'virtual:stamper'\n")
    const taken = await holdPort()
    const [first, second] = await Promise.all([
      viteDev(
        {plugins: [plugin('plain'), stamper]},
        {
          env: {CONCIV_SIMULATE: '1', CONCIV_DISABLE_FILEWATCHER: 'false'},
          root,
          vite: {oxc: {jsx: {runtime: 'classic'}}, server: {host: '127.0.0.1'}},
        },
      ),
      viteDev(
        {port: taken, widget: false},
        {root: realpathSync(project('app')), vite: {oxc: {jsx: {runtime: 'classic'}}, server: {host: '127.0.0.1'}}},
      ),
    ])

    expect(second.port).not.toBe(taken)
    expect((await fetch(`http://127.0.0.1:${first.port}/health`)).status).toBe(200)
    expect((await fetch(`http://127.0.0.1:${second.port}/health`)).status).toBe(200)

    const browser = openBrowser(`http://127.0.0.1:${first.port}`, first.token)
    const {sessionId} = await browser.rpc.sessions.create()
    const runId = randomUUID()
    const events = await browser.rpc.chat.send({
      sessionId,
      runId,
      messages: [{id: `${runId}-user`, role: 'user', content: 'Hi'}],
    })
    const ended = await runEnded(events[Symbol.asyncIterator]())

    expect(ended).toMatchObject({
      type: ChatEventType.RUN_ERROR,
      message: expect.stringContaining('the simulation has no driver'),
    })

    const served = async (path: string) => (await fetch(new URL(path, first.url))).text()
    const app = await served('/src/app.jsx')
    expect(app).toContain('data-tsd-source')
    expect(app).toContain('export const stamperSawSource = true')
    const unstamped = await (await fetch(new URL('/src/app.jsx', second.url))).text()
    expect(unstamped).toContain('createElement("h1"')
    expect(unstamped).not.toContain('data-tsd-source')
    expect(await served('/src/virtual.js')).toContain('/@id/__x00__virtual:stamper')
    expect(await served('/@id/__x00__virtual:stamper')).toContain("virtualGreeting = 'from the stamper'")

    const HmrMessage = z.object({type: z.string()})
    const hmr = new WebSocket(first.url.replace(/^http/, 'ws'), 'vite-hmr')
    const hmrMessage = (type: string) =>
      new Promise<void>((resolve) =>
        hmr.addEventListener('message', (event) => {
          if (HmrMessage.safeParse(JSON.parse(String(event.data))).data?.type === type) resolve()
        }),
      )
    await hmrMessage('connected')
    const reloaded = hmrMessage('full-reload')
    const stamperServer = join(stamper, 'server.js')
    writeFileSync(stamperServer, readFileSync(stamperServer, 'utf8').replace('stamperSawSource', 'stamperReloaded'))
    await reloaded
    hmr.close()
    expect((await served('/src/app.jsx')).match(/export const stamper\w+ = true/g)).toEqual([
      'export const stamperReloaded = true',
    ])

    const widgetModule = () => served('/@conciv/widget.js')
    expect(await widgetModule()).toContain('logRedact: false')
    await browser.rpc.settings.set({scope: 'project', namespace: 'conciv', key: 'logRedact', value: true})
    await expect.poll(widgetModule).toContain('logRedact: true')
  })
  test('a source stamp names the line the jsx is on in the file, not the line an earlier transform moved it to, and the map the stamped module returns describes the code it returns, so a position after a stamp the rewrite shortened still resolves to the authored place', async ({
    project,
    serve,
    expect,
  }) => {
    const root = realpathSync(project('app'))
    mkdirSync(join(root, 'home'))
    const version = 3
    const shifted = 6
    const movedDownMap = (code: string, id: string) => {
      const mappings: SourceMapSegment[][] = [
        ...Array.from({length: shifted}, (): SourceMapSegment[] => []),
        ...code
          .split('\n')
          .map((row, index) => [...row].map((_char, column): SourceMapSegment => [column, 0, index, column])),
      ]
      return {
        version,
        file: id,
        sources: [id],
        names: [],
        mappings: encodedMappings(new TraceMap({version, file: id, sources: [id], names: [], mappings})),
      }
    }
    const moved: string[] = []
    const read = {code: '', map: new AnyMap({sources: [], names: [], mappings: '', version})}
    const server = await serve({
      root,
      oxc: {jsx: {runtime: 'classic'}},
      plugins: [
        {
          name: 'moves-the-jsx-down',
          enforce: 'pre',
          transform(code, id) {
            if (!id.endsWith('.jsx')) return null
            moved.push(id)
            return {code: `${'\n'.repeat(shifted)}${code}`, map: movedDownMap(code, id)}
          },
        },
        conciv({homeDir: join(root, 'home')}),
        {
          name: 'reads-the-stamped-module',
          enforce: 'pre',
          transform(code, id) {
            if (!id.endsWith('.jsx')) return null
            read.code = code
            read.map = new AnyMap({...this.getCombinedSourcemap(), version})
            return null
          },
        },
      ],
    })

    const transformed = await server.transformRequest('/src/app.jsx')

    const stamped = join(root, 'src', 'app.jsx')
    const authored = readFileSync(stamped, 'utf8').split('\n')
    const jsx = authored.findIndex((row) => row.includes('<h1'))
    expect(moved).toContain(stamped)
    expect(transformed?.code).toContain(`${stamped}:${jsx + 1}:`)
    expect(transformed?.code).not.toContain(`${stamped}:${jsx + 1 + shifted}:`)
    const servedLine = read.code.split('\n')[jsx + shifted] ?? ''
    const closesTheElement = servedLine.indexOf('>', servedLine.indexOf('data-tsd-source='))
    expect(servedLine).toContain(`${stamped}:${jsx + 1}:`)
    expect(originalPositionFor(read.map, {line: jsx + shifted + 1, column: closesTheElement})).toMatchObject({
      line: jsx + 1,
      column: (authored[jsx] ?? '').indexOf('>'),
    })
  })
  test("a plugin's dependency is inlined for SSR and pre-bundled for the client", async ({project, serve, expect}) => {
    const root = realpathSync(project('app'))
    writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'app', dependencies: {'stamped-package': '1.0.0'}}))
    const dependency = join(root, 'node_modules', 'stamped-package')
    mkdirSync(dependency, {recursive: true})
    writeFileSync(
      join(dependency, 'package.json'),
      JSON.stringify({name: 'stamped-package', type: 'module', main: 'index.js'}),
    )
    writeFileSync(join(dependency, 'index.js'), "export const virtualGreeting = 'from node_modules'\n")
    const entry = join(root, 'src', 'server.js')
    writeFileSync(entry, "export {virtualGreeting} from 'stamped-package'\n")
    const stamper = join(import.meta.dirname, '..', 'fixtures', 'plugins', 'stamper')
    const server = await serve({
      root,
      plugins: [conciv({homeDir: join(root, 'home'), widget: false, plugins: [stamper]})],
    })

    expect(server.environments.ssr.config.resolve.noExternal).toContain('stamped-package')
    expect(server.environments.client.config.optimizeDeps.include).toContain('stamped-package')
    expect(await server.ssrLoadModule(entry)).toMatchObject({virtualGreeting: 'from the stamper'})
  })

  test("a plugin's preamble is one module tag the page can fetch, under the base the dev server runs on", async ({
    project,
    serve,
    expect,
  }) => {
    const root = realpathSync(project('app'))
    const stamper = join(import.meta.dirname, '..', 'fixtures', 'plugins', 'stamper')
    const server = await serve({
      base: '/app/',
      root,
      plugins: [conciv({homeDir: join(root, 'home'), widget: false, plugins: [stamper]})],
    })

    const app = '<script type="module" src="/src/main.tsx"></script>'
    const html = await server.transformIndexHtml('/', `<html><head>${app}</head><body></body></html>`)
    expect(html).toContain('main.tsx')
    expect(html.indexOf('plugin-preamble/')).toBeLessThan(html.indexOf('main.tsx'))
    const tags = [...html.matchAll(/<script type="module" src="([^"]*plugin-preamble\/[^"]*)"><\/script>/gu)].map(
      ([, src]) => src ?? '',
    )
    const asked = tags.find((src) => src.includes('stamper'))
    expect(asked).toBeDefined()
    expect(tags.every((src) => src.startsWith('/app/'))).toBe(true)

    const [base] = server.resolvedUrls?.local ?? []
    const served = await fetch(new URL(asked ?? '', base))
    expect(served.headers.get('content-type')).toContain('javascript')
    expect(await served.text()).toContain('__stamperPreamble')
  })
  test.for([
    {name: 'a plain folder', folder: 'widget'},
    {name: 'a folder whose name holds parens and brackets', folder: 'widget (copy) [1]'},
    {name: "an installed package's dist folder", folder: 'node_modules/@conciv/app/dist'},
  ])(
    "the dependency scan reads the widget the plugin injects from $name, so the first optimizer pass already bundles the widget's dependencies",
    async ({folder}, {project, expect}) => {
      const root = realpathSync(project('app'))
      const dependency = join(root, 'node_modules', 'widget-dependency')
      mkdirSync(dependency, {recursive: true})
      writeFileSync(
        join(dependency, 'package.json'),
        JSON.stringify({name: 'widget-dependency', type: 'module', main: 'index.js'}),
      )
      writeFileSync(join(dependency, 'index.js'), 'export const ready = true\n')
      const embedEntry = join(root, folder, 'mount.js')
      mkdirSync(dirname(embedEntry), {recursive: true})
      writeFileSync(embedEntry, "import {ready} from 'widget-dependency'\nexport const mountConciv = () => ready\n")

      const config = await resolveConfig(
        {
          root,
          configFile: false,
          logLevel: 'silent',
          optimizeDeps: {rolldownOptions: {transform: {jsx: {runtime: 'classic'}}}},
          plugins: [makeViteHook({homeDir: join(root, 'home')}, {embedEntry})],
        },
        'serve',
      )
      const metadata = await optimizeDeps(config, true)

      expect(Object.keys(metadata.optimized)).toContain('widget-dependency')
    },
  )
  test.for<{name: string; config: InlineConfig; relativeRoot: boolean}>([
    {name: "the client environment's input, with no html page", config: {input: 'src/main.js'}, relativeRoot: false},
    {
      name: 'a Vite 6 and 7 style build.rollupOptions input',
      config: {build: {rollupOptions: {input: 'src/main.js'}}},
      relativeRoot: false,
    },
    {
      name: 'a build input under a root given relative to the working folder',
      config: {build: {rolldownOptions: {input: 'src/main.js'}}},
      relativeRoot: true,
    },
  ])(
    "the dependency scan keeps the app's own entry next to the widget when vite would scan $name",
    async ({config: appConfig, relativeRoot}, {project, expect}) => {
      const root = project('app')
      rmSync(join(root, 'index.html'))
      for (const name of ['app-dependency', 'widget-dependency']) {
        mkdirSync(join(root, 'node_modules', name), {recursive: true})
        writeFileSync(
          join(root, 'node_modules', name, 'package.json'),
          JSON.stringify({name, type: 'module', main: 'index.js'}),
        )
        writeFileSync(join(root, 'node_modules', name, 'index.js'), 'export const ready = true\n')
      }
      writeFileSync(
        join(root, 'src', 'main.js'),
        "import {ready} from 'app-dependency'\nexport const started = ready\n",
      )
      const embedEntry = join(root, 'widget', 'mount.js')
      mkdirSync(dirname(embedEntry))
      writeFileSync(embedEntry, "import {ready} from 'widget-dependency'\nexport const mountConciv = () => ready\n")

      const config = await resolveConfig(
        {
          root: relativeRoot ? relative(process.cwd(), root) : root,
          configFile: false,
          logLevel: 'silent',
          ...appConfig,
          plugins: [makeViteHook({homeDir: join(root, 'home')}, {embedEntry})],
        },
        'serve',
      )
      const metadata = await optimizeDeps(config, true)

      expect(Object.keys(metadata.optimized)).toEqual(expect.arrayContaining(['app-dependency', 'widget-dependency']))
    },
  )
  test('a project path holding a backslash and a paren reaches the scan entries with both escaped', async ({
    project,
    expect,
  }) => {
    const root = join(project('app'), 'wid\\get (copy)')
    mkdirSync(root)
    const embedEntry = join(root, 'widget', 'mount.js')
    mkdirSync(dirname(embedEntry))
    writeFileSync(embedEntry, 'export const mountConciv = () => true\n')

    const config = await resolveConfig(
      {
        root,
        configFile: false,
        logLevel: 'silent',
        plugins: [makeViteHook({homeDir: join(root, 'home')}, {embedEntry})],
      },
      'serve',
    )

    expect(config.optimizeDeps.entries).toContain(
      `${dirname(root)}/wid\\\\get \\(copy\\)/.conciv/widget-scan-entry.gen.js`,
    )
  })
})
