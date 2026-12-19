import type {Edge} from './edge.js'
import type {Model, Ref} from './ref.js'
import type {Hashed, Tree} from './tree.js'

export type Attached = Hashed & {
  readonly ref: Ref
  readonly fom: readonly Ref[]
  readonly com: readonly Ref[]
  readonly dom: readonly Ref[]
  readonly cssom: readonly Ref[]
  readonly src: readonly Ref[]
  readonly children: readonly Attached[]
}

export type View = (input: {readonly spine: Model; readonly edges: readonly Edge[]}) => Tree<Attached>
