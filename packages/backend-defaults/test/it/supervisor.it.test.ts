import {mkdirSync, symlinkSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe} from 'vitest'
import {test} from '../utils/engine-test.js'
import {listerPlugin} from '@internal/engine-kit'

describe.concurrent('loading plugins', () => {
  test.for([
    {
      folder: './test/fixtures/plugins/greeter-promise',
      tool: 'greet_promise',
      greeting: 'Hello Ada, from the Promise entry',
    },
    {
      folder: './test/fixtures/plugins/greeter-effect',
      tool: 'greet_effect',
      greeting: 'Hello Ada, from the Effect entry',
    },
  ])(
    'a plugin folder at $folder loads and its tool $tool answers',
    async ({folder, tool, greeting}, {createEngine, expect}) => {
      const engine = await createEngine({plugins: [folder]})

      expect(await engine.session.tool(tool).call({name: 'Ada'})).toEqual({greeting})
    },
  )

  test('a plugin given with options reads them in its tool', async ({createEngine, expect}) => {
    const engine = await createEngine({
      plugins: [['./test/fixtures/plugins/echo-options', {greeting: 'Shalom', times: 2}]],
    })

    expect(await engine.session.tool('echo_options').call({})).toEqual({options: {greeting: 'Shalom', times: 2}})
  })

  test("a plugin dropped into the project's conciv/plugins folder loads with no plugins in the config, and a browser part there is built from its .tsx with no build step: a failed build names the file it broke on and recovers when that file is fixed, an edit rebuilds it, and a prebuilt file wins", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const root = tempDir('conciv-dropped-')
    const plugins = path.join(root, 'conciv/plugins')
    const folder = path.join(plugins, 'project-version')
    const shared = path.join(root, 'shared/version.ts')
    const entry = path.join(folder, 'plugin-experimental.tsx')
    const pluginApi = path.dirname(fileURLToPath(import.meta.resolve('@conciv/frontend-plugin-api/package.json')))
    mkdirSync(path.join(root, 'node_modules/@conciv'), {recursive: true})
    mkdirSync(path.dirname(shared))
    mkdirSync(folder, {recursive: true})
    symlinkSync(pluginApi, path.join(root, 'node_modules/@conciv/frontend-plugin-api'), 'dir')
    symlinkSync(
      fileURLToPath(new URL('../fixtures/projects/dropped-plugin/conciv/plugins/greeter-dropped', import.meta.url)),
      path.join(plugins, 'greeter-dropped'),
      'dir',
    )
    const panel = (label: string) =>
      `import {Plugin} from '@conciv/frontend-plugin-api'\nimport {version} from '../../../shared/version'\n\nexport default Plugin.define({\n  setup() {\n    return () => <button onClick={() => void import('./details.js')}>${label} {version}</button>\n  },\n})\n`
    writeFileSync(shared, `export const version = '1.0.0\n`)
    writeFileSync(path.join(folder, 'details.tsx'), `export default function Details() {\n  return <p>Details</p>\n}\n`)
    writeFileSync(entry, panel('Open the version'))

    const engine = await createEngine({}, {directory: root, fs: {filewatcher: true}})
    expect(await engine.session.tool('greet_dropped').call({name: 'Ada'})).toEqual({
      greeting: 'Hello Ada, from conciv/plugins',
    })

    const client = connect(engine)
    const id = 'project-version'
    const updates = await client.event.subscribe({types: ['plugin.updated']})
    await updates.next()
    const listed = async () =>
      (await client.plugin.list()).data.find(
        (plugin) => plugin.source.type === 'local' && plugin.source.path === folder,
      )
    const served = () => client.plugin.experimental({id}).then(({data}) => data)
    const settled = async (ready: () => Promise<boolean>) => {
      while (!(await ready())) await updates.next()
    }

    const failed = await listed()
    expect(failed).toMatchObject({
      state: {
        status: 'failed',
        error: expect.stringContaining(`The ./plugin-experimental source ${entry} did not build: `),
      },
    })
    expect(failed).toMatchObject({state: {error: expect.stringContaining('version.ts:1:24')}})
    expect(failed).toMatchObject({state: {error: expect.not.stringContaining('\u001b')}})

    writeFileSync(shared, `export const version = '1.0.0'\n`)
    await settled(async () => (await listed())?.state.status === 'active')
    expect(await listed()).toMatchObject({id})
    const first = await served()
    expect(first).toMatchObject({
      file: 'plugin-experimental.cjs',
      code: expect.stringMatching(/solid-js\/web[\s\S]*1\.0\.0[\s\S]*Open the version/),
    })
    const details = first.code.match(/details-[\w-]+\.cjs/)?.[0] ?? ''
    expect((await client.plugin.experimentalChunk({id, file: details})).data).toMatchObject({
      chunks: [{file: details, code: expect.stringContaining('Details')}],
    })

    writeFileSync(entry, panel('Show the version'))
    await settled(async () => (await served()).code.includes('Show the version'))
    expect((await served()).revision).not.toBe(first.revision)

    writeFileSync(path.join(folder, 'plugin-experimental.cjs'), 'exports.default = {setup() {}}\n')
    await settled(async () => (await served()).code === 'exports.default = {setup() {}}\n')
  })

  test('a ./ plugin path resolves against the project folder, and a path to a file is skipped', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./tools/greeter-local', './tools/greeter-file/server.ts']},
      {directory: './test/fixtures/projects/local-plugins'},
    )

    expect(await engine.session.tool('greet_local').call({name: 'Ada'})).toEqual({
      greeting: 'Hello Ada, from the project',
    })
    expect(await engine.session.tool('greet_file').failure({name: 'Ada'})).toEqual(
      expect.objectContaining({tool: 'greet_file'}),
    )
  })

  test('an organization policy that denies plugin.use keeps that plugin and its tool out and loads the rest', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: [listerPlugin, './test/fixtures/plugins/greeter-promise'],
      policies: [{action: 'plugin.use', resource: '*/greeter-promise', effect: 'deny'}],
    })

    const listed = await engine.session.tool('list_plugins').call({})

    expect(listed).toEqual({
      plugins: expect.arrayContaining([expect.objectContaining({id: 'lister', state: {status: 'active'}})]),
    })
    expect(listed).toEqual({
      plugins: expect.not.arrayContaining([
        expect.objectContaining({source: {type: 'local', path: expect.stringContaining('/greeter-promise')}}),
      ]),
    })
    expect(await engine.session.tool('greet_promise').failure({name: 'Ada'})).toEqual(
      expect.objectContaining({tool: 'greet_promise'}),
    )
  })
})

describe.concurrent('a plugin that fails to load', () => {
  const lister = listerPlugin
  const active = {id: 'lister', state: {status: 'active'}}

  test.for([
    {
      name: 'bad-export',
      error: /^Plugin must export a default definition with an id and an effect or setup function\.$/,
    },
    {name: 'setup-throws', error: /setup exploded/},
    {name: 'does-not-strip', error: /^Plugin failed to load$/},
  ])('the plugin $name fails alone and the engine lists why', async ({name, error}, {createEngine, expect}) => {
    const engine = await createEngine({plugins: [lister, `./test/fixtures/plugins/${name}`]})

    expect(await engine.session.tool('list_plugins').call({})).toEqual({
      plugins: expect.arrayContaining([
        expect.objectContaining(active),
        expect.objectContaining({
          source: {type: 'local', path: expect.stringContaining(`/test/fixtures/plugins/${name}`)},
          state: expect.objectContaining({status: 'failed', error: expect.stringMatching(error)}),
        }),
      ]),
    })
  })

  test('a plugin folder with no entry is skipped and not listed', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: [lister, './test/fixtures/plugins/no-entry']})

    const listed = await engine.session.tool('list_plugins').call({})

    expect(listed).toEqual({plugins: expect.arrayContaining([expect.objectContaining(active)])})
    expect(listed).toEqual({
      plugins: expect.not.arrayContaining([
        expect.objectContaining({source: {type: 'local', path: expect.stringContaining('/no-entry')}}),
      ]),
    })
  })

  test('a second plugin with the same id is refused and the first keeps answering', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: [lister, './test/fixtures/plugins/lister-twin']})

    expect(await engine.session.tool('list_plugins').call({})).toEqual({
      plugins: expect.arrayContaining([
        expect.objectContaining({
          id: 'lister',
          source: {type: 'local', path: expect.stringContaining('/lister-twin')},
          state: {status: 'failed', error: 'Duplicate plugin ID: lister'},
        }),
        expect.objectContaining({
          id: 'lister',
          source: {type: 'local', path: expect.stringMatching(/\/lister$/)},
          state: {status: 'active'},
        }),
      ]),
    })
  })
})

describe.concurrent('remove entries in the config', () => {
  const lister = listerPlugin
  const greeter = './test/fixtures/plugins/greeter-promise'
  const active = {id: 'lister', state: {status: 'active'}}

  test.for([
    {
      case: 'a remove entry naming a plugin id',
      plugins: [lister, greeter, '-greeter-promise'],
      tool: 'greet_promise',
      input: {name: 'Ada'},
    },
    {
      case: 'a remove entry ending in .* that names the built-ins',
      plugins: [lister, '-conciv.*'],
      tool: 'server_config',
      input: {},
    },
    {
      case: 'a remove entry of * ahead of a plugin listed after it',
      plugins: [greeter, '-*', lister],
      tool: 'greet_promise',
      input: {name: 'Ada'},
    },
    {
      case: 'a remove-every-plugin entry -* ahead of a plugin listed after it',
      plugins: [greeter, '-*', lister],
      tool: 'greet_promise',
      input: {name: 'Ada'},
    },
  ])(
    '$case drops the plugins it names and keeps the one listed after it',
    async ({plugins, tool, input}, {createEngine, expect}) => {
      const engine = await createEngine({plugins})

      expect(await engine.session.tool('list_plugins').call({})).toEqual({
        plugins: expect.arrayContaining([expect.objectContaining(active)]),
      })
      expect(await engine.session.tool(tool).failure(input)).toEqual({
        tool,
        message: expect.not.stringContaining('no dev server is attached'),
      })
    },
  )
})
