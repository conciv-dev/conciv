import type {HistoryCommand} from '@conciv/protocol/schema/browser-tab'
import {MAX_ENTRIES, freshState, renumbered, type Stack, type StackEntry} from './stack.js'

type EntryCommand = Extract<HistoryCommand, {type: 'entry'}>

type LoggedEntry = Pick<EntryCommand, 'href' | 'state'>

type Log = {readonly entries: readonly LoggedEntry[]; readonly index: number}

function sameEntry(left: StackEntry | undefined, right: StackEntry | undefined): boolean {
  if (left === undefined || right === undefined || right.state.key === undefined) return false
  return left.href === right.href && left.state.key === right.state.key
}

function entryCommand(entry: StackEntry, index: number): HistoryCommand {
  const {__TSR_index: _position, ...state} = entry.state
  return {type: 'entry', index, href: entry.href, state}
}

export function commandsBetween(base: Stack, next: Stack): HistoryCommand[] {
  const dropped = Math.max(
    base.entries.findIndex((entry) => sameEntry(entry, next.entries[0])),
    0,
  )
  const remaining = base.entries.slice(dropped)
  const mismatch = next.entries.findIndex((entry, position) => !sameEntry(remaining[position], entry))
  const shared = mismatch === -1 ? next.entries.length : mismatch
  const drop: HistoryCommand[] = dropped > 0 ? [{type: 'drop', count: dropped}] : []
  const prune: HistoryCommand[] = remaining.length > shared ? [{type: 'prune', from: shared}] : []
  return [
    ...drop,
    ...prune,
    ...next.entries.slice(shared).map((entry, offset) => entryCommand(entry, shared + offset)),
    {type: 'index', index: next.index},
  ]
}

export function snapshotCommands(stack: Stack): HistoryCommand[] {
  return [...stack.entries.map(entryCommand), {type: 'index', index: stack.index}]
}

function applied(log: Log, command: HistoryCommand): Log {
  if (command.type === 'entry') {
    if (command.index > log.entries.length) return log
    const entries = [...log.entries]
    entries[command.index] = {href: command.href, state: command.state}
    return {entries, index: log.index}
  }
  if (command.type === 'index') {
    if (command.index >= log.entries.length) return log
    return {entries: log.entries, index: command.index}
  }
  if (command.type === 'prune') return {entries: log.entries.slice(0, command.from), index: log.index}
  return {entries: log.entries.slice(command.count), index: Math.max(log.index - command.count, 0)}
}

function restored(entry: LoggedEntry): StackEntry {
  if (entry.state.key === undefined) return {href: entry.href, state: {...entry.state, ...freshState(0)}}
  return {href: entry.href, state: {...entry.state, __TSR_index: 0}}
}

export function replay(commands: readonly HistoryCommand[]): Stack | undefined {
  const log = commands.reduce(applied, {entries: [], index: 0})
  const excess = Math.max(log.entries.length - MAX_ENTRIES, 0)
  const entries = renumbered(log.entries.slice(excess).map(restored))
  if (entries.length === 0) return undefined
  return {entries, index: Math.min(Math.max(log.index - excess, 0), entries.length - 1)}
}
