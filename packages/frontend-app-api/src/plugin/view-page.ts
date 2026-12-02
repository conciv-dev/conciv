import type {ViewPage, ViewPageOptions, ViewPageParams} from '@conciv/frontend-plugin-api'
import {z} from 'zod'
import {widgetPluginErrors} from '@conciv/errors'

const RESERVED_SEGMENTS: readonly string[] = ['options']

const PageParamsSchema = z.record(z.string(), z.string())

const PageOptionsSchema = z
  .object({replace: z.boolean().optional(), search: z.enum(['keep', 'clear']).optional()})
  .optional()
  .catch(undefined)

export type ViewPageAddress = {readonly page?: string | undefined; readonly param?: string | undefined}

export type ViewPageHost = {
  readonly current: () => ViewPageAddress | undefined
  readonly show: (address: ViewPageAddress, options: ViewPageOptions | undefined) => void
}

function readPage(page: string) {
  const [segment = page, param] = page.split('/$')

  return {segment, param}
}

function isPageParams<P extends string>(
  page: P,
  params: Readonly<Record<string, string>>,
): params is ViewPageParams<P> {
  const {param} = readPage(page)

  return param === undefined || Object.hasOwn(params, param)
}

export function listPages<P extends string>(pages: () => readonly P[]): readonly P[] {
  return pages().filter((page) => !RESERVED_SEGMENTS.includes(readPage(page).segment))
}

export function findPage<P extends string>(listed: readonly P[], address: ViewPageAddress | undefined): P | undefined {
  if (address?.page === undefined) return undefined

  return listed.find((page) => {
    const {segment, param} = readPage(page)

    return segment === address.page && (param === undefined) === (address.param === undefined)
  })
}

export function firstPage<P extends string>(listed: readonly P[]): P | undefined {
  return listed.find((page) => readPage(page).param === undefined)
}

export function createViewPage<P extends string>(
  view: string,
  pages: () => readonly P[],
  host: ViewPageHost,
): ViewPage<P> {
  const shown = () => {
    const listed = listPages(pages)

    return findPage(listed, host.current()) ?? firstPage(listed)
  }

  return {
    value: shown,
    params: (page) => {
      if (shown() !== page) return undefined
      const {param} = readPage(page)
      const value = host.current()?.param
      const params = param === undefined || value === undefined ? {} : {[param]: value}

      return isPageParams(page, params) ? params : undefined
    },
    set: (page, ...rest: readonly unknown[]) => {
      const {segment, param} = readPage(page)
      const value = param === undefined ? undefined : PageParamsSchema.safeParse(rest[0]).data?.[param]

      if (RESERVED_SEGMENTS.includes(segment)) throw widgetPluginErrors.PAGE_RESERVED({view, page})
      if (value !== undefined && RESERVED_SEGMENTS.includes(value)) {
        throw widgetPluginErrors.PAGE_RESERVED({view, page: value})
      }
      host.show({page: segment, param: value}, PageOptionsSchema.parse(rest[param === undefined ? 0 : 1]))
    },
  }
}
