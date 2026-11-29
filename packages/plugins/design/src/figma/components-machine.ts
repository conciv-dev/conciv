export * as ComponentsMachine from './components-machine.js'
import type {DesignNode} from '../model/design.js'
import type {FigmaNode, FigmaNodesEntry} from './figma-schema.js'
import {mapTree} from '../model/tree-machine.js'

const VARIANT_MARKS = ['/', '=']

export function linkComponents(root: DesignNode, entry: FigmaNodesEntry): DesignNode {
  const named: Readonly<Record<string, string>> = Object.fromEntries(
    figmaNodes(entry.document).flatMap((node) => {
      const main = readMain(node, entry)
      if (main === null) return []
      const set = main.componentSetId === undefined ? undefined : entry.componentSets?.[main.componentSetId]
      return [[node.id, dropVariant(set?.name ?? main.name)] as const]
    }),
  )
  return mapTree(root, (node) => {
    const component = named[node.id]
    if (component === undefined || node.figma === undefined) return node
    return {...node, figma: {...node.figma, component}}
  })
}

function figmaNodes(node: FigmaNode): FigmaNode[] {
  return [node, ...(node.children ?? []).flatMap(figmaNodes)]
}

function readMain(node: FigmaNode, entry: FigmaNodesEntry): {name: string; componentSetId?: string | undefined} | null {
  if (node.type === 'INSTANCE')
    return node.componentId === undefined ? null : (entry.components?.[node.componentId] ?? null)
  if (node.type === 'COMPONENT') return entry.components?.[node.id] ?? {name: node.name}
  return null
}

function dropVariant(name: string): string {
  return VARIANT_MARKS.reduce((kept, mark) => kept.split(mark)[0] ?? kept, name).trim()
}
