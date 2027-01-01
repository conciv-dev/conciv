import type {QueryUtils} from '@conciv/frontend-plugin-api'
import type {Target, View} from './view-state.js'
import {minDelay} from '@conciv/frontend-plugin-api'
import type {InsightsClient} from './insights-data.js'
import type {InternalUi} from '@internal/frontend-app-api'

export type Host = {
  readonly current: () => string | undefined
  readonly openSession: (id: string) => void
  readonly copy: (text: string, what: string) => void
}

export type DetailsDeps = {
  readonly ui: InternalUi
  readonly utils: () => QueryUtils
  readonly rpc: InsightsClient
  readonly host: Host
  readonly view: View
}

export type Navigation = {
  readonly follow: (target: Target, list: readonly Target[]) => void
  readonly showOnly: (text: string) => void
}

export type KindProps<Kind extends Target['kind']> = {
  readonly deps: DetailsDeps
  readonly target: Extract<Target, {kind: Kind}>
  readonly focusTitle: boolean
  readonly navigation: Navigation
}

export function sessionOptions(rpc: InsightsClient, id: string) {
  const options = rpc.session.queryOptions({input: {id}})
  return {...options, queryFn: (context: {signal: AbortSignal}) => minDelay(options.queryFn(context))}
}
