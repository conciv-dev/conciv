import {Effect} from 'effect'
import {aiErrors} from '@conciv/errors'
import type {Project} from '@conciv/protocol'
import type {ChatContext} from './rpc/mount.js'
import {rpcSessionMeta} from './rpc/sessions.js'
import * as Tab from '@conciv/backend-app-api/core/tab'
import type {UnauthorizedPage} from '../engine-login.js'
import {type ProjectDeps, readProject} from '../lib/project.js'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import type {
  BrowserTabList,
  ListedServer,
  ListedTabRow,
  ListedTabsAnswer,
  OpenTabRow,
  UnauthorizedTabRow,
} from '@conciv/protocol/schema/browser-tab'

export type TabRowDeps = {
  chat: ChatContext
  project: ProjectDeps
  unauthorized: () => UnauthorizedPage[]
  address: Effect.Effect<string | null>
}

type Place = {project: Project; address: string | null}

export type TabRow = ListedTabRow

export type TabRowsAnswer = ListedTabsAnswer

export const readTabRows = Effect.fn('core.rpc.readTabRows')(function* (
  deps: TabRowDeps,
  only: {tab?: BrowserTabId; session?: SessionId},
) {
  const {tab, session} = only
  const everything = tab === undefined && session === undefined
  const unauthorized = everything ? deps.unauthorized() : []
  const tabs = yield* Tab.Service
  const pages = everything || tab !== undefined ? (yield* tabs.list(tab)).tabs : []
  const project = yield* readProject(deps.project)
  const place: Place = {project, address: yield* deps.address}
  const server = listedServer(place, {pages: pages.length, unauthorized: unauthorized.length})
  const sessions = session === undefined ? [] : yield* sessionRow({deps, place, sessionId: session})
  if (sessions.length === 0 && unauthorized.length === 0 && pages.length === 0) return {tabs: [], server}
  return {
    tabs: [
      ...sessions,
      ...pages.map((page) => openPageRow(place, page)),
      ...unauthorized.map((page): UnauthorizedTabRow => ({
        ...pageRow(place, {href: page.url, pageTitle: page.title}),
        state: 'unauthorized',
        authorize: aiErrors.TAB_NOT_AUTHORIZED({href: page.url}).fix ?? '',
      })),
    ],
    server,
  }
})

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

function placeFields(place: Place) {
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

function openPageRow(place: Place, tab: BrowserTabList['tabs'][number]): OpenTabRow {
  const {instructions} = place.project
  return {
    tab: tab.id,
    ...pageRow(place, {href: tab.url, pageTitle: tab.title}),
    state: tab.visible ? 'visible' : 'hidden',
    ...(instructions === null ? {} : {instructions}),
  }
}

const sessionRow = Effect.fn('core.rpc.sessionRow')(function* (asked: {
  deps: TabRowDeps
  place: Place
  sessionId: SessionId
}) {
  const {deps, place, sessionId} = asked
  const meta = yield* rpcSessionMeta(deps.chat, sessionId)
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
})
