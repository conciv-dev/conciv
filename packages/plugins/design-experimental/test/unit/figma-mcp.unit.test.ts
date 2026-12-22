import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import {localFirst} from '../../src/figma/design-source.js'
import {mcpDesignSource} from '../../src/figma/mcp-design-source.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import type {DesignSource} from '../../src/services/design-source.js'
import {buttonRef, picturingMcp, recordedMcp, silentContextMcp} from '../utils/figma-mcp.js'
import {SHOT_DEADLINE} from '../utils/shots.js'
import {FIGMA_DESKTOP_DOOR} from '../../src/figma/mcp-server.js'

describe('the Figma desktop server is a second design source', () => {
  const button = buttonRef
  const restTree: Tree<FomNode> = {
    root: {
      key: 'rest',
      fingerprint: null,
      name: 'read over REST',
      kind: 'frame',
      box: {x: 0, y: 0, w: 1, h: 1},
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [],
    },
    byKey: {},
  }
  const ONE_TO_ONE = 1
  const AS_PICTURED = 1
  const DRAWN_WIDER = 120
  const restShot = {bytes: new Uint8Array([1]), width: 2, height: 2, scale: ONE_TO_ONE}
  const restSource: DesignSource = {
    read: () => Effect.succeed(restTree),
    shoot: () => Effect.succeed({shot: restShot}),
  }
  const absentServer: DesignSource = {
    read: () => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'the Figma desktop server'})),
    shoot: () => Effect.succeed({unreached: {door: 'the Figma desktop server', reason: 'it did not answer'}}),
  }

  it('pictures a design node through get_screenshot, so the desktop door answers its own picture', async () => {
    const pictured = await Effect.runPromise(
      mcpDesignSource(picturingMcp()).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: AS_PICTURED,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(pictured).toMatchObject({shot: {width: 1, height: 1, scale: ONE_TO_ONE}})
  })

  it('states the desktop door unreached, by name, when get_screenshot sends back no image', async () => {
    const refused = await Effect.runPromise(
      mcpDesignSource(recordedMcp()).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: AS_PICTURED,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(refused).toEqual({
      unreached: {door: FIGMA_DESKTOP_DOOR, reason: expect.stringContaining('get_screenshot')},
    })
  })

  it('builds a FOM from what the Dev Mode server answers, carrying the design its own variable names', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(recordedMcp()).read({ref: button}))

    expect(tree.root.key).toBe('2423:2754')
    expect(tree.root.kind).toBe('component')
    expect(tree.root.box).toEqual({x: 0, y: 0, w: 122, h: 48})
    expect(tree.root.variants).toEqual({Style: 'Default', Size: 'Extra Large', State: 'Default', Shape: 'Round'})
    expect(tree.root.autoLayout).toEqual({
      axis: 'row',
      gap: 8,
      padding: {top: 0, right: 24, bottom: 0, left: 24},
      align: 'center',
      justify: 'center',
      wrap: false,
      grow: false,
    })
    expect(tree.root.variables).toMatchObject({
      itemSpacing: 'Padding/8px',
      paddingLeft: 'Padding/24px',
      fills: 'Default/Background',
    })
    expect(tree.root.sizing).toBeNull()
    expect(tree.root.constraints).toBeNull()

    const label = tree.byKey['2423:2758']
    expect(label?.text?.content).toBe('Button CTA')
    expect(label?.text?.typography.size).toBe(14)
    expect(label?.variables).toMatchObject({fontSize: 'font/size/sm', lineHeight: 'font/lineheight/sm'})
  })

  it('keeps the structure and leaves the code tool facts absent when get_design_context is silent', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(silentContextMcp()).read({ref: button}))

    expect(tree.root.key).toBe('2423:2754')
    expect(tree.root.kind).toBe('component')
    expect(tree.root.box).toEqual({x: 0, y: 0, w: 122, h: 48})
    expect(tree.root.variants).toEqual({Style: 'Default', Size: 'Extra Large', State: 'Default', Shape: 'Round'})
    expect(tree.root.autoLayout).toBeNull()
    expect(tree.root.fills).toEqual([])
    expect(tree.byKey['2423:2758']?.text).toBeNull()
    expect(tree.unread?.map((said) => said.how)).toEqual(['uncarried', 'uncarried', 'refused'])
    expect(tree.unread?.[2]?.facts).toEqual(['text', 'fills', 'autoLayout'])
    expect(tree.unread?.[2]?.reason).toContain('get_design_context')
  })

  it('states the facts it carries out of no answer at all, so a design that states no stroke reads differently from a door that states nothing about strokes', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(recordedMcp()).read({ref: button}))

    expect(
      tree.unread,
      'every call answered, and the facts get_design_context does not express are still the facts this door did not read',
    ).toEqual([
      {
        facts: ['opacity', 'reflow', 'constraints'],
        how: 'uncarried',
        door: FIGMA_DESKTOP_DOOR,
        call: 'get_design_context',
        reason: expect.stringContaining('the REST API reads all three'),
      },
      {
        facts: ['sizing'],
        how: 'uncarried',
        door: FIGMA_DESKTOP_DOOR,
        call: 'get_design_context',
        reason: expect.stringContaining('a fact this door could state and does not'),
      },
    ])

    expect(
      {
        opacity: tree.root.opacity,
        reflow: tree.root.reflow,
        sizing: tree.root.sizing,
        constraints: tree.root.constraints,
      },
      'each fact the answer names unread is absent on the node, so the field and the statement agree',
    ).toEqual({
      opacity: null,
      reflow: null,
      sizing: null,
      constraints: null,
    })
  })

  it('does not reach for the REST API when only get_design_context is silent', async () => {
    const tree = await Effect.runPromise(
      localFirst(mcpDesignSource(silentContextMcp()), restSource, 'the Figma desktop server').read({ref: button}),
    )

    expect(tree.root.name).not.toBe('read over REST')
    expect(tree.root.key).toBe('2423:2754')
  })

  it('answers its own picture at the scale that picture covers the stated frame at rather than at the scale it was asked for, and stands unreached where no stated width fixes that scale, which is where the REST API answers instead', async () => {
    const capped = await Effect.runPromise(
      mcpDesignSource(picturingMcp()).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: DRAWN_WIDER,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(
      capped,
      'a picture one pixel wide is not a frame 120 wide at 1x, so the door states the scale it did export at and the page is the side that comes down to it',
    ).toMatchObject({shot: {width: 1, height: 1, scale: ONE_TO_ONE / DRAWN_WIDER}})

    const unscaled = await Effect.runPromise(
      mcpDesignSource(picturingMcp()).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: null,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(
      unscaled,
      'a frame that states no width fixes no scale for the picture taken of it, so there is nothing a page shot could be brought down to and the door says so',
    ).toEqual({
      unreached: {door: FIGMA_DESKTOP_DOOR, reason: expect.stringContaining('cannot be established')},
    })

    const handed = await Effect.runPromise(
      localFirst(mcpDesignSource(picturingMcp()), restSource, FIGMA_DESKTOP_DOOR).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: null,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(handed, 'the door that honours a scale answers once the door that cannot state one has stood aside').toEqual(
      {
        shot: restShot,
      },
    )
  })

  it('reads the design over the REST API when the desktop server cannot serve it', async () => {
    const tree = await Effect.runPromise(
      localFirst(absentServer, restSource, 'the Figma desktop server').read({ref: button}),
    )

    expect(tree.root.name).toBe('read over REST')
  })
})
