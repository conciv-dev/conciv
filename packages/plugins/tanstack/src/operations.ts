import {z} from 'zod'
import {EvlogError} from 'evlog'
import type {ErrorRing} from './error-ring.js'
import type {Live} from '@conciv/frontend-plugin-api'
import {causeFrom, tanstackErrors} from './errors/errors.js'
import type {ReactTree} from '@conciv/frontend-plugin-api/page'
import {Action, type Method, type Reply, SHORT_MAX} from './rpc.js'
import {invalidateQuery, readQueryCache, refetchQuery} from './query-adapter.js'
import {
  goBack,
  invalidateRouter,
  invalidateRouterMatch,
  navigateTo,
  readDataEntries,
  readDetect,
  readLoaderData,
  readRouterState,
  readRouteTree,
} from './router-adapter.js'

const REPLY_CODES: Record<string, string> = {
  [tanstackErrors.PAGE_PENDING.code]: 'page_pending',
  [tanstackErrors.PAGE_DISABLED.code]: 'page_disabled',
  [tanstackErrors.PAGE_FAILED.code]: 'page_failed',
  [tanstackErrors.ROUTER_NOT_FOUND.code]: 'router_not_found',
  [tanstackErrors.QUERY_CLIENT_NOT_FOUND.code]: 'query_client_not_found',
}

const JsonObject = z.record(z.string(), z.json())

const RESULT_MAX = 512_000

type ActionMap = {[Entry in Action as Entry['type']]: Entry}

type Handlers = {
  [Type in keyof ActionMap]: (tree: ReactTree, action: ActionMap[Type], ring: ErrorRing) => unknown
}

const handlers: Handlers = {
  detect: (tree) => readDetect(tree),
  router_state: (tree) => readRouterState(tree),
  route_tree: (tree) => readRouteTree(tree),
  data_entries: (tree) => readDataEntries(tree),
  loader_data: (tree, action) => readLoaderData(tree, action.routeId),
  data_invalidate: (tree, action) => invalidateRouterMatch(tree, action.routeId),
  errors_snapshot: (_tree, _action, ring) => ring.read(RESULT_MAX),
  query_cache: (tree) => readQueryCache(tree),
  query_invalidate: (tree, action) => invalidateQuery(tree, action.key),
  query_refetch: (tree, action) => refetchQuery(tree, action.key),
  navigate: (tree, action) => navigateTo(tree, action),
  router_invalidate: (tree) => invalidateRouter(tree),
  back: (tree) => goBack(tree),
}

function perform<Type extends keyof ActionMap>(tree: ReactTree, type: Type, action: ActionMap[Type], ring: ErrorRing) {
  return handlers[type](tree, action, ring)
}

function invalidAction(cause: unknown) {
  return tanstackErrors.INVALID_ACTION({
    detail: errorMessage(cause),
    ...causeFrom(cause),
  })
}

function requireTree(live: Live<ReactTree>): ReactTree {
  if (live.status === 'active') return live.value
  if (live.status === 'pending') throw tanstackErrors.PAGE_PENDING()
  if (live.reason === 'disabled') throw tanstackErrors.PAGE_DISABLED()
  throw tanstackErrors.PAGE_FAILED()
}

function readAction(name: Method, input: unknown): Action {
  try {
    return Action.parse({...JsonObject.parse(input), type: name})
  } catch (cause) {
    throw invalidAction(cause)
  }
}

function readJson(result: unknown) {
  try {
    return z.json().parse(result)
  } catch (cause) {
    throw invalidAction(cause)
  }
}

function failure(code: string, message: string): Reply {
  return {type: 'failure', code, message: message.slice(0, SHORT_MAX)}
}

function errorReply(error: EvlogError): Reply {
  const message = error.fix ? `${error.message} ${error.fix}` : error.message
  return failure(REPLY_CODES[error.code ?? ''] ?? 'handler_error', message)
}

async function run(name: Method, input: unknown, live: Live<ReactTree>, ring: ErrorRing): Promise<Reply> {
  const tree = requireTree(live)
  const action = readAction(name, input)
  const result = await perform(tree, action.type, action, ring)
  const value = readJson(result)
  if ((JSON.stringify(value) ?? '').length > RESULT_MAX) throw tanstackErrors.RESULT_TOO_LARGE()
  return {type: 'success', value}
}

export async function execute(name: Method, input: unknown, live: Live<ReactTree>, ring: ErrorRing): Promise<Reply> {
  try {
    return await run(name, input, live, ring)
  } catch (cause) {
    if (EvlogError.isEvlogError(cause)) return errorReply(cause)
    return failure('handler_error', errorMessage(cause))
  }
}
import {errorMessage} from '@conciv/errors'
