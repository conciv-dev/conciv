import {expect, test} from 'vitest'
import {escapeTarget, topOpen, transitionLayers} from '../../src/layer-stack-machine.js'

test('an open mints a distinct id even for two layers in the same tick', () => {
  const one = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, {issued: 0, entries: []})
  const two = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, one)
  expect(two.entries.map((entry) => entry.id)).toEqual([1, 2])
  const removed = transitionLayers({type: 'closed', id: 2}, two)
  const remounted = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, removed)
  expect(remounted.entries.map((entry) => entry.id)).toEqual([1, 3])
})

test('escape targets the top open entry and leaves a closing one alone', () => {
  const one = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, {issued: 0, entries: []})
  const two = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, one)
  expect(escapeTarget(two)).toBe(2)
  const closing = transitionLayers({type: 'close', id: 2}, two)
  expect(escapeTarget(closing)).toBe(1)
  expect(closing.entries.map((entry) => entry.status)).toEqual(['open', 'closing'])
  const dismissed = transitionLayers({type: 'close', id: 1}, closing)
  expect(dismissed.entries.map((entry) => entry.status)).toEqual(['closing', 'closing'])
  expect(dismissed.entries[1]).toBe(closing.entries[1])
  expect(escapeTarget(dismissed)).toBeUndefined()
})

test('a closing entry is retained until closed, then removed', () => {
  const open = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, {issued: 0, entries: []})
  const closing = transitionLayers({type: 'close', id: 1}, open)
  expect(closing.entries).toHaveLength(1)
  expect(transitionLayers({type: 'close', id: 1}, closing)).toBe(closing)
  expect(transitionLayers({type: 'closed', id: 1}, closing).entries).toHaveLength(0)
})

test('an empty stack has no top layer or Escape target', () => {
  const empty = {issued: 3, entries: []}
  expect(escapeTarget(empty)).toBeUndefined()
  expect(topOpen(empty)).toBeUndefined()
})

test('an active Escape owner wins over a later layer until it closes', () => {
  const isOpen = () => true
  const owning = transitionLayers({type: 'open', ownsEscape: true, isOpen}, {issued: 0, entries: []})
  const menu = transitionLayers({type: 'open', ownsEscape: false, isOpen}, owning)
  expect(topOpen(menu)?.ownsEscape).toBe(true)
  expect(escapeTarget(menu)).toBe(1)
  const canceled = transitionLayers({type: 'close', id: 1}, menu)
  expect(canceled.entries[0]).toEqual({id: 1, status: 'closing', ownsEscape: true, isOpen})
  expect(escapeTarget(canceled)).toBe(2)
})

test('unmounting an open layer removes its Escape target and repeated cleanup changes nothing', () => {
  const open = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, {issued: 0, entries: []})
  expect(escapeTarget(open)).toBe(1)
  const state = transitionLayers({type: 'closed', id: 1}, open)
  expect(state.entries).toHaveLength(0)
  expect(escapeTarget(state)).toBeUndefined()
  expect(transitionLayers({type: 'closed', id: 1}, state)).toBe(state)
  expect(transitionLayers({type: 'close', id: 1}, state)).toBe(state)
})

test('a mounted hint follows its open state and yields to another layer while showing feedback', () => {
  let open = false
  let feedback = false
  const one = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => true}, {issued: 0, entries: []})
  const two = transitionLayers({type: 'open', ownsEscape: false, isOpen: () => open, deferEscape: () => feedback}, one)
  expect(topOpen(two)?.id).toBe(1)
  expect(escapeTarget(two)).toBe(1)
  open = true
  expect(escapeTarget(two)).toBe(2)
  feedback = true
  expect(escapeTarget(two)).toBe(1)
  expect(escapeTarget(transitionLayers({type: 'close', id: 1}, two))).toBe(2)
  feedback = false
  expect(escapeTarget(two)).toBe(2)
  open = false
  expect(escapeTarget(two)).toBe(1)
})
