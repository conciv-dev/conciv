import type {Mutation, Query, QueryClient} from '@tanstack/react-query'
import type {ReactFiber, ReactTree} from '@conciv/frontend-plugin-api/page'
import {isFunction} from 'es-toolkit'
import type {CacheEntry, CacheEntryState} from './rpc.js'
import {callFailed, errorMessage, findInFibers, isRecord} from './router-adapter.js'
import {tanstackErrors} from './errors/errors.js'

function isQueryClient(candidate: unknown): candidate is QueryClient {
  return isRecord(candidate) && isFunction(candidate.getQueryCache)
}

export function clientFromFiber(fiber: ReactFiber): QueryClient | null {
  const props: unknown = fiber.memoizedProps
  if (!isRecord(props)) return null
  if (isQueryClient(props.client)) return props.client
  if (isQueryClient(props.value)) return props.value
  return null
}

function findQueryClient(tree: ReactTree): QueryClient | null {
  return findInFibers(tree, clientFromFiber)
}

function requireQueryClient(tree: ReactTree): QueryClient {
  const client = findQueryClient(tree)
  if (!client) throw tanstackErrors.QUERY_CLIENT_NOT_FOUND()
  return client
}

async function eachQuery(queries: readonly Query[], run: (query: Query) => Promise<unknown>): Promise<void> {
  await Promise.all(
    queries.map(async (query) => {
      try {
        await run(query)
      } catch (cause) {
        throw callFailed(cause)
      }
    }),
  )
}

function queryState(query: Query): CacheEntryState {
  if (query.state.fetchStatus === 'fetching') return 'fetching'
  if (query.state.status === 'error') return 'error'
  if (query.isStale()) return 'stale'
  return 'fresh'
}

function redactedKey(tree: ReactTree, key: unknown): string {
  return JSON.stringify(tree.dehydrate(key))
}

function queryToEntry(tree: ReactTree, query: Query): CacheEntry {
  return {
    key: redactedKey(tree, query.queryKey),
    state: queryState(query),
    status: query.state.status,
    value: tree.dehydrate(query.state.data),
    updatedAt: query.state.dataUpdatedAt,
    error: errorMessage(query.state.error),
    observers: query.getObserversCount(),
  }
}

function mutationKey(tree: ReactTree, mutation: Mutation): string {
  if (mutation.options.mutationKey !== undefined) return redactedKey(tree, mutation.options.mutationKey)
  return JSON.stringify(mutation.mutationId)
}

function mutationState(mutation: Mutation): CacheEntryState {
  if (mutation.state.status === 'pending') return 'fetching'
  if (mutation.state.status === 'error') return 'error'
  return 'fresh'
}

function mutationToEntry(tree: ReactTree, mutation: Mutation): CacheEntry {
  return {
    key: mutationKey(tree, mutation),
    state: mutationState(mutation),
    status: mutation.state.status,
    value: tree.dehydrate(mutation.state.data),
    updatedAt: mutation.state.submittedAt,
    error: errorMessage(mutation.state.error),
    observers: null,
  }
}

export function readQueryCache(tree: ReactTree) {
  const client = requireQueryClient(tree)
  return {
    queries: client
      .getQueryCache()
      .getAll()
      .map((query) => queryToEntry(tree, query)),
    mutations: client
      .getMutationCache()
      .getAll()
      .map((mutation) => mutationToEntry(tree, mutation)),
  }
}

function matchingQueries(tree: ReactTree, client: QueryClient, key: string): Query[] {
  return client
    .getQueryCache()
    .getAll()
    .filter((query) => JSON.stringify(query.queryKey) === key || redactedKey(tree, query.queryKey) === key)
}

export async function invalidateQuery(tree: ReactTree, key: string) {
  const client = requireQueryClient(tree)
  await eachQuery(matchingQueries(tree, client, key), (query) =>
    client.invalidateQueries({queryKey: query.queryKey, exact: true}),
  )
  return {ok: true as const}
}

export async function refetchQuery(tree: ReactTree, key: string) {
  const client = requireQueryClient(tree)
  await eachQuery(matchingQueries(tree, client, key), (query) =>
    client.refetchQueries({queryKey: query.queryKey, exact: true}),
  )
  return {ok: true as const}
}
