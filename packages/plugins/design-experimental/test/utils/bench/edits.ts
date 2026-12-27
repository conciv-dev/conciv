import {mintFingerprint} from '../../../src/model/fingerprint.js'
import type {AnyNode, DomNode, FomNode} from '../../../src/model/nodes.js'
import type {Tree} from '../../../src/model/tree.js'
import {readChildren} from '../../../src/pairing/placement.js'
import type {Edit, LabelledPage} from './service.js'

export const WRAPPED = '~wrapped'

type Surgery<N> = {
  readonly children: (node: N) => readonly N[]
  readonly withChildren: (node: N, children: readonly N[]) => N
  readonly rename: (node: N, to: string) => N
  readonly wrap: (node: N) => N
  readonly retext: (node: N, to: string) => N
}

const FOM_SURGERY: Surgery<FomNode> = {
  children: (node) => node.children,
  withChildren: (node, children) => ({...node, children}),
  rename: (node, to) => ({...node, name: to, fingerprint: mintFingerprint({name: to, was: node.fingerprint})}),
  retext: (node, to) => ({
    ...node,
    text: node.text === null ? null : {...node.text, content: to},
    fingerprint: mintFingerprint({text: to, was: node.fingerprint}),
  }),
  wrap: (node) => ({
    key: `${node.key}${WRAPPED}`,
    fingerprint: mintFingerprint({wrapped: node.key}),
    name: `${node.name}${WRAPPED}`,
    kind: 'group',
    box: node.box,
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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [node],
  }),
}

const DOM_SURGERY: Surgery<DomNode> = {
  children: (node) => node.children,
  withChildren: (node, children) => ({...node, children}),
  rename: (node, to) => ({...node, tag: to, fingerprint: mintFingerprint({tag: to, was: node.fingerprint})}),
  retext: (node, to) => ({
    ...node,
    text: to,
    textBoxes: null,
    rendered: to,
    fingerprint: mintFingerprint({text: to, was: node.fingerprint}),
  }),
  wrap: (node) => ({
    key: `${node.key}${WRAPPED}`,
    fingerprint: mintFingerprint({wrapped: node.key}),
    tag: 'div',
    box: node.box,
    text: null,
    textBoxes: null,
    rendered: node.rendered,
    marks: [],
    role: null,
    label: null,
    children: [node],
  }),
}

const spliceAt = <N extends {readonly key: string}>(input: {
  readonly surgery: Surgery<N>
  readonly node: N
  readonly key: string
  readonly make: (target: N) => readonly N[]
}): N | null => {
  const {surgery, node, key, make} = input
  const children = surgery.children(node)
  const next = children.flatMap((child) => {
    if (child.key === key) return make(child)
    const deeper = spliceAt({surgery, node: child, key, make})
    return [deeper ?? child]
  })
  const touched = next.length !== children.length || next.some((child, at) => child !== children[at])
  return touched ? surgery.withChildren(node, next) : null
}

const reindex = (root: AnyNode): Tree<AnyNode> => {
  const byKey: Record<string, AnyNode> = {}
  const walk = (node: AnyNode) => {
    byKey[node.key] = node
    for (const child of readChildren(node)) walk(child)
  }
  walk(root)
  return {root, byKey}
}

const findNode = <N extends {readonly key: string}>(surgery: Surgery<N>, node: N, key: string): N | null => {
  if (node.key === key) return node
  for (const child of surgery.children(node)) {
    const found = findNode(surgery, child, key)
    if (found !== null) return found
  }
  return null
}

const withoutNode = <N extends {readonly key: string}>(surgery: Surgery<N>, node: N, key: string): N | null =>
  spliceAt({surgery, node, key, make: () => []})

const movedUnder = <N extends {readonly key: string}>(input: {
  readonly surgery: Surgery<N>
  readonly root: N
  readonly target: string
  readonly under: string
}): N | null => {
  const {surgery, root, target, under} = input
  if (target === under || root.key === target) return null
  const moving = findNode(surgery, root, target)
  if (moving === null) return null
  if (findNode(surgery, moving, under) !== null) return null
  const lifted = withoutNode(surgery, root, target)
  if (lifted === null) return null
  if (lifted.key === under) return surgery.withChildren(lifted, [...surgery.children(lifted), moving])
  return spliceAt({
    surgery,
    node: lifted,
    key: under,
    make: (host) => [surgery.withChildren(host, [...surgery.children(host), moving])],
  })
}

const editSide = <N extends AnyNode & {readonly key: string}>(input: {
  readonly surgery: Surgery<N>
  readonly root: N
  readonly edit: Edit
}): Tree<AnyNode> | null => {
  const {surgery, root, edit} = input
  if (edit.does === 'move') {
    const grown = movedUnder({surgery, root, target: edit.target.key, under: edit.under.key})
    return grown === null ? null : reindex(grown)
  }
  const make = (target: N): readonly N[] =>
    edit.does === 'rename'
      ? [surgery.rename(target, edit.to)]
      : edit.does === 'retext'
        ? [surgery.retext(target, edit.to)]
        : [surgery.wrap(target)]
  if (root.key === edit.target.key) {
    const [grown] = make(root)
    return grown === undefined ? null : reindex(grown)
  }
  const grown = spliceAt({surgery, node: root, key: edit.target.key, make})
  return grown === null ? null : reindex(grown)
}

export const applyEdit = (page: LabelledPage, edit: Edit): LabelledPage | null => {
  const root = edit.side === 'left' ? page.left.root : page.right.root
  const edited =
    'kind' in root
      ? editSide({surgery: FOM_SURGERY, root, edit})
      : 'tag' in root
        ? editSide({surgery: DOM_SURGERY, root, edit})
        : null
  if (edited === null) return null
  return edit.side === 'left' ? {...page, left: edited} : {...page, right: edited}
}
