import {Schema} from 'effect'
import {BrowserTabId} from '@conciv/types/chat-types'
import {optional} from '../schema.js'
import * as EventDefinition from './event.js'
import {SessionId} from './session-id.js'

function isBrowserTabId(value: string): value is BrowserTabId {
  return BrowserTabId.safeParse(value).success
}

const TabId = Schema.String.pipe(Schema.refine(isBrowserTabId))

const BrowserTab = Schema.Struct({
  id: TabId,
  url: Schema.String,
  title: Schema.String,
  focused: Schema.Boolean,
  visible: Schema.Boolean,
})

const Ref = {
  sessionID: SessionId.pipe(optional),
  tabId: TabId,
}

const options = {
  durable: {
    aggregate: 'tabId',
    version: 2,
  },
} as const

export const Opened = EventDefinition.durable({
  type: 'tab.opened',
  ...options,
  schema: {...Ref, connectionId: Schema.String, tab: BrowserTab},
})
export type Opened = typeof Opened.Type

export const Updated = EventDefinition.durable({
  type: 'tab.updated',
  ...options,
  schema: {...Ref, tab: BrowserTab},
})
export type Updated = typeof Updated.Type

export const Closed = EventDefinition.durable({
  type: 'tab.closed',
  ...options,
  schema: {...Ref, connectionId: Schema.String},
})
export type Closed = typeof Closed.Type

export const Definitions = EventDefinition.inventory(Opened, Updated, Closed)
