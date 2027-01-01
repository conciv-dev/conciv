import type {RrwebEvent} from './rpc.js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {isCancelledError} from '@conciv/frontend-plugin-api'

export type ReplaySource = {readonly events: RrwebEvent[]; readonly cursor: number}

const FOLLOW_BASE_MS = 1000

const FOLLOW_CAP_MS = 30_000

export function sinceQuery(query: BaseContext['query'], input: {
  readonly tabId: string
  readonly cursor: number
  readonly read: (cursor: number, signal: AbortSignal) => Promise<ReplaySource>
}) {
  return query('follow', {
    input: {tabId: input.tabId, cursor: input.cursor},
    queryFn: (context) => input.read(input.cursor, context.signal),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: true,
    retryDelay: (failures: number) => Math.min(FOLLOW_BASE_MS * 2 ** failures, FOLLOW_CAP_MS),
  })
}

export async function followRecording<Cue>(options: {
  readonly cursor: () => number
  readonly cues: AsyncIterable<Cue>
  readonly isCue: (event: Cue) => boolean
  readonly readSince: (cursor: number) => Promise<ReplaySource>
  readonly onFresh: (fresh: ReplaySource) => void
  readonly log: BaseContext['log']
}): Promise<void> {
  try {
    for await (const event of options.cues) {
      if (!options.isCue(event)) continue
      try {
        options.onFresh(await options.readSince(options.cursor()))
      } catch (error) {
        if (isCancelledError(error)) return
        options.log.warn({message: 'the replay could not read new events', action: 'recorder', error})
      }
    }
  } catch (error) {
    options.log.warn({message: 'the replay stopped following new events', action: 'recorder', error})
  }
}
