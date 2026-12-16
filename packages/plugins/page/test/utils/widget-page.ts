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

export function pageServes(
  engine: Awaited<ReturnType<EngineFixtures['createEngine']>>,
  sessionId: string,
  allow = true,
) {
  return engine.event('rpc.experimental.page.permissions.synced', {data: {sessionId, allow}})
}

export async function openPage(createEngine: EngineFixtures['createEngine'], options: OpenPage = {}) {
  const engine = await createEngine(options.config, {plugins: ['@internal/plugin-page']})
  const served = await pageServes(engine, engine.session.id)
  await renderTestApp({
    engine,
    plugins: [options.page ?? pageTestPlugin, ...(options.plugins ?? [])],
    initialEntries: [`/panel/${engine.session.id}${options.panelClosed === true ? '' : '?open=true'}`],
  })
  await served.arrived
  return engine
}
