import type {Typography} from '../../src/model/typography.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'

export const framed = (input: {
  readonly key: string
  readonly kind: FomNode['kind']
  readonly box: FomNode['box']
  readonly text: string | null
  readonly children: readonly FomNode[]
}): FomNode => ({
  key: input.key,
  fingerprint: null,
  name: input.key,
  kind: input.kind,
  box: input.box,
  text: input.text === null ? null : {content: input.text, typography: UNTYPED, case: 'original', align: null},
  fills: [],
  stroke: null,
  effects: [],
  opacity: null,
  autoLayout: null,
  reflow: null,
  sizing: null,
  constraints: null,
  variables: {},
  ink: null,
  variants: {},
  clips: null,
  radius: null,
  children: input.children,
})

export const element = (input: {
  readonly key: string
  readonly tag: string
  readonly box: DomNode['box']
  readonly text: string | null
  readonly children: readonly DomNode[]
}): DomNode => ({
  key: input.key,
  fingerprint: null,
  tag: input.tag,
  box: input.box,
  text: input.text,
  textBoxes: null,
  rendered: input.text,
  marks: [],
  role: null,
  label: null,
  children: input.children,
})

const UNTYPED: Typography = {
  family: null,
  weight: null,
  size: null,
  lineHeight: null,
  letterSpacing: null,
  italic: null,
  style: null,
  postScript: null,
  capHeight: null,
  baseline: null,
}
