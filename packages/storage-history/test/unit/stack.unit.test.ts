import {expect, test} from 'vitest'
import {emptyStack, step} from '../../src/stack.js'
import {go, push, replace} from '../utils/stack-events.js'

test.each([
  {
    name: 'a push past 100 keeps the last 100, renumbered, so the oldest cannot go back',
    events: [...Array.from({length: 105}, (_, index) => push(`/screen/${index}`)), go(-500)],
    expected: {first: '/screen/5', last: '/screen/104', current: '/screen/5', length: 100, index: 0},
  },
  {
    name: 'a push after going back drops the entries ahead',
    events: [push('/a'), push('/b'), push('/c'), go(-2), push('/d')],
    expected: {first: '/', last: '/d', current: '/d', length: 3, index: 2},
  },
  {
    name: 'a replace keeps the index',
    events: [push('/a'), push('/b'), go(-1), replace('/z')],
    expected: {first: '/', last: '/b', current: '/z', length: 3, index: 1},
  },
  {
    name: 'going past either end stops at it',
    events: [push('/a'), go(5)],
    expected: {first: '/', last: '/a', current: '/a', length: 2, index: 1},
  },
])('$name', ({events, expected}) => {
  const stack = events.reduce(step, emptyStack())
  expect({
    first: stack.entries[0]?.href,
    last: stack.entries.at(-1)?.href,
    current: stack.entries[stack.index]?.href,
    length: stack.entries.length,
    index: stack.index,
  }).toEqual(expected)
  expect(stack.entries.map((entry) => entry.state.__TSR_index)).toEqual(stack.entries.map((_, position) => position))
})
