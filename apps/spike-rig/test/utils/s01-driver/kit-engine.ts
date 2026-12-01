import {mkdir, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {TestLLM, type Engine, type EngineFixtures} from '@conciv/backend-test-utils'
import {composeEngine, type StartRigEngine} from '../../../src/s01/driver/engine.js'

type Gate = Awaited<ReturnType<Engine['gate']>>

export type ScriptedTurn = {files?: Record<string, string>; replies: TestLLM.Reply[]}

export type KitEngines = {start: StartRigEngine; engines: Engine[]}

async function writeTurnFiles(directory: string, files: Record<string, string> | undefined): Promise<void> {
  await Promise.all(
    Object.entries(files ?? {}).map(async ([name, text]) => {
      await mkdir(dirname(join(directory, name)), {recursive: true})
      await writeFile(join(directory, name), text)
    }),
  )
}

async function conduct(engine: Engine, directory: string, turns: readonly ScriptedTurn[]): Promise<void> {
  const steps = turns.flatMap((turn) => turn.replies.map((_, index) => (index === 0 ? turn.files : undefined)))
  let gate = await engine.gate()
  for (const [index, files] of steps.entries()) {
    await gate.started
    await writeTurnFiles(directory, files)
    const next = index === steps.length - 1 ? undefined : await engine.gate()
    await gate.release()
    if (next === undefined) return
    gate = next
  }
}

export function kitEngines(
  createEngine: EngineFixtures['createEngine'],
  scripts: readonly (readonly ScriptedTurn[])[],
  conducted: Promise<void>[],
): KitEngines {
  const engines: Engine[] = []
  const start: StartRigEngine = async (rig) => {
    const turns = scripts[engines.length] ?? []
    const composed = composeEngine(rig)
    const engine = await createEngine(composed.options, {directory: rig.directory, plugins: composed.plugins})
    engines.push(engine)
    await engine.reply(...turns.flatMap((turn) => turn.replies))
    conducted.push(conduct(engine, rig.directory, turns))
    return {address: engine.address, stop: async () => undefined}
  }
  return {start, engines}
}

export type StalledEngines = {start: StartRigEngine; release: () => Promise<void>}

export function stalledEngines(createEngine: EngineFixtures['createEngine']): StalledEngines {
  const held: Gate[] = []
  const start: StartRigEngine = async (rig) => {
    const composed = composeEngine(rig)
    const engine = await createEngine(composed.options, {directory: rig.directory, plugins: composed.plugins})
    await engine.reply(TestLLM.text('never reached'))
    held.push(await engine.gate())
    return {address: engine.address, stop: async () => undefined}
  }
  return {start, release: async () => void (await Promise.all(held.map((gate) => gate.release())))}
}
