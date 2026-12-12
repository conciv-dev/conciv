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

export const PageOpener = z.enum(['user', 'agent'])
export type PageOpener = z.infer<typeof PageOpener>

export const BrowserTab = z.object({
  id: BrowserTabId,
  url: z.string().max(16_384),
  title: z.string().max(2_048),
  focused: z.boolean(),
  visible: z.boolean(),
  opener: PageOpener,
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

const TabProject = z.object({
  tab: BrowserTabId,
  project: z.string().optional(),
  branch: z.string().optional(),
  root: z.string(),
})

const TabPage = z.object({href: z.string(), pageTitle: z.string(), opener: PageOpener})

const TabSession = z.object({
  session: SessionId,
  sessionTitle: z.string(),
  lastActive: z.string(),
  running: z.boolean(),
  harness: z.string(),
  instructions: z.string().optional(),
})

export const TabRow = z.discriminatedUnion('state', [
  TabProject.extend(TabPage.shape).extend({
    state: z.literal('unauthorized'),
    lastActive: z.string(),
    authorize: z.string(),
  }),
  TabProject.extend(TabPage.shape)
    .extend(TabSession.shape)
    .extend({state: z.enum(['visible', 'hidden'])}),
  TabProject.extend(TabSession.shape).extend({state: z.literal('closed'), closedAt: z.string()}),
])
export type TabRow = z.infer<typeof TabRow>

export const TabSignIn = z.union([
  z.object({link: z.string(), expiresAt: z.string(), next: z.string()}),
  z.object({next: z.string()}),
])
export type TabSignIn = z.infer<typeof TabSignIn>

export const TabListing = z.object({tabs: z.array(TabRow), signIn: TabSignIn.optional()})
export type TabListing = z.infer<typeof TabListing>
