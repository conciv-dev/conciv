import type {HistoryCommand, WidgetHistoryAppend, WidgetHistoryRead} from '@conciv/protocol/schema/browser-tab'
import type {FakeEngineHandlers} from './fake-types.js'

type Row = {commands: HistoryCommand[]; writer: string}

const COMMANDS_PER_TAB = 1000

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
        return {commands: [...own.commands]}
      }
      const inherited = ancestorTabs(tab)
        .map((ancestor) => rows.get(rowKey(widget, ancestor)))
        .find((row) => row !== undefined)
      const commands = [...(inherited?.commands ?? [])]
      rows.set(rowKey(widget, tab), {commands, writer})
      return {commands: [...commands]}
    },
    append: ({widget, tab, writer, commands, truncate}: WidgetHistoryAppend) => {
      const row = rows.get(rowKey(widget, tab))
      if (row === undefined) return 'gone'
      if (row.writer !== writer) return 'taken'
      const kept = truncate ? [] : row.commands
      if (kept.length + commands.length > COMMANDS_PER_TAB) return 'full'
      row.commands = [...kept, ...commands]
      return 'written'
    },
  }
}
