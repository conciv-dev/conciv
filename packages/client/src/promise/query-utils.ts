import {minDelay} from './min-delay.js'
import type {AnyNestedClient} from '@orpc/client'
import type {EngineClient} from './engine-client.js'
import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'
import {createTanstackQueryUtils, type RouterUtils} from '@orpc/tanstack-query'

export type QueryUtilsOptions = {readonly minDelay?: MinDelayTiming}

export function makeRouterUtils<Router extends AnyNestedClient>(
  client: Router,
  options: QueryUtilsOptions = {},
): RouterUtils<Router> {
  const timing = options.minDelay ?? MIN_DELAY
  return createTanstackQueryUtils(client, {
    queryInterceptors: [
      ({fnContext, next}) =>
        fnContext.client.getQueryData(fnContext.queryKey) === undefined ? minDelay(next(), timing) : next(),
    ],
    mutationInterceptors: [({next}) => minDelay(next(), timing)],
  })
}

export function makeQueryUtils(
  client: Omit<EngineClient, 'event'>,
  options: QueryUtilsOptions = {},
): RouterUtils<Omit<EngineClient, 'event'>> {
  return makeRouterUtils(client, options)
}

export type QueryUtils = ReturnType<typeof makeQueryUtils>
