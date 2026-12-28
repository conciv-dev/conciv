import type {EngineFixtures} from '@conciv/backend-test-utils'
import type {TestPlugin} from '@internal/frontend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '../../src/test-utils.js'

type OpenPage = {
  readonly config?: Parameters<EngineFixtures['createEngine']>[0]
  readonly page?: TestPlugin
  readonly plugins?: readonly TestPlugin[]
  readonly panelClosed?: boolean
}

function onceSetUp(plugin: TestPlugin, ready: () => void): TestPlugin {
  const load = plugin.windowEntry
  if (load)
    return {
      ...plugin,
      windowEntry: async () => {
        const {default: setup} = await load()
        return {
          default: (ctx) => {
            const started = setup(ctx)
            ready()
            return started
          },
        }
      },
    }
  const {setup} = plugin.plugin
  return {
    ...plugin,
    plugin: {
      ...plugin.plugin,
      setup: (ctx) => {
        const started = setup?.(ctx)
        ready()
        return started
      },
    },
  }
}

export async function openPage(createEngine: EngineFixtures['createEngine'], options: OpenPage = {}) {
  const engine = await createEngine(options.config, {plugins: ['@internal/plugin-page']})
  const served = await engine.event('tab.opened')
  const given = [options.page ?? pageTestPlugin, ...(options.plugins ?? [])]
  const bound = given.map(() => Promise.withResolvers<void>())
  await renderTestApp({
    engine,
    plugins: given.map((plugin, at) => onceSetUp(plugin, bound[at]?.resolve ?? (() => {}))),
    initialEntries: [`/panel/${engine.session.id}${options.panelClosed === true ? '' : '?open=true'}`],
  })
  await Promise.all([served.arrived, ...bound.map((plugin) => plugin.promise)])
  return engine
}
