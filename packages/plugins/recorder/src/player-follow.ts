import {isCancelledError, queryOptions} from '@conciv/client'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {RrwebEvent} from './rpc.js'

export type ReplaySource = {readonly events: RrwebEvent[]; readonly cursor: number}

const FOLLOW_KEY = ['@conciv/plugin-recorder', 'follow']

const FOLLOW_BASE_MS = 1000

const FOLLOW_CAP_MS = 30_000

export function followQueryKey(tabId: string): readonly unknown[] {
  return [...FOLLOW_KEY, tabId]
}

export function sinceQuery(input: {
  readonly tabId: string
  readonly cursor: number
  readonly read: (cursor: number, signal: AbortSignal) => Promise<ReplaySource>
}) {
  return queryOptions({
    queryKey: [...followQueryKey(input.tabId), input.cursor],
    queryFn: (context) => input.read(input.cursor, context.signal),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: true,
    retryDelay: (failures: number) => Math.min(FOLLOW_BASE_MS * 2 ** failures, FOLLOW_CAP_MS),
  })
}

export async function followRecording<Cue>(options: {
  readonly cursor: number
  readonly cues: AsyncIterable<Cue>
  readonly isCue: (event: Cue) => boolean
  readonly readSince: (cursor: number) => Promise<ReplaySource>
  readonly onFresh: (fresh: ReplaySource) => void
  readonly signal: AbortSignal
  readonly log: BaseContext['log']
}): Promise<void> {
  let cursor = options.cursor
  try {
    for await (const event of options.cues) {
      if (!options.isCue(event)) continue
      try {
        const fresh = await options.readSince(cursor)
        cursor = fresh.cursor
        options.onFresh(fresh)
      } catch (error) {
        if (options.signal.aborted || isCancelledError(error)) return
        options.log.warn({message: 'the replay could not read new events', action: 'recorder', error})
      }
    }
  } catch (error) {
    if (options.signal.aborted || isCancelledError(error)) return
    options.log.warn({message: 'the replay stopped following new events', action: 'recorder', error})
  }
}
