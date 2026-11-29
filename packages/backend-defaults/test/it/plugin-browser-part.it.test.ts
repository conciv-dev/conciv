import {mkdirSync, symlinkSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'

describe('a local plugin whose browser part is a plugin-experimental.tsx', () => {
  test('the engine builds it with no build step, names the file a failed build broke on, recovers when that file is fixed, rebuilds on an edit, and a prebuilt file wins', async ({
    launch,
  }) => {
    const root = tempDir('conciv-browser-part-')
    const pluginApi = path.dirname(fileURLToPath(import.meta.resolve('@conciv/frontend-plugin-api/package.json')))
    mkdirSync(path.join(root, 'node_modules/@conciv'), {recursive: true})
    symlinkSync(pluginApi, path.join(root, 'node_modules/@conciv/frontend-plugin-api'), 'dir')
    const folder = path.join(root, 'plugins/project-version')
    mkdirSync(folder, {recursive: true})
    const shared = path.join(root, 'plugins/shared.ts')
    const entry = path.join(folder, 'plugin-experimental.tsx')
    const panel = (label: string) =>
      `import {Plugin} from '@conciv/frontend-plugin-api'\nimport {version} from '../shared'\n\nexport default Plugin.define({\n  setup() {\n    return () => <button onClick={() => void import('./details.js')}>${label} {version}</button>\n  },\n})\n`
    writeFileSync(shared, `export const version = '1.0.0\n`)
    writeFileSync(path.join(folder, 'details.tsx'), `export default function Details() {\n  return <p>Details</p>\n}\n`)
    writeFileSync(entry, panel('Open the version'))

    const {client} = await launch({plugins: [folder]}, {fs: {filewatcher: true}})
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
    expect(failed).toMatchObject({state: {error: expect.stringContaining('shared.ts:1:24')}})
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
})
