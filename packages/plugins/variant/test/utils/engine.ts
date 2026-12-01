import {TestLLM, type Engine, type EngineFixtures} from '@conciv/backend-test-utils'
import {PAGE_SKILL_ID, PAGE_TOOL_IDS, pageStandIn} from './page-stand-in.js'

export {PAGE_SKILL_ID, PAGE_TOOL_IDS, pageStandIn}

type Start = NonNullable<Parameters<EngineFixtures['createEngine']>[1]>

export const NAPL = '@internal/plugin-napl'

export async function openSession(
  createEngine: EngineFixtures['createEngine'],
  directory: string,
  plugins: Start['plugins'],
): Promise<Engine> {
  const engine = await createEngine({}, {plugins, directory})
  await engine.reply(TestLLM.text('ready'))
  await engine.session.send('hello')
  return engine
}

export async function firstRequest(engine: Engine) {
  const [request] = await engine.requests()
  if (request === undefined) throw new Error('the engine saw no model request')
  return request
}
