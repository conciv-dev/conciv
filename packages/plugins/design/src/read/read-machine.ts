export * as ReadMachine from './read-machine.js'
import type {Design, DesignNode} from '../model/design.js'
import {mapTree} from '../model/tree-machine.js'
import type {Tolerances} from '../tolerances.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import {FigmaTreeMachine} from '../figma/tree-machine.js'
import {RolesMachine} from '../figma/roles-machine.js'
import {LayoutMachine} from '../figma/layout-machine.js'
import {StructureMachine} from '../figma/structure-machine.js'
import {ReflowTagsMachine} from '../figma/reflow-tags-machine.js'
import {ComponentsMachine} from '../figma/components-machine.js'
import {documentVersion, type FigmaLink} from '../figma/link-machine.js'
import {PaintSampleMachine} from '../figma/paint-sample-machine.js'
import type {Bitmap} from '../raster/raster-machine.js'

export type Built =
  | {readonly type: 'built'; readonly design: Design; readonly frameNode: string}
  | {readonly type: 'missing'; readonly message: string}

export type Variables =
  | {readonly type: 'named'; readonly names: Readonly<Record<string, string>>}
  | {readonly type: 'kept'; readonly why: string}

export function buildDesign(input: {
  readonly document: FigmaNodesDocument
  readonly link: FigmaLink | null
  readonly ref: string
  readonly scale: number
  readonly tolerances: Tolerances
  readonly bitmap: Bitmap
}): Built {
  const {document, link, ref, scale, tolerances} = input
  const pick = FigmaTreeMachine.pickFrame(document, link?.nodeId ?? null)
  if (pick.type === 'missing') return pick
  const {frame} = pick
  const tree = PaintSampleMachine.samplePaint(FigmaTreeMachine.readTree(frame.node, scale), input.bitmap, tolerances)
  const shaped = ReflowTagsMachine.tagReflow(
    StructureMachine.structure(
      LayoutMachine.inferLayout(RolesMachine.assignRoles(tree), tolerances.layoutTolerance),
      tolerances.structure,
    ),
    tolerances.reflow,
  )
  const root = ComponentsMachine.linkComponents(shaped, frame.entry)
  const version = documentVersion(document)
  const nodeId = link?.nodeId ?? frame.node.id
  return {
    type: 'built',
    frameNode: frame.node.id,
    design: {
      id: '',
      source: {fileKey: link?.fileKey ?? null, nodeId, version, ref},
      viewport: frame.viewport,
      scale,
      root,
      warnings: frame.warnings,
    },
  }
}

export function nameTokens(design: Design, variables: Variables): Design {
  if (variables.type === 'kept')
    return {...design, warnings: [...design.warnings, `tokens: variable ids kept, ${variables.why}`]}
  const root = mapTree(design.root, (node) => renameTokens(node, variables.names))
  return {
    ...design,
    root,
    warnings: [...design.warnings, `tokens: ${Object.keys(variables.names).length} variable names from Figma`],
  }
}

function renameTokens(node: DesignNode, names: Readonly<Record<string, string>>): DesignNode {
  const facts = node.figma
  const tokens = facts?.fields.tokens
  if (facts === undefined || tokens === undefined) return node
  const named = Object.fromEntries(Object.entries(tokens).map(([field, id]) => [field, names[id] ?? id]))
  return {...node, figma: {...facts, fields: {...facts.fields, tokens: named}}}
}

export function finishDesign(design: Design): Design {
  const root = FigmaTreeMachine.hashTree(design.root)
  const {fileKey, nodeId, version, ref} = design.source
  return {...design, root, id: FigmaTreeMachine.designId({fileKey, nodeId, version, ref, root})}
}

export function reuseCached(cached: {readonly design: Design} | null, version: string): boolean {
  return cached !== null && version !== '' && cached.design.source.version === version
}

export type VariablesSource =
  | {readonly type: 'fetch'; readonly link: FigmaLink}
  | {readonly type: 'kept'; readonly why: string}

export function variablesSource(design: Design): VariablesSource {
  const {fileKey, nodeId} = design.source
  if (fileKey === null) return {type: 'kept', why: 'no Figma file key or no FIGMA_API_KEY'}
  return {type: 'fetch', link: {fileKey, nodeId}}
}

export function variablesFailed(message: string): Variables {
  return {type: 'kept', why: `the variables endpoint failed: ${message}`}
}
