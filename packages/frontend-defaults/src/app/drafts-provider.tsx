import {onCleanup} from 'solid-js'
import {z} from 'zod'
import {difference} from 'es-toolkit'
import {ORPCError} from '@orpc/client'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {QueryMutationObserver, isReachabilityError, useQueryClient} from '@conciv/client'
import {DraftRowSchema, type DraftRow} from '@conciv/protocol'
import {openBrowserDrafts, type DraftStore} from '../runtime/persistence/drafts.js'
import {dropLeavingCopies} from '../runtime/persistence/leaving-copy.js'
import {useEngine, useRpc} from './engine-provider.js'
import {usePlatform} from './platform.js'
import {createSimpleContext} from './simple-context.js'

type DraftSave = z.input<typeof DraftRowSchema>

export type Drafts = {
  readonly store: DraftStore | null
  readonly readDraft: (sessionId: string) => Promise<DraftRow | null>
  readonly cachedDraft: (sessionId: string) => DraftRow | null | undefined
  readonly saveDraft: (save: DraftSave) => Promise<boolean>
  readonly endDraftSaves: (sessionId: string) => void
  readonly forgetGoneDrafts: (shown: readonly string[]) => Promise<void>
  readonly forgetLocalDrafts: () => Promise<void>
}

const DraftSessionSchema = z.object({sessionId: z.string()})

const DRAFT_SAVE_RETRIES = 3

const SETTLED: readonly string[] = ['error', 'success']

function retriableDraftSave(failureCount: number, error: unknown): boolean {
  if (failureCount >= DRAFT_SAVE_RETRIES) return false
  return isReachabilityError(error) || (error instanceof ORPCError && error.code === 'INTERNAL_SERVER_ERROR')
}

function refusedByEngine(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'UNAUTHORIZED'
}

function openDraftStore(): DraftStore | null {
  const drafts = usePlatform().drafts
  if (drafts === undefined) return null
  if (drafts !== 'browser') return drafts.store
  const {locked} = useEngine().connection
  const browser = openBrowserDrafts(() => !locked())
  if (browser === null) return null
  onCleanup(browser.close)
  return browser.store
}

export const {use: useDrafts, provider: DraftsProvider} = createSimpleContext({
  name: 'Drafts',
  gate: false,
  init: (): Drafts => {
    const store = openDraftStore()
    const log = useLog()
    const queryClient = useQueryClient()
    const {client: rpc, utils} = useRpc()
    const {locked: lockedOut} = useEngine().connection
    queryClient.setQueryDefaults(utils.drafts.get.key(), {staleTime: Infinity, gcTime: Infinity, retry: false})
    const draftQuery = (sessionId: string) => utils.drafts.get.queryOptions({input: {sessionId}})
    const removeDraftSaves = (
      forget: (save: {status: string; isPaused: boolean; variables: unknown}) => boolean,
    ): void => {
      const mutationCache = queryClient.getMutationCache()
      const forgotten = mutationCache.findAll({
        mutationKey: utils.drafts.set.mutationKey(),
        predicate: (mutation) => forget(mutation.state),
      })
      for (const mutation of forgotten) mutationCache.remove(mutation)
    }
    const forgetDraftSaves = (sessionId: string, statuses: readonly string[]): void =>
      removeDraftSaves(
        (save) =>
          statuses.includes(save.status) && DraftSessionSchema.safeParse(save.variables).data?.sessionId === sessionId,
      )
    const reading = new AbortController()
    onCleanup(() => reading.abort())
    queryClient.setMutationDefaults<unknown, Error, DraftSave>(utils.drafts.set.mutationKey(), {
      retry: retriableDraftSave,
      gcTime: Infinity,
      mutationFn: async (input) => {
        if (lockedOut() || reading.signal.aborted) return null
        const row = DraftRowSchema.parse(input)
        const held = queryClient.getQueryData(draftQuery(row.sessionId).queryKey)
        if (!held || held.updatedAt !== row.updatedAt) return null
        queryClient.setQueryData(draftQuery(row.sessionId).queryKey, row)
        return rpc.drafts.set(row)
      },
      onMutate: async (input) => {
        if (lockedOut()) return
        const row = DraftRowSchema.parse(input)
        forgetDraftSaves(row.sessionId, ['error'])
        const {queryKey} = draftQuery(row.sessionId)
        await queryClient.cancelQueries({queryKey})
        if (lockedOut() || reading.signal.aborted) return
        queryClient.setQueryData(queryKey, row)
      },
      onError: (error, input) => {
        if (!refusedByEngine(error))
          log.error({message: 'could not save the draft', action: 'drafts', sessionId: input.sessionId, error})
        forgetDraftSaves(input.sessionId, ['error'])
      },
      onSuccess: (answer, input) => {
        forgetDraftSaves(input.sessionId, answer === null ? ['error'] : SETTLED)
      },
      onSettled: (_data, _error, input) =>
        queryClient.invalidateQueries({queryKey: draftQuery(input.sessionId).queryKey}),
    })
    const saveDraft = (save: DraftSave): Promise<boolean> => {
      if (reading.signal.aborted) return Promise.resolve(false)
      const observer = new QueryMutationObserver<unknown, Error, DraftSave>(queryClient, {
        mutationKey: utils.drafts.set.mutationKey(),
        scope: {id: save.sessionId},
      })
      const mutated = observer.mutate(save).then(
        (answer) => answer !== null,
        () => false,
      )
      return new Promise<boolean>((resolve) => {
        const stop = (): void => resolve(false)
        reading.signal.addEventListener('abort', stop, {once: true})
        void mutated.then((saved) => {
          reading.signal.removeEventListener('abort', stop)
          resolve(saved)
        })
      }).finally(() => observer.reset())
    }
    const endDraftSaves = (sessionId: string): void => {
      queryClient.setQueryData(draftQuery(sessionId).queryKey, null)
      forgetDraftSaves(sessionId, SETTLED)
    }
    const sessionGone = (sessionId: string): Promise<boolean> =>
      queryClient
        .fetchQuery({
          ...utils.sessions.get.queryOptions({input: {sessionId}}),
          staleTime: 0,
          networkMode: 'always',
          retry: false,
        })
        .then(
          (meta) => meta.hidden,
          (error: unknown) => {
            if (error instanceof ORPCError && error.code === 'NOT_FOUND') return false
            log.error({
              message: 'could not check the session, so its local draft stays',
              action: 'drafts',
              sessionId,
              error,
            })
            return false
          },
        )
    const forgetGoneDraft = async (sessionId: string): Promise<void> => {
      if (!store || reading.signal.aborted) return
      if (!(await sessionGone(sessionId)) || reading.signal.aborted) return
      await store.removeItem(sessionId).catch((error: unknown) => {
        log.error({message: 'could not remove the local draft of a gone session', action: 'drafts', sessionId, error})
      })
    }
    const forgetGoneDrafts = async (shown: readonly string[]): Promise<void> => {
      if (!store) return
      const kept = await store.keys().catch((error: unknown) => {
        log.error({message: 'could not list the local drafts', action: 'drafts', error})
        return []
      })
      await difference(kept, shown).reduce(
        (checked, sessionId) => checked.then(() => forgetGoneDraft(sessionId)),
        Promise.resolve(),
      )
    }
    const forgetLocalDrafts = async (): Promise<void> => {
      queryClient.removeQueries({queryKey: utils.drafts.get.key()})
      removeDraftSaves((save) => !save.isPaused)
      dropLeavingCopies(log)
      if (!store) return
      await store.clear().catch((error: unknown) => {
        log.error({message: 'could not empty the local draft store', action: 'drafts', error})
      })
    }
    return {
      store,
      readDraft: (sessionId) => queryClient.ensureQueryData(draftQuery(sessionId)),
      cachedDraft: (sessionId) => queryClient.getQueryData(draftQuery(sessionId).queryKey),
      saveDraft,
      endDraftSaves,
      forgetGoneDrafts,
      forgetLocalDrafts,
    }
  },
})
