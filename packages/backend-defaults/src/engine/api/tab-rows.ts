import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project} from '@conciv/protocol'
import type {BrowserTabList, PageOpener} from '@conciv/protocol/schema/browser-tab'
import type {SessionId} from '@conciv/types/chat-types'
import {aiErrors} from '@conciv/errors'
import {readProject, type ProjectDeps} from '../lib/project.js'
import type {ChatContext, PluginHost} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'
import type {UnauthorizedPage} from '../engine-login.js'

type SignInLink = {link: string; expiresAt: string}

type SignInLinks = {
  issue: (pageUrl: string) => SignInLink
  devUrl: () => string | undefined
}

export type SignIn = (SignInLink & {next: string}) | {next: string}

export type TabRowDeps = {
  chat: ChatContext
  project: ProjectDeps
  pluginHost: PluginHost
  unauthorized: () => UnauthorizedPage[]
  signIn: SignInLinks
}

type TabState = 'visible' | 'hidden'

type ProjectFields = {
  tab: SessionId
  project?: string
  branch?: string
  root: string
}

type UnauthorizedRow = ProjectFields & {
  href: string
  pageTitle: string
  state: 'unauthorized'
  opener: PageOpener
  lastActive: string
  authorize: string
}

export type TabRow =
  | UnauthorizedRow
  | (ProjectFields & {
      href?: string
      pageTitle?: string
      state: TabState | 'closed'
      opener?: PageOpener
      sessionTitle: string
      lastActive: string
      running: boolean
      harness: string
      browserTabs: Array<{id: string; href?: string; pageTitle?: string; state: TabState; opener: PageOpener}>
      instructions?: string
    })

function openTabs(deps: TabRowDeps, sessionId: SessionId): Promise<BrowserTabList> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.list(sessionId)),
  )
}

export async function tabOpen(deps: TabRowDeps, sessionId: SessionId): Promise<boolean> {
  return (await openTabs(deps, sessionId)).tabs.length > 0
}

export async function readTabRows(deps: TabRowDeps, only: SessionId | undefined): Promise<TabRow[]> {
  const unauthorized = deps.unauthorized().filter((page) => only === undefined || page.tab === only)
  const listed =
    only === undefined
      ? await deps.pluginHost.runUnit(
          'tabs.list',
          Tab.Service.use((tabs) => tabs.sessions()),
        )
      : [only]
  if (listed.length === 0 && unauthorized.length === 0) return []
  const project = await readProject(deps.project)
  const rows = await Promise.all(listed.map((sessionId) => sessionRow(deps, project, sessionId)))
  return [...rows.flat(), ...unauthorized.map((page) => unauthorizedRow(deps, project, page))]
}

export function readSignIn(deps: TabRowDeps): SignIn {
  const devUrl = deps.signIn.devUrl()
  if (devUrl === undefined) return {next: aiErrors.NO_PAGE_OPEN_NO_URL({root: deps.project.root}).message}
  const issued = deps.signIn.issue(devUrl)
  return {...issued, next: aiErrors.NO_PAGE_OPEN({signInLink: issued.link}).message}
}

function projectFields(project: Project, tab: SessionId): ProjectFields {
  return {
    tab,
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    root: project.root,
  }
}

function signInStep(deps: TabRowDeps, page: UnauthorizedPage): string {
  const signInLink = deps.signIn.issue(page.href).link
  return page.opener === 'agent'
    ? aiErrors.SIGN_IN_AGENT_PAGE({signInLink}).message
    : aiErrors.SIGN_IN_USER_PAGE({signInLink}).message
}

function unauthorizedRow(deps: TabRowDeps, project: Project, page: UnauthorizedPage): UnauthorizedRow {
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

async function sessionRow(deps: TabRowDeps, project: Project, sessionId: SessionId): Promise<TabRow[]> {
  const [meta, state] = await Promise.all([rpcSessionMeta(deps.chat, sessionId), openTabs(deps, sessionId)])
  if (meta === null || meta.hidden) return []
  const browserTabs = state.tabs.map((tab) => ({
    id: tab.id,
    href: tab.url,
    pageTitle: tab.title,
    state: tab.visible ? ('visible' as const) : ('hidden' as const),
    opener: tab.opener,
  }))
  const [first] = browserTabs
  return [
    {
      ...projectFields(project, sessionId),
      ...(first === undefined ? {} : {href: first.href, pageTitle: first.pageTitle, opener: first.opener}),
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
