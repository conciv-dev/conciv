import type {ParsedHistoryState} from '@tanstack/history'

export const MAX_ENTRIES = 100

export type StackEntry = {readonly href: string; readonly state: ParsedHistoryState}

export type Stack = {readonly entries: readonly StackEntry[]; readonly index: number}

export type StackEvent =
  | {readonly type: 'push'; readonly href: string; readonly state: ParsedHistoryState}
  | {readonly type: 'replace'; readonly href: string; readonly state: ParsedHistoryState}
  | {readonly type: 'go'; readonly delta: number}

export function freshState(position: number): ParsedHistoryState {
  return {key: crypto.randomUUID().slice(0, 8), __TSR_index: position}
}

export function emptyStack(): Stack {
  return {entries: [{href: '/', state: freshState(0)}], index: 0}
}

export function renumbered(entries: readonly StackEntry[]): StackEntry[] {
  return entries.map((entry, position) => ({href: entry.href, state: {...entry.state, __TSR_index: position}}))
}

export function step(stack: Stack, event: StackEvent): Stack {
  if (event.type === 'push') {
    const kept = [...stack.entries.slice(0, stack.index + 1), {href: event.href, state: event.state}].slice(
      -MAX_ENTRIES,
    )
    return {entries: renumbered(kept), index: kept.length - 1}
  }
  if (event.type === 'replace') {
    const entries = stack.entries.map((entry, position) =>
      position === stack.index ? {href: event.href, state: event.state} : entry,
    )
    return {entries, index: stack.index}
  }
  return {entries: stack.entries, index: Math.min(Math.max(stack.index + event.delta, 0), stack.entries.length - 1)}
}
