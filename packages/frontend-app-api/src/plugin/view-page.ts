import type {ViewPage, ViewPageOptions} from '@conciv/frontend-plugin-api'
import {widgetPluginErrors} from '@conciv/errors'

const RESERVED_PAGES: readonly string[] = ['options']

export type ViewPageHost = {
  readonly current: () => string | undefined
  readonly show: (page: string, options: ViewPageOptions | undefined) => void
}

export function listPages<P extends string>(pages: () => readonly P[]): readonly P[] {
  return pages().filter((page) => !RESERVED_PAGES.includes(page))
}

export function createViewPage<P extends string>(
  view: string,
  pages: () => readonly P[],
  host: ViewPageHost,
): ViewPage<P> {
  return {
    value: () => {
      const routed = host.current()
      const listed = listPages(pages)

      return listed.find((page) => page === routed) ?? listed[0]
    },
    set: (page, options) => {
      if (RESERVED_PAGES.includes(page)) throw widgetPluginErrors.PAGE_RESERVED({view, page})
      host.show(page, options)
    },
  }
}
