import {freshState, type StackEvent} from '../../src/stack.js'

export const push = (href: string): StackEvent => ({type: 'push', href, state: freshState(0)})

export const go = (delta: number): StackEvent => ({type: 'go', delta})

export const replace = (href: string): StackEvent => ({type: 'replace', href, state: freshState(1)})

export const storedEntries = (count: number, index: number): string =>
  JSON.stringify({entries: Array.from({length: count}, (_, position) => ({href: `/s/${position}`})), index})
