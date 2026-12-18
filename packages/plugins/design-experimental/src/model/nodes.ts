import type {Flow} from '../hints/flow.js'
import type {ContainerContext, Declaration} from './declaration.js'
import type {Axis, Box, Insets, Size} from './geometry.js'
import type {FomPaint} from './paint.js'
import type {Fingerprint, Hashed, Tree} from './tree.js'
import type {TextRun} from './typography.js'

export type ComNode = Hashed & {
  readonly project: string
  readonly session: string
  readonly page: string
  readonly route: string
  readonly site: string
  readonly instance: string
  readonly fingerprint: Fingerprint
}

export type FomKind = 'frame' | 'group' | 'text' | 'vector' | 'image' | 'instance' | 'component'

export type AutoLayout = {
  readonly axis: Axis
  readonly gap: number
  readonly padding: Insets
  readonly align: Flow['align']
  readonly justify: Flow['justify']
  readonly wrap: boolean
  readonly grow: boolean
}

export type FomNode = Hashed & {
  readonly name: string
  readonly kind: FomKind
  readonly box: Box
  readonly text: TextRun | null
  readonly fills: readonly FomPaint[]
  readonly autoLayout: AutoLayout | null
  readonly variables: Readonly<Record<string, string>>
  readonly variants: Readonly<Record<string, string>>
  readonly children: readonly FomNode[]
}

export type Mark = {
  readonly kind: 'image' | 'svg' | 'video'
  readonly source: string
  readonly natural: Size
  readonly decorative: boolean
}

export type DomNode = Hashed & {
  readonly tag: string
  readonly box: Box
  readonly text: string | null
  readonly marks: readonly Mark[]
  readonly role: string | null
  readonly label: string | null
  readonly children: readonly DomNode[]
}

export type CssomNode = Hashed & {
  readonly declarations: readonly Declaration[]
  readonly properties: Readonly<Record<string, string>>
  readonly container: ContainerContext | null
}

export type PropShape = {
  readonly name: string
  readonly kind: 'token' | 'text' | 'enum' | 'boolean' | 'node'
  readonly values: readonly string[]
}

export type Props = readonly PropShape[]

export type SrcNode = Hashed & {
  readonly site: string
  readonly component: string
  readonly props: Props
  readonly children: readonly SrcNode[]
}

export type AnyNode = ComNode | FomNode | DomNode | CssomNode | SrcNode

export type Tolerances = {
  readonly pairMargin: number
  readonly demotionMargin: number
  readonly geometryPx: number
  readonly colorDeltaE: number
  readonly overlapFloor: number
  readonly nearCenterPx: number
  readonly threshold: number
}

export type Measured = {readonly width: number; readonly dom: Tree<DomNode>; readonly cssom: Tree<CssomNode>}
