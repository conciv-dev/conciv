import {describe, expect, it} from 'vitest'
import {unseen} from '../../src/devtools-flight-machine.js'
import {admitRecord, type Arrival, type Seen} from '../../src/devtools-revision.js'

describe('the browser keeps the newest devtools button choice the engine sends', () => {
  const hidden = {...unseen, router: 'hidden'} as const
  const arrival = (revision: number, own: boolean, write: number): Arrival => ({
    record: {buttons: hidden, revision},
    own,
    write,
  })

  it.for<[string, Seen, Arrival, boolean, number]>([
    ['the first read applies', {revision: -1, sent: 0}, arrival(0, false, 0), true, 0],
    ['a newer choice from another tab applies', {revision: 3, sent: 0}, arrival(4, false, 1), true, 4],
    ['an older or repeated revision is dropped', {revision: 4, sent: 0}, arrival(4, false, 1), false, 4],
    [
      'the echo of an own write sent before the latest is dropped',
      {revision: 3, sent: 2},
      arrival(4, true, 1),
      false,
      4,
    ],
    ['the echo of the own latest write applies', {revision: 4, sent: 2}, arrival(5, true, 2), true, 5],
  ])('%s', ([, seen, incoming, applies, revision]) => {
    const [buttons, next] = admitRecord(seen, incoming)
    expect(buttons).toEqual(applies ? [hidden] : [])
    expect(next).toEqual({revision, sent: seen.sent})
  })
})
