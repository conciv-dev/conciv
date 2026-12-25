import {Effect} from 'effect'
import * as Tab from '@conciv/backend-app-api/core/tab'
import type {Project} from '@conciv/protocol'
import type {BrowserTabList, ListedServer} from '@conciv/protocol/schema/browser-tab'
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
  address: () => Promise<string | null>
}

type Place = {project: Project; address: string | null}

type TabState = 'visible' | 'hidden'

type PlaceFields = {
  project?: string
  branch?: string
  root: string
  address?: string
}

type UnauthorizedRow = PlaceFields & {
  href: string
  pageTitle: string
  state: 'unauthorized'
  authorize: string
}

type PageRow = PlaceFields & {
  tab: BrowserTabId
  href: string
  pageTitle: string
  state: TabState
  instructions?: string
}

type SessionRow = PlaceFields & {
  session: SessionId
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  instructions?: string
}

export type TabRow = UnauthorizedRow | PageRow | SessionRow

export type TabRowsAnswer = {tabs: TabRow[]; server: ListedServer}

function openTabs(deps: TabRowDeps): Promise<BrowserTabList> {
  return deps.pluginHost.runUnit(
    'tabs.list',
    Tab.Service.use((tabs) => tabs.list()),
  )
}

export async function readTabRows(
  deps: TabRowDeps,
  only: {tab?: BrowserTabId; session?: SessionId},
): Promise<TabRowsAnswer> {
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
  const project = await deps.pluginHost.runInCurrentUnit(readProject(deps.project))
  const place: Place = {project, address: await deps.address()}
  const server = listedServer(place, {pages: pages.length, unauthorized: unauthorized.length})
  const sessions = session === undefined ? [] : await sessionRow({deps, place, sessionId: session})
  if (sessions.length === 0 && unauthorized.length === 0 && pages.length === 0) return {tabs: [], server}
  return {
    tabs: [
      ...sessions,
      ...pages.map((page) => openPageRow(place, page)),
      ...unauthorized.map((page): UnauthorizedRow => ({
        ...pageRow(place, {href: page.url, pageTitle: page.title}),
        state: 'unauthorized',
        authorize: aiErrors.TAB_NOT_AUTHORIZED({href: page.url}).fix ?? '',
      })),
    ],
    server,
  }
}

function listedServer(place: Place, held: {pages: number; unauthorized: number}): ListedServer {
  const {project, address} = place
  return {
    root: project.root,
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    address,
    pages: held.pages,
    unauthorized: held.unauthorized,
  }
}

function placeFields(place: Place): PlaceFields {
  const {project, address} = place
  return {
    ...(project.name === null ? {} : {project: project.name}),
    ...(project.branch === null ? {} : {branch: project.branch}),
    root: project.root,
    ...(address === null ? {} : {address}),
  }
}

function pageRow(place: Place, page: {href: string; pageTitle: string}) {
  return {...placeFields(place), ...page}
}

function openPageRow(place: Place, tab: BrowserTabList['tabs'][number]): PageRow {
  const {instructions} = place.project
  return {
    tab: tab.id,
    ...pageRow(place, {href: tab.url, pageTitle: tab.title}),
    state: tab.visible ? 'visible' : 'hidden',
    ...(instructions === null ? {} : {instructions}),
  }
}

async function sessionRow(asked: {deps: TabRowDeps; place: Place; sessionId: SessionId}): Promise<SessionRow[]> {
  const {deps, place, sessionId} = asked
  const meta = await deps.pluginHost.runInCurrentUnit(rpcSessionMeta(deps.chat, sessionId))
  if (meta === null || meta.hidden) return []
  return [
    {
      ...placeFields(place),
      session: sessionId,
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      ...(place.project.instructions === null ? {} : {instructions: place.project.instructions}),
    },
  ]
}
