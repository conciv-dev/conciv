import {describe} from 'vitest'
import design from '../../src/index.js'
import {test} from '@conciv/backend-test-utils'

describe('the agent looks for a missing component', () => {
  test('only a project that names a source and destination offers a shared workflow', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({}, {plugins: [design]})
    const components = engine.session.tool('design_components')
    const dialog = () => components.call({show: 'Dialog'})
    await engine.write('package.json', JSON.stringify({scripts: {generate: 'tsr generate'}}))
    const local = {state: 'local', ifMissing: expect.stringContaining('named local component')}
    expect(await dialog()).toMatchObject({components: [], obtain: local})
    expect(await components.call({})).toMatchObject({obtain: local})

    await engine.write('package.json', JSON.stringify({scripts: {'generate:component': 'node generate.mjs'}}))
    expect(await dialog()).toHaveProperty('obtain', {
      state: 'unknown',
      reason: 'No component source could be established.',
    })

    const scripts = {'generate:component': 'node generate.mjs --out-dir src/parts'}
    await engine.write('package.json', JSON.stringify({scripts}))
    expect(await dialog()).toMatchObject({
      obtain: {
        state: 'established',
        shared: {destination: 'src/parts', method: expect.stringContaining('generate:component')},
      },
    })

    await engine.write('package.json', '{}')
    const aliases = {ui: '@/parts'}
    await engine.write('components.json', JSON.stringify({aliases}))
    expect(await dialog()).toMatchObject({
      obtain: {state: 'unknown', reason: 'No component source could be established.'},
    })

    const registry = 'https://components.example.org'
    await engine.write('components.json', JSON.stringify({registry, aliases}))
    const established = {
      state: 'established',
      shared: {destination: aliases.ui, evidence: expect.arrayContaining([`components.json registry = ${registry}`])},
    }
    expect(await components.call({})).toMatchObject({obtain: established})
    expect(await dialog()).toMatchObject({components: [], obtain: established})
  })
})
