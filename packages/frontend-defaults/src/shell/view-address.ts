import {z} from 'zod'
import {omit} from 'es-toolkit'
import {readStorage, writeStorage} from '@conciv/ui-kit-system'
import type {ViewPageAddress} from '@internal/frontend-app-api/plugin/view-page'
import {panelSessionSearchSchema, sessionPickerSearchSchema} from '../lib/session-search-schemas.js'

type Search = Readonly<Record<string, unknown>>

const ViewAddressSchema = z.object({
  page: z.string().optional(),
  param: z.string().optional(),
  search: z.record(z.string(), z.unknown()),
})

type ViewAddress = z.infer<typeof ViewAddressSchema>

export const APP_SEARCH_KEYS = [
  ...Object.keys(sessionPickerSearchSchema.shape),
  ...Object.keys(panelSessionSearchSchema.shape),
]

const addressKey = (sessionId: string, view: string) => `conciv:view-address:${sessionId}:${view}`

export function readViewAddress(sessionId: string, view: string): ViewAddress | undefined {
  return readStorage(addressKey(sessionId, view), (raw) => ViewAddressSchema.safeParse(JSON.parse(raw)).data, undefined)
}

export function writeViewAddress(sessionId: string, view: string, address: ViewPageAddress, search: Search): void {
  writeStorage(
    addressKey(sessionId, view),
    {page: address.page, param: address.param, search: omit(search, APP_SEARCH_KEYS)},
    JSON.stringify,
  )
}
