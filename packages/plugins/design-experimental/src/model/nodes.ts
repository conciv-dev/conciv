import type {Fingerprint, Hashed, Tree} from './tree.js'

export type ComNode = Hashed & {
  readonly project: string
  readonly session: string
  readonly page: string
  readonly route: string
  readonly site: string
  readonly instance: string
  readonly fingerprint: Fingerprint
}

export type FomNode = Hashed & {
  readonly box: unknown
  readonly text: unknown
  readonly fills: unknown
  readonly autoLayout: unknown
  readonly variables: unknown
  readonly variants: unknown
  readonly children: readonly FomNode[]
}

export type DomNode = Hashed & {
  readonly tag: string
  readonly box: unknown
  readonly text: string | null
  readonly marks: readonly unknown[]
  readonly role: string | null
  readonly label: string | null
  readonly children: readonly DomNode[]
}

export type CssomNode = Hashed & {
  readonly declarations: unknown
  readonly authored: unknown
  readonly properties: unknown
  readonly order: unknown
  readonly container: unknown
}

export type SrcNode = Hashed & {
  readonly site: string
  readonly component: string
  readonly props: unknown
  readonly children: readonly SrcNode[]
}

export type AnyNode = ComNode | FomNode | DomNode | CssomNode | SrcNode

export type Tolerances = Readonly<Record<string, number>>

export type Measured = {readonly width: number; readonly dom: Tree<DomNode>; readonly cssom: Tree<CssomNode>}
