import {Effect} from 'effect'
import {findTab} from '../measure/browser-measurer.js'
import {type PageRef, PageRefSchema} from './schemas.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import type {BrowserTabDomain} from '@conciv/backend-plugin-api/effect/plugin'

export type OpenTabs = Pick<BrowserTabDomain, 'byId'>

export type OpenTabId = Parameters<OpenTabs['byId']>[0]

const readRoute = (url: string): string => URL.parse(url)?.pathname ?? url

const sameRoute = (one: string, other: string): boolean => one === other || `${one}/` === other || one === `${other}/`

const onTheRouteItNames = (input: {
  readonly page: PageRef
  readonly tabs: OpenTabs
}): Effect.Effect<PageRef, DesignError> =>
  Effect.gen(function* onTheRoute() {
    const tab = yield* findTab({browserTabs: input.tabs}, input.page).pipe(Effect.orElseSucceed(() => null))
    if (tab === null) return input.page
    const rendered = readRoute(tab.url)
    if (sameRoute(rendered, input.page.route)) return input.page
    return yield* Effect.fail(designErrors.ROUTE_UNRENDERED({tab: input.page.tab, named: input.page.route, rendered}))
  })

export const readPageRef = (input: {
  readonly page: PageRef | null
  readonly tabId: OpenTabId | null
  readonly tabs: OpenTabs
}): Effect.Effect<PageRef, DesignError> => {
  if (input.page !== null) return onTheRouteItNames({page: input.page, tabs: input.tabs})
  const {tabId} = input
  if (tabId === null) return Effect.fail(designErrors.PAGE_GONE({page: 'the call named no page and came from no tab'}))
  return input.tabs.byId(tabId).pipe(
    Effect.map((tab) => PageRefSchema.parse({tab: tab.id, route: readRoute(tab.url)})),
    Effect.mapError(() => designErrors.PAGE_GONE({page: tabId})),
  )
}
