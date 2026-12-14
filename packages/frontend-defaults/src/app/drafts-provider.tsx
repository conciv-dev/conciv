import {createRoot, getOwner, onCleanup} from 'solid-js'
import {unwrap} from 'solid-js/store'
import {z} from 'zod'
import {noop, once, uniq} from 'es-toolkit'
import {useRouter} from '@tanstack/solid-router'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {defaultEngineConnectionTimings} from '@conciv/client'
import {openBrowserDrafts, type DraftStore} from '../runtime/persistence/drafts.js'
import {dropLeavingCopies} from '../runtime/persistence/leaving-copy.js'
import {watchEngineTrust} from './engine-login.js'
import {useEngine} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {useSessions} from './sessions-provider.js'
import {isEmptyDraft, withMoved} from './draft-edits.js'
import {
  createSessionDraft,
  sameDraft,
  emptyDraft,
  type DraftQueue,
  type OpenedDraft,
  type SessionDraft,
} from './session-draft.js'
import {createSimpleContext} from './simple-context.js'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'

type Drafts = {
  readonly of: (sessionId: string) => SessionDraft
  readonly move: (from: string, to: string) => Promise<boolean>
}

type OpenDraft = OpenedDraft & {dispose: () => void; pins: number}

const OPEN_DRAFTS_CAP = 20

const PaneParamsSchema = z.object({sessionId: z.string()})

type ShownMatch = {routeId: string; params: unknown; search: unknown}

function shownSessions(match: ShownMatch): string[] {
  const panes = match.routeId === '/quick' ? (quickSearchSchema.safeParse(match.search).data?.panes ?? []) : []
  const opened = PaneParamsSchema.safeParse(match.params).data?.sessionId
  return opened === undefined ? panes : [opened, ...panes]
}

function openDraftStore(): {store: DraftStore | null; close: () => void} {
  const drafts = usePlatform().drafts
  if (drafts === undefined) return {store: null, close: noop}
  if (drafts !== 'browser') return {store: drafts.store, close: noop}
  const {locked} = useEngine()
  return openBrowserDrafts(() => !locked()) ?? {store: null, close: noop}
}

export const {use: useDrafts, provider: DraftsProvider} = createSimpleContext({
  name: 'Drafts',
  gate: false,
  init: (): Drafts => {
    const {store, close} = openDraftStore()
    const log = useLog()
    const sessions = useSessions()
    const {client: rpc, locked, trust} = useEngine()
    const callDeadlineMs =
      usePlatform().timings?.engine?.callDeadlineMs ?? defaultEngineConnectionTimings.callDeadlineMs
    const owner = getOwner()
    const queues = new Map<string, DraftQueue>()
    const open = new Map<string, OpenDraft>()
    const order = {generation: 0, closed: false, cleared: Promise.resolve()}
    const enqueue = (queue: DraftQueue, step: (stale: () => boolean) => Promise<void>): Promise<void> => {
      if (order.closed) return Promise.resolve()
      const asked = order.generation
      const stale = () => asked !== order.generation
      queue.tail = queue.tail
        .then(() => (stale() ? undefined : step(stale)))
        .catch((error: unknown) => log.error({message: 'a draft step failed', action: 'drafts', error}))
      return queue.tail
    }
    const readQueue = (sessionId: string): DraftQueue => {
      const held = queues.get(sessionId)
      if (held) return held
      const queue: DraftQueue = {tail: order.cleared, pushed: undefined, held: false, stamp: 0}
      queues.set(sessionId, queue)
      return queue
    }
    const deps = {store, rpc, callDeadlineMs, locked, deleted: sessions.deleted, log, enqueue}
    const openDraft = (sessionId: string): OpenDraft =>
      createRoot(
        (dispose) => ({...createSessionDraft({sessionId, queue: readQueue(sessionId), deps}), dispose, pins: 0}),
        owner,
      )
    const evict = (): void => {
      for (const [sessionId, entry] of open) {
        if (open.size <= OPEN_DRAFTS_CAP) return
        if (entry.pins > 0) continue
        open.delete(sessionId)
        entry.dispose()
      }
    }
    const openEntry = (sessionId: string): OpenDraft => {
      const entry = open.get(sessionId) ?? openDraft(sessionId)
      open.delete(sessionId)
      if (order.closed) entry.dispose()
      else open.set(sessionId, entry)
      return entry
    }
    const of = (sessionId: string): SessionDraft => {
      const entry = openEntry(sessionId)
      if (getOwner()) {
        entry.pins += 1
        onCleanup(() => {
          entry.pins -= 1
          evict()
        })
      }
      evict()
      return entry.state
    }
    const move = async (from: string, to: string): Promise<boolean> => {
      const source = openEntry(from)
      const moved = {draft: emptyDraft()}
      await enqueue(readQueue(from), async () => {
        moved.draft = {...unwrap(source.state.value())}
      })
      if (isEmptyDraft(moved.draft)) return true
      if (!(await openEntry(to).keep((draft) => withMoved(draft, moved.draft)))) return false
      return source.keep((current) => (sameDraft(current, moved.draft) ? emptyDraft() : current))
    }
    onCleanup(() => {
      order.closed = true
      for (const entry of open.values()) entry.dispose()
      open.clear()
      void Promise.allSettled([...queues.values()].map((queue) => queue.tail)).then(close)
    })
    const sessionGone = (sessionId: string): Promise<boolean> =>
      rpc.sessions.get({sessionId}).then(
        (meta) => meta.hidden,
        (error: unknown) => {
          log.error({
            message: 'could not check the session, so its local draft stays',
            action: 'drafts',
            sessionId,
            error,
          })
          return false
        },
      )
    const router = useRouter()
    const shown = (): string[] =>
      uniq(router.matchRoutes(router.parseLocation(router.history.location)).flatMap(shownSessions))
    const firstLoad = new Promise<void>((resolve) => {
      if (router.state.resolvedLocation) return resolve()
      const stop = router.subscribe('onResolved', () => {
        stop()
        resolve()
      })
      onCleanup(stop)
    })
    const keepsDraft = (sessionId: string): boolean => open.has(sessionId) || shown().includes(sessionId)
    const forgetGoneDraft = async (sessionId: string, drafts: DraftStore): Promise<void> => {
      if (keepsDraft(sessionId) || !(await sessionGone(sessionId))) return
      await enqueue(readQueue(sessionId), async () => {
        if (keepsDraft(sessionId)) return
        await drafts.removeItem(sessionId).catch((error: unknown) => {
          log.error({message: 'could not remove the local draft of a gone session', action: 'drafts', sessionId, error})
        })
      })
    }
    const forgetGoneDrafts = async (): Promise<void> => {
      if (!store) return
      const kept = await store.keys().catch((error: unknown) => {
        log.error({message: 'could not list the local drafts', action: 'drafts', error})
        return []
      })
      await kept.reduce(
        (checked, sessionId) => checked.then(() => forgetGoneDraft(sessionId, store)),
        Promise.resolve(),
      )
    }
    const forgetLocalDrafts = (): void => {
      order.generation += 1
      dropLeavingCopies(log)
      for (const queue of queues.values()) {
        queue.pushed = undefined
        queue.held = false
      }
      for (const entry of open.values()) entry.reset()
      if (!store) return
      order.cleared = Promise.allSettled([...queues.values()].map((queue) => queue.tail))
        .then(() => store.clear())
        .catch((error: unknown) => {
          log.error({message: 'could not empty the local draft store', action: 'drafts', error})
        })
      for (const queue of queues.values()) queue.tail = order.cleared
    }
    watchEngineTrust(trust, {
      trusted: once(() => void firstLoad.then(forgetGoneDrafts)),
      revoked: forgetLocalDrafts,
    })
    return {of, move}
  },
})
