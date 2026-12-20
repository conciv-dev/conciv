import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {designErrors} from '../../src/errors/errors.js'
import {localFirst} from '../../src/figma/design-source.js'
import {mcpDesignSource} from '../../src/figma/mcp-design-source.js'
import type {FigmaMcp, McpTool} from '../../src/figma/mcp-server.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import type {DesignSource} from '../../src/services/design-source.js'

describe('the Figma desktop server is a second design source', () => {
  const RecordedSchema = z.record(
    z.string(),
    z.object({content: z.array(z.object({type: z.string(), text: z.string().optional()}).loose())}),
  )
  const parts: Readonly<Record<McpTool, string>> = {
    get_metadata: 'metadata',
    get_design_context: 'context',
    get_variable_defs: 'variables',
  }
  const button = {file: 'the open document', node: '2423:2754'}
  const recordedMcp = (): FigmaMcp => {
    const file = fileURLToPath(new URL('../fixtures/figma-mcp/button.json', import.meta.url))
    const recorded = RecordedSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
    return {
      call: (tool) =>
        Effect.succeed(
          (recorded[parts[tool]]?.content ?? []).flatMap((part) => (part.text === undefined ? [] : [part.text])),
        ),
    }
  }
  const restTree: Tree<FomNode> = {
    root: {
      key: 'rest',
      fingerprint: null,
      name: 'read over REST',
      kind: 'frame',
      box: {x: 0, y: 0, w: 1, h: 1},
      text: null,
      fills: [],
      autoLayout: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      children: [],
    },
    byKey: {},
  }
  const silentContextMcp = (): FigmaMcp => {
    const answering = recordedMcp()
    return {
      call: (tool, node) =>
        tool === 'get_design_context'
          ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'get_design_context did not answer'}))
          : answering.call(tool, node),
    }
  }
  const restSource: DesignSource = {read: () => Effect.succeed(restTree)}
  const absentServer: DesignSource = {
    read: () => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'the Figma desktop server'})),
  }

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
    expect(tree.unread?.facts).toEqual(['text', 'fills', 'autoLayout'])
    expect(tree.unread?.reason).toContain('get_design_context')
  })

  it('does not reach for the REST API when only get_design_context is silent', async () => {
    const tree = await Effect.runPromise(
      localFirst(mcpDesignSource(silentContextMcp()), restSource, 'the Figma desktop server').read({ref: button}),
    )

    expect(tree.root.name).not.toBe('read over REST')
    expect(tree.root.key).toBe('2423:2754')
  })

  it('reads the design over the REST API when the desktop server cannot serve it', async () => {
    const tree = await Effect.runPromise(
      localFirst(absentServer, restSource, 'the Figma desktop server').read({ref: button}),
    )

    expect(tree.root.name).toBe('read over REST')
  })
})
