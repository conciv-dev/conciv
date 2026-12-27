import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {RrwebEvent} from './rpc.js'

export type ReplaySource = {readonly events: RrwebEvent[]; readonly cursor: number}

export async function followRecording<Cue>(options: {
  readonly cursor: number
  readonly cues: AsyncIterable<Cue>
  readonly isCue: (event: Cue) => boolean
  readonly readSince: (cursor: number, signal: AbortSignal) => Promise<ReplaySource>
  readonly onFresh: (fresh: ReplaySource) => void
  readonly signal: AbortSignal
  readonly log: BaseContext['log']
}): Promise<void> {
  let cursor = options.cursor
  try {
    for await (const event of options.cues) {
      if (!options.isCue(event)) continue
      try {
        const fresh = await options.readSince(cursor, options.signal)
        cursor = fresh.cursor
        options.onFresh(fresh)
      } catch (error) {
        if (options.signal.aborted) return
        options.log.warn({message: 'the replay could not read new events', action: 'recorder', error})
      }
    }
  } catch (error) {
    if (options.signal.aborted) return
    options.log.warn({message: 'the replay stopped following new events', action: 'recorder', error})
  }
}
