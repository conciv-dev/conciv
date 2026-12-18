import {z} from 'zod'
import * as Rpc from '@conciv/protocol/schema/rpc'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'

const Side = z.int().min(200).max(4000)

export const SizeSchema = z.object({width: Side, height: Side})

export const ViewportStateSchema = z.object({
  tabId: BrowserTabId,
  size: SizeSchema.nullable(),
  presetId: z.string().nullable(),
})

export type Size = z.infer<typeof SizeSchema>

export type ViewportState = z.infer<typeof ViewportStateSchema>

export const Viewport = Rpc.define({
  id: 'viewport',
  methods: {
    get: {input: z.object({sessionId: SessionId, tabId: BrowserTabId}), output: ViewportStateSchema},
    set: {
      input: z.object({sessionId: SessionId, tabId: BrowserTabId, size: SizeSchema.nullable()}),
      output: ViewportStateSchema,
    },
  },
  events: {changed: {schema: ViewportStateSchema}},
})
