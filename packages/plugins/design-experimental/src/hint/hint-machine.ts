import type {Escape} from '../hints/escape.js'
import type {Fill, Flow} from '../hints/flow.js'
import type {Hint} from '../hints/hint.js'
import type {Machine} from '../model/machine.js'
import type {AutoLayout, FomNode, Measured} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Hashed, Tree} from '../model/tree.js'
import type {Attached} from '../model/view.js'
import type {Region} from '../tools/schemas.js'

export type HintInput = Hashed & {
  readonly projection: Tree<Attached>
  readonly region: Region
  readonly design: Tree<FomNode>
  readonly observed: readonly Measured[]
}

export type HintOutput = Hashed & {readonly hints: readonly Hint[]}

export type HintMachine = Machine<HintInput, HintOutput>

const NO_HINTS: readonly Hint[] = []

const NO_LENGTH = 0

const escaped = (input: {
  readonly target: Ref
  readonly property: string
  readonly px: number
  readonly why: string
}): Escape => ({kind: 'escape', ...input})

const readFlow = (input: {readonly target: Ref; readonly layout: AutoLayout}): Flow => ({
  kind: 'flow',
  target: input.target,
  axis: input.layout.axis,
  wrap: input.layout.wrap ? 'at-child-min' : 'none',
  align: input.layout.align,
  justify: input.layout.justify,
})

const readGap = (input: {readonly target: Ref; readonly layout: AutoLayout}): readonly Hint[] => {
  const {gap, axis} = input.layout
  if (gap === null || gap <= NO_LENGTH) return NO_HINTS
  return [
    escaped({
      target: input.target,
      property: axis === 'row' ? 'column-gap' : 'row-gap',
      px: gap,
      why: `the design separates the children of this ${axis} by ${gap}px, and the project states no token for it`,
    }),
  ]
}

const readPad = (input: {readonly target: Ref; readonly layout: AutoLayout}): readonly Hint[] => {
  const {padding} = input.layout
  if (padding === null) return NO_HINTS
  const sides: readonly {readonly property: string; readonly px: number}[] = [
    {property: 'padding-top', px: padding.top},
    {property: 'padding-right', px: padding.right},
    {property: 'padding-bottom', px: padding.bottom},
    {property: 'padding-left', px: padding.left},
  ]
  return sides
    .filter((side) => side.px > NO_LENGTH)
    .map((side) =>
      escaped({
        target: input.target,
        property: side.property,
        px: side.px,
        why: `the design insets the content of this container by ${side.px}px, and the project states no token for it`,
      }),
    )
}

const readFill = (input: {readonly target: Ref; readonly node: FomNode; readonly parent: FomNode}): readonly Hint[] => {
  const layout = input.parent.autoLayout
  const {sizing} = input.node
  if (layout === null || sizing === null) return NO_HINTS
  const growth = layout.axis === 'row' ? sizing.h : sizing.v
  if (growth === 'fixed') return NO_HINTS
  const fill: Fill = {
    kind: 'fill',
    target: input.target,
    share: growth === 'fill' ? 'remaining' : 'content',
    basis: 'content',
  }
  return [fill]
}

export const hintMachine: HintMachine = (input, previous) => {
  if (previous !== null && previous.hash === input.hash) return previous
  const [measured] = input.observed
  const under = input.projection.byKey[input.region.key]
  if (measured === undefined || under === undefined) return {hash: input.hash, hints: NO_HINTS}
  const design = (ref: Ref) => input.design.byKey[ref.key]
  const placed = (attached: Attached): Ref | null => {
    const [ref] = attached.dom
    return ref === undefined || measured.dom.byKey[ref.key] === undefined ? null : ref
  }
  const read = (attached: Attached): readonly Hint[] => {
    const node = design(attached.ref)
    const target = placed(attached)
    if (node === undefined || target === null) return NO_HINTS
    const {autoLayout} = node
    const parent = attached.parent === null ? undefined : design(attached.parent)
    return [
      ...(autoLayout === null
        ? NO_HINTS
        : [
            readFlow({target, layout: autoLayout}),
            ...readGap({target, layout: autoLayout}),
            ...readPad({target, layout: autoLayout}),
          ]),
      ...(parent === undefined ? NO_HINTS : readFill({target, node, parent})),
    ]
  }
  const walk = (attached: Attached): readonly Hint[] => [...read(attached), ...attached.children.flatMap(walk)]
  return {hash: input.hash, hints: walk(under)}
}
