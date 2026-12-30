import type {EvlogError} from 'evlog'
import {isUndefined, mapValues, omitBy} from 'es-toolkit'
import {causeFrom, tanstackErrors} from './errors/errors.js'
import type {ReactFiber, ReactTree} from '@conciv/frontend-plugin-api/page'
import type {AnyRoute, AnyRouteMatch, AnyRouter} from '@tanstack/react-router'
import type {
  CacheEntry,
  CacheEntryState,
  FrameworkInfo,
  RouteMatch,
  RouteNode,
  RouteNodeKind,
  RouterCurrent,
  RouterLocation,
} from './rpc.js'

const MAX_FIBER_NODES = 50_000
const MAX_TREE_DEPTH = 20

export function isRecord(value: unknown): value is {[key: PropertyKey]: unknown} {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isTanstackRouter(candidate: unknown): candidate is AnyRouter {
  if (!isRecord(candidate)) return false
  const state = candidate.state
  return (
    isRecord(state) &&
    Array.isArray(state.matches) &&
    typeof candidate.navigate === 'function' &&
    typeof candidate.buildLocation === 'function'
  )
}

export function routerFromFiber(fiber: ReactFiber): AnyRouter | null {
  const props: unknown = fiber.memoizedProps
  const candidate = isRecord(props) ? props.router : undefined
  return isTanstackRouter(candidate) ? candidate : null
}

function walkFromRoot<T>(root: ReactFiber, pick: (fiber: ReactFiber) => T | null): T | null {
  const stack: ReactFiber[] = [root]
  let count = 0
  while (stack.length > 0 && count < MAX_FIBER_NODES) {
    const fiber = stack.pop()
    count++
    if (!fiber) continue
    const picked = pick(fiber)
    if (picked !== null) return picked
    if (fiber.child) stack.push(fiber.child)
    if (fiber.sibling) stack.push(fiber.sibling)
  }
  return null
}

export function findInFibers<T>(tree: ReactTree, pick: (fiber: ReactFiber) => T | null): T | null {
  for (const root of tree.rootFibers()) {
    const picked = walkFromRoot(root, pick)
    if (picked !== null) return picked
  }
  return null
}

function findRouter(tree: ReactTree): AnyRouter | null {
  return findInFibers(tree, routerFromFiber)
}

function requireRouter(tree: ReactTree): AnyRouter {
  const router = findRouter(tree)
  if (!router) throw tanstackErrors.ROUTER_NOT_FOUND()
  return router
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {}
  return mapValues(value, (entry) => String(entry))
}

function unknownRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

export function failureMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function callFailed(cause: unknown): EvlogError {
  return tanstackErrors.HANDLER_FAILED({
    detail: failureMessage(cause),
    ...causeFrom(cause),
  })
}

export function errorMessage(value: unknown): string | null {
  if (!value) return null
  if (isRecord(value) && typeof value.message === 'string') return value.message
  return String(value)
}

function redactedPathname(
  tree: ReactTree,
  router: AnyRouter,
  match: AnyRouteMatch | undefined,
  pathname: string,
): string {
  if (!match) return pathname
  const params = unknownRecord(match.params)
  const redacted = unknownRecord(tree.dehydrate(params))
  if (JSON.stringify(redacted) === JSON.stringify(params)) return pathname
  const to: string = match.fullPath
  return router.buildLocation({to, params: redacted}).pathname
}

function redactedMatchId(tree: ReactTree, router: AnyRouter, match: AnyRouteMatch): string {
  const pathname = redactedPathname(tree, router, match, match.pathname)
  const deps = match.loaderDeps ? (JSON.stringify(tree.dehydrate(match.loaderDeps)) ?? '') : ''
  return match.routeId + pathname + deps
}

function mapMatch(tree: ReactTree, router: AnyRouter, match: AnyRouteMatch): RouteMatch {
  return {
    id: redactedMatchId(tree, router, match),
    routeId: match.routeId,
    path: match.fullPath,
    params: stringRecord(tree.dehydrate(match.params)),
    search: unknownRecord(tree.dehydrate(match.search)),
    status: match.status,
    error: errorMessage(match.error),
    loaderData: tree.dehydrate(match.loaderData),
    updatedAt: match.updatedAt,
    isFetching: Boolean(match.isFetching),
  }
}

function redactedSearchString(tree: ReactTree, router: AnyRouter, search: unknown): string {
  const stringify = router.options?.stringifySearch
  if (typeof stringify !== 'function') return ''
  return stringify(unknownRecord(tree.dehydrate(search)))
}

function redactedHash(tree: ReactTree, hash: string): string {
  const pairs = [...new URLSearchParams(hash)]
  const redacted = pairs.map(([key, value]) => [key, stringValue(unknownRecord(tree.dehydrate({[key]: value}))[key])])
  if (redacted.every(([, value], index) => value === pairs[index]?.[1])) return hash
  return new URLSearchParams(redacted).toString()
}

function readLocation(tree: ReactTree, router: AnyRouter): RouterLocation {
  const location = router.state.location
  return {
    pathname: redactedPathname(tree, router, router.state.matches.at(-1), location.pathname),
    search: redactedSearchString(tree, router, location.search),
    hash: redactedHash(tree, location.hash),
  }
}

export function readRouterState(tree: ReactTree): RouterCurrent {
  const router = requireRouter(tree)
  return {
    location: readLocation(tree, router),
    matches: router.state.matches.map((match) => mapMatch(tree, router, match)),
  }
}

export function readDetect(tree: ReactTree): FrameworkInfo {
  requireRouter(tree)
  return {name: 'tanstack-start', version: null, router: 'file-based', dev: true}
}

function matchCacheState(match: AnyRouteMatch): CacheEntryState {
  if (match.isFetching) return 'fetching'
  if (match.status === 'error') return 'error'
  return 'fresh'
}

function matchToCacheEntry(tree: ReactTree, match: AnyRouteMatch): CacheEntry {
  return {
    key: match.routeId,
    state: matchCacheState(match),
    status: match.status,
    value: tree.dehydrate(match.loaderData),
    updatedAt: match.updatedAt,
    error: errorMessage(match.error),
    observers: null,
  }
}

export function readDataEntries(tree: ReactTree): {entries: CacheEntry[]} {
  const router = requireRouter(tree)
  return {entries: router.state.matches.map((match) => matchToCacheEntry(tree, match))}
}

function listChildren(children: AnyRoute['children']): AnyRoute[] {
  if (Array.isArray(children)) return children
  if ((typeof children === 'object' && children !== null) || typeof children === 'function')
    return Object.values(children)
  return []
}

function lastSegment(path: string): string {
  const segments = path.split('/').filter(Boolean)
  const last = segments[segments.length - 1]
  return last ?? path
}

function routeKind(path: string, isRoot: boolean): RouteNodeKind {
  if (isRoot) return 'layout'
  if (path === '' || path === '/') return 'index'
  const segment = lastSegment(path)
  if (segment === '$') return 'catch-all'
  if (segment.startsWith('$')) return 'dynamic'
  return 'static'
}

function mapRoute(route: AnyRoute, depth: number): RouteNode {
  const path = stringValue(route.path)
  const node: RouteNode = {
    id: route.id,
    path,
    kind: routeKind(path, route.isRoot),
    hasLoader: Boolean(route.options.loader),
    children: [],
  }
  const children = listChildren(route.children)
  if (depth >= MAX_TREE_DEPTH) {
    if (children.length > 0) node.truncated = children.length
    return node
  }
  node.children = children.map((child) => mapRoute(child, depth + 1))
  return node
}

function findRootRoute(router: AnyRouter): AnyRoute | null {
  return router.routeTree ?? router.routesById?.['__root__'] ?? null
}

export function readRouteTree(tree: ReactTree): RouteNode {
  const router = requireRouter(tree)
  const root = findRootRoute(router)
  if (!root) throw tanstackErrors.ROUTER_NOT_FOUND()
  return mapRoute(root, 0)
}

function pickMatch(matches: AnyRouteMatch[], routeId?: string): AnyRouteMatch {
  const match = routeId === undefined ? matches.at(-1) : matches.find((candidate) => candidate.routeId === routeId)
  if (match) return match
  if (routeId === undefined) throw tanstackErrors.HANDLER_FAILED({detail: 'No route is matched yet.'})
  const known = matches.map((candidate) => candidate.routeId).join(', ')
  throw tanstackErrors.HANDLER_FAILED({
    detail: `No matched route has the id "${routeId}"; the matched routes are ${known}.`,
  })
}

export function readLoaderData(tree: ReactTree, routeId?: string) {
  const router = requireRouter(tree)
  const match = pickMatch(router.state.matches, routeId)
  return {routeId: match.routeId, data: match.loaderData === undefined ? null : tree.dehydrate(match.loaderData)}
}

type NavigateInput = {
  readonly to: string
  readonly params?: Record<string, string> | undefined
  readonly search?: Record<string, unknown> | undefined
  readonly replace?: boolean | undefined
}

export async function navigateTo(tree: ReactTree, input: NavigateInput): Promise<{ok: true; to: string}> {
  const router = requireRouter(tree)
  const options: Record<string, unknown> = omitBy(
    {to: input.to, params: input.params, search: input.search, replace: input.replace},
    isUndefined,
  )
  try {
    await router.navigate(options)
  } catch (cause) {
    throw callFailed(cause)
  }
  return {ok: true, to: input.to}
}

function requireInvalidate(router: AnyRouter): AnyRouter['invalidate'] {
  if (typeof router.invalidate !== 'function')
    throw tanstackErrors.HANDLER_FAILED({detail: 'TanStack router invalidate is not available'})
  return router.invalidate.bind(router)
}

export async function invalidateRouter(tree: ReactTree): Promise<{ok: true}> {
  const invalidate = requireInvalidate(requireRouter(tree))
  try {
    await invalidate()
  } catch (cause) {
    throw callFailed(cause)
  }
  return {ok: true}
}

export async function invalidateRouterMatch(tree: ReactTree, routeId: string): Promise<{ok: true}> {
  const invalidate = requireInvalidate(requireRouter(tree))
  try {
    await invalidate({filter: (match) => match.routeId === routeId})
  } catch (cause) {
    throw callFailed(cause)
  }
  return {ok: true}
}

export function goBack(tree: ReactTree): {ok: true} {
  const router = requireRouter(tree)
  const history = router.history
  if (typeof history?.back !== 'function')
    throw tanstackErrors.HANDLER_FAILED({detail: 'TanStack router history.back is not available'})
  try {
    history.back()
  } catch (cause) {
    throw callFailed(cause)
  }
  return {ok: true}
}
