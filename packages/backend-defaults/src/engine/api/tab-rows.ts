import {Effect} from 'effect'
import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project} from '@conciv/protocol'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {aiErrors} from '@conciv/errors'
import {readProject, type ProjectDeps} from '../lib/project.js'
import type {ChatContext, PluginHost} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'
import type {UnauthorizedPage} from '../engine-login.js'

export type TabRowDeps = {
  chat: ChatContext
  project: ProjectDeps
  pluginHost: PluginHost
  unauthorized: () => UnauthorizedPage[]
}

type TabState = 'visible' | 'hidden'

type ProjectFields = {
  project?: string
  branch?: string
  root: string
}

type UnauthorizedRow = ProjectFields & {
  href: string
  pageTitle: string
  state: 'unauthorized'
  authorize: string
}

type PageRow = ProjectFields & {
  tab: BrowserTabId
  session?: SessionId
  href: string
  pageTitle: string
  state: TabState
  instructions?: string
}

export type TabRow =
  | UnauthorizedRow
  | PageRow
  | (ProjectFields & {
      session: SessionId
      href?: string
      pageTitle?: string
      state: TabState | 'closed'
      sessionTitle: string
      lastActive: string
      running: boolean
      harness: string
      browserTabs: Array<{id: BrowserTabId; href?: string; pageTitle?: string; state: TabState}>
      instructions?: string
    })

function openTabs(deps: TabRowDeps, sessionId: SessionId | undefined): Promise<BrowserTabList> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.list(sessionId)),
  )
}

export async function readTabRows(
  deps: TabRowDeps,
  only: {tab?: BrowserTabId; session?: SessionId},
): Promise<TabRow[]> {
  const {tab, session} = only
  const everything = tab === undefined && session === undefined
  const unauthorized = everything ? deps.unauthorized() : []
  const listed = everything
    ? await deps.pluginHost.runUnit(
        'tabs.list',
        Tab.Service.use((tabs) => tabs.sessions()),
      )
    : session === undefined
      ? []
      : [session]
  const pages = everything
    ? (await openTabs(deps, undefined)).tabs
    : tab === undefined
      ? []
      : await deps.pluginHost.runUnit(
          'tabs.list',
          Tab.Service.use((tabs) => tabs.byId(tab)).pipe(
            Effect.map((open) => [open]),
            Effect.catch(() => Effect.succeed([])),
          ),
        )
  if (listed.length === 0 && unauthorized.length === 0 && pages.length === 0) return []
  const project = await readProject(deps.project)
  const rows = await Promise.all(listed.map((sessionId) => sessionRow(deps, project, sessionId)))
  return [
    ...rows.flat(),
    ...pages.map((page) => openPageRow(project, page, undefined)),
    ...unauthorized.map((page): UnauthorizedRow => ({
      ...pageRow(project, page.href, page.title),
      state: 'unauthorized',
      authorize: aiErrors.TAB_NOT_AUTHORIZED({href: page.href}).fix ?? '',
    })),
  ]
}

function projectFields(project: Project): ProjectFields {
  return {
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    root: project.root,
  }
}

function pageRow(project: Project, href: string, pageTitle: string) {
  return {...projectFields(project), href, pageTitle}
}

function openPageRow(project: Project, tab: BrowserTabList['tabs'][number], sessionId: SessionId | undefined): PageRow {
  return {
    tab: tab.id,
    ...(sessionId === undefined ? {} : {session: sessionId}),
    ...pageRow(project, tab.url, tab.title),
    state: tab.visible ? 'visible' : 'hidden',
    ...(project.instructions === null ? {} : {instructions: project.instructions}),
  }
}

async function sessionRow(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<TabRow[]> {
  const [meta, state] = await Promise.all([rpcSessionMeta(deps.chat, sessionId), openTabs(deps, sessionId)])
  if (meta === null) return state.tabs.map((tab) => openPageRow(project, tab, sessionId))
  if (meta.hidden) return []
  const browserTabs = state.tabs.map((tab) => ({
    id: tab.id,
    href: tab.url,
    pageTitle: tab.title,
    state: tab.visible ? ('visible' as const) : ('hidden' as const),
  }))
  const [first] = browserTabs
  return [
    {
      ...projectFields(project),
      session: sessionId,
      ...(first === undefined ? {} : {href: first.href, pageTitle: first.pageTitle}),
      state: first?.state ?? 'closed',
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      browserTabs,
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
    },
  ]
}
