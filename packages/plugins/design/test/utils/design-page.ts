import {Schema} from 'effect'
import type {EngineFixtures} from '@conciv/backend-test-utils'
import {pageTestPlugin} from '@conciv/plugin-page/test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {CheckReply, type Row} from '../../src/model/check.js'
import {DesignGetOutput} from '../../src/tools/design-get.js'

export type Engine = Awaited<ReturnType<EngineFixtures['createEngine']>>

const HOST = '/test/fixtures/host/index.html'

export async function openDesign(
  createEngine: EngineFixtures['createEngine'],
  config: {readonly show?: readonly string[]} = {},
) {
  const engine = await createEngine({plugins: [['@conciv/plugin-design', config]]}, {plugins: ['@conciv/plugin-page']})
  const served = await engine.event('rpc.experimental.page.permissions.synced', {
    data: {sessionId: engine.session.id, allow: true},
  })
  await renderTestApp({engine, plugins: [pageTestPlugin]})
  await served.arrived
  return engine
}

export function hostRoute(variant: string): string {
  return `${HOST}?variant=${variant}`
}

export async function readFrames(
  engine: Engine,
  input: {readonly frames: readonly object[]; readonly variant?: string},
) {
  const got = await engine.session.tool('design_get').call({
    frames: input.frames,
    ...(input.variant === undefined ? {} : {route: hostRoute(input.variant)}),
  })
  return Schema.decodeUnknownSync(DesignGetOutput)(got)
}

export async function checkPage(engine: Engine, input: object = {}) {
  return Schema.decodeUnknownSync(CheckReply)(await engine.session.tool('design_check').call(input))
}

export function rowTexts(checked: CheckReply, kept: (row: Row) => boolean): string[] {
  return checked.frames.flatMap((frame) => frame.rows).flatMap((row) => ('node' in row && kept(row) ? [row.text] : []))
}
