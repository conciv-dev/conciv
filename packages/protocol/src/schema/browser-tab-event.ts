import {Schema} from 'effect'
import {isBrowserTabId} from '@conciv/types/chat-types'
import * as EventDefinition from './event.js'

const TabId = Schema.String.pipe(Schema.refine(isBrowserTabId))

const BrowserTab = Schema.Struct({
  id: TabId,
  url: Schema.String,
  title: Schema.String,
  focused: Schema.Boolean,
  visible: Schema.Boolean,
})

const Ref = {
  tabId: TabId,
}

const options = {
  durable: {
    aggregate: 'tabId',
    version: 4,
  },
} as const

export const Opened = EventDefinition.durable({
  type: 'tab.opened',
  ...options,
  schema: {...Ref, tab: BrowserTab},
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
  schema: Ref,
})
export type Closed = typeof Closed.Type

export const Definitions = EventDefinition.inventory(Opened, Updated, Closed)
