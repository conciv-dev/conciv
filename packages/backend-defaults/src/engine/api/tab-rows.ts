import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project, SocketPage} from '@conciv/protocol'
import type {BrowserTab, BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import type {SessionId} from '@conciv/types/chat-types'
import {aiErrors} from '@conciv/errors'
import {readProject, type ProjectDeps} from '../lib/project.js'
import type {ChatContext, PluginHost} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'

export const CLOSED_TABS_LISTED = 10

export type TabRowDeps = {
  chat: ChatContext
  project: ProjectDeps
  pluginHost: PluginHost
  unauthorized: () => SocketPage[]
}

type ProjectFields = {tab: BrowserTabId; project?: string; branch?: string; root: string}

type UnauthorizedRow = ProjectFields & {href: string; pageTitle: string; state: 'unauthorized'; authorize: string}

type BrowserTabRow = ProjectFields & {
  href: string
  pageTitle: string
  state: 'visible' | 'hidden' | 'closed'
  session: {id: SessionId; title: string; running: boolean; harness: string; lastActive: string}
  instructions?: string
}

export type TabRow = UnauthorizedRow | BrowserTabRow

export async function readTabRows(
  deps: TabRowDeps,
  only: BrowserTabId | undefined,
  closed: boolean,
): Promise<TabRow[]> {
  const unauthorized = deps.unauthorized().filter((page) => only === undefined || page.tab === only)
  const recent = (
    await deps.pluginHost.runUnit(
      'tabs.list',
      Tab.Service.use((tabs) => tabs.rows(closed || only !== undefined ? CLOSED_TABS_LISTED : 0)),
    )
  ).filter((row) => only === undefined || row.tab.id === only)
  const owned =
    only === undefined || recent.length > 0
      ? undefined
      : await deps.pluginHost.runUnit(
          'tabs.list',
          Tab.Service.use((tabs) => tabs.owner(only)),
        )
  const listed = owned === undefined ? recent : [owned]
  if (listed.length === 0 && unauthorized.length === 0) return []
  const project = await readProject(deps.project)
  const rows = (await Promise.all(listed.map((row) => sessionRow(deps, project, row)))).flat()
  return [
    ...rows.filter((row) => row.state !== 'closed'),
    ...unauthorized.map((page) => unauthorizedRow(project, page)),
    ...rows.filter((row) => row.state === 'closed'),
  ]
}

function projectFields(project: Project, tab: BrowserTabId): ProjectFields {
  return {
    tab,
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    root: project.root,
  }
}

function unauthorizedRow(project: Project, page: SocketPage): UnauthorizedRow {
  return {
    ...projectFields(project, page.tab),
    href: page.href,
    pageTitle: page.title,
    state: 'unauthorized',
    authorize: aiErrors.TAB_NOT_AUTHORIZED({tab: page.tab, href: page.href}).fix ?? '',
  }
}

async function sessionRow(
  deps: TabRowDeps,
  project: Project,
  row: {sessionId: SessionId; open: boolean; tab: BrowserTab},
): Promise<BrowserTabRow[]> {
  const meta = await rpcSessionMeta(deps.chat, row.sessionId)
  if (meta === null || meta.hidden) return []
  return [
    {
      ...projectFields(project, row.tab.id),
      href: row.tab.url,
      pageTitle: row.tab.title,
      state: row.open ? (row.tab.visible ? 'visible' : 'hidden') : 'closed',
      session: {
        id: row.sessionId,
        title: meta.title,
        running: meta.running,
        harness: meta.harnessKind,
        lastActive: new Date(meta.updatedAt).toISOString(),
      },
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
    },
  ]
}
