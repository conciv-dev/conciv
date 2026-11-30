import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Slot} from './slots.js'

const SPEC_FILE = 'variant.napl'

export type SpecTurn = {
  slot: Slot
  before: string | undefined
  after: string | undefined
}

export type VariantSpecs = {turns: SpecTurn[]; final: string | undefined; anyKept: boolean}

function turnDirectory(runDir: string, pin: string, variantId: string, turnIndex: number): string {
  return join(runDir, pin, variantId, `turn-${String(turnIndex).padStart(2, '0')}`)
}

function readSnapshot(runDir: string, pin: string, variantId: string, turnIndex: number): string | undefined {
  const path = join(turnDirectory(runDir, pin, variantId, turnIndex), SPEC_FILE)
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined
}

type Cursor = {text: string | undefined; anyKept: boolean}

function advance(cursor: Cursor, slot: Slot, after: string | undefined): Cursor {
  if (slot.state === 'missing') return {text: undefined, anyKept: cursor.anyKept}
  if (slot.turn?.kept !== true) return cursor
  return {text: after, anyKept: true}
}

export function followSpecs(runDir: string, pin: string, slots: readonly Slot[]): VariantSpecs {
  const ordered = slots.toSorted((a, b) => a.turnIndex - b.turnIndex)
  const first = ordered[0]
  const initial = first === undefined ? undefined : readSnapshot(runDir, pin, first.variantId, 0)
  const turns: SpecTurn[] = []
  let cursor: Cursor = {text: initial ?? '', anyKept: false}
  for (const slot of ordered) {
    const after = slot.state === 'recorded' ? readSnapshot(runDir, pin, slot.variantId, slot.turnIndex) : undefined
    turns.push({slot, before: cursor.text, after})
    cursor = advance(cursor, slot, after)
  }
  return {turns, final: cursor.text, anyKept: cursor.anyKept}
}

function longestCommon(a: readonly string[], b: readonly string[]): number[][] {
  const table = Array.from({length: a.length + 1}, () => Array.from({length: b.length + 1}, () => 0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const row = table[i] ?? []
      const below = table[i + 1] ?? []
      row[j] = a[i] === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  return table
}

export type ChangedLines = {removed: string[]; added: string[]}

export function changedLines(before: string, after: string): ChangedLines {
  const a = before.split('\n')
  const b = after.split('\n')
  const table = longestCommon(a, b)
  const removed: string[] = []
  const added: string[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    const here = table[i]?.[j] ?? 0
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++
      j++
    } else if (i < a.length && (j >= b.length || (table[i + 1]?.[j] ?? 0) >= here)) {
      removed.push(a[i] ?? '')
      i++
    } else {
      added.push(b[j] ?? '')
      j++
    }
  }
  return {removed, added}
}
