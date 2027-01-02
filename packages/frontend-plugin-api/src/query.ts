import {usePlugin} from './solid.js'
import type {Accessor} from 'solid-js'
import type {CollectionConfig} from '@tanstack/db'
import {
  type QueryCollectionConfig,
  queryCollectionOptions,
  type QueryCollectionUtils,
} from '@tanstack/query-db-collection'
import {
  type ConcivClient,
  type QueryUtils as EngineUtils,
  makeQueryUtils,
  type PluginQueryKey,
  pluginQueryKey,
} from '@conciv/client'
import {
  type QueryClient as Cache,
  useInfiniteQuery as infinite,
  useMutation as mutate,
  useQuery as observe,
} from '@conciv/client/solid'
import type {
  DataTag,
  EnsureQueryDataOptions,
  FetchQueryOptions,
  InfiniteData,
  InfiniteQueryOptions,
  MutationOptions,
  QueryFilters,
  QueryFunctionContext,
  QueryKey,
  UndefinedInitialDataOptions,
  UseInfiniteQueryResult,
  UseMutationResult,
  UseQueryResult,
} from '@tanstack/solid-query'

type Options<T, E, Data, K extends QueryKey> = ReturnType<UndefinedInitialDataOptions<T, E, Data, K>> & {
  queryKey: PluginQueryKey
}
type LocalOptions<T, E, Data> = Omit<Options<T, E, Data, PluginQueryKey>, 'queryKey' | 'queryFn'> & {
  queryFn: (context: Omit<QueryFunctionContext<PluginQueryKey>, 'client'>) => T | Promise<T>
  input?: unknown
  queryKey?: never
}

type Filter = QueryFilters<PluginQueryKey>
type CollectionOptions<Row extends object, Id extends string | number> = Omit<
  QueryCollectionConfig<
    Row,
    (context: QueryFunctionContext<PluginQueryKey>) => Promise<Row[]>,
    unknown,
    PluginQueryKey,
    Id
  >,
  'queryClient' | 'queryKey'
> & {queryKey: PluginQueryKey; schema?: never}

export interface QueryClient {
  fetchQuery<T, E, K extends PluginQueryKey>(options: FetchQueryOptions<T, E, T, K>): Promise<T>
  ensureQueryData<T, E, K extends PluginQueryKey>(options: EnsureQueryDataOptions<T, E, T, K>): Promise<T>
  invalidateQueries(filters?: Filter): Promise<void>
  refetchQueries(filters?: Filter): Promise<void>
  cancelQueries(filters?: Filter): Promise<void>
  removeQueries(filters?: Filter): void
  collectionOptions<Row extends object, Id extends string | number>(
    options: CollectionOptions<Row, Id>,
  ): CollectionConfig<Row, Id, never, QueryCollectionUtils<Row, Id>> & {
    utils: QueryCollectionUtils<Row, Id>
    schema?: never
  }
}

const cache = Symbol('plugin cache')

export interface QueryUtils {
  readonly client: ConcivClient
  read<T extends {queryKey: DataTag<QueryKey, unknown, unknown>}>(
    options: (utils: EngineUtils) => T,
  ): T & {queryKey: PluginQueryKey}
  write<T extends {mutationKey?: QueryKey}>(
    select: (utils: EngineUtils) => {mutationOptions(): T},
  ): T & {mutationKey: PluginQueryKey}
  key<Args extends unknown[]>(
    select: (utils: EngineUtils) => {key(...args: Args): QueryKey},
    ...args: Args
  ): PluginQueryKey
}

export interface PluginQuery {
  utils(client: ConcivClient): QueryUtils
  <T, E = Error, Data = T>(name: string, options: LocalOptions<T, E, Data>): Options<T, E, Data, PluginQueryKey>
  key(name: string, input?: unknown): PluginQueryKey
  readonly client: QueryClient
  readonly [cache]: Cache
}

export function createPluginQuery(pluginId: string, client: Cache): PluginQuery {
  const target = {pluginId}
  const key = (name: string, input?: unknown): PluginQueryKey =>
    input === undefined ? pluginQueryKey(target, name) : pluginQueryKey(target, name, input)

  function query<T, E, Data>(name: string, options: LocalOptions<T, E, Data>) {
    const {input, ...rest} = options
    return {...rest, queryKey: key(name, input)}
  }

  const scoped: QueryClient = {
    fetchQuery: (options) => client.fetchQuery(options),
    ensureQueryData: (options) => client.ensureQueryData(options),
    invalidateQueries: (filters) => client.invalidateQueries(filters),
    refetchQueries: (filters) => client.refetchQueries(filters),
    cancelQueries: (filters) => client.cancelQueries(filters),
    removeQueries: (filters) => client.removeQueries(filters),
    collectionOptions: (options) => queryCollectionOptions({...options, queryClient: client}),
  }

  function utils(source: ConcivClient): QueryUtils {
    const engine = makeQueryUtils(source)
    return {
      client: source,
      read(select) {
        const options = select(engine)
        return {...options, queryKey: key('engine', options.queryKey)}
      },
      write(select) {
        const options = select(engine).mutationOptions()
        return {...options, mutationKey: key('engine', options.mutationKey)}
      },
      key: (select, ...args) => key('engine', select(engine).key(...args)),
    }
  }

  return Object.assign(query, {key, utils, client: scoped, [cache]: client})
}

export function useQueryClient(): QueryClient {
  return usePlugin().query.client
}

export function queryOptions<T, E = Error, Data = T, K extends QueryKey = PluginQueryKey>(
  options: Options<T, E, Data, K>,
): Options<T, E, Data, K> {
  return options
}

export function useQuery<T, E = Error, Data = T, K extends QueryKey = PluginQueryKey>(
  options: Accessor<Options<T, E, Data, K>>,
): UseQueryResult<Data, E> {
  const client = usePlugin().query[cache]
  return observe<T, E, Data, K>(options, () => client)
}

export function useInfiniteQuery<
  T,
  E = Error,
  Data = InfiniteData<T>,
  K extends QueryKey = PluginQueryKey,
  Page = unknown,
>(
  options: Accessor<
    Omit<InfiniteQueryOptions<T, E, Data, K, Page>, 'queryKey'> & {queryKey: PluginQueryKey & NoInfer<K>}
  >,
): UseInfiniteQueryResult<Data, E> {
  const client = usePlugin().query[cache]
  return infinite<T, E, Data, K, Page>(options, () => client)
}

export function useMutation<T, E = Error, Variables = void, Result = unknown>(
  options: Accessor<MutationOptions<T, E, Variables, Result> & {mutationKey: PluginQueryKey}>,
): UseMutationResult<T, E, Variables, Result> {
  const client = usePlugin().query[cache]
  return mutate(options, () => client)
}
