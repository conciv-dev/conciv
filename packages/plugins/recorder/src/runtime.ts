import {Effect, Option} from 'effect'
import type {RrwebEvent} from './rpc.js'
import {ClientRings} from './rings.js'
import {RendererCache} from './renderer-cache.js'
import {distill} from './distill.js'
import {pickKeyframeTimestamps, recordingParts} from './format.js'
import {Log} from '@conciv/backend-plugin-api/effect'

export const MAX_SECONDS_BACK = 600

const renderFrames = Effect.fn('recorder.renderFrames')(function* (
  events: RrwebEvent[],
  log: ReturnType<typeof distill>,
  keyframeCount: number,
) {
  if (!keyframeCount || events.length < 2) return []
  const lastTs = events.at(-1)?.timestamp ?? 0
  const renderers = yield* RendererCache
  const frames = yield* renderers
    .use((renderer) => renderer.render(events, pickKeyframeTimestamps(log, lastTs, keyframeCount)))
    .pipe(
      Effect.catch((failed) => Effect.as(Log.error('rendering the keyframes failed', {cause: failed}), Option.none())),
    )
  return Option.getOrElse(frames, () => [])
})

export const renderRecording = Effect.fn('recorder.renderRecording')(function* (
  events: RrwebEvent[],
  keyframeCount: number,
) {
  const fromTs = (events.at(-1)?.timestamp ?? 0) - MAX_SECONDS_BACK * 1000
  const log = distill(events).filter((entry) => entry.ts >= fromTs)
  const frames = yield* renderFrames(events, log, keyframeCount)
  return recordingParts(log, frames, keyframeCount > 0)
})

export const pullWindow = Effect.fn('recorder.pullWindow')(function* (
  page: {readonly tabId: string; readonly fromTs: number; readonly toTs: number},
  keyframeCount: number,
) {
  const rings = yield* ClientRings
  const {tabId, fromTs, toTs} = page
  const events = yield* rings.window({fromTs, toTs}, tabId)
  const log = distill(events).filter((entry) => entry.ts >= fromTs)
  const frames = yield* renderFrames(events, log, keyframeCount)
  return recordingParts(log, frames, keyframeCount > 0)
})
