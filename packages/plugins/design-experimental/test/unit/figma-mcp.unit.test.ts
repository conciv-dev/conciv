import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import {localFirst} from '../../src/figma/design-source.js'
import {mcpDesignSource} from '../../src/figma/mcp-design-source.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import type {DesignSource} from '../../src/services/design-source.js'
import {
  brokenContextMcp,
  buttonRef,
  cardRef,
  cardWithSpokenAndUnspokenText,
  CODE_THE_PARSER_REFUSES,
  documentRef,
  documentRootMcp,
  emptyContextMcp,
  picturingMcp,
  picturingMcpThatSpeaksFirst,
  recordedMcp,
  shapedContextMcp,
  silentContextMcp,
  WORDS_AND_TYPE_BOTH_UNREAD,
  WORDS_IN_AN_EXPRESSION,
  WORDS_WRITTEN_OUT,
} from '../utils/figma-mcp.js'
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
    expect(
      tree.root.sizing,
      'the answer writes a fixed height for this button and no width utility at all, so one axis states a growth and the other stays unread rather than being read as a default',
    ).toEqual({h: null, v: 'fixed'})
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
    expect(tree.unread?.map((said) => said.how)).toEqual(['uncarried', 'refused'])
    expect(tree.unread?.[1]?.facts).toEqual(['text', 'fills', 'autoLayout'])
    expect(tree.unread?.[1]?.reason).toContain('get_design_context')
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
        how: 'unspoken',
        door: FIGMA_DESKTOP_DOOR,
        call: 'get_design_context',
        nodes: expect.arrayContaining(['2423:2758']),
        reason: expect.stringContaining('states a growth word only on the nodes it writes a sizing class for'),
      },
    ])

    expect(
      {
        opacity: tree.root.opacity,
        reflow: tree.root.reflow,
        constraints: tree.root.constraints,
      },
      'each fact the answer names uncarried is absent on the node, so the field and the statement agree',
    ).toEqual({
      opacity: null,
      reflow: null,
      constraints: null,
    })
    expect(
      tree.byKey['2423:2758']?.sizing,
      'the growth is the one of the four this answer does carry, and the node it wrote no sizing class for is the node the unspoken entry names rather than a node read as stating none',
    ).toBeNull()
  })

  it('tells a shape it does not read from code it cannot parse and from no answer at all, naming the shape and the first thing the parser refused', async () => {
    const shaped = await Effect.runPromise(mcpDesignSource(shapedContextMcp()).read({ref: button}))
    const [shapedSaid] =
      shaped.unread?.filter((said) => said.call === 'get_design_context' && said.how !== 'uncarried') ?? []

    expect(
      shapedSaid,
      'the design context answered the metadata tree instead of code, so the door names that tree rather than calling the answer unreadable',
    ).toEqual({
      facts: ['text', 'fills', 'autoLayout'],
      how: 'unshaped',
      shape: 'document',
      door: FIGMA_DESKTOP_DOOR,
      call: 'get_design_context',
      reason: expect.stringContaining('<document> tree'),
    })

    const broken = await Effect.runPromise(mcpDesignSource(brokenContextMcp()).read({ref: button}))
    const [brokenSaid] =
      broken.unread?.filter((said) => said.call === 'get_design_context' && said.how !== 'uncarried') ?? []

    expect(brokenSaid?.how, 'code the parser refused is a different answer from a shape this door does not read').toBe(
      'unparsed',
    )
    expect(
      brokenSaid !== undefined && 'detail' in brokenSaid ? brokenSaid.detail : null,
      'the door carries what the parser said, so a reader can see what in the answer it refused',
    ).toEqual(expect.any(String))
    expect(
      CODE_THE_PARSER_REFUSES,
      'the code this case feeds the door really is code the parser cannot finish',
    ).toContain('<div')

    const empty = await Effect.runPromise(mcpDesignSource(emptyContextMcp()).read({ref: button}))
    const [emptySaid] =
      empty.unread?.filter((said) => said.call === 'get_design_context' && said.how !== 'uncarried') ?? []

    expect(
      emptySaid,
      'a call that answered nothing at all is unreadable, which no longer stands for the two answers above',
    ).toEqual({
      facts: ['text', 'fills', 'autoLayout'],
      how: 'unreadable',
      door: FIGMA_DESKTOP_DOOR,
      call: 'get_design_context',
      reason: expect.stringContaining('no content at all'),
    })

    expect(
      [shaped.root.autoLayout, broken.root.autoLayout, empty.root.autoLayout],
      'none of the three reads an auto-layout, because all three lost the call that carries it',
    ).toEqual([null, null, null])
  })

  it('states the type of a node whose words it could not read, and names every text node whose words it did not read', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(cardWithSpokenAndUnspokenText()).read({ref: cardRef}))

    const spoken = tree.byKey[WORDS_WRITTEN_OUT]
    const unspoken = tree.byKey[WORDS_IN_AN_EXPRESSION]
    const neither = tree.byKey[WORDS_AND_TYPE_BOTH_UNREAD]

    expect(
      {content: spoken?.text?.content, size: spoken?.text?.typography.size},
      'a node whose words are written out in the code states both its words and its type',
    ).toEqual({content: 'Plan', size: 16})
    expect(
      {content: unspoken?.text?.content, size: unspoken?.text?.typography.size},
      'a node whose words sit in an expression states no words and still states the type the same class names carry, because the two are read from different places and one of them answered',
    ).toEqual({content: null, size: 14})
    expect(
      neither?.text,
      'a node whose class names carry no type either states no text at all, which is a different claim from stating a type and no words',
    ).toBeNull()

    expect(
      {written: spoken?.text?.typography.family, bound: unspoken?.text?.typography.family},
      'a face written in place as a quoted name states the same typeface as one bound through a variable, because the quoted name is a family and not a weight',
    ).toEqual({written: 'Google Sans:Medium', bound: 'Google Sans:Regular'})

    expect(
      tree.unread?.map((said) => said.how),
      'the loss is said in the answer, not only counted in a log, and it is not one of the facts this door carries for no node at all',
    ).toEqual(['uncarried', 'unspoken', 'unspoken'])
    expect(tree.unread?.[1]).toEqual({
      facts: ['text'],
      how: 'unspoken',
      door: FIGMA_DESKTOP_DOOR,
      call: 'get_design_context',
      nodes: [WORDS_IN_AN_EXPRESSION, WORDS_AND_TYPE_BOTH_UNREAD],
      reason: expect.stringContaining('words of 2 of them nowhere a reader of its code can see'),
    })
  })

  it('does not ask get_design_context about the document root, and says it did not ask', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(documentRootMcp()).read({ref: documentRef}))

    expect(tree.root.key, 'the structure of the document root is still read from get_metadata').toBe('0:0')
    expect(
      tree.unread?.map((said) => said.how),
      'get_design_context states one node as code, so this door declines the document root rather than asking and reporting the answer; the door this case holds fails that call, so an answer of refused would mean it asked',
    ).toEqual(['uncarried', 'unasked'])
    expect(tree.unread?.at(-1)).toEqual({
      facts: ['text', 'fills', 'autoLayout'],
      how: 'unasked',
      door: FIGMA_DESKTOP_DOOR,
      call: 'get_design_context',
      reason: expect.stringContaining('names no node'),
    })
  })

  it('does not reach for the REST API when only get_design_context is silent', async () => {
    const tree = await Effect.runPromise(
      localFirst(mcpDesignSource(silentContextMcp()), restSource, 'the Figma desktop server').read({ref: button}),
    )

    expect(tree.root.name).not.toBe('read over REST')
    expect(tree.root.key).toBe('2423:2754')
  })

  it('stands unreached where it clamped the picture to a ceiling of its own, which is where the door that honours a scale answers instead, and the same where no stated width fixes a scale at all', async () => {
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
      'a picture one pixel wide is not a frame 120 wide at 1x, and get_screenshot takes nothing that asks for the frame, so the door is stated unreached rather than answering a picture of another layout',
    ).toEqual({
      unreached: {door: FIGMA_DESKTOP_DOOR, reason: expect.stringContaining('ceiling of its own')},
    })

    const instead = await Effect.runPromise(
      localFirst(mcpDesignSource(picturingMcp()), restSource, FIGMA_DESKTOP_DOOR).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: DRAWN_WIDER,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(
      instead,
      'a clamped picture is what the REST API is reached for, so a region the desktop door caps is still compared at one scale',
    ).toEqual({shot: restShot})

    const besideItsWords = await Effect.runPromise(
      mcpDesignSource(picturingMcpThatSpeaksFirst()).shoot({
        ref: button,
        scale: ONE_TO_ONE,
        statedWidth: AS_PICTURED,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(
      besideItsWords,
      'the door sends words of its own beside the image, so the picture is the part of the reply that decodes as a PNG rather than the first part of it',
    ).toMatchObject({shot: {width: 1, height: 1, scale: ONE_TO_ONE}})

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
