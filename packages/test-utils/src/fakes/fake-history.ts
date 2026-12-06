import type {WidgetHistoryRead, WidgetHistoryWrite} from '@conciv/protocol/schema/browser-tab'
import type {FakeEngineHandlers} from './fake-types.js'

type Row = {value: string; writer: string}

const EMPTY_HISTORY = JSON.stringify({entries: [{href: '/'}], index: 0})

function ancestorTabs(tab: string): string[] {
  const segments = tab.split('.')
  return segments.slice(1).map((_, depth) => segments.slice(0, segments.length - 1 - depth).join('.'))
}

export function createHistory(): NonNullable<FakeEngineHandlers['history']> {
  const rows = new Map<string, Row>()
  const rowKey = (widget: string, tab: string) => `${widget}\u0000${tab}`
  return {
    read: ({widget, tab, writer}: WidgetHistoryRead) => {
      const own = rows.get(rowKey(widget, tab))
      if (own !== undefined) {
        own.writer = writer
        return {value: own.value, created: false}
      }
      const inherited = ancestorTabs(tab)
        .map((ancestor) => rows.get(rowKey(widget, ancestor)))
        .find((row) => row !== undefined)?.value
      const value = inherited ?? EMPTY_HISTORY
      rows.set(rowKey(widget, tab), {value, writer})
      return {value, created: inherited === undefined}
    },
    write: ({widget, tab, writer, value}: WidgetHistoryWrite) => {
      const row = rows.get(rowKey(widget, tab))
      if (row !== undefined && row.writer !== writer) return {applied: false}
      rows.set(rowKey(widget, tab), {value, writer})
      return {applied: true}
    },
  }
}
