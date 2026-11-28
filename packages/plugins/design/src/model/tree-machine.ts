export * as TreeMachine from './tree-machine.js'
import type {DesignNode} from './design.js'

export type Visit = {readonly node: DesignNode; readonly depth: number; readonly parent: DesignNode | null}

export function walkTree(root: DesignNode): Visit[] {
  return visit(root, 0, null)
}

function visit(node: DesignNode, depth: number, parent: DesignNode | null): Visit[] {
  return [{node, depth, parent}, ...node.children.flatMap((child) => visit(child, depth + 1, node))]
}

export function findNode(root: DesignNode, id: string): DesignNode | null {
  return walkTree(root).find((each) => each.node.id === id)?.node ?? null
}

export function parentIds(root: DesignNode): Readonly<Record<string, string>> {
  return Object.fromEntries(
    walkTree(root).flatMap((each) => (each.parent === null ? [] : [[each.node.id, each.parent.id] as const])),
  )
}

export function mapTree(node: DesignNode, change: (node: DesignNode) => DesignNode): DesignNode {
  return change({...node, children: node.children.map((child) => mapTree(child, change))})
}
