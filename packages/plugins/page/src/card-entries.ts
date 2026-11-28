import {lazy} from 'solid-js'
import type {ToolComponent} from '@conciv/frontend-plugin-api'
import type {GroupEntry} from '@conciv/ui-kit-chat'
import {PAGE_SESSION_GROUP_KEY} from './page-session.js'
import {PAGE_TOOL_PREFIX} from './rpc.js'

type Cards = typeof import('./cards.js')

type CardName =
  | 'ReadValueCard'
  | 'ConsoleCard'
  | 'ReadBulkCard'
  | 'ReactCard'
  | 'EffectCard'
  | 'ActCard'
  | 'EditLiveCard'

function lazyCard(name: CardName): ToolComponent {
  return lazy(() => import('./cards.js').then((cards: Cards) => ({default: cards[name]})))
}

function pageNames(verbs: string[]): string[] {
  return verbs.map((verb) => `${PAGE_TOOL_PREFIX}${verb}`)
}

export const pageSessionEntry: GroupEntry = {
  key: PAGE_SESSION_GROUP_KEY,
  render: lazy(() => import('./session-card.js').then((card) => ({default: card.PageSessionCard}))),
}

export const PageFailedTool: ToolComponent = lazy(() =>
  import('./shared.js').then((shared) => ({default: shared.PageFailedTool})),
)

export const GrabNoteCard = lazy(() => import('./grab-card.js').then((card) => ({default: card.GrabNoteCard})))

export const pageCardTools: ReadonlyArray<{name: CardName; tools: string[]}> = [
  {
    name: 'ReadValueCard',
    tools: pageNames(['route', 'exists', 'screenshot', 'hmr', 'text', 'value', 'attr']),
  },
  {name: 'ConsoleCard', tools: pageNames(['console'])},
  {name: 'ReadBulkCard', tools: pageNames(['dom', 'query', 'snapshot'])},
  {
    name: 'ReactCard',
    tools: pageNames(['locate', 'inspect', 'override', 'tree', 'find', 'track']),
  },
  {name: 'EffectCard', tools: pageNames(['effect'])},
  {
    name: 'ActCard',
    tools: pageNames([
      'wait',
      'reload',
      'click',
      'hover',
      'scroll',
      'submit',
      'fill',
      'select',
      'check',
      'uncheck',
      'press',
      'queue',
    ]),
  },
  {
    name: 'EditLiveCard',
    tools: pageNames([
      'setattr',
      'removeattr',
      'addclass',
      'removeclass',
      'setstyle',
      'settext',
      'sethtml',
      'remove',
      'insert',
      'css',
      'eval',
    ]),
  },
]

export const pageToolCards: ReadonlyArray<{card: ToolComponent; tools: string[]}> = pageCardTools.map((entry) => ({
  card: lazyCard(entry.name),
  tools: entry.tools,
}))
