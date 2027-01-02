import {z} from 'zod'
import {onCleanup} from 'solid-js'
import {ORPCError} from '@orpc/client'
import {usePlatform} from './platform.js'
import {difference, isEqual} from 'es-toolkit'
import {createStore, reconcile} from 'solid-js/store'
import {useEngine, useRpc} from './engine-provider.js'
import type {DraftItem} from '@conciv/types/chat-types'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {type DraftRow, DraftRowSchema} from '@conciv/protocol'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import {dropLeavingCopies} from '../runtime/persistence/leaving-copy.js'
import {type DraftStore, openBrowserDrafts} from '../runtime/persistence/drafts.js'
import {isReachabilityError, QueryMutationObserver, useQueryClient} from '@conciv/client/solid'

type DraftSave = z.input<typeof DraftRowSchema>

type DraftSaveOutcomes = {failed?: DraftRow; taken?: DraftRow}

export type DraftContent = {text: string; attachments: readonly {id: string}[]; items: readonly DraftItem[]}

export function sameContent(draft: DraftContent, other: DraftContent): boolean {
  return (
    draft.text === other.text &&
    isEqual(draft.items, other.items) &&
    isEqual(
      draft.attachments.map((attachment) => attachment.id),
      other.attachments.map((attachment) => attachment.id),
    )
  )
}

export type Drafts = {
  readonly store: DraftStore | null
  readonly readDraft: (sessionId: string) => Promise<DraftRow | null>
  readonly cachedDraft: (sessionId: string) => DraftRow | null | undefined
  readonly unsavedDraft: (sessionId: string) => DraftRow | null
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
  onCleanup(browser.dispose)
  return browser
}

export const {use: useDrafts, provider: DraftsProvider} = createSimpleContext({
  name: 'Drafts',
  gate: false,
  init: (): Drafts => {
    const store = openDraftStore()
    const log = useLog()
    const [saveOutcomes, setSaveOutcomes] = createStore<Record<string, DraftSaveOutcomes>>({})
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
    const forgetDraftSaves = (sessionId: string, statuses: readonly string[]): void => {
      removeDraftSaves(
        (save) =>
          statuses.includes(save.status) && DraftSessionSchema.safeParse(save.variables).data?.sessionId === sessionId,
      )
      const held = saveOutcomes[sessionId]
      setSaveOutcomes(sessionId, {
        failed: statuses.includes('error') ? undefined : held?.failed,
        taken: statuses.includes('success') ? undefined : held?.taken,
      })
    }
    const keepDraftSave = (sessionId: string, outcome: DraftSaveOutcomes): void =>
      setSaveOutcomes(sessionId, {...saveOutcomes[sessionId], ...outcome})
    const unsavedDraft = (sessionId: string): DraftRow | null => {
      const held = saveOutcomes[sessionId]
      if (!held?.failed) return null
      const {failed, taken} = held
      return taken && sameContent(failed, taken) ? null : failed
    }
    const reading = new AbortController()
    onCleanup(() => reading.abort())
    queryClient.setMutationDefaults<unknown, Error, DraftRow>(utils.drafts.set.mutationKey(), {
      retry: retriableDraftSave,
      gcTime: Infinity,
      mutationFn: async (row) => {
        if (lockedOut() || reading.signal.aborted) return null
        const held = queryClient.getQueryData(draftQuery(row.sessionId).queryKey)
        if (!held || held.updatedAt !== row.updatedAt) return null
        queryClient.setQueryData(draftQuery(row.sessionId).queryKey, row)
        return rpc.drafts.set(row)
      },
      onMutate: async (row) => {
        if (lockedOut()) return
        forgetDraftSaves(row.sessionId, ['error'])
        const {queryKey} = draftQuery(row.sessionId)
        await queryClient.cancelQueries({queryKey})
        queryClient.setQueryData(queryKey, row)
      },
      onError: (error, row) => {
        if (!refusedByEngine(error))
          log.error({message: 'could not save the draft', action: 'drafts', sessionId: row.sessionId, error})
        forgetDraftSaves(row.sessionId, ['error'])
        keepDraftSave(row.sessionId, {failed: row})
      },
      onSuccess: (answer, row) => {
        forgetDraftSaves(row.sessionId, answer === null ? ['error'] : SETTLED)
        if (answer !== null) keepDraftSave(row.sessionId, {taken: row})
      },
      onSettled: (_data, _error, row) => queryClient.invalidateQueries({queryKey: draftQuery(row.sessionId).queryKey}),
    })
    const saveDraft = (save: DraftSave): Promise<boolean> => {
      if (reading.signal.aborted) return Promise.resolve(false)
      const parsed = DraftRowSchema.safeParse(save)
      if (!parsed.success) {
        log.error({
          message: 'could not save the draft, it is not a draft row',
          action: 'drafts',
          sessionId: save.sessionId,
          error: parsed.error,
        })
        return Promise.resolve(false)
      }
      const observer = new QueryMutationObserver<unknown, Error, DraftRow>(queryClient, {
        mutationKey: utils.drafts.set.mutationKey(),
        scope: {id: save.sessionId},
      })
      return observer
        .mutate(parsed.data)
        .then(
          (answer) => answer !== null,
          () => false,
        )
        .finally(() => observer.reset())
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
      if (!store || reading.signal.aborted || !(await sessionGone(sessionId))) return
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
      setSaveOutcomes(reconcile({}))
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
      unsavedDraft,
      saveDraft,
      endDraftSaves,
      forgetGoneDrafts,
      forgetLocalDrafts,
    }
  },
})
