import {TestLLM, type EngineFixtures} from '@conciv/backend-test-utils'
import type {TestWorkspace} from './variant-workspace.js'

const PLUGIN = '@internal/plugin-napl'

export async function openSession(
  createEngine: EngineFixtures['createEngine'],
  workspace: Pick<TestWorkspace, 'dir' | 'bin'>,
) {
  const engine = await createEngine({plugins: [[PLUGIN, {bin: workspace.bin}]]}, {directory: workspace.dir})
  await engine.reply(TestLLM.text('ready'))
  await engine.session.send('hello')
  return engine
}
