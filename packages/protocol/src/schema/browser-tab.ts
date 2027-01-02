import {z} from 'zod'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'

export const WidgetId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u)
export type WidgetId = z.infer<typeof WidgetId>

export const WIDGET_HISTORY_MAX_BYTES = 256 * 1024

const WidgetHistoryKey = z.object({widget: WidgetId, tab: BrowserTabId, writer: z.uuid()})

export const WidgetHistoryRead = WidgetHistoryKey
export type WidgetHistoryRead = z.infer<typeof WidgetHistoryRead>

const WIDGET_HISTORY_TOO_LARGE = `the history append is larger than ${WIDGET_HISTORY_MAX_BYTES} bytes`

const utf8 = new TextEncoder()

const HistoryPosition = z.number().int().min(0).max(100)

export const HistoryCommand = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('entry'),
    index: HistoryPosition,
    href: z.string().max(16_384),
    state: z.looseObject({key: z.string().optional(), __TSR_key: z.string().optional()}),
  }),
  z.object({type: z.literal('index'), index: HistoryPosition}),
  z.object({type: z.literal('prune'), from: HistoryPosition}),
  z.object({type: z.literal('drop'), count: HistoryPosition}),
])
export type HistoryCommand = z.infer<typeof HistoryCommand>

export const WidgetHistoryBatch = z.object({commands: z.array(HistoryCommand).max(200), truncate: z.boolean()})
export type WidgetHistoryBatch = z.infer<typeof WidgetHistoryBatch>

export const WidgetHistoryAppend = WidgetHistoryKey.extend(WidgetHistoryBatch.shape).refine(
  (append) => utf8.encode(JSON.stringify(append)).byteLength <= WIDGET_HISTORY_MAX_BYTES,
  {message: WIDGET_HISTORY_TOO_LARGE},
)
export type WidgetHistoryAppend = z.infer<typeof WidgetHistoryAppend>

export const WidgetHistoryLog = z.object({commands: z.array(HistoryCommand)})
export type WidgetHistoryLog = z.infer<typeof WidgetHistoryLog>

export const WidgetHistoryAppendOutcome = z.enum(['written', 'taken', 'gone', 'full'])
export type WidgetHistoryAppendOutcome = z.infer<typeof WidgetHistoryAppendOutcome>

const TAB_ID_INPUT_DESCRIPTION =
  'the browser tab to act in, as browser_tabs.list reports it; leave it out only when this call comes from a page, which is then the tab it acts in'

export const TabIdInput = BrowserTabId.describe(TAB_ID_INPUT_DESCRIPTION).optional()
export type TabIdInput = z.infer<typeof TabIdInput>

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

export const TabServer = z.object({root: z.string().max(4_096), address: z.string().max(16_384).nullable()})
export type TabServer = z.infer<typeof TabServer>

export const ListedServer = TabServer.extend({
  project: z.string().max(1_024).optional(),
  branch: z.string().max(1_024).optional(),
  pages: z.number().int().nonnegative(),
  unauthorized: z.number().int().nonnegative(),
})
export type ListedServer = z.infer<typeof ListedServer>

const ListedTabPlace = z.object({
  project: z.string().max(1_024).optional(),
  branch: z.string().max(1_024).optional(),
  root: z.string().max(4_096),
  address: z.string().max(16_384).optional(),
})

const ListedTabPage = ListedTabPlace.extend({href: z.string().max(16_384), pageTitle: z.string().max(2_048)})

export const UnauthorizedTabRow = ListedTabPage.extend({state: z.literal('unauthorized'), authorize: z.string()})
export type UnauthorizedTabRow = z.infer<typeof UnauthorizedTabRow>

export const OpenTabRow = ListedTabPage.extend({
  tab: BrowserTabId,
  state: z.enum(['visible', 'hidden']),
  instructions: z.string().optional(),
})
export type OpenTabRow = z.infer<typeof OpenTabRow>

export const SessionTabRow = ListedTabPlace.extend({
  session: SessionId,
  sessionTitle: z.string(),
  lastActive: z.string(),
  running: z.boolean(),
  harness: z.string(),
  instructions: z.string().optional(),
})
export type SessionTabRow = z.infer<typeof SessionTabRow>

export const ListedTabRow = z.union([UnauthorizedTabRow, OpenTabRow, SessionTabRow])
export type ListedTabRow = z.infer<typeof ListedTabRow>

export const ListedTabsAnswer = z.object({tabs: z.array(ListedTabRow), server: ListedServer})
export type ListedTabsAnswer = z.infer<typeof ListedTabsAnswer>

export const ListedBrowserTab = BrowserTab.extend({server: TabServer})
export type ListedBrowserTab = z.infer<typeof ListedBrowserTab>

export const BrowserTabsAnswer = BrowserTabList.extend({
  tabs: z.array(ListedBrowserTab),
  callerTabId: BrowserTabId.nullable(),
})
export type BrowserTabsAnswer = z.infer<typeof BrowserTabsAnswer>

export const BrowserTabsChange = z.object({version: z.number().int().nonnegative()})
export type BrowserTabsChange = z.infer<typeof BrowserTabsChange>

export const BrowserTabActing = z.object({sessionId: SessionId, client: z.string().nullable()})
export type BrowserTabActing = z.infer<typeof BrowserTabActing>
