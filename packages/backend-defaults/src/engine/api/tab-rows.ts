import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project, SocketPage} from '@conciv/protocol'
import type {BrowserTabId, BrowserTabList, PageOpener} from '@conciv/protocol/schema/browser-tab'
import type {SessionId} from '@conciv/types/chat-types'
import {aiErrors} from '@conciv/errors'
import {readProject, type ProjectDeps} from '../lib/project.js'
import type {ChatContext, PluginHost} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'

type SignInLink = {link: string; expiresAt: string}

type SignInLinks = {
  issue: (pageUrl: string, opener: PageOpener) => SignInLink
  devUrl: () => string | undefined
}

export type SignIn = (SignInLink & {next: string}) | {next: string}

export type TabRowDeps = {
  chat: ChatContext
  project: ProjectDeps
  pluginHost: PluginHost
  unauthorized: () => SocketPage[]
  signIn: SignInLinks
}

type ProjectFields = {
  tab: BrowserTabId
  project?: string
  branch?: string
  root: string
}

type SessionFields = {
  session: SessionId
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  instructions?: string
}

type UnauthorizedRow = ProjectFields & {
  href: string
  pageTitle: string
  state: 'unauthorized'
  opener: PageOpener
  lastActive: string
  authorize: string
}

type OpenRow = ProjectFields & {
  href: string
  pageTitle: string
  state: 'visible' | 'hidden'
  opener: PageOpener
} & SessionFields

type ClosedRow = ProjectFields & {state: 'closed'; closedAt: string} & SessionFields

export type TabRow = UnauthorizedRow | OpenRow | ClosedRow

function openTabs(deps: TabRowDeps, sessionId: SessionId): Promise<BrowserTabList> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.list(sessionId)),
  )
}

function locateTab(deps: TabRowDeps, tab: BrowserTabId): Promise<Tab.TabPlace | undefined> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.locate(tab)),
  )
}

export async function readTabRows(deps: TabRowDeps, only: BrowserTabId | undefined): Promise<TabRow[]> {
  if (only !== undefined) return readTabRow(deps, only)
  const unauthorized = deps.unauthorized()
  const listed = await deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.sessions()),
  )
  if (listed.length === 0 && unauthorized.length === 0) return []
  const project = await readProject(deps.project)
  const rows = (await Promise.all(listed.map((sessionId) => sessionRows(deps, project, sessionId)))).flat()
  const waiting = unauthorized.filter((page) => !rows.some((row) => row.tab === page.tab))
  return [...rows, ...waiting.map((page) => unauthorizedRow(deps, project, page))]
}

async function readTabRow(deps: TabRowDeps, tab: BrowserTabId): Promise<TabRow[]> {
  const page = deps.unauthorized().find((candidate) => candidate.tab === tab)
  const place = await locateTab(deps, tab)
  if (place === undefined && page === undefined) return []
  const project = await readProject(deps.project)
  if (place?.open === true) return (await sessionRows(deps, project, place.sessionId)).filter((row) => row.tab === tab)
  if (page !== undefined) return [unauthorizedRow(deps, project, page)]
  if (place === undefined) return []
  const fields = await sessionFields(deps, project, place.sessionId)
  if (fields === null) return []
  return [
    {...projectFields(project, tab), state: 'closed', closedAt: new Date(place.updatedAt).toISOString(), ...fields},
  ]
}

export function readSignIn(deps: TabRowDeps): SignIn {
  const devUrl = deps.signIn.devUrl()
  if (devUrl === undefined) return {next: aiErrors.NO_PAGE_OPEN_NO_URL({root: deps.project.root}).message}
  const issued = deps.signIn.issue(devUrl, 'agent')
  return {...issued, next: aiErrors.NO_PAGE_OPEN({signInLink: issued.link}).message}
}

function projectFields(project: Project, tab: BrowserTabId): ProjectFields {
  return {
    tab,
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    root: project.root,
  }
}

function signInStep(deps: TabRowDeps, page: SocketPage): string {
  const signInLink = deps.signIn.issue(page.href, page.opener).link
  return page.opener === 'agent'
    ? aiErrors.SIGN_IN_AGENT_PAGE({signInLink}).message
    : aiErrors.SIGN_IN_USER_PAGE({signInLink}).message
}

function unauthorizedRow(deps: TabRowDeps, project: Project, page: SocketPage): UnauthorizedRow {
  return {
    ...projectFields(project, page.tab),
    href: page.href,
    pageTitle: page.title,
    state: 'unauthorized',
    opener: page.opener,
    lastActive: new Date(page.loadedAt).toISOString(),
    authorize: signInStep(deps, page),
  }
}

async function sessionFields(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<SessionFields | null> {
  const meta = await rpcSessionMeta(deps.chat, sessionId)
  if (meta === null || meta.hidden) return null
  return {
    session: sessionId,
    sessionTitle: meta.title,
    lastActive: new Date(meta.updatedAt).toISOString(),
    running: meta.running,
    harness: meta.harnessKind,
    ...(project.instructions === null ? {} : {instructions: project.instructions}),
  }
}

async function sessionRows(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<OpenRow[]> {
  const [fields, state] = await Promise.all([sessionFields(deps, project, sessionId), openTabs(deps, sessionId)])
  if (fields === null) return []
  return state.tabs.map((tab) => ({
    ...projectFields(project, tab.id),
    href: tab.url,
    pageTitle: tab.title,
    state: tab.visible ? 'visible' : 'hidden',
    opener: tab.opener,
    ...fields,
  }))
}
