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
  href: string
  pageTitle: string
  state: TabState
  instructions?: string
}

type SessionRow = ProjectFields & {
  session: SessionId
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  instructions?: string
}

export type TabRow = UnauthorizedRow | PageRow | SessionRow

function openTabs(deps: TabRowDeps): Promise<BrowserTabList> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.list()),
  )
}

export async function readTabRows(
  deps: TabRowDeps,
  only: {tab?: BrowserTabId; session?: SessionId},
): Promise<TabRow[]> {
  const {tab, session} = only
  const everything = tab === undefined && session === undefined
  const unauthorized = everything ? deps.unauthorized() : []
  const pages = everything
    ? (await openTabs(deps)).tabs
    : tab === undefined
      ? []
      : await deps.pluginHost.runUnit(
          'tabs.list',
          Tab.Service.use((tabs) => tabs.byId(tab)).pipe(
            Effect.map((open) => [open]),
            Effect.catch(() => Effect.succeed([])),
          ),
        )
  const project = await readProject(deps.project)
  const sessions = session === undefined ? [] : await sessionRow(deps, project, session)
  if (sessions.length === 0 && unauthorized.length === 0 && pages.length === 0) return []
  return [
    ...sessions,
    ...pages.map((page) => openPageRow(project, page)),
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

function openPageRow(project: Project, tab: BrowserTabList['tabs'][number]): PageRow {
  return {
    tab: tab.id,
    ...pageRow(project, tab.url, tab.title),
    state: tab.visible ? 'visible' : 'hidden',
    ...(project.instructions === null ? {} : {instructions: project.instructions}),
  }
}

async function sessionRow(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<SessionRow[]> {
  const meta = await rpcSessionMeta(deps.chat, sessionId)
  if (meta === null || meta.hidden) return []
  return [
    {
      ...projectFields(project),
      session: sessionId,
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
    },
  ]
}
