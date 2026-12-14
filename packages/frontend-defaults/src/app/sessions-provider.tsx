import {useLog} from '@conciv/frontend-plugin-api/host'
import {useQueryClient, type EngineClient} from '@conciv/client'
import {followEngineSessions} from '../data/forget-deleted-sessions.js'
import {useDrafts} from './drafts-provider.js'
import {useConnected, useEngine} from './engine-provider.js'
import {createWarmSession, type WarmSession} from './warm-session.js'
import {createSimpleContext} from './simple-context.js'

type SessionInput = {sessionId: string}

type CreatedSession = Awaited<ReturnType<EngineClient['sessions']['create']>>

export type Sessions = {
  readonly refresh: (sessionId?: string) => Promise<void>
  readonly deleted: (sessionId: string) => boolean
  readonly warm: WarmSession
}

const sessionsContext = createSimpleContext({
  name: 'Sessions',
  gate: false,
  init: (): Sessions => {
    const log = useLog()
    const queryClient = useQueryClient()
    const {utils, conciv, engine} = useEngine()
    const {endDraftSaves} = useDrafts()
    queryClient.setQueryDefaults(utils.sessions.list.key(), {refetchOnWindowFocus: false})
    queryClient.setQueryDefaults(utils.sessions.search.key(), {refetchOnWindowFocus: false})
    queryClient.setQueryDefaults(utils.sessions.get.key(), {refetchOnWindowFocus: false})
    const sessionKey = (sessionId: string) => utils.sessions.get.queryKey({input: {sessionId}})
    const refresh = async (sessionId?: string): Promise<void> => {
      const sessionKeys =
        sessionId === undefined ? utils.sessions.get.key() : utils.sessions.get.key({input: {sessionId}})
      await Promise.all(
        [utils.sessions.list.key(), utils.sessions.search.key(), sessionKeys].map((queryKey) =>
          queryClient.invalidateQueries({queryKey}),
        ),
      )
    }
    const refreshInput = (_data: unknown, _error: unknown, input: SessionInput) => refresh(input.sessionId)
    for (const mutationKey of [
      utils.sessions.rename.mutationKey(),
      utils.sessions.model.mutationKey(),
      utils.sessions.effort.mutationKey(),
      utils.sessions.delete.mutationKey(),
      utils.sessions.compact.mutationKey(),
    ]) {
      queryClient.setMutationDefaults<unknown, Error, SessionInput>(mutationKey, {onSettled: refreshInput})
    }
    queryClient.setMutationDefaults<CreatedSession, Error, void>(utils.sessions.create.mutationKey(), {
      onSettled: (created) => (created ? refresh(created.sessionId) : undefined),
    })
    queryClient.setMutationDefaults<unknown, Error, SessionInput>(utils.sessions.switchHarness.mutationKey(), {
      onSettled: async (_data, _error, {sessionId}) => {
        const input = {input: {sessionId}}
        const metaKeys = [utils.meta.models.key(input), utils.meta.commands.key(input), utils.meta.tools.key(input)]
        await Promise.all([
          ...metaKeys.map((queryKey) => queryClient.invalidateQueries({queryKey, refetchType: 'all'})),
          refresh(sessionId),
        ])
      },
    })
    followEngineSessions({
      client: conciv,
      utils,
      engine,
      log,
      forget: (sessionId) => {
        queryClient.setQueryData(sessionKey(sessionId), (meta) => meta && {...meta, hidden: true})
        endDraftSaves(sessionId)
        void refresh(sessionId)
      },
      refreshSearch: () => void queryClient.invalidateQueries({queryKey: utils.sessions.search.key()}),
    })
    return {
      refresh,
      deleted: (sessionId) => queryClient.getQueryData(sessionKey(sessionId))?.hidden === true,
      warm: createWarmSession(utils, useConnected()),
    }
  },
})

export const SessionsProvider = sessionsContext.provider
export const useSessions = sessionsContext.use
export const useWarmSession = () => sessionsContext.use().warm
