import type {Edge} from './edge.js'
import type {FomNode} from './nodes.js'
import type {Model, Ref} from './ref.js'
import type {Hashed, Tree} from './tree.js'

export type Attached = Hashed & {
  readonly ref: Ref
  readonly parent: Ref | null
  readonly fom: readonly Ref[]
  readonly com: readonly Ref[]
  readonly dom: readonly Ref[]
  readonly cssom: readonly Ref[]
  readonly src: readonly Ref[]
  readonly children: readonly Attached[]
}

export type SpineNode = {readonly hash: string; readonly children: readonly string[]}

export type Spine = {readonly model: Model; readonly root: string; readonly nodes: Readonly<Record<string, SpineNode>>}

export type View = (input: {readonly spine: Spine; readonly edges: readonly Edge[]}) => Tree<Attached>

const NO_REFS: readonly Ref[] = []

const NO_KEYS: readonly string[] = []

const attachedByKey = (edges: readonly Edge[], model: Model): ReadonlyMap<string, readonly Ref[]> => {
  const held = new Map<string, readonly Ref[]>()
  const add = (key: string, ref: Ref) => held.set(key, [...(held.get(key) ?? NO_REFS), ref])
  for (const edge of edges) {
    if (edge.left.model === model) add(edge.left.key, edge.right)
    if (edge.right.model === model) add(edge.right.key, edge.left)
  }
  return held
}

export const readFomSpine = (tree: Tree<FomNode>): Spine => {
  const keys = new Map(Object.entries(tree.byKey).map(([key, node]): [FomNode, string] => [node, key]))
  const nodes = Object.entries(tree.byKey).map(([key, node]): [string, SpineNode] => [
    key,
    {
      hash: node.hash,
      children: node.children.flatMap((child) => {
        const at = keys.get(child)
        return at === undefined ? NO_KEYS : [at]
      }),
    },
  ])
  return {model: 'fom', root: keys.get(tree.root) ?? '', nodes: Object.fromEntries(nodes)}
}

export const readView: View = (input) => {
  const attached = attachedByKey(input.edges, input.spine.model)
  const byKey: Record<string, Attached> = {}
  const grow = (key: string, parent: Ref | null): Attached => {
    const node = input.spine.nodes[key]
    const refs = attached.get(key) ?? NO_REFS
    const ref: Ref = {model: input.spine.model, key}
    const of = (model: Model) => refs.filter((held) => held.model === model)
    const made: Attached = {
      hash: node?.hash ?? key,
      ref,
      parent,
      fom: of('fom'),
      com: of('com'),
      dom: of('dom'),
      cssom: of('cssom'),
      src: of('src'),
      children: (node?.children ?? NO_KEYS).map((child) => grow(child, ref)),
    }
    byKey[key] = made
    return made
  }
  return {root: grow(input.spine.root, null), byKey}
}
