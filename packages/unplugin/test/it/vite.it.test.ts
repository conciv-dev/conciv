import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {cpSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname, join, relative} from 'node:path'
import {createInterface} from 'node:readline'
import {text} from 'node:stream/consumers'
import {pathToFileURL} from 'node:url'
import {optimizeDeps, resolveConfig, type InlineConfig, type Plugin} from 'vite'
import {describe} from 'vitest'
import {z} from 'zod'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {ChatEventType} from '@conciv/types/chat-event-types'
import {concivStateDir} from '@conciv/home/state-dir'
import {makeViteHook} from '../../src/core/vite.js'
import {PRELUDE_ROUTE} from '../../src/core/widget-module.js'
import conciv from '../../src/vite.js'
import {
  adapterFiles,
  agentStarted,
  childEnv,
  fakeClaude,
  installWidgetEntry,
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

  test("a dev server whose engine port is taken still boots, with its engine on another port, a dev server started with CONCIV_SIMULATE runs its engine in simulation, and that server's plugin bundler part transforms a served module after the source stamp, serves a virtual module, and swaps its transform when its file is rewritten, while the server with widget false stamps no source, and the prelude the first server serves carries the redaction saved for its project after a change and the text of every plugin that declares one, pre before post", async ({
    project,
    viteDev,
    holdPort,
    browser: openBrowser,
    expect,
  }) => {
    const plugin = (name: string) => join(import.meta.dirname, '..', 'fixtures', 'plugins', name)
    const root = realpathSync(project('app'))
    installWidgetEntry(root)
    const stamper = join(root, 'stamper')
    cpSync(plugin('stamper'), stamper, {recursive: true})
    writeFileSync(join(root, 'src', 'virtual.js'), "export {virtualGreeting} from 'virtual:stamper'\n")
    const taken = await holdPort()
    const [first, second] = await Promise.all([
      viteDev(
        {plugins: [plugin('late'), plugin('plain'), stamper, plugin('early')]},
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

    const prelude = () => served(PRELUDE_ROUTE)
    expect((await fetch(new URL(PRELUDE_ROUTE, first.url))).status).toBe(200)
    const preludeText = await prelude()
    expect(preludeText).toContain('logRedact: false')
    expect(preludeText).toContain("window.__concivPreludeOrder = ['early']")
    expect(preludeText.indexOf("__concivPreludeOrder = ['early']")).toBeLessThan(
      preludeText.indexOf("__concivPreludeOrder.push('late')"),
    )
    expect(preludeText.indexOf("__concivPreludeOrder.push('late')")).toBeLessThan(
      preludeText.indexOf('startConcivPrelude'),
    )
    await browser.rpc.settings.set({scope: 'project', namespace: 'conciv', key: 'logRedact', value: true})
    await expect.poll(prelude).toContain('logRedact: true')
  })
  test("a dependency of the project that a plugin's bundler part claims is inlined in every server environment, served from the plugin in a server render, and pre-bundled by the client's optimizer", async ({
    project,
    serve,
    expect,
  }) => {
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
  test("the prelude is the page's first script and it is classic, in vite's own html pipeline and in html a host renders itself, under a non-default base every tag carries the base and the served prelude answers there, and a server whose plugin returns prelude text with an import statement serves no prelude at all and says which plugin", async ({
    project,
    serve,
    expect,
  }) => {
    const root = realpathSync(project('app'))
    installWidgetEntry(root)
    const hostRendered = [
      '<!doctype html>',
      '<html lang="en">',
      '  <head>',
      '    <title>Rendered</title>',
      '  </head>',
      '  <body>',
      '    <script type="module" src="/src/app.jsx"></script>',
      '  </body>',
      '</html>',
    ].join('\n')
    const rendersItsOwnHtml: Plugin = {
      name: 'renders-its-own-html',
      configureServer(server) {
        server.middlewares.use('/rendered', (_req, res) => {
          res.setHeader('content-type', 'text/html')
          res.end(hostRendered)
        })
      },
    }
    const base = '/under-a-base/'
    const refusing = realpathSync(project('app'))
    installWidgetEntry(refusing)
    const [server, refused] = await Promise.all([
      serve({root, base, plugins: [conciv({homeDir: join(root, 'home')}), rendersItsOwnHtml]}),
      serve({
        root: refusing,
        plugins: [
          conciv({
            homeDir: join(refusing, 'home'),
            plugins: [join(import.meta.dirname, '..', 'fixtures', 'plugins', 'bad-prelude')],
          }),
        ],
      }),
    ])
    const origin = new URL(z.url().parse(server.resolvedUrls?.local[0])).origin
    const served = async (path: string): Promise<string> => (await fetch(new URL(path, origin))).text()
    const openingScriptTags = (html: string): string[] => [...html.matchAll(/<script\b[^>]*>/gi)].map(([tag]) => tag)
    const basedPrelude = `${base.slice(0, -1)}${PRELUDE_ROUTE}`

    const page = await served(base)
    const rendered = await served('/rendered')

    for (const html of [page, rendered]) {
      expect(openingScriptTags(html)[0]).toContain(basedPrelude)
      expect(openingScriptTags(html)[0]).not.toContain('type=')
      expect(html.match(/prelude\.js/g)).toHaveLength(1)
    }
    expect(openingScriptTags(page).slice(1).join('')).toContain('/@vite/client')
    expect((await fetch(new URL(basedPrelude, origin))).status).toBe(200)
    expect((await fetch(new URL(PRELUDE_ROUTE, origin))).status).toBe(404)

    const refusedOrigin = new URL(z.url().parse(refused.resolvedUrls?.local[0])).origin
    const refusal = await fetch(new URL(PRELUDE_ROUTE, refusedOrigin))

    expect(refusal.status).toBe(500)
    expect(await refusal.text()).toContain('bad-prelude')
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
