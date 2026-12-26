import {describe, expect, it} from 'vitest'
import {FigmaNodesDocumentSchema, readVariableNames} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree, type BoundNames} from '../../src/figma/fom-reader.js'
import {readMcpFacts} from '../../src/figma/mcp-facts.js'

describe('a reading the Figma answer carries states what it read and no more', () => {
  const framed = (node: Record<string, unknown>) =>
    FigmaNodesDocumentSchema.parse({
      nodes: {
        '1:2': {
          document: {
            id: '1:2',
            name: 'Card',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 600, height: 72},
            ...node,
          },
        },
      },
    })

  const grown = (node: Record<string, unknown>, bound: BoundNames | null = null) => {
    const frame = pickFrame(framed(node), '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    return readFomTree(frame, undefined, bound)
  }

  const read = (node: Record<string, unknown>) => grown(node).root

  it('states the words of a text node whose font size it could not read, with the size unread beside them', () => {
    const label = read({
      children: [
        {
          id: '1:3',
          name: 'Label',
          type: 'TEXT',
          characters: 'Buy now',
          style: {fontFamily: 'Inter', textCase: 'UPPER'},
          absoluteBoundingBox: {x: 0, y: 0, width: 80, height: 20},
        },
      ],
    }).children[0]

    expect(label?.text?.content).toBe('Buy now')
    expect(label?.text?.case).toBe('upper')
    expect(label?.text?.typography.size).toBeNull()
    expect(label?.text?.typography.family).toBe('Inter')

    const unnamed = read({
      children: [
        {
          id: '1:4',
          name: 'Caption',
          type: 'TEXT',
          characters: 'Per seat',
          style: {fontSize: 12},
          absoluteBoundingBox: {x: 0, y: 0, width: 80, height: 16},
        },
      ],
    }).children[0]

    expect(unnamed?.text?.content).toBe('Per seat')
    expect(unnamed?.text?.typography.size).toBe(12)
    expect(unnamed?.text?.typography.family).toBeNull()
  })

  const FAMILY = "font-[family-name:var(--font\\/font-name\\/font-name,'Google_Sans:Medium')]"

  const BOUND_TO_NOTHING = 'font-[family-name:var(--font\\/font-name\\/font-name)]'

  const SIZE = 'text-[length:14px]'

  it('states the typeface the desktop door names and says nothing where that door names none, so an unnamed family is never an empty one', () => {
    const named = readMcpFacts({styles: {classes: [FAMILY, SIZE], text: 'Buy now'}, names: {}, within: null})
    const bound = readMcpFacts({
      styles: {classes: [BOUND_TO_NOTHING, SIZE], text: 'Buy now'},
      names: {},
      within: null,
    })
    const silent = readMcpFacts({styles: {classes: [SIZE], text: 'Buy now'}, names: {}, within: null})

    expect(
      named.text?.typography.family,
      'the door states the family under the quoting and underscoring it writes',
    ).toBe('Google Sans:Medium')
    expect(
      bound.text?.typography.family,
      'a family bound to a variable the answer gives no fallback for is a family this door could not read, not a family of no name',
    ).toBeNull()
    expect(silent.text?.typography.family, 'and so is a node the answer writes no family utility for').toBeNull()
    expect(silent.text?.content, 'the words survive a typeface the door never names').toBe('Buy now')
    expect(silent.text?.typography.size, 'and so does every reading taken beside it').toBe(14)
  })

  const REST_DOOR = 'the Figma REST API'

  const VARIABLES_CALL = '/v1/files/:key/variables/local'

  const INK = 'VariableID:112:2209'

  const LIBRARY_INK = 'VariableID:900:1'

  const bound = (names: Readonly<Record<string, string>>, refused: string | null = null): BoundNames => ({
    names,
    door: REST_DOOR,
    call: VARIABLES_CALL,
    refused,
  })

  const PAINTED = {
    fills: [{type: 'SOLID', color: {r: 0, g: 0, b: 0, a: 1}}],
    boundVariables: {fills: {id: INK}},
  }

  it('names a bound variable from the table the door read, and where no table spells it declares that rather than passing the variable id off as a name', () => {
    const served = readVariableNames({
      meta: {
        variables: {
          [INK]: {
            id: INK,
            name: 'foreground',
            key: '8d0d6b7f',
            variableCollectionId: 'VariableCollectionId:112:2208',
            resolvedType: 'COLOR',
            valuesByMode: {'112:0': {r: 0, g: 0, b: 0, a: 1}},
          },
        },
        variableCollections: {},
      },
    })

    expect(
      served,
      'the variables table is keyed by the same variable id a node binding states, so one lookup joins the two',
    ).toEqual({[INK]: 'foreground'})
    expect(
      readVariableNames({meta: {}}),
      'and an answer carrying no table at all is no table, never an empty one',
    ).toBeNull()

    const named = grown(PAINTED, bound(served ?? {}))

    expect(named.root.variables, 'a variable the table spells is read as the name the design gave it').toEqual({
      fills: 'foreground',
    })
    expect(named.root.fills[0], 'and the paint it binds carries that name as its token').toEqual({
      layer: 'solid',
      color: {r: 0, g: 0, b: 0, a: 1, token: 'foreground'},
    })
    expect(named.unread, 'so there is nothing for this read to declare unread').toBeUndefined()

    const subscribed = grown({...PAINTED, boundVariables: {fills: {id: LIBRARY_INK}}}, bound(served ?? {}))

    expect(
      subscribed.root.variables,
      'a variable the table does not spell names nothing, and its id is never served in a name own place',
    ).toEqual({})
    expect(subscribed.root.fills[0]).toEqual({layer: 'solid', color: {r: 0, g: 0, b: 0, a: 1, token: null}})
    expect(subscribed.unread, 'the door says which nodes bind a variable it could not spell').toEqual([
      {
        facts: ['tokens'],
        how: 'unspoken',
        door: REST_DOOR,
        call: VARIABLES_CALL,
        nodes: ['1:2'],
        reason: expect.stringContaining('spelled 0 of the 1 bindings this design states and left 1 on 1 nodes unnamed'),
      },
    ])

    const untabled = grown(PAINTED, bound({}, 'it answered Figma answered 403: Limited by Figma plan'))

    expect(untabled.root.variables).toEqual({})
    expect(untabled.unread, 'and a door that carried no table at all states that, with what the door said').toEqual([
      {
        facts: ['tokens'],
        how: 'uncarried',
        door: REST_DOOR,
        call: VARIABLES_CALL,
        reason: expect.stringContaining('Limited by Figma plan'),
      },
    ])
    expect(
      untabled.unread?.[0]?.reason,
      'a bound colour whose name is unread claims nothing about a token the project names',
    ).toContain('no rung of the naming ladder can match it')
  })

  it('states the one anchor it read where the other anchor is unreadable, and nothing at all where neither is', () => {
    expect(read({constraints: {horizontal: 'STRETCH'}}).constraints).toEqual({horizontal: 'stretch', vertical: null})
    expect(read({constraints: {vertical: 'CENTER'}}).constraints).toEqual({horizontal: null, vertical: 'center'})
    expect(read({constraints: {horizontal: 'SIDEWAYS'}}).constraints).toBeNull()
  })
})
