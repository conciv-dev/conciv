import {expect, test} from 'vitest'
import {decodeStack, encodeStack} from '../../src/codec.js'
import {emptyStack} from '../../src/stack.js'
import {storedEntries} from '../utils/stack-events.js'

test.each([
  {name: 'nothing stored', raw: null, decoded: {first: '/', length: 1, index: 0}},
  {name: 'a value that is not JSON', raw: 'not json', decoded: undefined},
  {name: 'a value of the wrong shape', raw: JSON.stringify({entries: [{href: 5}], index: 0}), decoded: undefined},
  {name: 'no entries', raw: JSON.stringify({entries: [], index: 0}), decoded: undefined},
  {name: 'over 100 entries', raw: storedEntries(105, 2), decoded: {first: '/s/5', length: 100, index: 0}},
  {name: 'a saved stack', raw: encodeStack(emptyStack()), decoded: {first: '/', length: 1, index: 0}},
])('$name decodes to $decoded', ({raw, decoded}) => {
  const result = decodeStack(raw)
  const stack = result.ok ? result.stack : undefined
  expect(stack && {first: stack.entries[0]?.href, length: stack.entries.length, index: stack.index}).toEqual(decoded)
  expect(stack?.entries.map((entry) => entry.state.__TSR_index) ?? []).toEqual(
    stack?.entries.map((_, position) => position) ?? [],
  )
})
