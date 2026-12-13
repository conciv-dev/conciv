import {useLog} from '@conciv/frontend-plugin-api/host'
import {useQueryClient, type EngineClient, type QueryKey} from '@conciv/client'
import {SessionMetaSchema, type SessionMeta} from '@conciv/protocol'
import {followEngineSessions} from '../data/forget-deleted-sessions.js'
import {useDrafts} from './drafts-provider.js'
import {useEngine} from './engine-provider.js'
import {createSimpleContext} from './simple-context.js'

type SessionPage = Awaited<ReturnType<EngineClient['sessions']['list']>>

type CreatedSession = Awaited<ReturnType<EngineClient['sessions']['create']>>

export type Sessions = {
  readonly invalidateSessions: () => Promise<void>
  readonly invalidateSession: (sessionId: string) => Promise<void>
  readonly seedSession: (row: SessionMeta) => Promise<void>
  readonly createSession: () => Promise<{sessionId: string}>
  readonly sessionCreated: (created: CreatedSession) => void
  readonly sessionDeleted: (sessionId: string) => boolean
}

function withoutSessionOnPage<Page extends {sessions: readonly {id: string}[]}>(page: Page, sessionId: string): Page {
  if (!page.sessions.some((session) => session.id === sessionId)) return page
  return {...page, sessions: page.sessions.filter((session) => session.id !== sessionId)}
}

function withoutSessionInPages<Pages extends {pages: readonly {sessions: readonly {id: string}[]}[]}>(
  data: Pages | undefined,
  sessionId: string,
): Pages | undefined {
  if (!data?.pages.some((page) => page.sessions.some((session) => session.id === sessionId))) return data
  return {...data, pages: data.pages.map((page) => withoutSessionOnPage(page, sessionId))}
}

function withSessionOnPage<Page extends {sessions: readonly {id: string}[]}>(
  page: Page,
  session: Page['sessions'][number],
): Page {
  if (page.sessions.some((listed) => listed.id === session.id)) return page
  return {...page, sessions: [session, ...page.sessions]}
}

function withSessionInPages<Pages extends {pages: readonly {sessions: readonly {id: string}[]}[]}>(
  data: Pages | undefined,
  session: Pages['pages'][number]['sessions'][number],
): Pages | undefined {
  const [first, ...rest] = data?.pages ?? []
  if (!data || !first || data.pages.some((page) => page.sessions.some((listed) => listed.id === session.id)))
    return data
  return {...data, pages: [withSessionOnPage(first, session), ...rest]}
}

export const {use: useSessions, provider: SessionsProvider} = createSimpleContext({
  name: 'Sessions',
  gate: false,
  init: (): Sessions => {
    const log = useLog()
    const queryClient = useQueryClient()
    const {client: rpc, utils, conciv, engine} = useEngine()
    const {endDraftSaves} = useDrafts()
    const listKeys = [utils.sessions.list.key(), utils.sessions.search.key()]
    for (const queryKey of [...listKeys, utils.sessions.get.key()]) {
      queryClient.setQueryDefaults(queryKey, {refetchOnWindowFocus: false})
    }
    const invalidate = async (queryKeys: QueryKey[]) => {
      await Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({queryKey})))
    }
    const sessionKey = (sessionId: string) => utils.sessions.get.queryKey({input: {sessionId}})
    const seed = (row: SessionMeta) => {
      const queryKey = sessionKey(row.id)
      if (queryClient.getQueryData(queryKey) === undefined)
        queryClient.setQueryData(queryKey, SessionMetaSchema.parse(row))
    }
    const seedSession = async (row: SessionMeta): Promise<void> => {
      seed(row)
      await queryClient.invalidateQueries({queryKey: sessionKey(row.id)})
    }
    const invalidateSession = (sessionId: string) =>
      invalidate([...listKeys, utils.sessions.get.key({input: {sessionId}})])
    type ListedPages<Procedure extends 'list' | 'search'> = NonNullable<
      ReturnType<
        typeof queryClient.getQueryData<unknown, ReturnType<(typeof utils.sessions)[Procedure]['infiniteKey']>>
      >
    >
    const sessionCreated = ({sessionId, session}: CreatedSession): void => {
      seed(session)
      queryClient.setQueriesData<SessionPage>({queryKey: utils.sessions.list.key({type: 'query'})}, (data) =>
        data ? withSessionOnPage(data, session) : data,
      )
      queryClient.setQueriesData<ListedPages<'list'>>({queryKey: utils.sessions.list.key({type: 'infinite'})}, (data) =>
        withSessionInPages(data, session),
      )
      void invalidateSession(sessionId)
    }
    const createSession = async (): Promise<{sessionId: string}> => {
      const created = await rpc.sessions.create(undefined)
      sessionCreated(created)
      return {sessionId: created.sessionId}
    }
    const forgetDeletedSession = (sessionId: string): void => {
      queryClient.setQueryData(sessionKey(sessionId), (meta) => meta && {...meta, hidden: true})
      endDraftSaves(sessionId)
      queryClient.setQueriesData<SessionPage>({queryKey: utils.sessions.list.key({type: 'query'})}, (data) =>
        data ? withoutSessionOnPage(data, sessionId) : data,
      )
      queryClient.setQueriesData<ListedPages<'list'>>({queryKey: utils.sessions.list.key({type: 'infinite'})}, (data) =>
        withoutSessionInPages(data, sessionId),
      )
      queryClient.setQueriesData<ListedPages<'search'>>(
        {queryKey: utils.sessions.search.key({type: 'infinite'})},
        (data) => withoutSessionInPages(data, sessionId),
      )
    }
    followEngineSessions({
      client: conciv,
      utils,
      engine,
      log,
      forget: forgetDeletedSession,
      refreshSearch: () => void queryClient.invalidateQueries({queryKey: utils.sessions.search.key()}),
    })
    return {
      invalidateSessions: () => invalidate([...listKeys, utils.sessions.get.key()]),
      invalidateSession,
      seedSession,
      createSession,
      sessionCreated,
      sessionDeleted: (sessionId) => queryClient.getQueryData(sessionKey(sessionId))?.hidden === true,
    }
  },
})
