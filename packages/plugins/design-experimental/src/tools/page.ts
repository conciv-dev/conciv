import type {BrowserTabDomain} from '@conciv/backend-plugin-api/effect/plugin'
import {Effect} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {PageRefSchema, type PageRef} from './schemas.js'

export type OpenTabs = Pick<BrowserTabDomain, 'byId'>

export type OpenTabId = Parameters<OpenTabs['byId']>[0]

const readRoute = (url: string): string => URL.parse(url)?.pathname ?? url

export const readPageRef = (input: {
  readonly page: PageRef | null
  readonly tabId: OpenTabId | null
  readonly tabs: OpenTabs
}): Effect.Effect<PageRef, DesignError> => {
  if (input.page !== null) return Effect.succeed(input.page)
  const {tabId} = input
  if (tabId === null) return Effect.fail(designErrors.PAGE_GONE({page: 'the call named no page and came from no tab'}))
  return input.tabs.byId(tabId).pipe(
    Effect.map((tab) => PageRefSchema.parse({tab: tab.id, route: readRoute(tab.url)})),
    Effect.mapError(() => designErrors.PAGE_GONE({page: tabId})),
  )
}
