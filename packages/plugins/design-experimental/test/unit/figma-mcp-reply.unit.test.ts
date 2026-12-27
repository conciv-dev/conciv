import {describe, expect, it} from 'vitest'
import {readScriptAnswer} from '../../src/figma/figma-mcp-script.js'

describe('the reply a use_figma call answers inside', () => {
  const NODE = '1:8'
  const DOCUMENT = {
    nodes: {
      [NODE]: {
        document: {
          id: NODE,
          name: 'Pricing / 390',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 390, height: 600},
        },
      },
    },
  }

  const documentPart = JSON.stringify(DOCUMENT)

  const rasterPart = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg=='

  const advicePart = 'Rate limit exceeded, please try again tomorrow'

  it('finds the document among the other parts a reply carries however late in the list it sits, and keeps a reply that answered nothing apart from a reply that answered something it could not read', () => {
    const beside = readScriptAnswer([rasterPart, documentPart])

    expect(
      'document' in beside && Object.keys(beside.document.nodes),
      'a reply carries a list of parts and the document is one of them, so a part that is not the document is passed over rather than refusing the whole reply',
    ).toEqual([NODE])

    const last = readScriptAnswer([rasterPart, advicePart, documentPart])

    expect(
      'document' in last,
      'and a reply of more than two parts is read to its end, because nothing promises the document arrives first',
    ).toBe(true)

    const nothing = readScriptAnswer([])

    expect(
      'detail' in nothing && nothing.detail,
      'a reply whose content list is empty is a design source that answered nothing, and it says so in those words',
    ).toBe('it answered with no content at all')

    const unread = readScriptAnswer([advicePart])

    expect(
      'detail' in unread && unread.detail,
      'a reply that answered something no reader could parse quotes what came back, so the two misses are different sentences and not one',
    ).toContain(advicePart)
    expect('detail' in unread && unread.detail).not.toBe('it answered with no content at all')

    const unreadBeside = readScriptAnswer([rasterPart, advicePart])

    expect(
      'detail' in unreadBeside && unreadBeside.detail,
      'a reply whose parts hold no document at all quotes the part that reads as a sentence rather than the first part in the list, so what a reader is shown is the sentence the design source spoke and not the raster beside it',
    ).toContain(advicePart)
    expect('detail' in unreadBeside && unreadBeside.detail).not.toContain(rasterPart.slice(0, 40))
  })
})
