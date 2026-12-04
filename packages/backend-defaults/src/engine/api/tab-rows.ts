import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project} from '@conciv/protocol'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import type {SessionId} from '@conciv/types/chat-types'
import {readProject, type ProjectDeps} from '../lib/project.js'
import type {ChatContext, PluginHost} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'

export type TabRowDeps = {chat: ChatContext; project: ProjectDeps; pluginHost: PluginHost}

type TabState = 'visible' | 'hidden'

export type TabRow = {
  tab: SessionId
  project?: string
  branch?: string
  root: string
  href?: string
  pageTitle?: string
  state?: TabState
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  browserTabs: Array<{id: string; href?: string; pageTitle?: string; state: TabState}>
  instructions?: string
}

function openTabs(deps: TabRowDeps, sessionId: SessionId): Promise<BrowserTabList> {
  return deps.pluginHost.runPromise(Tab.Service.use((tabs) => tabs.list(sessionId)))
}

export async function tabOpen(deps: TabRowDeps, sessionId: SessionId): Promise<boolean> {
  return (await openTabs(deps, sessionId)).tabs.length > 0
}

export async function readTabRows(deps: TabRowDeps, only: SessionId | undefined): Promise<TabRow[]> {
  const sessions = await deps.pluginHost.runPromise(Tab.Service.use((tabs) => tabs.sessions()))
  const listed = only === undefined ? sessions : sessions.filter((sessionId) => sessionId === only)
  if (listed.length === 0) return []
  const project = await readProject(deps.project)
  const rows = await Promise.all(listed.map((sessionId) => sessionRow(deps, project, sessionId)))
  return rows.flat()
}

async function sessionRow(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<TabRow[]> {
  const [meta, state] = await Promise.all([rpcSessionMeta(deps.chat, sessionId), openTabs(deps, sessionId)])
  if (meta === null || meta.hidden) return []
  const browserTabs = state.tabs.map((tab) => ({
    id: tab.id,
    href: tab.url,
    pageTitle: tab.title,
    state: tab.visible ? ('visible' as const) : ('hidden' as const),
  }))
  const [first] = browserTabs
  return [
    {
      tab: sessionId,
      ...(project.name === null ? {} : {project: project.name}),
      ...(project.branch === null ? {} : {branch: project.branch}),
      root: project.root,
      ...(first === undefined ? {} : {href: first.href, pageTitle: first.pageTitle, state: first.state}),
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      browserTabs,
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
    },
  ]
}
