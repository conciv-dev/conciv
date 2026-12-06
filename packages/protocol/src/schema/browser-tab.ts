import {z} from 'zod'
import {SessionId} from '@conciv/types/chat-types'

export const WidgetId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u)
export type WidgetId = z.infer<typeof WidgetId>

export const BrowserTabId = z.string().regex(/^tab_[a-f0-9-]{36}(\.[a-f0-9-]{36}){0,7}$/u)
export type BrowserTabId = z.infer<typeof BrowserTabId>

export const WIDGET_HISTORY_MAX_BYTES = 256 * 1024

const WidgetHistoryKey = z.object({widget: WidgetId, tab: BrowserTabId, writer: z.uuid()})

export const WidgetHistoryRead = WidgetHistoryKey
export type WidgetHistoryRead = z.infer<typeof WidgetHistoryRead>

const WIDGET_HISTORY_TOO_LARGE = `the history value is larger than ${WIDGET_HISTORY_MAX_BYTES} bytes`

const utf8 = new TextEncoder()

export const WidgetHistoryValue = z
  .string()
  .max(WIDGET_HISTORY_MAX_BYTES, {message: WIDGET_HISTORY_TOO_LARGE, abort: true})
  .refine((value) => utf8.encode(value).byteLength <= WIDGET_HISTORY_MAX_BYTES, {message: WIDGET_HISTORY_TOO_LARGE})

export const WidgetHistoryWrite = WidgetHistoryKey.extend({value: WidgetHistoryValue})
export type WidgetHistoryWrite = z.infer<typeof WidgetHistoryWrite>

export const WidgetHistoryWriteOutcome = z.enum(['written', 'taken', 'gone'])
export type WidgetHistoryWriteOutcome = z.infer<typeof WidgetHistoryWriteOutcome>

export const BrowserTab = z.object({
  id: BrowserTabId,
  url: z.string().max(16_384),
  title: z.string().max(2_048),
  focused: z.boolean(),
  visible: z.boolean(),
})
export type BrowserTab = z.infer<typeof BrowserTab>

export const BrowserTabList = z.object({tabs: z.array(BrowserTab), focusedTabId: BrowserTabId.nullable()})
export type BrowserTabList = z.infer<typeof BrowserTabList>

export const BrowserTabOpen = z.object({
  sessionId: SessionId,
  connectionId: z.string().min(1).max(256),
  tab: BrowserTab,
})
export type BrowserTabOpen = z.infer<typeof BrowserTabOpen>

export const BrowserTabsChange = z.object({version: z.number().int().nonnegative()})
export type BrowserTabsChange = z.infer<typeof BrowserTabsChange>
